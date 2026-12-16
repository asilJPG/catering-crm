import {httpRouter} from 'convex/server';
import {httpAction} from './_generated/server';
import {internal} from './_generated/api';
import {slugify} from './lib';

// Заявки с лендинга AYYOM. Лендинг (сервер Next.js) шлёт POST на
// https://<деплой>.convex.site/landing/order с заголовком `Authorization: Bearer <LANDING_ORDERS_SECRET>`.
// Секрет задаётся командой `npx convex env set --prod LANDING_ORDERS_SECRET <значение>`
// и тем же значением — в переменной CRM_ORDERS_SECRET проекта лендинга на Vercel.

const http = httpRouter();

const str = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Сравнение без утечки по времени. */
function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

http.route({
  path: '/landing/order',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.LANDING_ORDERS_SECRET;
    if (!secret) return Response.json({ok: false, error: 'not_configured'}, {status: 503});

    const auth = request.headers.get('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!sameSecret(token, secret)) return Response.json({ok: false, error: 'unauthorized'}, {status: 401});

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return Response.json({ok: false, error: 'bad_request'}, {status: 400});
    }

    const data = {
      occasion: str(body.occasion, 80),
      date: str(body.date, 10),
      guests: Math.round(Number(body.guests)),
      name: str(body.name, 80),
      phone: str(body.phone, 40),
      comment: str(body.comment, 1000),
    };
    if (
      !data.occasion ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.date) ||
      !Number.isFinite(data.guests) ||
      data.guests < 1 ||
      data.guests > 5000 ||
      data.name.length < 2 ||
      data.phone.replace(/\D/g, '').length < 9
    ) {
      return Response.json({ok: false, error: 'invalid'}, {status: 400});
    }

    const id = await ctx.runMutation(internal.data.createLandingOrder, data);
    return Response.json({ok: true, id});
  }),
});

// ── Меню для лендинга ──
// Публичное чтение: это то же меню и те же цены, что показаны на сайте. Секрет не нужен,
// поэтому лендинг может запрашивать его и с сервера Next.js, и из браузера.

const MENU_FORMATS = [
  {id: 'banquet', label: 'Банкет'},
  {id: 'buffet', label: 'Фуршет'},
  {id: 'coffee_break', label: 'Кофе-брейк'},
];

const CORS = {'Access-Control-Allow-Origin': '*'};

/** Тип раздела для лендинга: меню (блюда) или услуги (посуда, мебель, персонал). */
const SECTION_GROUP: Record<string, {type: 'menu' | 'service'; group: string}> = {
  dish: {type: 'menu', group: 'menu'},
  furniture: {type: 'service', group: 'furniture'},
  equipment: {type: 'service', group: 'tableware'},
  service: {type: 'service', group: 'staff'},
};

http.route({
  path: '/landing/menu',
  method: 'GET',
  handler: httpAction(async (ctx, request) => {
    const items = await ctx.runQuery(internal.data.publicMenu, {});
    const base = new URL(request.url).origin;

    // Разделы — по категориям каталога в порядке появления; позиции внутри — в порядке каталога.
    const sections = new Map<
      string,
      {id: string; name: string; type: string; group: string; items: unknown[]}
    >();
    for (const item of items) {
      const meta = SECTION_GROUP[item.kind];
      if (!meta) continue;
      const key = `${item.kind}|${item.category}`;
      let section = sections.get(key);
      if (!section) {
        section = {
          id: `${meta.group}-${slugify(item.category)}`,
          name: item.category,
          type: meta.type,
          group: meta.group,
          items: [],
        };
        sections.set(key, section);
      }
      section.items.push({
        id: item.id,
        name: item.name,
        description: item.description,
        unit: item.unit,
        price: item.price,
        ...(item.weight ? {weight: item.weight} : {}),
        ...(item.formats ? {formats: item.formats} : {}),
        imageUrl: item.imageId
          ? `${base}/landing/menu/image/${encodeURIComponent(item.imageId)}`
          : null,
      });
    }

    return Response.json(
      {currency: 'UZS', formats: MENU_FORMATS, sections: [...sections.values()]},
      {headers: {...CORS, 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300'}},
    );
  }),
});

http.route({
  pathPrefix: '/landing/menu/image/',
  method: 'GET',
  handler: httpAction(async (ctx, request) => {
    const id = decodeURIComponent(new URL(request.url).pathname.slice('/landing/menu/image/'.length));
    const dataUrl = await ctx.runQuery(internal.data.publicMenuImage, {id});
    const match = dataUrl?.match(/^data:(image\/[a-z+.-]+);base64,(.+)$/i);
    if (!match) return new Response('Not found', {status: 404, headers: CORS});
    const bytes = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
    return new Response(bytes, {
      headers: {...CORS, 'Content-Type': match[1], 'Cache-Control': 'public, max-age=3600'},
    });
  }),
});

export default http;
