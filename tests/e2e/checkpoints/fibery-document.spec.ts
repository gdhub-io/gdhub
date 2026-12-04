import { expect, test } from "@playwright/test";
import { fiberyDocumentReady } from "../../../docker/artifact-browser/fibery.mjs";

test("Fibery waits for visible document content after the record fields appear", async ({ page }) => {
	await page.setContent(
		`<header>${"Record field ".repeat(20)}</header>
		 <div data-testid="rich-text" hidden>Hidden text</div>
		 <div data-testid="rich-text" id="document"><p><br></p></div>`,
	);
	expect(await page.evaluate(fiberyDocumentReady)).toBe(false);
	await page.locator("#document").evaluate((editor) => { editor.textContent = "One scene."; });
	expect(await page.evaluate(fiberyDocumentReady)).toBe(true);
	await page.locator("#document").evaluate((editor) => {
		editor.innerHTML = '<img src="data:image/png;base64,invalid">';
	});
	expect(await page.evaluate(fiberyDocumentReady)).toBe(false);
	await page.locator("#document img").evaluate(async (node) => {
		const image = node as HTMLImageElement;
		image.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>';
		await image.decode();
	});
	expect(await page.evaluate(fiberyDocumentReady)).toBe(true);
});
