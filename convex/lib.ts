import {ConvexError} from 'convex/values';
import type {Doc} from './_generated/dataModel';
import type {MutationCtx, QueryCtx} from './_generated/server';
import type {AppUser} from '../src/lib/types';
import {hasPermission, type PermissionKey} from '../src/lib/permissions';

export const SESSION_MS = 30 * 24 * 3600 * 1000;
export const LOGIN_WINDOW_MS = 10 * 60 * 1000;
export const MAX_FAILURES_PER_DEVICE = 8;
export const MAX_FAILURES_TOTAL = 40;
export const MIN_PASSWORD_LENGTH = 6;

export const toAppUser = (user: Doc<'users'>): AppUser => ({
  id: String(user._id),
  login: String(user._id).slice(0, 8),
  name: user.name,
  role: user.role,
  active: user.active,
  ...(user.permissions ? {permissions: user.permissions} : {}),
});

/** Пользователь по токену сессии; null, если сессии нет, она истекла или доступ отключён. */
export async function userFor(
  ctx: QueryCtx | MutationCtx,
  token: string,
): Promise<Doc<'users'> | null> {
  const session = await ctx.db
    .query('sessions')
    .withIndex('by_token', q => q.eq('token', token))
    .unique();
  if (!session || session.expiresAt < Date.now()) return null;
  const user = await ctx.db.get(session.userId);
  return user && user.active ? user : null;
}

export async function requireUser(ctx: QueryCtx | MutationCtx, token: string) {
  const user = await userFor(ctx, token);
  if (!user) throw new ConvexError('Требуется вход');
  return user;
}

export const isPrivileged = (user: Doc<'users'>) =>
  user.role === 'admin' || user.role === 'director';

export function requirePrivileged(user: Doc<'users'>) {
  if (!isPrivileged(user)) throw new ConvexError('Недостаточно прав для этого действия');
}

/** Есть ли у пользователя право: явно выданное, иначе набор его роли. */
export const can = (user: Doc<'users'>, key: PermissionKey) => hasPermission(user, key);

/** Проверка права на сервере; интерфейс прячет то же самое, но решает сервер. */
export function requirePermission(user: Doc<'users'>, key: PermissionKey) {
  if (!hasPermission(user, key)) throw new ConvexError('Недостаточно прав для этого действия');
}

/** Убирает служебные поля Convex: интерфейс работает со своим `id`. */
export function strip<T extends {_id: unknown; _creationTime: number}>(doc: T) {
  const {_id, _creationTime, ...rest} = doc;
  void _id;
  void _creationTime;
  return rest;
}

/** Следующий номер документа: «П-0001». Счётчик живёт в той же транзакции, номера не повторяются. */
export async function nextNumber(ctx: MutationCtx, prefix: string): Promise<string> {
  const counter = await ctx.db
    .query('counters')
    .withIndex('by_name', q => q.eq('name', prefix))
    .unique();
  const value = (counter?.value ?? 0) + 1;
  if (counter) await ctx.db.patch(counter._id, {value});
  else await ctx.db.insert('counters', {name: prefix, value});
  return `${prefix}-${String(value).padStart(4, '0')}`;
}

/** Дата на сервере в формате приложения (UTC; для дат документов её задаёт пользователь). */
export const todayOnServer = () => new Date().toISOString().slice(0, 10);

export const DOC_PREFIX = {
  income: 'П',
  expense: 'Р',
  receipt: 'ПТ',
  writeoff: 'СП',
} as const;

/** Статьи по умолчанию. Системные: закупка (для поступлений) и оплата мероприятия. */
export const DEFAULT_CATEGORIES = [
  {id: 'cat-event-payment', kind: 'income', name: 'Оплата мероприятия', system: 'event-payment'},
  {id: 'cat-other-income', kind: 'income', name: 'Прочий доход'},
  {id: 'cat-purchase', kind: 'expense', name: 'Закупка для склада', system: 'purchase'},
  {id: 'cat-food', kind: 'expense', name: 'Продукты'},
  {id: 'cat-salary', kind: 'expense', name: 'Зарплата и подработчики'},
  {id: 'cat-transport', kind: 'expense', name: 'Транспорт и доставка'},
  {id: 'cat-rent', kind: 'expense', name: 'Аренда'},
  {id: 'cat-marketing', kind: 'expense', name: 'Реклама'},
  {id: 'cat-utilities', kind: 'expense', name: 'Связь и коммунальные'},
  {id: 'cat-other-expense', kind: 'expense', name: 'Прочие расходы'},
] as const;

/** Создаёт недостающие статьи по умолчанию; существующие не трогает. */
export async function ensureDefaultCategories(ctx: MutationCtx) {
  for (const category of DEFAULT_CATEGORIES) {
    const existing = await ctx.db
      .query('financeCategories')
      .withIndex('by_appId', q => q.eq('id', category.id))
      .unique();
    if (!existing) await ctx.db.insert('financeCategories', {...category, archived: false});
  }
}

const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k',
  л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/** «Холодные закуски» → «kholodnye-zakuski»: стабильный адресуемый id раздела для лендинга. */
export function slugify(text: string): string {
  const latin = [...text.toLowerCase()].map(char => TRANSLIT[char] ?? char).join('');
  return latin.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section';
}
