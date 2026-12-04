import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Queue } from "bullmq";
import { redisConnect } from "@/services/redis";
import type { EvidenceContent } from "./read";

type Rendered = {
	text: string | null;
	screenshots: string[];
	unread: string | null;
};

const REQUEST_BUDGET_MS = 3_000;

function connect() {
	const connection = redisConnect({
		maxRetriesPerRequest: 1,
		commandTimeout: 1_000,
		connectTimeout: 1_000,
	});
	return {
		connection,
		queue: new Queue<{ link: string }>("artifact-review", { connection }),
	};
}

let client: ReturnType<typeof connect> | undefined;

const deferred = (unread: string): EvidenceContent => ({
	text: null,
	images: [],
	videoSeconds: 0,
	unread,
	deferred: true,
});

export async function inspectPage(
	link: string,
	checkpointId?: string,
): Promise<EvidenceContent> {
	const id = createHash("sha256")
		.update(JSON.stringify([checkpointId, link]))
		.digest("hex");
	const key = `artifact-review:result:${id}`;
	const signal = AbortSignal.timeout(REQUEST_BUDGET_MS);
	const pending = deferred("the browser inspection is pending");
	try {
		client ??= connect();
		const { connection, queue } = client;
		const inspect = async () => {
			let raw = await connection.getex(key, "EX", 120);
			if (!raw && !signal.aborted) {
				await queue.add(
					"inspect",
					{ link },
					{
						jobId: id,
						attempts: 2,
						backoff: { type: "fixed", delay: 1000 },
						removeOnComplete: true,
						removeOnFail: true,
					},
				);
				while (!raw && !signal.aborted) {
					await sleep(250, undefined, { signal });
					raw = await connection.getex(key, "EX", 120);
				}
			}
			if (!raw) return pending;
			const rendered: Rendered = JSON.parse(raw);
			return {
				text: rendered.text,
				images: rendered.screenshots.map((data) => ({
					data: Buffer.from(data, "base64"),
					mediaType: "image/jpeg",
				})),
				videoSeconds: 0,
				unread: rendered.unread,
			};
		};
		return await Promise.race([
			inspect(),
			new Promise<EvidenceContent>((resolve) =>
				signal.addEventListener("abort", () => resolve(pending), {
					once: true,
				}),
			),
		]);
	} catch {
		return deferred(
			"the browser inspection service is temporarily unavailable",
		);
	}
}
