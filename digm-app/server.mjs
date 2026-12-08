import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { createApp } from './app.mjs';
import { localStorage } from './local-storage.mjs';

const port = Number(process.env.PORT ?? 8782);
const directory = process.env.DIGM_DATA ?? fileURLToPath(new URL('./data/', import.meta.url));
const api = createApp(localStorage(directory));
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
  '/ui.mjs': ['ui.mjs', 'text/javascript; charset=utf-8']
};
createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith('/api/')) {
    const method = req.method;
    const payload = method === 'POST' ? { body: Readable.toWeb(req), duplex: 'half' } : {};
    const result = await api(new Request(url, { method, headers: req.headers, ...payload }));
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
    return;
  }

  const file = files[url.pathname];
  if (!file) {
    res.writeHead(404).end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': file[1], 'X-Content-Type-Options': 'nosniff' });
  createReadStream(new URL('./public/' + file[0], import.meta.url)).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`DIGM running on http://127.0.0.1:${port}`));
