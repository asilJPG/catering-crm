import {ConvexError, v} from 'convex/values';
import {internalMutation, internalQuery, mutation, query} from './_generated/server';
import type {MutationCtx} from './_generated/server';
import {
  can,
  DOC_PREFIX,
  nextNumber,
  requirePermission,
  requireUser,
  strip,
  todayOnServer,
  toAppUser,
} from './lib';
import {catalogPermissionFor} from '../src/lib/permissions';
import {
  catalogFields,
  clientFields,
  eventFields,
  itemKind,
  kitFields,
  noteFields,
  orderFields,
  returnActV,
  taskFields,
} from './validators';
import {dishFormats, isReserving, reservationsFromEvents, shortagesFor} from '../src/lib/format';
import {createSeed} from '../src/lib/seed';
import type {CatalogItem, CateringEvent, MenuFormat} from '../src/lib/types';

// Все правила доступа и проверки склада выполняются здесь, на сервере: интерфейс только отражает их.

/**
 * Всё, что нужно интерфейсу, одним запросом (он живой: при любом изменении данных приходит заново).
 * Менеджер получает только свои мероприятия, но занятость склада считается по всем.
 */
export const snapshot = query({
  args: {token: v.string()},
  handler: async (ctx, {token}) => {
    const user = await requireUser(ctx, token);
    // Что человеку вообще видно: по выданным правам, а не по роли целиком.
    const seeMoney =
      can(user, 'financeIncome') ||
      can(user, 'financeExpense') ||
      can(user, 'financeReport') ||
      can(user, 'financeCategories');
    const seeStock =
      can(user, 'stock') ||
      can(user, 'stockPurchase') ||
      can(user, 'stockReceipt') ||
      can(user, 'stockWriteoff') ||
      can(user, 'stockJournal');
    const seeProducts = can(user, 'catalogProducts') || seeStock;
    const seeCost = can(user, 'costPrice');
    const [
      catalog,
      kits,
      clients,
      orders,
      allEvents,
      users,
      finance,
      financeCategories,
      stockDocs,
      catalogTerms,
      tasks,
      notes,
    ] = await Promise.all([
      ctx.db.query('catalog').order('desc').collect(),
      ctx.db.query('kits').order('desc').collect(),
      ctx.db.query('clients').order('desc').collect(),
      ctx.db.query('orders').order('desc').collect(),
      ctx.db.query('events').order('desc').collect(),
      ctx.db.query('users').collect(),
      // Касса и склад — только тем, кому выдан доступ к деньгам или складу.
      seeMoney ? ctx.db.query('finance').order('desc').collect() : [],
      seeMoney ? ctx.db.query('financeCategories').collect() : [],
      seeStock ? ctx.db.query('stockDocs').order('desc').collect() : [],
      ctx.db.query('catalogTerms').collect(),
      ctx.db.query('tasks').order('desc').collect(),
      ctx.db.query('notes').order('desc').collect(),
    ]);
    const visible = can(user, 'eventsAll')
      ? allEvents
      : allEvents.filter(event => event.createdBy === String(user._id));
    // Продукты, тех. карты и себестоимость — коммерческая тайна: по отдельным правам.
    const withProducts = seeProducts ? catalog : catalog.filter(item => item.kind !== 'product');
    const catalogVisible = seeCost
      ? withProducts
      : withProducts.map(({techCard: _techCard, costPrice: _costPrice, ...item}) => item);
    return {
      db: {
        catalog: catalogVisible.map(strip),
        kits: kits.map(strip),
        clients: clients.map(strip),
        orders: orders.map(strip),
        events: visible.map(strip),
        finance: finance.map(strip),
        financeCategories: financeCategories.map(strip),
        stockDocs: stockDocs.map(strip),
        catalogTerms: catalogTerms.map(strip),
        tasks: tasks.map(strip),
        notes: notes.map(strip),
      },
      reservations: reservationsFromEvents(allEvents.map(strip) as unknown as CateringEvent[]),
      people: users.map(toAppUser),
    };
  },
});

// ── Справочник каталога: категории и единицы измерения ──
// Список в выпадающем поле = записи этой таблицы + значения, которые уже есть у позиций
// (так старые данные работают без переноса). Переименование меняет значение у всех позиций.

const termKey = {
  type: v.union(v.literal('category'), v.literal('unit')),
  kind: v.optional(itemKind),
};

async function findTerm(
  ctx: MutationCtx,
  type: 'category' | 'unit',
  kind: string | undefined,
  name: string,
) {
  const terms = await ctx.db
    .query('catalogTerms')
    .withIndex('by_type', q => q.eq('type', type))
    .collect();
  return terms.find(term => term.name === name && (type === 'unit' || term.kind === kind)) ?? null;
}

async function itemsUsing(
  ctx: MutationCtx,
  type: 'category' | 'unit',
  kind: string | undefined,
  name: string,
) {
  const items = await ctx.db.query('catalog').collect();
  return items.filter(item =>
    type === 'unit' ? item.unit === name : item.kind === kind && item.category === name,
  );
}

function termName(raw: string) {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) throw new ConvexError('Укажите название');
  if (name.length > 60) throw new ConvexError('Слишком длинное название');
  return name;
}

export const addCatalogTerm = mutation({
  args: {token: v.string(), ...termKey, name: v.string()},
  handler: async (ctx, {token, type, kind, name: raw}) => {
    requirePermission(await requireUser(ctx, token), 'catalogTerms');
    if (type === 'category' && !kind) throw new ConvexError('Не указан раздел категории');
    const name = termName(raw);
    const used = await itemsUsing(ctx, type, kind, name);
    if ((await findTerm(ctx, type, kind, name)) || used.length > 0) {
      throw new ConvexError(
        type === 'unit' ? 'Такая единица уже есть' : 'Такая категория уже есть',
      );
    }
    await ctx.db.insert('catalogTerms', {type, ...(type === 'category' ? {kind} : {}), name});
  },
});

export const renameCatalogTerm = mutation({
  args: {token: v.string(), ...termKey, from: v.string(), to: v.string()},
  handler: async (ctx, {token, type, kind, from, to: rawTo}) => {
    requirePermission(await requireUser(ctx, token), 'catalogTerms');
    const to = termName(rawTo);
    if (to === from) return;
    const clash =
      (await findTerm(ctx, type, kind, to)) || (await itemsUsing(ctx, type, kind, to)).length > 0;
    if (clash) throw new ConvexError('Такое название уже есть');
    for (const item of await itemsUsing(ctx, type, kind, from)) {
      await ctx.db.patch(item._id, type === 'unit' ? {unit: to} : {category: to});
    }
    const term = await findTerm(ctx, type, kind, from);
    if (term) await ctx.db.patch(term._id, {name: to});
    else
      await ctx.db.insert('catalogTerms', {type, ...(type === 'category' ? {kind} : {}), name: to});
  },
});

export const removeCatalogTerm = mutation({
  args: {token: v.string(), ...termKey, name: v.string()},
  handler: async (ctx, {token, type, kind, name}) => {
    requirePermission(await requireUser(ctx, token), 'catalogTerms');
    const used = await itemsUsing(ctx, type, kind, name);
    if (used.length > 0) {
      throw new ConvexError(
        `Используется в позициях: ${used.length}. Сначала переименуйте или перенесите их`,
      );
    }
    const term = await findTerm(ctx, type, kind, name);
    if (term) await ctx.db.delete(term._id);
  },
});

// ── Каталог и комплекты: правит директор и администратор ──

export const saveCatalogItem = mutation({
  args: {token: v.string(), row: v.object(catalogFields)},
  handler: async (ctx, {token, row}) => {
    requirePermission(await requireUser(ctx, token), catalogPermissionFor(row.kind));
    if (row.kind === 'product' && row.stock === null) {
      throw new ConvexError('Продукт хранится на складе: укажите остаток');
    }
    if (row.techCard) {
      if (row.kind !== 'dish') throw new ConvexError('Тех. карта есть только у блюд');
      const ids = row.techCard.lines.map(line => line.productId);
      if (new Set(ids).size !== ids.length) {
        throw new ConvexError('Продукт в тех. карте указан дважды');
      }
      for (const line of row.techCard.lines) {
        if (!(line.gross > 0) || line.net < 0 || line.net > line.gross) {
          throw new ConvexError('Брутто должно быть больше нуля, нетто не больше брутто');
        }
        const product = await ctx.db
          .query('catalog')
          .withIndex('by_appId', q => q.eq('id', line.productId))
          .unique();
        if (!product || product.kind !== 'product') {
          throw new ConvexError('В тех. карте указан несуществующий продукт');
        }
      }
    }
    const existing = await ctx.db
      .query('catalog')
      .withIndex('by_appId', q => q.eq('id', row.id))
      .unique();
    if (existing) await ctx.db.replace(existing._id, row);
    else await ctx.db.insert('catalog', row);
  },
});

export const saveKit = mutation({
  args: {token: v.string(), row: v.object(kitFields)},
  handler: async (ctx, {token, row}) => {
    requirePermission(await requireUser(ctx, token), 'catalogKits');
    const existing = await ctx.db
      .query('kits')
      .withIndex('by_appId', q => q.eq('id', row.id))
      .unique();
    if (existing) await ctx.db.replace(existing._id, row);
    else await ctx.db.insert('kits', row);
  },
});

// ── Клиенты: добавляют все, меняют директор и администратор ──

export const saveClient = mutation({
  args: {token: v.string(), row: v.object(clientFields)},
  handler: async (ctx, {token, row}) => {
    const user = await requireUser(ctx, token);
    const existing = await ctx.db
      .query('clients')
      .withIndex('by_appId', q => q.eq('id', row.id))
      .unique();
    if (existing) {
      requirePermission(user, 'clientsEdit');
      await ctx.db.replace(existing._id, row);
    } else {
      await ctx.db.insert('clients', row);
    }
  },
});

// ── Заявки: ведут все сотрудники ──

export const saveOrder = mutation({
  args: {token: v.string(), row: v.object(orderFields)},
  handler: async (ctx, {token, row}) => {
    await requireUser(ctx, token);
    const existing = await ctx.db
      .query('orders')
      .withIndex('by_appId', q => q.eq('id', row.id))
      .unique();
    if (existing) await ctx.db.replace(existing._id, row);
    else await ctx.db.insert('orders', row);
  },
});

// ── Задачи и заметки: ведут все сотрудники ──

export const saveTask = mutation({
  args: {token: v.string(), row: v.object(taskFields)},
  handler: async (ctx, {token, row}) => {
    const user = await requireUser(ctx, token);
    const existing = await ctx.db
      .query('tasks')
      .withIndex('by_appId', q => q.eq('id', row.id))
      .unique();
    // Автора проставляет сервер при создании и не даёт переписать при правке.
    const next = {...row, createdBy: existing ? existing.createdBy : String(user._id)};
    if (existing) await ctx.db.replace(existing._id, next);
    else await ctx.db.insert('tasks', next);
  },
});

export const saveNote = mutation({
  args: {token: v.string(), row: v.object(noteFields)},
  handler: async (ctx, {token, row}) => {
    const user = await requireUser(ctx, token);
    const existing = await ctx.db
      .query('notes')
      .withIndex('by_appId', q => q.eq('id', row.id))
      .unique();
    const next = {...row, createdBy: existing ? existing.createdBy : String(user._id)};
    if (existing) await ctx.db.replace(existing._id, next);
    else await ctx.db.insert('notes', next);
  },
});

// ── Мероприятия ──

export const saveEvent = mutation({
  args: {token: v.string(), row: v.object(eventFields)},
  handler: async (ctx, {token, row}) => {
    const user = await requireUser(ctx, token);
    const me = String(user._id);
    const existing = await ctx.db
      .query('events')
      .withIndex('by_appId', q => q.eq('id', row.id))
      .unique();

    if (existing && !can(user, 'eventsAll') && existing.createdBy !== me) {
      throw new ConvexError('Это мероприятие создал другой сотрудник');
    }

    // Автора и акт возврата клиент менять не может: акт оформляется отдельной функцией.
    const {returnAct: _ignoredAct, createdBy: _ignoredAuthor, ...rest} = row;
    void _ignoredAct;
    void _ignoredAuthor;
    const next = {
      ...rest,
      createdBy: existing ? existing.createdBy : me,
      ...(existing?.returnAct ? {returnAct: existing.returnAct} : {}),
    };

    // Склад проверяем в той же транзакции, что и запись: два менеджера не займут одни и те же позиции.
    if (isReserving(next.status)) {
      const [catalog, allEvents] = await Promise.all([
        ctx.db.query('catalog').collect(),
        ctx.db.query('events').collect(),
      ]);
      const reservations = reservationsFromEvents(
        allEvents.filter(event => event.id !== next.id).map(strip) as unknown as CateringEvent[],
      );
      const missing = shortagesFor(
        next as unknown as CateringEvent,
        reservations,
        catalog.map(strip) as unknown as CatalogItem[],
      );
      if (missing.length > 0) {
        throw new ConvexError(`Не хватает на складе: ${missing.join('; ')}`);
      }
    }

    if (existing) await ctx.db.replace(existing._id, next);
    else await ctx.db.insert('events', next);
  },
});

/**
 * Акт возврата: в одной транзакции закрывает мероприятие и списывает недостающее со склада.
 * Менеджер не правит каталог напрямую, поэтому остаток меняется здесь — и только для его мероприятия.
 */
export const applyReturnAct = mutation({
  args: {token: v.string(), eventId: v.string(), act: returnActV},
  handler: async (ctx, {token, eventId, act}) => {
    const user = await requireUser(ctx, token);
    const event = await ctx.db
      .query('events')
      .withIndex('by_appId', q => q.eq('id', eventId))
      .unique();
    if (!event) throw new ConvexError('Мероприятие не найдено');
    if (!can(user, 'eventsAll') && event.createdBy !== String(user._id)) {
      throw new ConvexError('Это мероприятие создал другой сотрудник');
    }
    if (event.returnAct) throw new ConvexError('Акт возврата по этому мероприятию уже оформлен');

    for (const line of act.lines) {
      if (line.issued < 0 || line.returned < 0 || line.returned > line.issued) {
        throw new ConvexError('В акте возвращено больше, чем выдано');
      }
    }
    const writeoffLines: {itemId: string; qty: number; unitCost: number}[] = [];
    for (const line of act.lines) {
      const lost = line.issued - line.returned;
      if (lost <= 0) continue;
      const item = await ctx.db
        .query('catalog')
        .withIndex('by_appId', q => q.eq('id', line.itemId))
        .unique();
      if (item && item.stock !== null) {
        const qty = Math.min(lost, item.stock);
        await ctx.db.patch(item._id, {stock: item.stock - qty});
        if (qty > 0) writeoffLines.push({itemId: line.itemId, qty, unitCost: 0});
      }
    }
    // Недостачу по акту фиксируем документом списания: она видна в движении товара.
    if (writeoffLines.length > 0) {
      await ctx.db.insert('stockDocs', {
        id: `act-${event.id}`,
        number: await nextNumber(ctx, DOC_PREFIX.writeoff),
        kind: 'writeoff',
        date: act.date,
        lines: writeoffLines,
        counterparty: '',
        reason: `Не вернулось с мероприятия «${event.title}»`,
        comment: act.lines
          .filter(line => line.note)
          .map(line => line.note)
          .join('; '),
        eventId: event.id,
        financeId: null,
        status: 'posted',
        createdBy: String(user._id),
        createdAt: todayOnServer(),
      });
    }
    await ctx.db.patch(event._id, {status: 'done', returnAct: act});
  },
});

// ── Удаление ──

export const remove = mutation({
  args: {
    token: v.string(),
    collection: v.union(
      v.literal('catalog'),
      v.literal('kits'),
      v.literal('clients'),
      v.literal('orders'),
      v.literal('events'),
      v.literal('tasks'),
      v.literal('notes'),
    ),
    id: v.string(),
  },
  handler: async (ctx, {token, collection, id}) => {
    const user = await requireUser(ctx, token);
    // Задачи и заметки: удаляет любой сотрудник.
    if (collection === 'tasks' || collection === 'notes') {
      const doc = await ctx.db
        .query(collection)
        .withIndex('by_appId', q => q.eq('id', id))
        .unique();
      if (doc) await ctx.db.delete(doc._id);
      return;
    }
    if (collection === 'events') {
      const event = await ctx.db
        .query('events')
        .withIndex('by_appId', q => q.eq('id', id))
        .unique();
      if (!event) return;
      if (!can(user, 'eventsAll') && event.createdBy !== String(user._id)) {
        throw new ConvexError('Это мероприятие создал другой сотрудник');
      }
      // Деньги не должны терять мероприятие: сначала отмените оплаты и расходы по нему.
      const linked = await ctx.db
        .query('finance')
        .withIndex('by_event', q => q.eq('eventId', event.id))
        .collect();
      if (linked.some(op => op.status === 'posted')) {
        throw new ConvexError('По мероприятию есть оплаты или расходы — сначала отмените их');
      }
      await ctx.db.delete(event._id);
      return;
    }
    if (collection === 'catalog') {
      const item = await ctx.db
        .query('catalog')
        .withIndex('by_appId', q => q.eq('id', id))
        .unique();
      if (!item) return;
      // Право зависит от вида позиции: продукты отделены от меню.
      requirePermission(user, catalogPermissionFor(item.kind));
      // Продукт нельзя удалить, пока он есть в тех. картах: иначе у блюда пропадёт часть состава.
      const dishes = await ctx.db.query('catalog').collect();
      const users = dishes.filter(d => d.techCard?.lines.some(line => line.productId === id));
      if (users.length > 0) {
        throw new ConvexError(
          `Продукт есть в тех. картах: ${users
            .slice(0, 3)
            .map(d => `«${d.name}»`)
            .join(', ')}${users.length > 3 ? ' и др.' : ''}. Сначала уберите его оттуда`,
        );
      }
      await ctx.db.delete(item._id);
      return;
    }
    requirePermission(
      user,
      collection === 'kits' ? 'catalogKits' : collection === 'clients' ? 'clientsEdit' : 'orders',
    );
    const doc = await ctx.db
      .query(collection)
      .withIndex('by_appId', q => q.eq('id', id))
      .unique();
    if (doc) await ctx.db.delete(doc._id);
  },
});

/**
 * Что публикуется на лендинге (адреса `/landing/menu*` в convex/http.ts):
 *  - ничего из того, что скрыто выключателем «Показывать на сайте» (`hidden`);
 *  - блюда с хотя бы одним форматом (`dishFormats`; явный пустой список скрывает блюдо);
 *  - мебель, посуда и оборудование, персонал и услуги — как справочник цен.
 * Порядок — как в каталоге. Фото отдаётся отдельным адресом (`imageId`): они хранятся как data URL
 * и сильно раздули бы список.
 */
const isPublished = (item: {kind: string; formats?: string[]; hidden?: boolean}) =>
  !item.hidden &&
  item.kind !== 'product' &&
  (item.kind !== 'dish' || dishFormats(item as {formats?: MenuFormat[]}).length > 0);

export const publicMenu = internalQuery({
  args: {},
  handler: async ctx => {
    const items = await ctx.db.query('catalog').order('asc').collect();
    return items.filter(isPublished).map(item => ({
      id: item.id,
      kind: item.kind,
      category: item.category,
      name: item.name,
      description: item.description ?? '',
      unit: item.unit,
      price: item.price,
      weight: item.kind === 'dish' ? (item.weight ?? null) : null,
      formats: item.kind === 'dish' ? dishFormats(item) : null,
      imageId: item.image ? item.id : null,
    }));
  },
});

/** Фото позиции по её id (data URL) для адреса `/landing/menu/image/<id>`; только опубликованные позиции. */
export const publicMenuImage = internalQuery({
  args: {id: v.string()},
  handler: async (ctx, {id}) => {
    const item = await ctx.db
      .query('catalog')
      .withIndex('by_appId', q => q.eq('id', id))
      .unique();
    return item && item.image && isPublished(item) ? item.image : null;
  },
});

/**
 * Разовая загрузка фото в позицию каталога из командной строки (фото слишком большие для одного
 * вызова из интерфейса пачкой): npx convex run [--prod] data:setItemImage '{"id":"...","image":"data:image/jpeg;base64,..."}'.
 * Уже существующее фото не трогает, пока не передан "overwrite": true.
 */
export const setItemImage = internalMutation({
  args: {id: v.string(), image: v.string(), overwrite: v.optional(v.boolean())},
  handler: async (ctx, {id, image, overwrite}) => {
    if (!image.startsWith('data:image/')) throw new ConvexError('Ожидается data URL картинки');
    const item = await ctx.db
      .query('catalog')
      .withIndex('by_appId', q => q.eq('id', id))
      .unique();
    if (!item) return 'нет позиции';
    if (item.image && !overwrite) return 'фото уже есть';
    await ctx.db.patch(item._id, {image});
    return 'ок';
  },
});

/**
 * Переименование позиции каталога из командной строки — для опечаток в данных, которые проще
 * поправить разом, чем искать позицию в интерфейсе:
 * npx convex run [--prod] data:renameCatalogItem '{"id":"...","name":"Новое название"}'.
 */
export const renameCatalogItem = internalMutation({
  args: {id: v.string(), name: v.string()},
  handler: async (ctx, {id, name}) => {
    const next = name.trim();
    if (!next) throw new ConvexError('Пустое название');
    const item = await ctx.db
      .query('catalog')
      .withIndex('by_appId', q => q.eq('id', id))
      .unique();
    if (!item) return 'нет позиции';
    if (item.name === next) return 'название уже такое';
    await ctx.db.patch(item._id, {name: next});
    return `было «${item.name}», стало «${next}»`;
  },
});

/**
 * Пакетно задаёт форматы блюд («банкет» / «фуршет» / «кофе-брейк») из CLI:
 * `npx convex run --prod data:setCatalogFormats '{"ids":["…"],"formats":["buffet","coffee_break"]}'`.
 * Пустой список скрывает блюдо с сайта, как и в карточке каталога.
 */
export const setCatalogFormats = internalMutation({
  args: {
    ids: v.array(v.string()),
    formats: v.array(v.union(v.literal('banquet'), v.literal('buffet'), v.literal('coffee_break'))),
  },
  handler: async (ctx, {ids, formats}) => {
    const done: string[] = [];
    for (const id of ids) {
      const item = await ctx.db
        .query('catalog')
        .withIndex('by_appId', q => q.eq('id', id))
        .unique();
      if (!item) {
        done.push(`${id}: нет позиции`);
        continue;
      }
      await ctx.db.patch(item._id, {formats});
      done.push(`${item.name}: ${formats.join(', ') || 'нигде'}`);
    }
    return done;
  },
});

/**
 * Скрыть или вернуть на лендинг сразу несколько позиций из командной строки:
 * npx convex run [--prod] data:setCatalogHidden '{"ids":["..."],"hidden":true}'.
 */
export const setCatalogHidden = internalMutation({
  args: {ids: v.array(v.string()), hidden: v.boolean()},
  handler: async (ctx, {ids, hidden}) => {
    const done: string[] = [];
    for (const id of ids) {
      const item = await ctx.db
        .query('catalog')
        .withIndex('by_appId', q => q.eq('id', id))
        .unique();
      if (!item) {
        done.push(`${id}: нет позиции`);
        continue;
      }
      await ctx.db.patch(item._id, {hidden: hidden ? true : undefined});
      done.push(`${item.name}: ${hidden ? 'скрыта' : 'показана'}`);
    }
    return done;
  },
});

// ── Демо-данные: запускаются вручную, ничего не перезаписывают ──

/**
 * npx convex run data:loadDemoCatalog — каталог, комплекты и клиенты из демо-набора, если таблицы пусты.
 * Для боевой базы: '{"withClients":false}' — вымышленных клиентов не загружаем.
 */
export const loadDemoCatalog = internalMutation({
  args: {withClients: v.optional(v.boolean())},
  handler: async (ctx, {withClients}) => {
    const seed = createSeed();
    const counts = {catalog: 0, kits: 0, clients: 0};
    if ((await ctx.db.query('catalog').first()) === null) {
      for (const item of seed.catalog) {
        await ctx.db.insert('catalog', item);
        counts.catalog += 1;
      }
    }
    if ((await ctx.db.query('kits').first()) === null) {
      for (const kit of seed.kits) {
        await ctx.db.insert('kits', kit);
        counts.kits += 1;
      }
    }
    if (withClients !== false && (await ctx.db.query('clients').first()) === null) {
      for (const client of seed.clients) {
        await ctx.db.insert('clients', client);
        counts.clients += 1;
      }
    }
    return counts;
  },
});

// ── Заявки с лендинга ──

/** Повод из формы лендинга → формат мероприятия в CRM. Неизвестный повод считаем банкетом. */
const LANDING_FORMAT: Record<
  string,
  'wedding' | 'banquet' | 'corporate' | 'buffet' | 'coffee_break'
> = {
  Свадьба: 'wedding',
  'Банкет / юбилей': 'banquet',
  Корпоратив: 'corporate',
  'Фуршет / презентация': 'buffet',
  'Кофе-брейк / конференция': 'coffee_break',
};

/** Вызывается только из HTTP-эндпоинта `/landing/order` (convex/http.ts) после проверки секрета. */
export const createLandingOrder = internalMutation({
  args: {
    occasion: v.string(),
    date: v.string(),
    guests: v.number(),
    name: v.string(),
    phone: v.string(),
    comment: v.string(),
  },
  handler: async (ctx, a) => {
    const id = `ord-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const comment = [`Повод: ${a.occasion}`, a.comment].filter(Boolean).join('\n');
    await ctx.db.insert('orders', {
      id,
      contactName: a.name,
      phone: a.phone,
      source: 'Сайт',
      format: LANDING_FORMAT[a.occasion] ?? 'banquet',
      date: a.date,
      guests: a.guests,
      budget: null,
      comment,
      status: 'new',
      eventId: null,
      createdAt: new Date().toISOString().slice(0, 10),
    });
    return id;
  },
});
