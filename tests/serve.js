import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, sep, extname } from 'node:path'

const mount = '/Projeto-cisco-redes/'
const root = fileURLToPath(new URL('../', import.meta.url)).replace(/\/$/, '')
const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json',
    '.woff': 'font/woff',
}

createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost')
    if (!pathname.startsWith(mount)) return response.writeHead(404).end()
    if (request.headers['x-test-offline']) return response.destroy()
    const filename = resolve(root, pathname.slice(mount.length) || 'index.html')
    if (!filename.startsWith(root + sep)) return response.writeHead(404).end()
    try {
        const data = await readFile(filename)
        response.writeHead(200, { 'Content-Type': types[extname(filename)] || 'application/octet-stream' }).end(data)
    } catch {
        const missing = await readFile(resolve(root, '404.html'))
        response.writeHead(404, { 'Content-Type': types['.html'] }).end(missing)
    }
}).listen(Number(process.argv[2] || 19514), '127.0.0.1')
