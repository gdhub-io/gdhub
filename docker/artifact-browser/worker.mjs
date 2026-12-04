import { Worker } from 'bullmq'
import Redis from 'ioredis'
import { chromium } from 'playwright-core'
import { fiberyDocumentReady } from './fibery.mjs'
import { pageContentReady } from './page-content.mjs'
import { startProxy, tunnelDestinationIsBlocked } from './proxy.mjs'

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
	let deadline
	let navigation
	try {
		const context = await browser.newContext({
			viewport: { width: 1200, height: 900 },
			acceptDownloads: false,
			serviceWorkers: 'block',
		})
		deadline = setTimeout(() => context.close().catch(() => {}), 40000)
		const page = await context.newPage()
		page.on('request', (request) => {
			if (request.isNavigationRequest() && (!navigation || request.redirectedFrom() === navigation))
				navigation = request
		})
		context.on('page', (extra) => {
			if (extra !== page) void extra.close().catch(() => {})
		})
		const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 20000 })
		if (response && ([408, 429].includes(response.status()) || response.status() >= 500))
			throw new Error('Temporary HTTP failure')
		if (!response?.ok()) return unread('the browser could not open the shared page')
		const fibery = new URL(page.url()).hostname.endsWith('.fibery.io')
		try {
			await page.waitForFunction(fibery ? fiberyDocumentReady : pageContentReady, undefined, { timeout: 12000 })
		} catch (error) {
			if (error.name !== 'TimeoutError' || !browser.isConnected()) throw error
			return unread(fibery
				? 'the Fibery page opened, but its document content did not load'
				: 'the browser could not render readable content within the time limit')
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
	} catch (error) {
		if (!browser.isConnected()) throw error
		const code = /^page\.goto: net::(ERR_[A-Z0-9_]+)/.exec(error.message)?.[1]
		if (code?.startsWith('ERR_CERT_') ||
			['ERR_INVALID_URL', 'ERR_TOO_MANY_REDIRECTS', 'ERR_INVALID_REDIRECT', 'ERR_UNSAFE_REDIRECT',
				'ERR_SSL_PROTOCOL_ERROR', 'ERR_SSL_VERSION_OR_CIPHER_MISMATCH'].includes(code) ||
			(['ERR_TUNNEL_CONNECTION_FAILED', 'ERR_NAME_NOT_RESOLVED'].includes(code) && await tunnelDestinationIsBlocked(navigation?.url() ?? link)))
			return unread('the browser could not open the shared page')
		throw error
	} finally {
		clearTimeout(deadline)
		await browser.close()
	}
}

// Keep abandoned screenshots bounded on the shared Redis, outside BullMQ's event stream.
const cacheResult = `
	redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
	redis.call('ZADD', KEYS[2], ARGV[3], KEYS[1])
	local oldest = redis.call('ZRANGE', KEYS[2], 0, -129)
	for _, key in ipairs(oldest) do
		redis.call('DEL', key)
		redis.call('ZREM', KEYS[2], key)
	end
	redis.call('EXPIRE', KEYS[2], ARGV[2])
`

const worker = new Worker(
	'artifact-review',
	async (job) => {
		const key = `artifact-review:result:${job.id}`
		if (await redis.exists(key)) return
		const result = await inspect(job.data.link)
		// The next scheduled sprint review may be a week away.
		await redis.eval(cacheResult, 2, key, 'artifact-review:cached-results', JSON.stringify(result), 8 * 24 * 60 * 60, Date.now())
	},
	{ connection: redis, concurrency: 2 }
)
worker.on('error', (error) => console.error(error.message))
process.on('SIGTERM', async () => {
	await worker.close()
	proxy.close()
	await redis.quit()
})
