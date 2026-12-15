import {v} from 'convex/values';

// Валидаторы совпадают с типами в src/lib/types.ts. Поле `id` — строковый идентификатор приложения,
// отдельный от служебного `_id` Convex: интерфейс работает с `id`.

export const itemKind = v.union(
  v.literal('dish'),
  v.literal('furniture'),
  v.literal('equipment'),
  v.literal('service'),
);

export const eventFormat = v.union(
  v.literal('banquet'),
  v.literal('buffet'),
  v.literal('coffee_break'),
  v.literal('wedding'),
  v.literal('corporate'),
  v.literal('bbq'),
);

export const eventStatus = v.union(
  v.literal('draft'),
  v.literal('confirmed'),
  v.literal('in_progress'),
  v.literal('done'),
  v.literal('cancelled'),
);

export const orderStatus = v.union(
  v.literal('new'),
  v.literal('in_work'),
  v.literal('converted'),
  v.literal('rejected'),
);

export const menuType = v.union(v.literal('banquet'), v.literal('furshet'));

export const role = v.union(v.literal('admin'), v.literal('director'), v.literal('manager'));
/** Роли, которые администратор может выдавать (в том числе роль администратора). */
export const assignableRole = role;

const qtyLine = v.object({itemId: v.string(), qty: v.number()});

export const catalogFields = {
  id: v.string(),
  kind: itemKind,
  category: v.string(),
  name: v.string(),
  description: v.optional(v.string()),
  image: v.optional(v.string()),
  unit: v.string(),
  price: v.number(),
  /** Число для мебели и посуды, null для блюд и услуг. */
  stock: v.union(v.number(), v.null()),
  /** Только для блюд: банкет, фуршет; пусто — в обоих меню. */
  menus: v.optional(v.array(menuType)),
};

export const kitFields = {
  id: v.string(),
  name: v.string(),
  description: v.optional(v.string()),
  image: v.optional(v.string()),
  items: v.array(qtyLine),
};

export const clientFields = {
  id: v.string(),
  name: v.string(),
  company: v.string(),
  phone: v.string(),
  email: v.string(),
};

export const returnActV = v.object({
  date: v.string(),
  responsible: v.string(),
  comment: v.string(),
  lines: v.array(
    v.object({
      itemId: v.string(),
      issued: v.number(),
      returned: v.number(),
      note: v.string(),
    }),
  ),
});

export const eventFields = {
  id: v.string(),
  title: v.string(),
  clientId: v.string(),
  format: eventFormat,
  date: v.string(),
  endDate: v.optional(v.string()),
  startTime: v.string(),
  endTime: v.string(),
  venue: v.string(),
  guests: v.number(),
  menuType: v.optional(menuType),
  status: eventStatus,
  lines: v.array(qtyLine),
  discount: v.number(),
  prepaid: v.number(),
  notes: v.string(),
  responsible: v.optional(v.string()),
  returnAct: v.optional(returnActV),
  /** Идентификатор пользователя (`users._id` строкой): менеджер видит только свои. */
  createdBy: v.optional(v.string()),
  kits: v.optional(v.array(v.object({kitId: v.string(), qty: v.number()}))),
  orderId: v.union(v.string(), v.null()),
  createdAt: v.string(),
};

export const orderFields = {
  id: v.string(),
  contactName: v.string(),
  phone: v.string(),
  source: v.string(),
  format: eventFormat,
  date: v.string(),
  guests: v.number(),
  budget: v.union(v.number(), v.null()),
  comment: v.string(),
  status: orderStatus,
  eventId: v.union(v.string(), v.null()),
  createdAt: v.string(),
};

// ── Учёт: касса и склад ──

export const moneyKind = v.union(v.literal('income'), v.literal('expense'));
export const paymentMethod = v.union(v.literal('cash'), v.literal('card'), v.literal('transfer'));
export const docStatus = v.union(v.literal('posted'), v.literal('cancelled'));
export const stockDocKind = v.union(v.literal('receipt'), v.literal('writeoff'));

export const financeCategoryFields = {
  id: v.string(),
  kind: moneyKind,
  name: v.string(),
  system: v.optional(v.union(v.literal('purchase'), v.literal('event-payment'))),
  archived: v.boolean(),
};

export const financeFields = {
  id: v.string(),
  number: v.string(),
  kind: moneyKind,
  date: v.string(),
  amount: v.number(),
  categoryId: v.string(),
  eventId: v.union(v.string(), v.null()),
  counterparty: v.string(),
  method: paymentMethod,
  comment: v.string(),
  source: v.union(v.literal('manual'), v.literal('stock')),
  stockDocId: v.union(v.string(), v.null()),
  status: docStatus,
  createdBy: v.optional(v.string()),
  createdAt: v.string(),
};

export const stockLineV = v.object({itemId: v.string(), qty: v.number(), unitCost: v.number()});

export const stockDocFields = {
  id: v.string(),
  number: v.string(),
  kind: stockDocKind,
  date: v.string(),
  lines: v.array(stockLineV),
  counterparty: v.string(),
  reason: v.string(),
  comment: v.string(),
  eventId: v.union(v.string(), v.null()),
  financeId: v.union(v.string(), v.null()),
  status: docStatus,
  createdBy: v.optional(v.string()),
  createdAt: v.string(),
};

/** Ввод пользователя при создании операции: номер, статус и автора ставит сервер. */
export const newFinanceV = v.object({
  id: v.string(),
  kind: moneyKind,
  date: v.string(),
  amount: v.number(),
  categoryId: v.string(),
  eventId: v.union(v.string(), v.null()),
  counterparty: v.string(),
  method: paymentMethod,
  comment: v.string(),
});

export const newStockDocV = v.object({
  id: v.string(),
  kind: stockDocKind,
  date: v.string(),
  lines: v.array(stockLineV),
  counterparty: v.string(),
  reason: v.string(),
  comment: v.string(),
  method: paymentMethod,
});

// ── Настройки: персонал по числу гостей и порядок подачи меню (одна строка, id = 'main') ──

export const staffRuleV = v.object({
  id: v.string(),
  name: v.string(),
  perGuests: v.number(),
  min: v.number(),
  itemId: v.optional(v.string()),
});

export const settingsFields = {
  id: v.string(),
  staff: v.array(staffRuleV),
  dishCategoryOrder: v.array(v.string()),
};
