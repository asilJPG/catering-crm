import {defineSchema, defineTable} from 'convex/server';
import {v} from 'convex/values';
import {
  catalogFields,
  catalogTermFields,
  clientFields,
  eventFields,
  kitFields,
  financeCategoryFields,
  financeFields,
  noteFields,
  orderFields,
  role,
  stockDocFields,
  taskFields,
} from './validators';

export default defineSchema({
  // ── Данные CRM ──
  catalog: defineTable(catalogFields).index('by_appId', ['id']),
  catalogTerms: defineTable(catalogTermFields).index('by_type', ['type']),
  kits: defineTable(kitFields).index('by_appId', ['id']),
  clients: defineTable(clientFields).index('by_appId', ['id']),
  events: defineTable(eventFields).index('by_appId', ['id']).index('by_createdBy', ['createdBy']),
  orders: defineTable(orderFields).index('by_appId', ['id']),
  tasks: defineTable(taskFields).index('by_appId', ['id']),
  notes: defineTable(noteFields).index('by_appId', ['id']),

  // ── Учёт ──
  financeCategories: defineTable(financeCategoryFields).index('by_appId', ['id']),
  finance: defineTable(financeFields).index('by_appId', ['id']).index('by_event', ['eventId']),
  stockDocs: defineTable(stockDocFields).index('by_appId', ['id']),
  /** Счётчики номеров документов: П-, Р-, ПТ-, СП-. */
  counters: defineTable({name: v.string(), value: v.number()}).index('by_name', ['name']),

  // ── Сотрудники и вход ──
  // Вход только по паролю: passHash = HMAC-SHA256(PASSWORD_PEPPER, пароль), уникален.
  users: defineTable({
    name: v.string(),
    role,
    active: v.boolean(),
    passHash: v.string(),
    /** Явно выданные права (ключи из src/lib/permissions). Не задано — набор по роли. */
    permissions: v.optional(v.array(v.string())),
  }).index('by_passHash', ['passHash']),

  sessions: defineTable({
    userId: v.id('users'),
    token: v.string(),
    expiresAt: v.number(),
  })
    .index('by_token', ['token'])
    .index('by_user', ['userId']),

  // Неудачные попытки входа — ограничение перебора пароля.
  loginAttempts: defineTable({
    deviceId: v.string(),
    at: v.number(),
  })
    .index('by_device', ['deviceId', 'at'])
    .index('by_at', ['at']),
});
