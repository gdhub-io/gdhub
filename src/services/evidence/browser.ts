import { Queue, QueueEvents } from "bullmq";
import { redisConnect } from "@/services/redis";
import type { EvidenceContent } from "./read";

type Rendered = {
	text: string | null;
	screenshots: string[];
	unread: string | null;
};

const name = "artifact-review";

function connect() {
	const connection = redisConnect({ maxRetriesPerRequest: 1 });
	return {
		connection,
		queue: new Queue<{ link: string }, void>(name, { connection }),
		events: new QueueEvents(name, {
			connection: { ...connection.options, maxRetriesPerRequest: null },
		}),
	};
}

let client: ReturnType<typeof connect> | undefined;

const unread = (reason: string): EvidenceContent => ({
	text: null,
	images: [],
	videoSeconds: 0,
	unread: reason,
});

export async function inspectPage(link: string): Promise<EvidenceContent> {
	try {
		client ??= connect();
		const { queue, events, connection } = client;
		if (!(await queue.getWorkersCount())) {
			return unread("the browser worker is offline");
		}
		const job = await queue.add(
			"inspect",
			{ link },
			{
				attempts: 2,
				backoff: { type: "fixed", delay: 1000 },
				removeOnComplete: { age: 60, count: 8 },
				removeOnFail: { age: 300, count: 20 },
			},
		);
		await job.waitUntilFinished(events, 45 * 60_000);
		const resultKey = `artifact-review:result:${job.id}`;
		const raw = await connection.get(resultKey);
		if (!raw) throw new Error("The browser inspection result expired");
		const rendered: Rendered = JSON.parse(raw);
		await connection.del(resultKey);
		return {
			text: rendered.text,
			images: rendered.screenshots.map((data) => ({
				data: Buffer.from(data, "base64"),
				mediaType: "image/jpeg",
			})),
			videoSeconds: 0,
			unread: rendered.unread,
		};
	} catch {
		return unread(
			"the browser inspection service could not complete the request",
		);
	}
}
