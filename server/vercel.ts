// Обёртка для Vercel: собирается в api/index.mjs командой `npm run build:api`.
import type {IncomingMessage, ServerResponse} from 'node:http';
import {route} from './api.ts';

export default async function handler(request: IncomingMessage & {body?: unknown; query?: Record<string, string>}, response: ServerResponse) {
  const url = new URL(request.url ?? '/', 'http://localhost');
  // Rewrites из vercel.json передают исходный путь параметром `route`.
  const path = url.searchParams.get('route') ?? url.pathname;
  const result = await route({
    method: request.method ?? 'GET',
    path: path.startsWith('/') ? path : `/${path}`,
    headers: request.headers as Record<string, string>,
    body: request.body,
  });
  response.writeHead(result.status, result.headers);
  response.end(result.body);
}
