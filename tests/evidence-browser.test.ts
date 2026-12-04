import { expect, it, vi } from "vitest";
import { inspectPage } from "@/services/evidence/browser";

const { getex, add } = vi.hoisted(() => ({ getex: vi.fn(), add: vi.fn() }));
vi.mock("@/services/redis", () => ({ redisConnect: () => ({ getex }) }));
vi.mock("bullmq", () => ({ Queue: class { add = add; } }));

it("returns pending at the request deadline and never submits a job after a late Redis read", async () => {
	const controller = new AbortController();
	const deadline = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
	const slow = Promise.withResolvers<string | null>();
	getex.mockReturnValueOnce(slow.promise);
	try {
		const read = inspectPage("https://example.com/doc", "checkpoint");
		controller.abort();
		await expect(read).resolves.toMatchObject({ deferred: true, images: [] });
		expect(deadline).toHaveBeenCalledWith(3_000);
		slow.resolve(null);
		await slow.promise;
		expect(add).not.toHaveBeenCalled();
	} finally {
		deadline.mockRestore();
	}
});
