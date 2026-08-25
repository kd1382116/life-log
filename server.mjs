import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const root = process.cwd();
const mimeTypes = {
  '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png'
};

createServer((request, response) => {
  const requestedPath = request.url === '/' ? 'index.html' : request.url.split('?')[0].replace(/^\//, '');
  const filePath = normalize(join(root, requestedPath));
  if (!filePath.startsWith(root) || !existsSync(filePath)) {
    response.writeHead(404); response.end('Not found'); return;
  }
  response.writeHead(200, { 'Content-Type': `${mimeTypes[extname(filePath)] || 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-cache' });
  createReadStream(filePath).pipe(response);
}).listen(3000, () => console.log('Life Log: http://localhost:3000'));
