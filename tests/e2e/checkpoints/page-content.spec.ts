import { expect, test } from "@playwright/test";
import { pageContentReady } from "../../../docker/artifact-browser/page-content.mjs";

test("waits for the artifact behind a populated navigation shell", async ({ page }) => {
	await page.setContent('<nav>Account projects and settings</nav><main aria-busy="true">Loading…</main>');
	expect(await page.evaluate(pageContentReady)).toBe(false);
	await page.locator("main").evaluate((el) => {
		el.removeAttribute("aria-busy");
		el.textContent = "Loading…";
	});
	expect(await page.evaluate(pageContentReady)).toBe(false);
	await page.locator("main").evaluate((el) => { el.textContent = "Act I"; });
	expect(await page.evaluate(pageContentReady)).toBe(true);
});

test("recognizes a visual artifact on a page without landmarks", async ({ page }) => {
	await page.setContent('<header>Navigation</header><div><img width="80" height="80"></div>');
	expect(await page.evaluate(pageContentReady)).toBe(false);
	await page.locator("img").evaluate(async (el) => {
		const image = el as HTMLImageElement;
		image.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"/>';
		await image.decode();
	});
	expect(await page.evaluate(pageContentReady)).toBe(true);
});
