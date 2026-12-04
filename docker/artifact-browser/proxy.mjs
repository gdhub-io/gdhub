import { lookup } from 'node:dns/promises'
import http from 'node:http'
import net from 'node:net'
import ipaddr from 'ipaddr.js'

async function destination(url) {
	if (url.username || url.password) throw new Error('Credentials are unsupported')
	const host = url.hostname.replace(/^\[|\]$/g, '')
	const addresses = await lookup(host, { all: true })
	if (!addresses.length || addresses.some(({ address }) => ipaddr.process(address).range() !== 'unicast')) {
		throw new Error('Private destination')
	}
	return addresses[0].address
}

export function startProxy() {
	const proxy = http.createServer(async (req, res) => {
		try {
			const url = new URL(req.url)
			if (url.protocol !== 'http:' || url.port) throw new Error('Unsupported destination')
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
		} catch {
			res.writeHead(403).end()
		}
	})
	proxy.on('connect', async (req, client, head) => {
		client.on('error', () => client.destroy())
		try {
			const url = new URL('https://' + req.url)
			if (url.port || url.pathname !== '/' || url.search || url.hash) throw new Error('Unsupported tunnel')
			const remote = net.connect(443, await destination(url))
			client.on('close', () => remote.destroy())
			remote.on('error', () => client.destroy())
			remote.on('close', () => client.destroy())
			remote.once('connect', () => {
				client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
				if (head.length) remote.write(head)
				client.pipe(remote).pipe(client)
			})
		} catch {
			client.end('HTTP/1.1 403 Forbidden\r\n\r\n')
		}
	})
	return proxy.listen(8080)
}
