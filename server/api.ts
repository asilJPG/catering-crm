// Единая точка входа: JSON-RPC для интерфейса (/api/rpc) и публичные адреса лендинга (/landing/*).
// Работает и на Vercel (api/index.mjs, собирается из этого файла), и локально (server/dev.ts).
import {timingSafeEqual} from 'node:crypto';
import {dishFormats} from '../src/lib/format.ts';
import type {CatalogItem} from '../src/lib/types.ts';
import {handlers, PORTFOLIO_CATEGORIES} from './handlers.ts';
import {publicUrl, query, todayOnServer, tx, UserError, type Row} from './core.ts';

export type Req = {method: string; path: string; headers: Record<string, string>; body: unknown};
export type Res = {status: number; headers: Record<string, string>; body: string};

const json = (status: number, data: unknown, headers: Record<string, string> = {}): Res => ({
  status,
  headers: {'Content-Type': 'application/json; charset=utf-8', ...headers},
  body: JSON.stringify(data),
});

const CORS = {'Access-Control-Allow-Origin': '*'};

// ── Заявки с лендинга ──

const str = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function sameSecret(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

const LANDING_FORMAT: Record<string, string> = {
  Свадьба: 'wedding',
  'Банкет / юбилей': 'banquet',
  Корпоратив: 'corporate',
  'Фуршет / презентация': 'buffet',
  'Кофе-брейк / конференция': 'coffee_break',
};

async function landingOrder(req: Req): Promise<Res> {
  const secret = process.env.LANDING_ORDERS_SECRET;
  if (!secret) return json(503, {ok: false, error: 'not_configured'});
  const auth = req.headers.authorization ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!sameSecret(token, secret)) return json(401, {ok: false, error: 'unauthorized'});

  const body = (req.body && typeof req.body === 'object' ? req.body : null) as Row | null;
  if (!body) return json(400, {ok: false, error: 'bad_request'});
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
    return json(400, {ok: false, error: 'invalid'});
  }
  const id = `ord-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const comment = [`Повод: ${data.occasion}`, data.comment].filter(Boolean).join('\n');
  await tx(async c => {
    await c.query(
      `insert into orders (id, contact_name, phone, source, format, date, guests, budget, comment, status, event_id, created_at)
       values ($1, $2, $3, 'Сайт', $4, $5, $6, null, $7, 'new', null, $8)`,
      [id, data.name, data.phone, LANDING_FORMAT[data.occasion] ?? 'banquet', data.date, data.guests, comment, todayOnServer()],
    );
  });
  return json(200, {ok: true, id});
}

// ── Меню для лендинга ──

const MENU_FORMATS = [
  {id: 'banquet', label: 'Банкет'},
  {id: 'buffet', label: 'Фуршет'},
  {id: 'coffee_break', label: 'Кофе-брейк'},
];

/** Тип раздела для лендинга: меню (блюда) или услуги (посуда, мебель, персонал). */
const SECTION_GROUP: Record<string, {type: 'menu' | 'service'; group: string}> = {
  dish: {type: 'menu', group: 'menu'},
  furniture: {type: 'service', group: 'furniture'},
  equipment: {type: 'service', group: 'tableware'},
  service: {type: 'service', group: 'staff'},
};

const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k',
  л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
const slugify = (text: string) =>
  [...text.toLowerCase()].map(char => TRANSLIT[char] ?? char).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section';

/** Опубликовано: не скрыто, не продукт, у блюда есть хотя бы один формат. */
const isPublished = (item: Row) =>
  !item.hidden && item.kind !== 'product' && (item.kind !== 'dish' || dishFormats({formats: item.formats ?? undefined} as Pick<CatalogItem, 'formats'>).length > 0);

async function landingMenu(): Promise<Res> {
  const rows = (await query('select * from catalog order by seq')).filter(isPublished);
  const sections = new Map<string, {id: string; name: string; type: string; group: string; items: unknown[]}>();
  for (const item of rows) {
    const meta = SECTION_GROUP[item.kind];
    if (!meta) continue;
    const key = `${item.kind}|${item.category}`;
    let section = sections.get(key);
    if (!section) {
      section = {id: `${meta.group}-${slugify(item.category)}`, name: item.category, type: meta.type, group: meta.group, items: []};
      sections.set(key, section);
    }
    const formats = item.kind === 'dish' ? dishFormats({formats: item.formats ?? undefined} as Pick<CatalogItem, 'formats'>) : null;
    section.items.push({
      id: item.id,
      name: item.name,
      description: item.description ?? '',
      unit: item.unit,
      price: item.price,
      ...(item.kind === 'dish' && item.weight ? {weight: item.weight} : {}),
      ...(formats ? {formats} : {}),
      // Фото лежат в публичном хранилище: отдаём прямой адрес CDN.
      imageUrl: item.image_path ? publicUrl(item.image_path) : null,
    });
  }
  return json(
    200,
    {currency: 'UZS', formats: MENU_FORMATS, sections: [...sections.values()]},
    {...CORS, 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300'},
  );
}

/** Портфолио для лендинга: только не скрытые фото, новые первыми. */
async function landingPortfolio(): Promise<Res> {
  const rows = await query('select * from portfolio where not hidden order by seq desc');
  const used = new Set(rows.map(row => row.category));
  return json(
    200,
    {
      categories: PORTFOLIO_CATEGORIES.filter(item => used.has(item.id)),
      items: rows.map(row => ({
        id: row.id,
        category: row.category,
        title: row.title,
        imageUrl: publicUrl(row.image_path),
      })),
    },
    {...CORS, 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300'},
  );
}

/** Старый адрес картинки `/landing/menu/image/<id>`: перенаправляем на CDN, чтобы старые ссылки жили. */
async function landingImage(id: string): Promise<Res> {
  const rows = await query('select * from catalog where id = $1', [id]);
  const item = rows[0];
  if (!item || !item.image_path || !isPublished(item)) {
    return {status: 404, headers: CORS, body: 'Not found'};
  }
  return {status: 302, headers: {...CORS, Location: publicUrl(item.image_path), 'Cache-Control': 'public, max-age=3600'}, body: ''};
}

// ── RPC для интерфейса ──

async function rpc(req: Req): Promise<Res> {
  const body = (req.body ?? {}) as Row;
  const handler = typeof body.method === 'string' ? handlers[body.method] : undefined;
  if (!handler) return json(404, {error: 'Неизвестный метод'});
  const auth = req.headers.authorization ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  try {
    const result = await handler(token, (body.args ?? {}) as Row);
    return json(200, {result: result ?? null}, {'Cache-Control': 'no-store'});
  } catch (error) {
    if (error instanceof UserError) return json(200, {error: error.message}, {'Cache-Control': 'no-store'});
    console.error(body.method, error);
    return json(500, {error: 'Ошибка сервера. Попробуйте ещё раз.'});
  }
}

export async function route(req: Req): Promise<Res> {
  const {method, path} = req;
  try {
    if (method === 'OPTIONS') {
      return {
        status: 204,
        headers: {...CORS, 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'},
        body: '',
      };
    }
    if (path === '/api/rpc' && method === 'POST') return await rpc(req);
    if (path === '/landing/order' && method === 'POST') return await landingOrder(req);
    if (path === '/landing/menu' && method === 'GET') return await landingMenu();
    if (path === '/landing/portfolio' && method === 'GET') return await landingPortfolio();
    if (path.startsWith('/landing/menu/image/') && method === 'GET') {
      return await landingImage(decodeURIComponent(path.slice('/landing/menu/image/'.length)));
    }
    return json(404, {error: 'Не найдено'});
  } catch (error) {
    console.error(path, error);
    return json(500, {error: 'Ошибка сервера'});
  }
}
