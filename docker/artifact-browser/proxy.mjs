import { lookup } from 'node:dns/promises'
import http from 'node:http'
import net from 'node:net'
import ipaddr from 'ipaddr.js'

class BlockedDestination extends Error {}

function isTerminal(error) {
	return error instanceof BlockedDestination || ['ENOTFOUND', 'ENODATA', 'ERR_INVALID_URL'].includes(error.code)
}

async function destination(url) {
	if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password)
		throw new BlockedDestination('Unsupported destination')
	const host = url.hostname.replace(/^\[|\]$/g, '')
	const addresses = await lookup(host, { all: true })
	if (!addresses.length || addresses.some(({ address }) => ipaddr.process(address).range() !== 'unicast')) {
		throw new BlockedDestination('Private destination')
	}
	return addresses[0].address
}

// Chromium hides the proxy status on a failed CONNECT, including DNS outages.
export async function tunnelDestinationIsBlocked(link) {
	try {
		await destination(new URL(link))
		return false
	} catch (error) {
		return isTerminal(error)
	}
}

export function startProxy() {
	const proxy = http.createServer(async (req, res) => {
		try {
			const url = new URL(req.url)
			if (url.protocol !== 'http:') throw new BlockedDestination('Unsupported destination')
			const headers = { ...req.headers, host: url.host }
			delete headers['proxy-authorization']
			delete headers['proxy-connection']
			const upstream = http.request(
				{
					host: await destination(url),
					port: 80,
					method: req.method,
					path: url.pathname + url.search,
					headers,
				},
				(reply) => {
					res.writeHead(reply.statusCode, reply.headers)
					reply.pipe(res)
				}
			)
			res.on('close', () => upstream.destroy())
			upstream.on('error', () => res.destroy())
			req.pipe(upstream)
		} catch (error) {
			res.writeHead(isTerminal(error) ? 403 : 503).end()
		}
	})
	proxy.on('connect', async (req, client, head) => {
		client.on('error', () => client.destroy())
		try {
			const url = new URL('https://' + req.url)
			if (url.pathname !== '/' || url.search || url.hash) throw new BlockedDestination('Unsupported tunnel')
			const remote = net.connect(443, await destination(url))
			client.on('close', () => remote.destroy())
			remote.on('error', () => client.destroy())
			remote.on('close', () => client.destroy())
			remote.once('connect', () => {
				client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
				if (head.length) remote.write(head)
				client.pipe(remote).pipe(client)
			})
		} catch (error) {
			client.end(isTerminal(error) ? 'HTTP/1.1 403 Forbidden\r\n\r\n' : 'HTTP/1.1 503 Service Unavailable\r\n\r\n')
		}
	})
	return proxy.listen(8080)
}
