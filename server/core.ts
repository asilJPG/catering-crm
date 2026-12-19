// Ядро серверного слоя (Vercel Functions + Supabase Postgres).
// Что здесь повторяет Convex: все правила доступа и проверки склада — на сервере; мутации идут
// в одной транзакции под общей advisory-блокировкой, как сериализуемые транзакции Convex.
import {createHmac, randomBytes} from 'node:crypto';
import pg from 'pg';
import {hasPermission, type PermissionKey} from '../src/lib/permissions.ts';
import type {AppUser, Role} from '../src/lib/types.ts';

// bigint (метки времени в мс, счётчики) приходит числом: значения далеко ниже 2^53.
pg.types.setTypeParser(20, value => Number(value));

/** Ошибка с текстом для пользователя: уходит в интерфейс как есть. */
export class UserError extends Error {}

export const SESSION_MS = 30 * 24 * 3600 * 1000;
export const LOGIN_WINDOW_MS = 10 * 60 * 1000;
export const MAX_FAILURES_PER_DEVICE = 8;
export const MAX_FAILURES_TOTAL = 40;
export const MIN_PASSWORD_LENGTH = 6;
export const BUCKET = 'catalog';

export const DOC_PREFIX = {income: 'П', expense: 'Р', receipt: 'ПТ', writeoff: 'СП'} as const;

/** Статьи по умолчанию. Системные: закупка (для поступлений) и оплата мероприятия. */
export const DEFAULT_CATEGORIES = [
  {id: 'cat-event-payment', kind: 'income', name: 'Оплата мероприятия', system: 'event-payment'},
  {id: 'cat-other-income', kind: 'income', name: 'Прочий доход', system: null},
  {id: 'cat-purchase', kind: 'expense', name: 'Закупка для склада', system: 'purchase'},
  {id: 'cat-food', kind: 'expense', name: 'Продукты', system: null},
  {id: 'cat-salary', kind: 'expense', name: 'Зарплата и подработчики', system: null},
  {id: 'cat-transport', kind: 'expense', name: 'Транспорт и доставка', system: null},
  {id: 'cat-rent', kind: 'expense', name: 'Аренда', system: null},
  {id: 'cat-marketing', kind: 'expense', name: 'Реклама', system: null},
  {id: 'cat-utilities', kind: 'expense', name: 'Связь и коммунальные', system: null},
  {id: 'cat-other-expense', kind: 'expense', name: 'Прочие расходы', system: null},
] as const;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`На сервере не задана переменная ${name}`);
  return value;
}

// ── База ──

let pool: pg.Pool | null = null;
const db = () =>
  (pool ??= new pg.Pool({
    connectionString: env('SUPABASE_DB_URL'),
    max: 3,
    idleTimeoutMillis: 10_000,
    ssl: /@(localhost|127\.0\.0\.1)/.test(env('SUPABASE_DB_URL')) ? false : {rejectUnauthorized: false},
  }));

export type Db = pg.PoolClient | pg.Pool;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export async function query(text: string, params: unknown[] = [], client: Db = db()): Promise<Row[]> {
  return (await client.query(text, params as never[])).rows;
}

/**
 * Мутация: одна транзакция + общая блокировка. Две записи одновременно не пройдут: проверки
 * склада и счётчики номеров видят результат друг друга, как в Convex.
 */
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    await client.query('begin');
    await client.query('select pg_advisory_xact_lock(727001)');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// ── Соответствие таблиц и полей приложения ──

export type Spec = {table: string; cols: string[]; json?: string[]};

export const SPECS = {
  catalog: {
    table: 'catalog',
    cols: ['id', 'kind', 'category', 'name', 'description', 'image_path', 'formats', 'hidden', 'unit', 'price', 'stock', 'weight', 'tech_card', 'cost_price'],
    json: ['tech_card'],
  },
  kits: {table: 'kits', cols: ['id', 'name', 'description', 'image_path', 'items'], json: ['items']},
  clients: {table: 'clients', cols: ['id', 'name', 'company', 'phone', 'email']},
  events: {
    table: 'events',
    cols: ['id', 'title', 'client_id', 'format', 'date', 'end_date', 'start_time', 'end_time', 'venue', 'guests', 'status', 'lines', 'discount', 'service_fee', 'prepaid', 'notes', 'responsible', 'return_act', 'created_by', 'kits', 'order_id', 'created_at'],
    json: ['lines', 'return_act', 'kits'],
  },
  orders: {
    table: 'orders',
    cols: ['id', 'contact_name', 'phone', 'source', 'format', 'date', 'guests', 'budget', 'comment', 'status', 'event_id', 'created_at'],
  },
  tasks: {table: 'tasks', cols: ['id', 'title', 'done', 'due_date', 'assignee', 'event_id', 'created_by', 'created_at']},
  notes: {table: 'notes', cols: ['id', 'title', 'body', 'pinned', 'event_id', 'created_by', 'created_at', 'updated_at']},
  financeCategories: {table: 'finance_categories', cols: ['id', 'kind', 'name', 'system', 'archived']},
  finance: {
    table: 'finance',
    cols: ['id', 'number', 'kind', 'date', 'amount', 'category_id', 'event_id', 'counterparty', 'method', 'comment', 'source', 'stock_doc_id', 'status', 'created_by', 'created_at'],
  },
  portfolio: {
    table: 'portfolio',
    cols: ['id', 'category', 'title', 'image_path', 'hidden', 'created_at'],
  },
  staff: {
    table: 'staff',
    cols: ['id', 'name', 'phone', 'telegram', 'position_id', 'note', 'active', 'created_at'],
  },
  eventStaff: {
    table: 'event_staff',
    cols: ['id', 'event_id', 'staff_id', 'position_id', 'status', 'updated_at'],
  },
  stockDocs: {
    table: 'stock_docs',
    cols: ['id', 'number', 'kind', 'date', 'lines', 'counterparty', 'reason', 'comment', 'event_id', 'finance_id', 'status', 'created_by', 'created_at'],
    json: ['lines'],
  },
} satisfies Record<string, Spec>;

const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** Эти поля в приложении бывают `null` и это значимо; остальные `null` — «не задано», их опускаем, как Convex. */
const KEEP_NULL = new Set(['stock', 'orderId', 'budget', 'eventId', 'stockDocId', 'financeId']);

/** Строка БД → объект приложения (camelCase, без служебных полей, без пустых необязательных). */
export function toApp<T = Row>(row: Row): T {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === 'seq') continue;
    const name = camel(key);
    if (value === null && !KEEP_NULL.has(name)) continue;
    out[name] = value;
  }
  return out as T;
}

/** Каталог и наборы: путь в Storage → публичный адрес фото; `hidden` только когда true. */
export function withImage(row: Row): Row {
  const {imagePath, hidden, ...rest} = toApp(row) as Row;
  return {
    ...rest,
    ...(hidden ? {hidden: true} : {}),
    ...(imagePath ? {image: publicUrl(imagePath)} : {}),
  };
}

/** INSERT … ON CONFLICT (id) DO UPDATE: полная замена строки, как `replace` в Convex. */
export async function upsert(c: Db, spec: Spec, row: Row) {
  const values = spec.cols.map(col => {
    const value = row[camel(col)];
    if (value === undefined || value === null) return null;
    return spec.json?.includes(col) ? JSON.stringify(value) : value;
  });
  const marks = spec.cols.map((col, i) => `$${i + 1}${spec.json?.includes(col) ? '::jsonb' : ''}`);
  const sets = spec.cols.filter(col => col !== 'id').map(col => `${col} = excluded.${col}`);
  await c.query(
    `insert into ${spec.table} (${spec.cols.join(', ')}) values (${marks.join(', ')})
     on conflict (id) do update set ${sets.join(', ')}`,
    values as never[],
  );
}

/** Частичное обновление по id. */
export async function patch(c: Db, spec: Spec, id: string, fields: Row) {
  const entries = Object.entries(fields);
  if (entries.length === 0) return;
  const sets = entries.map(([col], i) => `${col} = $${i + 2}${spec.json?.includes(col) ? '::jsonb' : ''}`);
  const values = entries.map(([col, value]) =>
    spec.json?.includes(col) && value !== null ? JSON.stringify(value) : value,
  );
  await c.query(`update ${spec.table} set ${sets.join(', ')} where id = $1`, [id, ...values] as never[]);
}

export async function byId(c: Db, spec: Spec, id: string): Promise<Row | null> {
  const rows = await query(`select * from ${spec.table} where id = $1`, [id], c);
  return rows[0] ?? null;
}

/** Следующий номер документа: «П-0001». Счётчик в той же транзакции, номера не повторяются. */
export async function nextNumber(c: Db, prefix: string): Promise<string> {
  const rows = await query(
    `insert into counters (name, value) values ($1, 1)
     on conflict (name) do update set value = counters.value + 1 returning value`,
    [prefix],
    c,
  );
  return `${prefix}-${String(rows[0].value).padStart(4, '0')}`;
}

export const todayOnServer = () => new Date().toISOString().slice(0, 10);

export async function ensureDefaultCategories(c: Db) {
  for (const cat of DEFAULT_CATEGORIES) {
    await c.query(
      `insert into finance_categories (id, kind, name, system, archived) values ($1, $2, $3, $4, false)
       on conflict (id) do nothing`,
      [cat.id, cat.kind, cat.name, cat.system] as never[],
    );
  }
}

// ── Storage (фото) ──

export const publicBase = () => `${env('SUPABASE_URL')}/storage/v1/object/public/${BUCKET}/`;
export const publicUrl = (path: string) => publicBase() + path.split('/').map(encodeURIComponent).join('/');

const EXT: Record<string, string> = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif'};
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

async function storage(method: string, path: string, body?: Uint8Array, contentType?: string) {
  const response = await fetch(`${env('SUPABASE_URL')}/storage/v1/object/${BUCKET}/${path}`, {
    method,
    headers: {
      apikey: env('SUPABASE_SECRET_KEY'),
      ...(contentType ? {'Content-Type': contentType, 'x-upsert': 'true', 'cache-control': 'max-age=31536000'} : {}),
    },
    body: body as BodyInit | undefined,
  });
  if (!response.ok && !(method === 'DELETE' && response.status === 404)) {
    throw new Error(`Storage ${method} ${path}: ${response.status}`);
  }
}

/**
 * Что делать с полем `image`, пришедшим от интерфейса:
 *  - data URL → загрузить новый файл (уникальное имя, чтобы CDN не отдавал старую картинку);
 *  - наш публичный адрес → оставить путь как был;
 *  - пусто → убрать фото.
 * Возвращает новый путь и старый, который стоит удалить после успешной записи.
 */
export async function resolveImage(
  folder: string,
  id: string,
  image: unknown,
  currentPath: string | null,
): Promise<{path: string | null; obsolete: string | null}> {
  if (typeof image !== 'string' || image === '') {
    return {path: null, obsolete: currentPath};
  }
  if (image.startsWith('data:')) {
    const match = image.match(/^data:(image\/[a-z+.-]+);base64,(.+)$/i);
    if (!match) throw new UserError('Не удалось прочитать картинку');
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length > MAX_IMAGE_BYTES) throw new UserError('Картинка слишком большая');
    const path = `${folder}${id}-${Date.now().toString(36)}.${EXT[match[1].toLowerCase()] ?? 'bin'}`;
    await storage('POST', path, bytes, match[1]);
    return {path, obsolete: currentPath};
  }
  const base = publicBase();
  if (image.startsWith(base)) {
    const path = decodeURIComponent(image.slice(base.length).split('?')[0]);
    return {path, obsolete: null};
  }
  return {path: currentPath, obsolete: null};
}

export const removeFile = (path: string | null) =>
  path ? storage('DELETE', path).catch(() => {}) : Promise.resolve();

// ── Вход ──

/** HMAC-SHA256 пароля с секретом PASSWORD_PEPPER: по хешу находим владельца, не перебирая пароли. */
export const hashPassword = (password: string) =>
  createHmac('sha256', env('PASSWORD_PEPPER')).update(password).digest('hex');

export const newToken = () => randomBytes(32).toString('hex');

export function checkPassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new UserError(`Пароль должен быть не короче ${MIN_PASSWORD_LENGTH} символов`);
  }
}

export type DbUser = {id: string; name: string; role: Role; active: boolean; permissions: string[] | null; pass_hash: string};

export const toAppUser = (user: Row): AppUser => ({
  id: String(user.id),
  login: String(user.id).slice(0, 8),
  name: user.name,
  role: user.role,
  active: user.active,
  ...(user.permissions ? {permissions: user.permissions} : {}),
});

/** Пользователь по токену сессии; null, если сессии нет, она истекла или доступ отключён. */
export async function userFor(token: string, c: Db = db()): Promise<DbUser | null> {
  if (!token) return null;
  const rows = await query(
    `select u.* from sessions s join users u on u.id = s.user_id
     where s.token = $1 and s.expires_at >= $2 and u.active`,
    [token, Date.now()],
    c,
  );
  return (rows[0] as DbUser) ?? null;
}

export async function requireUser(token: string, c: Db = db()): Promise<DbUser> {
  const user = await userFor(token, c);
  if (!user) throw new UserError('Требуется вход');
  return user;
}

export const can = (user: DbUser, key: PermissionKey) => hasPermission(user, key);

export function requirePermission(user: DbUser, key: PermissionKey) {
  if (!hasPermission(user, key)) throw new UserError('Недостаточно прав для этого действия');
}

export function requireAdmin(user: DbUser | null): DbUser {
  if (!user || user.role !== 'admin') {
    throw new UserError('Только администратор может управлять сотрудниками');
  }
  return user;
}
