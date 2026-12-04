import { chromium } from 'playwright-core'

// This container has only an internal Docker network. The worker's proxy
// resolves public destinations and pins the destination IP on every connection.
const server = await chromium.launchServer({
	host: '0.0.0.0',
	port: 3000,
	wsPath: '/inspect',
	chromiumSandbox: true,
	proxy: { server: 'http://artifact-worker:8080', bypass: '<-loopback>' },
	args: ['--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
})
server.on('close', () => process.exit(0))
process.on('SIGTERM', () => server.close())
