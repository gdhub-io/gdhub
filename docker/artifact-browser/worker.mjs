import { Worker } from 'bullmq'
import Redis from 'ioredis'
import { chromium } from 'playwright-core'
import { fiberyDocumentReady } from './fibery.mjs'
import { pageContentReady } from './page-content.mjs'
import { startProxy } from './proxy.mjs'

const proxy = startProxy()
const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: null })
const unread = (reason) => ({ text: null, screenshots: [], unread: reason })

function scrollViewport() {
	const containers = [document.scrollingElement, ...document.querySelectorAll('main, section, div')]
	const el = containers.find(
		(node) =>
			node &&
			node.clientHeight >= 300 &&
			node.scrollHeight - node.clientHeight - node.scrollTop > 12 &&
			(node === document.scrollingElement || /auto|scroll/.test(getComputedStyle(node).overflowY))
	)
	if (!el) return false
	el.scrollTop += el.clientHeight * 0.9
	return true
}

async function inspect(link) {
	const url = new URL(link)
	if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
		return unread('the artifact URL cannot be opened')
	}
	const browser = await chromium.connect('ws://artifact-browser:3000/inspect', { timeout: 5000 })
	const context = await browser.newContext({
		viewport: { width: 1200, height: 900 },
		acceptDownloads: false,
		serviceWorkers: 'block',
	})
	const deadline = setTimeout(() => context.close().catch(() => {}), 40000)
	try {
		const page = await context.newPage()
		context.on('page', (extra) => {
			if (extra !== page) void extra.close().catch(() => {})
		})
		const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 20000 })
		if (!response?.ok()) return unread('the browser could not open the shared page')
		if (new URL(page.url()).hostname.endsWith('.fibery.io')) {
			try {
				await page.waitForFunction(fiberyDocumentReady, undefined, { timeout: 12000 })
			} catch (error) {
				if (error.name === 'TimeoutError')
					return unread('the Fibery page opened, but its document content did not load')
				throw error
			}
		} else {
			await page.waitForFunction(pageContentReady, undefined, { timeout: 12000 })
		}
		if (
			/\/(login|signin|sign-in|auth)(\/|$)/i.test(new URL(page.url()).pathname) ||
			(await page.locator('input[type="password"]:visible').count())
		)
			return unread('the page asks for a login')
		const text = (await page.locator('body').innerText()).trim().slice(0, 20000)
		const screenshots = []
		do {
			screenshots.push((await page.screenshot({ type: 'jpeg', quality: 65, timeout: 5000 })).toString('base64'))
		} while (screenshots.length < 3 && (await page.evaluate(scrollViewport)))
		return { text, screenshots, unread: null }
	} catch {
		return unread('the browser could not render readable content within the time limit')
	} finally {
		clearTimeout(deadline)
		await browser.close()
	}
}

const worker = new Worker(
	'artifact-review',
	async (job) => {
		// Keep screenshots out of the BullMQ event stream and expire abandoned reads.
		const result = await inspect(job.data.link)
		await redis.set(`artifact-review:result:${job.id}`, JSON.stringify(result), 'EX', 120)
	},
	{ connection: redis, concurrency: 2 }
)
worker.on('error', (error) => console.error(error.message))
process.on('SIGTERM', async () => {
	await worker.close()
	proxy.close()
	await redis.quit()
})
