// Локальный запуск того же API: node --env-file=.env.local server/dev.ts (порт 3001; Vite проксирует на него).
import {createServer} from 'node:http';
import {route} from './api.ts';

const port = Number(process.env.API_PORT ?? 3001);

createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  let body: unknown = undefined;
  try {
    body = raw ? JSON.parse(raw) : undefined;
  } catch {
    body = undefined;
  }
  const url = new URL(request.url ?? '/', 'http://localhost');
  const result = await route({
    method: request.method ?? 'GET',
    path: url.pathname,
    headers: request.headers as Record<string, string>,
    body,
  });
  response.writeHead(result.status, result.headers);
  response.end(result.body);
}).listen(port, () => console.log(`API: http://localhost:${port}`));
