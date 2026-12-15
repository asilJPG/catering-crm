import {ConvexError, v} from 'convex/values';
import {internalMutation, mutation} from './_generated/server';
import type {MutationCtx} from './_generated/server';
import {
  DOC_PREFIX,
  ensureDefaultCategories,
  nextNumber,
  requirePrivileged,
  requireUser,
  todayOnServer,
} from './lib';
import {newFinanceV, newStockDocV, moneyKind, paymentMethod} from './validators';

// Касса и склад. Всё только для директора и администратора (решение владельца).
// Документы не удаляются: отмена оставляет запись и выполняет обратное движение.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function checkDate(date: string) {
  if (!DATE_RE.test(date)) throw new ConvexError('Укажите дату');
}

async function categoryById(ctx: MutationCtx, id: string) {
  return ctx.db
    .query('financeCategories')
    .withIndex('by_appId', q => q.eq('id', id))
    .unique();
}

async function catalogItem(ctx: MutationCtx, id: string) {
  return ctx.db
    .query('catalog')
    .withIndex('by_appId', q => q.eq('id', id))
    .unique();
}

// ── Кассовые операции ──

export const createOperation = mutation({
  args: {token: v.string(), row: newFinanceV},
  handler: async (ctx, {token, row}) => {
    const user = await requireUser(ctx, token);
    requirePrivileged(user);
    checkDate(row.date);
    if (!(row.amount > 0)) throw new ConvexError('Сумма должна быть больше нуля');
    const exists = await ctx.db
      .query('finance')
      .withIndex('by_appId', q => q.eq('id', row.id))
      .unique();
    if (exists) throw new ConvexError('Операция уже сохранена');

    await ensureDefaultCategories(ctx);
    const category = await categoryById(ctx, row.categoryId);
    if (!category || category.archived) throw new ConvexError('Выберите статью');
    if (category.kind !== row.kind) throw new ConvexError('Статья не подходит к типу операции');
    if (category.system === 'purchase') {
      throw new ConvexError('Закупки для склада оформляются документом поступления');
    }
    if (row.eventId) {
      const event = await ctx.db
        .query('events')
        .withIndex('by_appId', q => q.eq('id', row.eventId!))
        .unique();
      if (!event) throw new ConvexError('Мероприятие не найдено');
    }

    await ctx.db.insert('finance', {
      ...row,
      amount: Math.round(row.amount),
      counterparty: row.counterparty.trim(),
      comment: row.comment.trim(),
      number: await nextNumber(ctx, DOC_PREFIX[row.kind]),
      source: 'manual',
      stockDocId: null,
      status: 'posted',
      createdBy: String(user._id),
      createdAt: todayOnServer(),
    });
  },
});

/** Правка внесённой руками операции; номер, тип и статус не меняются. */
export const updateOperation = mutation({
  args: {
    token: v.string(),
    id: v.string(),
    patch: v.object({
      date: v.string(),
      amount: v.number(),
      categoryId: v.string(),
      eventId: v.union(v.string(), v.null()),
      counterparty: v.string(),
      method: paymentMethod,
      comment: v.string(),
    }),
  },
  handler: async (ctx, {token, id, patch}) => {
    requirePrivileged(await requireUser(ctx, token));
    const op = await ctx.db
      .query('finance')
      .withIndex('by_appId', q => q.eq('id', id))
      .unique();
    if (!op) throw new ConvexError('Операция не найдена');
    if (op.status !== 'posted') throw new ConvexError('Отменённую операцию изменить нельзя');
    if (op.source !== 'manual') {
      throw new ConvexError('Расход по поступлению меняется через документ поступления');
    }
    checkDate(patch.date);
    if (!(patch.amount > 0)) throw new ConvexError('Сумма должна быть больше нуля');
    const category = await categoryById(ctx, patch.categoryId);
    if (!category || category.archived || category.kind !== op.kind) {
      throw new ConvexError('Выберите статью');
    }
    if (category.system === 'purchase') {
      throw new ConvexError('Закупки для склада оформляются документом поступления');
    }
    await ctx.db.patch(op._id, {
      ...patch,
      amount: Math.round(patch.amount),
      counterparty: patch.counterparty.trim(),
      comment: patch.comment.trim(),
    });
  },
});

export const cancelOperation = mutation({
  args: {token: v.string(), id: v.string()},
  handler: async (ctx, {token, id}) => {
    requirePrivileged(await requireUser(ctx, token));
    const op = await ctx.db
      .query('finance')
      .withIndex('by_appId', q => q.eq('id', id))
      .unique();
    if (!op) throw new ConvexError('Операция не найдена');
    if (op.status === 'cancelled') return;
    if (op.source === 'stock') {
      throw new ConvexError('Этот расход создан поступлением — отмените документ поступления');
    }
    await ctx.db.patch(op._id, {status: 'cancelled'});
  },
});

// ── Статьи ──

export const saveCategory = mutation({
  args: {
    token: v.string(),
    row: v.object({id: v.string(), kind: moneyKind, name: v.string(), archived: v.boolean()}),
  },
  handler: async (ctx, {token, row}) => {
    requirePrivileged(await requireUser(ctx, token));
    const name = row.name.trim();
    if (!name) throw new ConvexError('Укажите название статьи');
    const existing = await categoryById(ctx, row.id);
    if (existing) {
      if (existing.system && row.archived) {
        throw new ConvexError('Системную статью нельзя убрать в архив');
      }
      await ctx.db.patch(existing._id, {name, archived: row.archived});
    } else {
      await ctx.db.insert('financeCategories', {...row, name});
    }
  },
});

// ── Складские документы ──

export const createStockDoc = mutation({
  args: {token: v.string(), row: newStockDocV},
  handler: async (ctx, {token, row}) => {
    const user = await requireUser(ctx, token);
    requirePrivileged(user);
    checkDate(row.date);
    if (row.lines.length === 0) throw new ConvexError('Добавьте хотя бы одну позицию');
    const exists = await ctx.db
      .query('stockDocs')
      .withIndex('by_appId', q => q.eq('id', row.id))
      .unique();
    if (exists) throw new ConvexError('Документ уже сохранён');

    // Сначала проверяем все строки, потом меняем остатки: документ проводится целиком или никак.
    const items = [];
    for (const line of row.lines) {
      if (!Number.isInteger(line.qty) || line.qty <= 0) {
        throw new ConvexError('Количество должно быть целым и больше нуля');
      }
      if (line.unitCost < 0) throw new ConvexError('Цена закупки не может быть отрицательной');
      const item = await catalogItem(ctx, line.itemId);
      if (!item || item.stock === null) {
        throw new ConvexError('Позиция не найдена или не хранится на складе');
      }
      if (row.kind === 'writeoff' && line.qty > item.stock) {
        throw new ConvexError(`Нельзя списать ${line.qty}: на складе «${item.name}» только ${item.stock}`);
      }
      items.push({item, line});
    }
    // Одна позиция в двух строках списания могла бы пройти проверку дважды.
    const ids = row.lines.map(line => line.itemId);
    if (new Set(ids).size !== ids.length) {
      throw new ConvexError('Каждая позиция должна быть в документе один раз');
    }

    for (const {item, line} of items) {
      const delta = row.kind === 'receipt' ? line.qty : -line.qty;
      await ctx.db.patch(item._id, {stock: Math.max((item.stock ?? 0) + delta, 0)});
    }

    const number = await nextNumber(ctx, DOC_PREFIX[row.kind]);
    const today = todayOnServer();
    let financeId: string | null = null;
    const total = row.lines.reduce((sum, line) => sum + line.qty * line.unitCost, 0);
    if (row.kind === 'receipt' && total > 0) {
      await ensureDefaultCategories(ctx);
      financeId = `fin-${row.id}`;
      await ctx.db.insert('finance', {
        id: financeId,
        number: await nextNumber(ctx, DOC_PREFIX.expense),
        kind: 'expense',
        date: row.date,
        amount: Math.round(total),
        categoryId: 'cat-purchase',
        eventId: null,
        counterparty: row.counterparty.trim(),
        method: row.method,
        comment: `Поступление ${number}`,
        source: 'stock',
        stockDocId: row.id,
        status: 'posted',
        createdBy: String(user._id),
        createdAt: today,
      });
    }

    await ctx.db.insert('stockDocs', {
      id: row.id,
      number,
      kind: row.kind,
      date: row.date,
      lines: row.lines,
      counterparty: row.counterparty.trim(),
      reason: row.reason.trim(),
      comment: row.comment.trim(),
      eventId: null,
      financeId,
      status: 'posted',
      createdBy: String(user._id),
      createdAt: today,
    });
  },
});

/** Отмена документа: обратное движение по складу и отмена связанного расхода. */
export const cancelStockDoc = mutation({
  args: {token: v.string(), id: v.string()},
  handler: async (ctx, {token, id}) => {
    requirePrivileged(await requireUser(ctx, token));
    const doc = await ctx.db
      .query('stockDocs')
      .withIndex('by_appId', q => q.eq('id', id))
      .unique();
    if (!doc) throw new ConvexError('Документ не найден');
    if (doc.status === 'cancelled') return;

    const items = [];
    for (const line of doc.lines) {
      const item = await catalogItem(ctx, line.itemId);
      if (!item || item.stock === null) continue;
      // Отмена поступления уменьшает остаток: нельзя уйти в минус, если товар уже списан.
      if (doc.kind === 'receipt' && item.stock < line.qty) {
        throw new ConvexError(
          `Нельзя отменить: на складе «${item.name}» осталось ${item.stock}, а поступило ${line.qty}`,
        );
      }
      items.push({item, line});
    }
    for (const {item, line} of items) {
      const delta = doc.kind === 'receipt' ? -line.qty : line.qty;
      await ctx.db.patch(item._id, {stock: Math.max((item.stock ?? 0) + delta, 0)});
    }
    if (doc.financeId) {
      const op = await ctx.db
        .query('finance')
        .withIndex('by_appId', q => q.eq('id', doc.financeId!))
        .unique();
      if (op) await ctx.db.patch(op._id, {status: 'cancelled'});
    }
    await ctx.db.patch(doc._id, {status: 'cancelled'});
  },
});

// ── Обслуживание (запускается из терминала) ──

/**
 * npx convex run accounting:setup — создаёт статьи по умолчанию и переносит старые
 * «предоплаты» мероприятий в приходы. Повторный запуск ничего не дублирует.
 */
export const setup = internalMutation({
  args: {},
  handler: async ctx => {
    await ensureDefaultCategories(ctx);
    let migrated = 0;
    for (const event of await ctx.db.query('events').collect()) {
      if (!(event.prepaid > 0)) continue;
      const id = `prepaid-${event.id}`;
      const exists = await ctx.db
        .query('finance')
        .withIndex('by_appId', q => q.eq('id', id))
        .unique();
      if (!exists) {
        await ctx.db.insert('finance', {
          id,
          number: await nextNumber(ctx, DOC_PREFIX.income),
          kind: 'income',
          date: event.createdAt,
          amount: Math.round(event.prepaid),
          categoryId: 'cat-event-payment',
          eventId: event.id,
          counterparty: '',
          method: 'cash',
          comment: 'Перенесено из поля «Предоплата»',
          source: 'manual',
          stockDocId: null,
          status: 'posted',
          createdBy: event.createdBy,
          createdAt: todayOnServer(),
        });
        migrated += 1;
      }
      await ctx.db.patch(event._id, {prepaid: 0});
    }
    return {migratedPrepaid: migrated};
  },
});
