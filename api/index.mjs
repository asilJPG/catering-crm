// server/api.ts
import { timingSafeEqual } from "node:crypto";

// src/lib/format.ts
var numberFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
var FORMAT_LABEL = {
  banquet: "\u0411\u0430\u043D\u043A\u0435\u0442",
  buffet: "\u0424\u0443\u0440\u0448\u0435\u0442",
  coffee_break: "\u041A\u043E\u0444\u0435-\u0431\u0440\u0435\u0439\u043A",
  wedding: "\u0421\u0432\u0430\u0434\u044C\u0431\u0430",
  corporate: "\u041A\u043E\u0440\u043F\u043E\u0440\u0430\u0442\u0438\u0432",
  bbq: "\u0411\u0430\u0440\u0431\u0435\u043A\u044E"
};
var MENU_FORMATS = ["banquet", "buffet", "coffee_break"];
var dishFormats = (item) => item.formats ?? MENU_FORMATS;
var FORMAT_OPTIONS = Object.keys(FORMAT_LABEL).map((value) => ({ value, label: FORMAT_LABEL[value] }));
var EVENT_STATUS = {
  draft: { label: "\u0427\u0435\u0440\u043D\u043E\u0432\u0438\u043A", tone: "neutral" },
  confirmed: { label: "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u043E", tone: "info" },
  in_progress: { label: "\u0412 \u0440\u0430\u0431\u043E\u0442\u0435", tone: "warning" },
  done: { label: "\u041F\u0440\u043E\u0432\u0435\u0434\u0435\u043D\u043E", tone: "success" },
  cancelled: { label: "\u041E\u0442\u043C\u0435\u043D\u0435\u043D\u043E", tone: "error" }
};
var EVENT_STATUS_OPTIONS = Object.keys(EVENT_STATUS).map((value) => ({ value, label: EVENT_STATUS[value].label }));
var RESERVING_STATUSES = ["confirmed", "in_progress"];
var isReserving = (status) => RESERVING_STATUSES.includes(status);
var eventEnd = (event) => event.endDate && event.endDate >= event.date ? event.endDate : event.date;
function daysBetween(start, end) {
  const days = [];
  const cursor = /* @__PURE__ */ new Date(`${start}T00:00:00`);
  const last = /* @__PURE__ */ new Date(`${end}T00:00:00`);
  while (cursor <= last && days.length < 62) {
    days.push(toISODate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}
function reservationsFromEvents(events) {
  return events.filter((event) => isReserving(event.status)).flatMap(
    (event) => event.lines.map((line) => ({
      eventId: event.id,
      itemId: line.itemId,
      qty: line.qty,
      date: event.date,
      endDate: eventEnd(event)
    }))
  );
}
function reservedOnDay(reservations, itemId, day, excludeEventId) {
  let reserved = 0;
  for (const entry of reservations) {
    if (entry.itemId !== itemId || entry.eventId === excludeEventId) continue;
    if (day >= entry.date && day <= entry.endDate) reserved += entry.qty;
  }
  return reserved;
}
function freeStock(item, reservations, start, end, excludeEventId) {
  if (item.stock === null) return null;
  let peak = 0;
  for (const day of daysBetween(start, end || start)) {
    peak = Math.max(peak, reservedOnDay(reservations, item.id, day, excludeEventId));
  }
  return item.stock - peak;
}
function shortagesFor(event, reservations, catalog) {
  const byId2 = new Map(catalog.map((item) => [item.id, item]));
  return event.lines.flatMap((line) => {
    const item = byId2.get(line.itemId);
    if (!item) return [];
    const free = freeStock(item, reservations, event.date, eventEnd(event), event.id);
    return free !== null && line.qty > free ? [`${item.name}: \u043D\u0443\u0436\u043D\u043E ${line.qty}, \u0441\u0432\u043E\u0431\u043E\u0434\u043D\u043E ${Math.max(free, 0)}`] : [];
  });
}
var PAYMENT_METHOD_LABEL = {
  cash: "\u041D\u0430\u043B\u0438\u0447\u043D\u044B\u0435",
  card: "\u041A\u0430\u0440\u0442\u0430",
  transfer: "\u041F\u0435\u0440\u0435\u0447\u0438\u0441\u043B\u0435\u043D\u0438\u0435"
};
var PAYMENT_METHOD_OPTIONS = Object.keys(PAYMENT_METHOD_LABEL).map(
  (value) => ({ value, label: PAYMENT_METHOD_LABEL[value] })
);
function productBase(unit) {
  const normalized = unit.trim().toLowerCase().replace(/\./g, "");
  if (normalized === "\u043A\u0433") return { factor: 1e3, label: "\u0433" };
  if (normalized === "\u043B") return { factor: 1e3, label: "\u043C\u043B" };
  return { factor: 1, label: unit.trim() || "\u0448\u0442." };
}
var round3 = (value) => Math.round(value * 1e3) / 1e3;
function eventProductNeeds(event, catalog) {
  const byId2 = new Map(catalog.map((item) => [item.id, item]));
  const needs = /* @__PURE__ */ new Map();
  const dishesWithoutCard = [];
  for (const line of event.lines) {
    const dish = byId2.get(line.itemId);
    if (!dish || dish.kind !== "dish") continue;
    const card = dish.techCard;
    if (!card || card.lines.length === 0) {
      dishesWithoutCard.push(dish.name);
      continue;
    }
    for (const part of card.lines) {
      const product = byId2.get(part.productId);
      if (!product) continue;
      const qty = line.qty * part.gross / productBase(product.unit).factor;
      needs.set(product.id, round3((needs.get(product.id) ?? 0) + qty));
    }
  }
  return { needs, dishesWithoutCard };
}
var TECHCARD_REASON = "\u0421\u043F\u0438\u0441\u0430\u043D\u0438\u0435 \u043F\u043E \u0442\u0435\u0445. \u043A\u0430\u0440\u0442\u0430\u043C";
var techCardWrittenOff = (eventId, docs) => docs.find(
  (doc) => doc.kind === "writeoff" && doc.status === "posted" && doc.eventId === eventId && doc.reason.startsWith(TECHCARD_REASON)
);

// src/lib/permissions.ts
var PERMISSION_KEYS = [
  // Заказы
  "orders",
  "events",
  "eventsAll",
  "calendar",
  "clients",
  "clientsEdit",
  // Работа
  "tasks",
  "notes",
  // Склад
  "stock",
  "stockPurchase",
  "stockReceipt",
  "stockWriteoff",
  "stockJournal",
  // Деньги
  "financeIncome",
  "financeExpense",
  "financeReport",
  "financeCategories",
  "costPrice",
  // Каталог
  "catalogMenu",
  "catalogProducts",
  "catalogRental",
  "catalogServices",
  "catalogKits",
  "catalogTerms",
  "portfolio",
  // Настройки
  "users"
];
var ALL = [...PERMISSION_KEYS];
var DEFAULT_PERMISSIONS = {
  admin: ALL,
  // Директор видит и ведёт всё, кроме раздачи прав.
  director: ALL.filter((key) => key !== "users"),
  // Менеджер ведёт свои мероприятия и заказы; склад, деньги и каталог ему закрыты.
  manager: ["orders", "events", "calendar", "clients", "tasks", "notes"]
};
function effectivePermissions(user) {
  if (user.role === "admin") return ALL;
  if (!user.permissions) return DEFAULT_PERMISSIONS[user.role];
  const granted = new Set(user.permissions);
  return ALL.filter((key) => granted.has(key));
}
function hasPermission(user, key) {
  return effectivePermissions(user).includes(key);
}
function catalogPermissionFor(kind) {
  switch (kind) {
    case "product":
      return "catalogProducts";
    case "furniture":
    case "equipment":
      return "catalogRental";
    case "service":
      return "catalogServices";
    default:
      return "catalogMenu";
  }
}

// server/core.ts
import { createHmac, randomBytes } from "node:crypto";
import pg from "pg";
pg.types.setTypeParser(20, (value) => Number(value));
var UserError = class extends Error {
};
var SESSION_MS = 30 * 24 * 3600 * 1e3;
var LOGIN_WINDOW_MS = 10 * 60 * 1e3;
var MAX_FAILURES_PER_DEVICE = 8;
var MAX_FAILURES_TOTAL = 40;
var MIN_PASSWORD_LENGTH = 6;
var BUCKET = "catalog";
var DOC_PREFIX = { income: "\u041F", expense: "\u0420", receipt: "\u041F\u0422", writeoff: "\u0421\u041F" };
var DEFAULT_CATEGORIES = [
  { id: "cat-event-payment", kind: "income", name: "\u041E\u043F\u043B\u0430\u0442\u0430 \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u044F", system: "event-payment" },
  { id: "cat-other-income", kind: "income", name: "\u041F\u0440\u043E\u0447\u0438\u0439 \u0434\u043E\u0445\u043E\u0434", system: null },
  { id: "cat-purchase", kind: "expense", name: "\u0417\u0430\u043A\u0443\u043F\u043A\u0430 \u0434\u043B\u044F \u0441\u043A\u043B\u0430\u0434\u0430", system: "purchase" },
  { id: "cat-food", kind: "expense", name: "\u041F\u0440\u043E\u0434\u0443\u043A\u0442\u044B", system: null },
  { id: "cat-salary", kind: "expense", name: "\u0417\u0430\u0440\u043F\u043B\u0430\u0442\u0430 \u0438 \u043F\u043E\u0434\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0438", system: null },
  { id: "cat-transport", kind: "expense", name: "\u0422\u0440\u0430\u043D\u0441\u043F\u043E\u0440\u0442 \u0438 \u0434\u043E\u0441\u0442\u0430\u0432\u043A\u0430", system: null },
  { id: "cat-rent", kind: "expense", name: "\u0410\u0440\u0435\u043D\u0434\u0430", system: null },
  { id: "cat-marketing", kind: "expense", name: "\u0420\u0435\u043A\u043B\u0430\u043C\u0430", system: null },
  { id: "cat-utilities", kind: "expense", name: "\u0421\u0432\u044F\u0437\u044C \u0438 \u043A\u043E\u043C\u043C\u0443\u043D\u0430\u043B\u044C\u043D\u044B\u0435", system: null },
  { id: "cat-other-expense", kind: "expense", name: "\u041F\u0440\u043E\u0447\u0438\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u044B", system: null }
];
function env(name) {
  const value = process.env[name];
  if (!value) throw new Error(`\u041D\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0435 \u043D\u0435 \u0437\u0430\u0434\u0430\u043D\u0430 \u043F\u0435\u0440\u0435\u043C\u0435\u043D\u043D\u0430\u044F ${name}`);
  return value;
}
var pool = null;
var db = () => pool ??= new pg.Pool({
  connectionString: env("SUPABASE_DB_URL"),
  max: 3,
  idleTimeoutMillis: 1e4,
  ssl: /@(localhost|127\.0\.0\.1)/.test(env("SUPABASE_DB_URL")) ? false : { rejectUnauthorized: false }
});
async function query(text, params = [], client = db()) {
  return (await client.query(text, params)).rows;
}
async function tx(fn) {
  const client = await db().connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(727001)");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {
    });
    throw error;
  } finally {
    client.release();
  }
}
var SPECS = {
  catalog: {
    table: "catalog",
    cols: ["id", "kind", "category", "name", "description", "image_path", "formats", "hidden", "unit", "price", "stock", "weight", "tech_card", "cost_price"],
    json: ["tech_card"]
  },
  kits: { table: "kits", cols: ["id", "name", "description", "image_path", "items"], json: ["items"] },
  clients: { table: "clients", cols: ["id", "name", "company", "phone", "email"] },
  events: {
    table: "events",
    cols: ["id", "title", "client_id", "format", "date", "end_date", "start_time", "end_time", "venue", "guests", "status", "lines", "discount", "service_fee", "prepaid", "notes", "responsible", "return_act", "created_by", "kits", "order_id", "created_at"],
    json: ["lines", "return_act", "kits"]
  },
  orders: {
    table: "orders",
    cols: ["id", "contact_name", "phone", "source", "format", "date", "guests", "budget", "comment", "status", "event_id", "created_at"]
  },
  tasks: { table: "tasks", cols: ["id", "title", "done", "due_date", "assignee", "event_id", "created_by", "created_at"] },
  notes: { table: "notes", cols: ["id", "title", "body", "pinned", "event_id", "created_by", "created_at", "updated_at"] },
  financeCategories: { table: "finance_categories", cols: ["id", "kind", "name", "system", "archived"] },
  finance: {
    table: "finance",
    cols: ["id", "number", "kind", "date", "amount", "category_id", "event_id", "counterparty", "method", "comment", "source", "stock_doc_id", "status", "created_by", "created_at"]
  },
  portfolio: {
    table: "portfolio",
    cols: ["id", "category", "title", "image_path", "hidden", "created_at"]
  },
  stockDocs: {
    table: "stock_docs",
    cols: ["id", "number", "kind", "date", "lines", "counterparty", "reason", "comment", "event_id", "finance_id", "status", "created_by", "created_at"],
    json: ["lines"]
  }
};
var camel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
var KEEP_NULL = /* @__PURE__ */ new Set(["stock", "orderId", "budget", "eventId", "stockDocId", "financeId"]);
function toApp(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === "seq") continue;
    const name = camel(key);
    if (value === null && !KEEP_NULL.has(name)) continue;
    out[name] = value;
  }
  return out;
}
function withImage(row) {
  const { imagePath, hidden, ...rest } = toApp(row);
  return {
    ...rest,
    ...hidden ? { hidden: true } : {},
    ...imagePath ? { image: publicUrl(imagePath) } : {}
  };
}
async function upsert(c, spec, row) {
  const values = spec.cols.map((col) => {
    const value = row[camel(col)];
    if (value === void 0 || value === null) return null;
    return spec.json?.includes(col) ? JSON.stringify(value) : value;
  });
  const marks = spec.cols.map((col, i) => `$${i + 1}${spec.json?.includes(col) ? "::jsonb" : ""}`);
  const sets = spec.cols.filter((col) => col !== "id").map((col) => `${col} = excluded.${col}`);
  await c.query(
    `insert into ${spec.table} (${spec.cols.join(", ")}) values (${marks.join(", ")})
     on conflict (id) do update set ${sets.join(", ")}`,
    values
  );
}
async function patch(c, spec, id, fields) {
  const entries = Object.entries(fields);
  if (entries.length === 0) return;
  const sets = entries.map(([col], i) => `${col} = $${i + 2}${spec.json?.includes(col) ? "::jsonb" : ""}`);
  const values = entries.map(
    ([col, value]) => spec.json?.includes(col) && value !== null ? JSON.stringify(value) : value
  );
  await c.query(`update ${spec.table} set ${sets.join(", ")} where id = $1`, [id, ...values]);
}
async function byId(c, spec, id) {
  const rows = await query(`select * from ${spec.table} where id = $1`, [id], c);
  return rows[0] ?? null;
}
async function nextNumber(c, prefix) {
  const rows = await query(
    `insert into counters (name, value) values ($1, 1)
     on conflict (name) do update set value = counters.value + 1 returning value`,
    [prefix],
    c
  );
  return `${prefix}-${String(rows[0].value).padStart(4, "0")}`;
}
var todayOnServer = () => (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
async function ensureDefaultCategories(c) {
  for (const cat of DEFAULT_CATEGORIES) {
    await c.query(
      `insert into finance_categories (id, kind, name, system, archived) values ($1, $2, $3, $4, false)
       on conflict (id) do nothing`,
      [cat.id, cat.kind, cat.name, cat.system]
    );
  }
}
var publicBase = () => `${env("SUPABASE_URL")}/storage/v1/object/public/${BUCKET}/`;
var publicUrl = (path) => publicBase() + path.split("/").map(encodeURIComponent).join("/");
var EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
var MAX_IMAGE_BYTES = 6 * 1024 * 1024;
async function storage(method, path, body, contentType) {
  const response = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${BUCKET}/${path}`, {
    method,
    headers: {
      apikey: env("SUPABASE_SECRET_KEY"),
      ...contentType ? { "Content-Type": contentType, "x-upsert": "true", "cache-control": "max-age=31536000" } : {}
    },
    body
  });
  if (!response.ok && !(method === "DELETE" && response.status === 404)) {
    throw new Error(`Storage ${method} ${path}: ${response.status}`);
  }
}
async function resolveImage(folder, id, image, currentPath) {
  if (typeof image !== "string" || image === "") {
    return { path: null, obsolete: currentPath };
  }
  if (image.startsWith("data:")) {
    const match = image.match(/^data:(image\/[a-z+.-]+);base64,(.+)$/i);
    if (!match) throw new UserError("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C \u043A\u0430\u0440\u0442\u0438\u043D\u043A\u0443");
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length > MAX_IMAGE_BYTES) throw new UserError("\u041A\u0430\u0440\u0442\u0438\u043D\u043A\u0430 \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u0431\u043E\u043B\u044C\u0448\u0430\u044F");
    const path = `${folder}${id}-${Date.now().toString(36)}.${EXT[match[1].toLowerCase()] ?? "bin"}`;
    await storage("POST", path, bytes, match[1]);
    return { path, obsolete: currentPath };
  }
  const base = publicBase();
  if (image.startsWith(base)) {
    const path = decodeURIComponent(image.slice(base.length).split("?")[0]);
    return { path, obsolete: null };
  }
  return { path: currentPath, obsolete: null };
}
var removeFile = (path) => path ? storage("DELETE", path).catch(() => {
}) : Promise.resolve();
var hashPassword = (password) => createHmac("sha256", env("PASSWORD_PEPPER")).update(password).digest("hex");
var newToken = () => randomBytes(32).toString("hex");
function checkPassword(password) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new UserError(`\u041F\u0430\u0440\u043E\u043B\u044C \u0434\u043E\u043B\u0436\u0435\u043D \u0431\u044B\u0442\u044C \u043D\u0435 \u043A\u043E\u0440\u043E\u0447\u0435 ${MIN_PASSWORD_LENGTH} \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432`);
  }
}
var toAppUser = (user) => ({
  id: String(user.id),
  login: String(user.id).slice(0, 8),
  name: user.name,
  role: user.role,
  active: user.active,
  ...user.permissions ? { permissions: user.permissions } : {}
});
async function userFor(token, c = db()) {
  if (!token) return null;
  const rows = await query(
    `select u.* from sessions s join users u on u.id = s.user_id
     where s.token = $1 and s.expires_at >= $2 and u.active`,
    [token, Date.now()],
    c
  );
  return rows[0] ?? null;
}
async function requireUser(token, c = db()) {
  const user = await userFor(token, c);
  if (!user) throw new UserError("\u0422\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F \u0432\u0445\u043E\u0434");
  return user;
}
var can = (user, key) => hasPermission(user, key);
function requirePermission(user, key) {
  if (!hasPermission(user, key)) throw new UserError("\u041D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u043F\u0440\u0430\u0432 \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F");
}
function requireAdmin(user) {
  if (!user || user.role !== "admin") {
    throw new UserError("\u0422\u043E\u043B\u044C\u043A\u043E \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440 \u043C\u043E\u0436\u0435\u0442 \u0443\u043F\u0440\u0430\u0432\u043B\u044F\u0442\u044C \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A\u0430\u043C\u0438");
  }
  return user;
}

// server/handlers.ts
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
var checkDate = (date) => {
  if (!DATE_RE.test(date)) throw new UserError("\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0434\u0430\u0442\u0443");
};
var ROLES = ["admin", "director", "manager"];
var FOREIGN_EVENT = "\u042D\u0442\u043E \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u0435 \u0441\u043E\u0437\u0434\u0430\u043B \u0434\u0440\u0443\u0433\u043E\u0439 \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A";
var getSession = async (token) => {
  const user = await userFor(token);
  return user ? toAppUser(user) : null;
};
var signIn = async (_token, { password, deviceId }) => {
  if (!password || String(password).length > 200) throw new UserError("\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u043F\u0430\u0440\u043E\u043B\u044C");
  const passHash = hashPassword(String(password));
  const token = newToken();
  const device = String(deviceId ?? "").slice(0, 100);
  const result = await tx(async (c) => {
    const since = Date.now() - LOGIN_WINDOW_MS;
    const perDevice = await query("select count(*)::int as n from login_attempts where device_id = $1 and at >= $2", [device, since], c);
    const total = await query("select count(*)::int as n from login_attempts where at >= $1", [since], c);
    if (perDevice[0].n >= MAX_FAILURES_PER_DEVICE || total[0].n >= MAX_FAILURES_TOTAL) {
      return { error: "\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u043C\u043D\u043E\u0433\u043E \u043F\u043E\u043F\u044B\u0442\u043E\u043A. \u041F\u043E\u0434\u043E\u0436\u0434\u0438\u0442\u0435 10 \u043C\u0438\u043D\u0443\u0442." };
    }
    const found = (await query("select * from users where pass_hash = $1", [passHash], c))[0];
    if (!found) {
      await c.query("insert into login_attempts (device_id, at) values ($1, $2)", [device, Date.now()]);
      return { error: "\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 \u043F\u0430\u0440\u043E\u043B\u044C" };
    }
    if (!found.active) return { error: "\u0423\u0447\u0451\u0442\u043D\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043E\u0442\u043A\u043B\u044E\u0447\u0435\u043D\u0430. \u041E\u0431\u0440\u0430\u0442\u0438\u0442\u0435\u0441\u044C \u043A \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u0443." };
    await c.query("insert into sessions (token, user_id, expires_at) values ($1, $2, $3)", [token, found.id, Date.now() + SESSION_MS]);
    return { user: toAppUser(found) };
  });
  if ("error" in result) throw new UserError(result.error);
  return { token, user: result.user };
};
var signOut = async (token) => {
  if (token) await query("delete from sessions where token = $1", [token]);
};
var listPeople = async (token) => {
  await requireUser(token);
  const users = await query("select * from users");
  return users.map(toAppUser).sort((a, b) => a.name.localeCompare(b.name, "ru"));
};
var changePassword = async (token, { current, next }) => tx(async (c) => {
  const user = await requireUser(token, c);
  if (!current || String(current).length > 200 || String(next ?? "").length > 200) {
    throw new UserError("\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u0438 \u043D\u043E\u0432\u044B\u0439 \u043F\u0430\u0440\u043E\u043B\u044C");
  }
  if (hashPassword(String(current)) !== user.pass_hash) throw new UserError("\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043F\u0430\u0440\u043E\u043B\u044C \u0443\u043A\u0430\u0437\u0430\u043D \u043D\u0435\u0432\u0435\u0440\u043D\u043E");
  checkPassword(String(next ?? ""));
  const passHash = hashPassword(String(next));
  if (passHash === user.pass_hash) throw new UserError("\u041D\u043E\u0432\u044B\u0439 \u043F\u0430\u0440\u043E\u043B\u044C \u0441\u043E\u0432\u043F\u0430\u0434\u0430\u0435\u0442 \u0441 \u0442\u0435\u043A\u0443\u0449\u0438\u043C");
  const owner = (await query("select id from users where pass_hash = $1", [passHash], c))[0];
  if (owner) throw new UserError("\u0422\u0430\u043A\u043E\u0439 \u043F\u0430\u0440\u043E\u043B\u044C \u0443\u0436\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F. \u041F\u0440\u0438\u0434\u0443\u043C\u0430\u0439\u0442\u0435 \u0434\u0440\u0443\u0433\u043E\u0439.");
  await c.query("update users set pass_hash = $2 where id = $1", [user.id, passHash]);
  await c.query("delete from sessions where user_id = $1 and token <> $2", [user.id, token]);
});
var updateProfile = async (token, { name }) => {
  const user = await requireUser(token);
  const next = String(name ?? "").trim().replace(/\s+/g, " ");
  if (!next) throw new UserError("\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0438\u043C\u044F");
  if (next.length > 80) throw new UserError("\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u0434\u043B\u0438\u043D\u043D\u043E\u0435 \u0438\u043C\u044F");
  await query("update users set name = $2 where id = $1", [user.id, next]);
  return toAppUser({ ...user, name: next });
};
var signOutOthers = async (token) => {
  const user = await requireUser(token);
  const rows = await query("delete from sessions where user_id = $1 and token <> $2 returning token", [user.id, token]);
  return { closed: rows.length };
};
var createUser = async (token, { name, role, password }) => tx(async (c) => {
  requireAdmin(await userFor(token, c));
  if (!String(name ?? "").trim()) throw new UserError("\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0438\u043C\u044F");
  if (!ROLES.includes(role)) throw new UserError("\u041D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u0430\u044F \u0440\u043E\u043B\u044C");
  checkPassword(String(password ?? ""));
  const passHash = hashPassword(String(password));
  const taken = await query("select 1 from users where pass_hash = $1", [passHash], c);
  if (taken.length > 0) throw new UserError("\u0422\u0430\u043A\u043E\u0439 \u043F\u0430\u0440\u043E\u043B\u044C \u0443\u0436\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F. \u041F\u0440\u0438\u0434\u0443\u043C\u0430\u0439\u0442\u0435 \u0434\u0440\u0443\u0433\u043E\u0439.");
  await c.query("insert into users (name, role, active, pass_hash) values ($1, $2, true, $3)", [String(name).trim(), role, passHash]);
});
var updateUser = async (token, { id, name, role, active, password }) => tx(async (c) => {
  const admin = requireAdmin(await userFor(token, c));
  if (password) checkPassword(String(password));
  const target = (await query("select * from users where id = $1", [id], c))[0];
  if (!target) throw new UserError("\u0421\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  if (id === admin.id) throw new UserError("\u0421\u0432\u043E\u044E \u0443\u0447\u0451\u0442\u043D\u0443\u044E \u0437\u0430\u043F\u0438\u0441\u044C \u043C\u0435\u043D\u044F\u0442\u044C \u0437\u0434\u0435\u0441\u044C \u043D\u0435\u043B\u044C\u0437\u044F");
  const fields = {};
  if (name && String(name).trim()) fields.name = String(name).trim();
  if (role) {
    if (!ROLES.includes(role)) throw new UserError("\u041D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u0430\u044F \u0440\u043E\u043B\u044C");
    fields.role = role;
  }
  if (active !== void 0) fields.active = Boolean(active);
  if (password) {
    const passHash = hashPassword(String(password));
    const owner = (await query("select id from users where pass_hash = $1", [passHash], c))[0];
    if (owner && owner.id !== id) throw new UserError("\u0422\u0430\u043A\u043E\u0439 \u043F\u0430\u0440\u043E\u043B\u044C \u0443\u0436\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F. \u041F\u0440\u0438\u0434\u0443\u043C\u0430\u0439\u0442\u0435 \u0434\u0440\u0443\u0433\u043E\u0439.");
    fields.pass_hash = passHash;
  }
  await patch(c, { table: "users", cols: [] }, id, fields);
  if (active === false || password) await c.query("delete from sessions where user_id = $1", [id]);
});
var deleteUser = async (token, { id }) => tx(async (c) => {
  const admin = requireAdmin(await userFor(token, c));
  const target = (await query("select id from users where id = $1", [id], c))[0];
  if (!target) throw new UserError("\u0421\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  if (id === admin.id) throw new UserError("\u0421\u0432\u043E\u044E \u0443\u0447\u0451\u0442\u043D\u0443\u044E \u0437\u0430\u043F\u0438\u0441\u044C \u0443\u0434\u0430\u043B\u0438\u0442\u044C \u043D\u0435\u043B\u044C\u0437\u044F");
  await c.query("delete from users where id = $1", [id]);
});
var setPermissions = async (token, { id, permissions }) => tx(async (c) => {
  requireAdmin(await userFor(token, c));
  const target = (await query("select role from users where id = $1", [id], c))[0];
  if (!target) throw new UserError("\u0421\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  if (target.role === "admin") throw new UserError("\u0423 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u0430 \u0432\u0441\u0435\u0433\u0434\u0430 \u043F\u043E\u043B\u043D\u044B\u0439 \u0434\u043E\u0441\u0442\u0443\u043F");
  const known = new Set(PERMISSION_KEYS);
  const list = (Array.isArray(permissions) ? permissions : []).filter((key) => known.has(key));
  await c.query("update users set permissions = $2 where id = $1", [id, list]);
});
var snapshot = async (token) => {
  const user = await requireUser(token);
  const seeMoney = can(user, "financeIncome") || can(user, "financeExpense") || can(user, "financeReport") || can(user, "financeCategories");
  const seeStock = can(user, "stock") || can(user, "stockPurchase") || can(user, "stockReceipt") || can(user, "stockWriteoff") || can(user, "stockJournal");
  const seeProducts = can(user, "catalogProducts") || seeStock;
  const seeCost = can(user, "costPrice");
  const none = async () => [];
  const [catalog, kits, clients, orders, allEvents, users, finance, financeCategories, stockDocs, catalogTerms, tasks, notes] = await Promise.all([
    query("select * from catalog order by seq desc"),
    query("select * from kits order by seq desc"),
    query("select * from clients order by seq desc"),
    query("select * from orders order by seq desc"),
    query("select * from events order by seq desc"),
    query("select * from users order by seq"),
    seeMoney ? query("select * from finance order by seq desc") : none(),
    seeMoney ? query("select * from finance_categories order by seq") : none(),
    seeStock ? query("select * from stock_docs order by seq desc") : none(),
    query("select * from catalog_terms order by seq"),
    query("select * from tasks order by seq desc"),
    query("select * from notes order by seq desc")
  ]);
  const events = allEvents.map((row) => toApp(row));
  const visible = can(user, "eventsAll") ? events : events.filter((event) => event.createdBy === user.id);
  const withProducts = (seeProducts ? catalog : catalog.filter((item) => item.kind !== "product")).map(withImage);
  const catalogVisible = seeCost ? withProducts : withProducts.map(({ techCard: _t, costPrice: _c, ...item }) => item);
  return {
    db: {
      catalog: catalogVisible,
      kits: kits.map(withImage),
      clients: clients.map((row) => toApp(row)),
      orders: orders.map((row) => toApp(row)),
      events: visible,
      finance: finance.map((row) => toApp(row)),
      financeCategories: financeCategories.map((row) => toApp(row)),
      stockDocs: stockDocs.map((row) => toApp(row)),
      catalogTerms: catalogTerms.map((row) => toApp(row)),
      tasks: tasks.map((row) => toApp(row)),
      notes: notes.map((row) => toApp(row))
    },
    reservations: reservationsFromEvents(events),
    people: users.map(toAppUser)
  };
};
var COLLECTIONS = ["catalog", "kits", "clients", "orders", "events", "tasks", "notes"];
var saveCatalogItem = async (token, row) => tx(async (c) => {
  const user = await requireUser(token, c);
  requirePermission(user, catalogPermissionFor(row.kind));
  if (row.kind === "product" && (row.stock === null || row.stock === void 0)) {
    throw new UserError("\u041F\u0440\u043E\u0434\u0443\u043A\u0442 \u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u043D\u0430 \u0441\u043A\u043B\u0430\u0434\u0435: \u0443\u043A\u0430\u0436\u0438\u0442\u0435 \u043E\u0441\u0442\u0430\u0442\u043E\u043A");
  }
  if (row.techCard) {
    if (row.kind !== "dish") throw new UserError("\u0422\u0435\u0445. \u043A\u0430\u0440\u0442\u0430 \u0435\u0441\u0442\u044C \u0442\u043E\u043B\u044C\u043A\u043E \u0443 \u0431\u043B\u044E\u0434");
    const ids = row.techCard.lines.map((line) => line.productId);
    if (new Set(ids).size !== ids.length) throw new UserError("\u041F\u0440\u043E\u0434\u0443\u043A\u0442 \u0432 \u0442\u0435\u0445. \u043A\u0430\u0440\u0442\u0435 \u0443\u043A\u0430\u0437\u0430\u043D \u0434\u0432\u0430\u0436\u0434\u044B");
    for (const line of row.techCard.lines) {
      if (!(line.gross > 0) || line.net < 0 || line.net > line.gross) {
        throw new UserError("\u0411\u0440\u0443\u0442\u0442\u043E \u0434\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F, \u043D\u0435\u0442\u0442\u043E \u043D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 \u0431\u0440\u0443\u0442\u0442\u043E");
      }
      const product = await byId(c, SPECS.catalog, line.productId);
      if (!product || product.kind !== "product") throw new UserError("\u0412 \u0442\u0435\u0445. \u043A\u0430\u0440\u0442\u0435 \u0443\u043A\u0430\u0437\u0430\u043D \u043D\u0435\u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u044E\u0449\u0438\u0439 \u043F\u0440\u043E\u0434\u0443\u043A\u0442");
    }
  }
  const existing = await byId(c, SPECS.catalog, row.id);
  const image = await resolveImage("", row.id, row.image, existing?.image_path ?? null);
  await upsert(c, SPECS.catalog, {
    ...row,
    stock: row.stock ?? null,
    hidden: row.hidden === true,
    imagePath: image.path
  });
  return image.obsolete;
}).then(removeFile);
var saveKit = async (token, row) => tx(async (c) => {
  requirePermission(await requireUser(token, c), "catalogKits");
  const existing = await byId(c, SPECS.kits, row.id);
  const image = await resolveImage("kits/", row.id, row.image, existing?.image_path ?? null);
  await upsert(c, SPECS.kits, { ...row, imagePath: image.path });
  return image.obsolete;
}).then(removeFile);
var saveClient = async (token, row) => tx(async (c) => {
  const user = await requireUser(token, c);
  if (await byId(c, SPECS.clients, row.id)) requirePermission(user, "clientsEdit");
  await upsert(c, SPECS.clients, row);
});
var saveOrder = async (token, row) => tx(async (c) => {
  await requireUser(token, c);
  await upsert(c, SPECS.orders, row);
});
var saveAuthored = (spec) => async (token, row) => tx(async (c) => {
  const user = await requireUser(token, c);
  const existing = await byId(c, spec, row.id);
  await upsert(c, spec, { ...row, createdBy: existing ? existing.created_by : user.id });
});
var saveEvent = async (token, row) => tx(async (c) => {
  const user = await requireUser(token, c);
  const existing = await byId(c, SPECS.events, row.id);
  if (existing && !can(user, "eventsAll") && existing.created_by !== user.id) throw new UserError(FOREIGN_EVENT);
  const { returnAct: _act, createdBy: _author, ...rest } = row;
  const next = {
    ...rest,
    orderId: rest.orderId ?? null,
    createdBy: existing ? existing.created_by : user.id,
    ...existing?.return_act ? { returnAct: existing.return_act } : {}
  };
  if (isReserving(next.status)) {
    const [catalog, events] = await Promise.all([query("select * from catalog", [], c), query("select * from events", [], c)]);
    const reservations = reservationsFromEvents(
      events.filter((event) => event.id !== next.id).map((event) => toApp(event))
    );
    const missing = shortagesFor(next, reservations, catalog.map((item) => toApp(item)));
    if (missing.length > 0) throw new UserError(`\u041D\u0435 \u0445\u0432\u0430\u0442\u0430\u0435\u0442 \u043D\u0430 \u0441\u043A\u043B\u0430\u0434\u0435: ${missing.join("; ")}`);
  }
  await upsert(c, SPECS.events, next);
});
var SAVERS = {
  catalog: saveCatalogItem,
  kits: saveKit,
  clients: saveClient,
  orders: saveOrder,
  events: saveEvent,
  tasks: saveAuthored(SPECS.tasks),
  notes: saveAuthored(SPECS.notes)
};
var upsertRow = async (token, { collection, row }) => {
  if (!COLLECTIONS.includes(collection) || !row || typeof row.id !== "string") throw new UserError("\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435");
  await SAVERS[collection](token, row);
};
var applyReturnAct = async (token, { eventId, act }) => tx(async (c) => {
  const user = await requireUser(token, c);
  const event = await byId(c, SPECS.events, eventId);
  if (!event) throw new UserError("\u041C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  if (!can(user, "eventsAll") && event.created_by !== user.id) throw new UserError(FOREIGN_EVENT);
  if (event.return_act) throw new UserError("\u0410\u043A\u0442 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0430 \u043F\u043E \u044D\u0442\u043E\u043C\u0443 \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u044E \u0443\u0436\u0435 \u043E\u0444\u043E\u0440\u043C\u043B\u0435\u043D");
  for (const line of act.lines) {
    if (line.issued < 0 || line.returned < 0 || line.returned > line.issued) {
      throw new UserError("\u0412 \u0430\u043A\u0442\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0435\u043D\u043E \u0431\u043E\u043B\u044C\u0448\u0435, \u0447\u0435\u043C \u0432\u044B\u0434\u0430\u043D\u043E");
    }
  }
  const writeoffLines = [];
  for (const line of act.lines) {
    const lost = line.issued - line.returned;
    if (lost <= 0) continue;
    const item = await byId(c, SPECS.catalog, line.itemId);
    if (item && item.stock !== null) {
      const qty = Math.min(lost, item.stock);
      await patch(c, SPECS.catalog, item.id, { stock: item.stock - qty });
      if (qty > 0) writeoffLines.push({ itemId: line.itemId, qty, unitCost: 0 });
    }
  }
  if (writeoffLines.length > 0) {
    await upsert(c, SPECS.stockDocs, {
      id: `act-${event.id}`,
      number: await nextNumber(c, DOC_PREFIX.writeoff),
      kind: "writeoff",
      date: act.date,
      lines: writeoffLines,
      counterparty: "",
      reason: `\u041D\u0435 \u0432\u0435\u0440\u043D\u0443\u043B\u043E\u0441\u044C \u0441 \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u044F \xAB${event.title}\xBB`,
      comment: act.lines.filter((line) => line.note).map((line) => line.note).join("; "),
      eventId: event.id,
      financeId: null,
      status: "posted",
      createdBy: user.id,
      createdAt: todayOnServer()
    });
  }
  await patch(c, SPECS.events, event.id, { status: "done", return_act: act });
});
var remove = async (token, { collection, id }) => {
  if (!COLLECTIONS.includes(collection)) throw new UserError("\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435");
  const obsolete = await tx(async (c) => {
    const user = await requireUser(token, c);
    if (collection === "tasks" || collection === "notes") {
      await c.query(`delete from ${collection} where id = $1`, [id]);
      return null;
    }
    if (collection === "events") {
      const event = await byId(c, SPECS.events, id);
      if (!event) return null;
      if (!can(user, "eventsAll") && event.created_by !== user.id) throw new UserError(FOREIGN_EVENT);
      const linked = await query("select 1 from finance where event_id = $1 and status = 'posted' limit 1", [id], c);
      if (linked.length > 0) throw new UserError("\u041F\u043E \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u044E \u0435\u0441\u0442\u044C \u043E\u043F\u043B\u0430\u0442\u044B \u0438\u043B\u0438 \u0440\u0430\u0441\u0445\u043E\u0434\u044B \u2014 \u0441\u043D\u0430\u0447\u0430\u043B\u0430 \u043E\u0442\u043C\u0435\u043D\u0438\u0442\u0435 \u0438\u0445");
      await c.query("delete from events where id = $1", [id]);
      return null;
    }
    if (collection === "catalog") {
      const item = await byId(c, SPECS.catalog, id);
      if (!item) return null;
      requirePermission(user, catalogPermissionFor(item.kind));
      const dishes = await query("select name from catalog where tech_card is not null and tech_card -> 'lines' @> $1::jsonb", [JSON.stringify([{ productId: id }])], c);
      if (dishes.length > 0) {
        const names = dishes.slice(0, 3).map((d) => `\xAB${d.name}\xBB`).join(", ");
        throw new UserError(`\u041F\u0440\u043E\u0434\u0443\u043A\u0442 \u0435\u0441\u0442\u044C \u0432 \u0442\u0435\u0445. \u043A\u0430\u0440\u0442\u0430\u0445: ${names}${dishes.length > 3 ? " \u0438 \u0434\u0440." : ""}. \u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0443\u0431\u0435\u0440\u0438\u0442\u0435 \u0435\u0433\u043E \u043E\u0442\u0442\u0443\u0434\u0430`);
      }
      await c.query("delete from catalog where id = $1", [id]);
      return item.image_path;
    }
    const spec = collection === "kits" ? SPECS.kits : SPECS.clients;
    requirePermission(user, collection === "kits" ? "catalogKits" : collection === "clients" ? "clientsEdit" : "orders");
    const doc = await byId(c, spec, id);
    await c.query(`delete from ${collection} where id = $1`, [id]);
    return doc?.image_path ?? null;
  });
  await removeFile(obsolete);
};
var termName = (raw) => {
  const name = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (!name) throw new UserError("\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435");
  if (name.length > 60) throw new UserError("\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u0434\u043B\u0438\u043D\u043D\u043E\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435");
  return name;
};
var findTerm = async (c, type, kind, name) => (await query(
  `select * from catalog_terms where type = $1 and name = $2 and ($1 = 'unit' or kind = $3)`,
  [type, name, kind ?? null],
  c
))[0] ?? null;
var itemsUsing = (c, type, kind, name) => type === "unit" ? query("select id from catalog where unit = $1", [name], c) : query("select id from catalog where kind = $1 and category = $2", [kind ?? null, name], c);
var addCatalogTerm = async (token, { type, kind, name: raw }) => tx(async (c) => {
  requirePermission(await requireUser(token, c), "catalogTerms");
  if (type !== "category" && type !== "unit") throw new UserError("\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435");
  if (type === "category" && !kind) throw new UserError("\u041D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D \u0440\u0430\u0437\u0434\u0435\u043B \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438");
  const name = termName(raw);
  if (await findTerm(c, type, kind, name) || (await itemsUsing(c, type, kind, name)).length > 0) {
    throw new UserError(type === "unit" ? "\u0422\u0430\u043A\u0430\u044F \u0435\u0434\u0438\u043D\u0438\u0446\u0430 \u0443\u0436\u0435 \u0435\u0441\u0442\u044C" : "\u0422\u0430\u043A\u0430\u044F \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F \u0443\u0436\u0435 \u0435\u0441\u0442\u044C");
  }
  await c.query("insert into catalog_terms (type, kind, name) values ($1, $2, $3)", [type, type === "category" ? kind : null, name]);
});
var renameCatalogTerm = async (token, { type, kind, from, to: rawTo }) => tx(async (c) => {
  requirePermission(await requireUser(token, c), "catalogTerms");
  const to = termName(rawTo);
  if (to === from) return;
  if (await findTerm(c, type, kind, to) || (await itemsUsing(c, type, kind, to)).length > 0) {
    throw new UserError("\u0422\u0430\u043A\u043E\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0443\u0436\u0435 \u0435\u0441\u0442\u044C");
  }
  if (type === "unit") await c.query("update catalog set unit = $2 where unit = $1", [from, to]);
  else await c.query("update catalog set category = $3 where kind = $1 and category = $2", [kind, from, to]);
  const term = await findTerm(c, type, kind, from);
  if (term) await c.query("update catalog_terms set name = $2 where seq = $1", [term.seq, to]);
  else await c.query("insert into catalog_terms (type, kind, name) values ($1, $2, $3)", [type, type === "category" ? kind : null, to]);
});
var removeCatalogTerm = async (token, { type, kind, name }) => tx(async (c) => {
  requirePermission(await requireUser(token, c), "catalogTerms");
  const used = await itemsUsing(c, type, kind, name);
  if (used.length > 0) throw new UserError(`\u0418\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F \u0432 \u043F\u043E\u0437\u0438\u0446\u0438\u044F\u0445: ${used.length}. \u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u0443\u0439\u0442\u0435 \u0438\u043B\u0438 \u043F\u0435\u0440\u0435\u043D\u0435\u0441\u0438\u0442\u0435 \u0438\u0445`);
  const term = await findTerm(c, type, kind, name);
  if (term) await c.query("delete from catalog_terms where seq = $1", [term.seq]);
});
var PORTFOLIO_CATEGORIES = [
  { id: "wedding", label: "\u0421\u0432\u0430\u0434\u044C\u0431\u044B" },
  { id: "corporate", label: "\u041A\u043E\u0440\u043F\u043E\u0440\u0430\u0442\u0438\u0432\u044B" },
  { id: "buffet", label: "\u0424\u0443\u0440\u0448\u0435\u0442\u044B" },
  { id: "banquet", label: "\u0411\u0430\u043D\u043A\u0435\u0442\u044B" },
  { id: "coffee_break", label: "\u041A\u043E\u0444\u0435-\u0431\u0440\u0435\u0439\u043A\u0438" },
  { id: "dishes", label: "\u0411\u043B\u044E\u0434\u0430" }
];
var listPortfolio = async (token) => {
  requirePermission(await requireUser(token), "portfolio");
  const rows = await query("select * from portfolio order by seq desc");
  return rows.map((row) => {
    const { imagePath, ...rest } = toApp(row);
    return { ...rest, hidden: Boolean(rest.hidden), image: publicUrl(imagePath) };
  });
};
var savePortfolio = async (token, { id, category, title, hidden, image }) => tx(async (c) => {
  requirePermission(await requireUser(token, c), "portfolio");
  if (typeof id !== "string" || !id) throw new UserError("\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435");
  if (!PORTFOLIO_CATEGORIES.some((item) => item.id === category)) throw new UserError("\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E");
  const existing = await byId(c, SPECS.portfolio, id);
  if (!existing && typeof image !== "string") throw new UserError("\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0444\u043E\u0442\u043E");
  const file = typeof image === "string" ? await resolveImage("portfolio/", id, image, existing?.image_path ?? null) : null;
  await upsert(c, SPECS.portfolio, {
    id,
    category,
    title: String(title ?? "").trim().slice(0, 120),
    hidden: Boolean(hidden),
    imagePath: file?.path ?? existing?.image_path,
    createdAt: existing?.created_at ?? todayOnServer()
  });
  return file?.obsolete ?? null;
}).then(removeFile);
var removePortfolio = async (token, { id }) => {
  const path = await tx(async (c) => {
    requirePermission(await requireUser(token, c), "portfolio");
    const row = await byId(c, SPECS.portfolio, id);
    await c.query("delete from portfolio where id = $1", [id]);
    return row?.image_path ?? null;
  });
  await removeFile(path);
};
var categoryById = (c, id) => byId(c, SPECS.financeCategories, id);
var createOperation = async (token, { row }) => tx(async (c) => {
  const user = await requireUser(token, c);
  requirePermission(user, row.kind === "income" ? "financeIncome" : "financeExpense");
  checkDate(row.date);
  if (!(row.amount > 0)) throw new UserError("\u0421\u0443\u043C\u043C\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F");
  if (await byId(c, SPECS.finance, row.id)) throw new UserError("\u041E\u043F\u0435\u0440\u0430\u0446\u0438\u044F \u0443\u0436\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0430");
  await ensureDefaultCategories(c);
  const category = await categoryById(c, row.categoryId);
  if (!category || category.archived) throw new UserError("\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E");
  if (category.kind !== row.kind) throw new UserError("\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F \u043D\u0435 \u043F\u043E\u0434\u0445\u043E\u0434\u0438\u0442 \u043A \u0442\u0438\u043F\u0443 \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u0438");
  if (category.system === "purchase") throw new UserError("\u0417\u0430\u043A\u0443\u043F\u043A\u0443 \u0434\u043B\u044F \u0441\u043A\u043B\u0430\u0434\u0430 \u043E\u0444\u043E\u0440\u043C\u043B\u044F\u0439\u0442\u0435 \u0432 \xAB\u041F\u0440\u0438\u0445\u043E\u0434\u0435 \u0442\u043E\u0432\u0430\u0440\u0430\xBB");
  if (row.eventId && !await byId(c, SPECS.events, row.eventId)) throw new UserError("\u041C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  await upsert(c, SPECS.finance, {
    ...row,
    eventId: row.eventId ?? null,
    amount: Math.round(row.amount),
    counterparty: String(row.counterparty).trim(),
    comment: String(row.comment).trim(),
    number: await nextNumber(c, DOC_PREFIX[row.kind]),
    source: "manual",
    stockDocId: null,
    status: "posted",
    createdBy: user.id,
    createdAt: todayOnServer()
  });
});
var updateOperation = async (token, { id, patch: p }) => tx(async (c) => {
  const user = await requireUser(token, c);
  const op = await byId(c, SPECS.finance, id);
  if (!op) throw new UserError("\u041E\u043F\u0435\u0440\u0430\u0446\u0438\u044F \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
  requirePermission(user, op.kind === "income" ? "financeIncome" : "financeExpense");
  if (op.status !== "posted") throw new UserError("\u041E\u0442\u043C\u0435\u043D\u0451\u043D\u043D\u0443\u044E \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u044E \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u043D\u0435\u043B\u044C\u0437\u044F");
  if (op.source !== "manual") throw new UserError("\u042D\u0442\u043E\u0442 \u0440\u0430\u0441\u0445\u043E\u0434 \u0441\u043E\u0437\u0434\u0430\u043D \u043F\u0440\u0438\u0445\u043E\u0434\u043E\u043C \u0442\u043E\u0432\u0430\u0440\u0430 \u2014 \u043C\u0435\u043D\u044F\u0439\u0442\u0435 \u0441\u0430\u043C \u043F\u0440\u0438\u0445\u043E\u0434");
  checkDate(p.date);
  if (!(p.amount > 0)) throw new UserError("\u0421\u0443\u043C\u043C\u0430 \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F");
  const category = await categoryById(c, p.categoryId);
  if (!category || category.archived || category.kind !== op.kind) throw new UserError("\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E");
  if (category.system === "purchase") throw new UserError("\u0417\u0430\u043A\u0443\u043F\u043A\u0443 \u0434\u043B\u044F \u0441\u043A\u043B\u0430\u0434\u0430 \u043E\u0444\u043E\u0440\u043C\u043B\u044F\u0439\u0442\u0435 \u0432 \xAB\u041F\u0440\u0438\u0445\u043E\u0434\u0435 \u0442\u043E\u0432\u0430\u0440\u0430\xBB");
  await patch(c, SPECS.finance, id, {
    date: p.date,
    amount: Math.round(p.amount),
    category_id: p.categoryId,
    event_id: p.eventId ?? null,
    counterparty: String(p.counterparty).trim(),
    method: p.method,
    comment: String(p.comment).trim()
  });
});
var cancelOperation = async (token, { id }) => tx(async (c) => {
  const user = await requireUser(token, c);
  const op = await byId(c, SPECS.finance, id);
  if (!op) throw new UserError("\u041E\u043F\u0435\u0440\u0430\u0446\u0438\u044F \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430");
  requirePermission(user, op.kind === "income" ? "financeIncome" : "financeExpense");
  if (op.status === "cancelled") return;
  if (op.source === "stock") throw new UserError("\u042D\u0442\u043E\u0442 \u0440\u0430\u0441\u0445\u043E\u0434 \u0441\u043E\u0437\u0434\u0430\u043D \u043F\u0440\u0438\u0445\u043E\u0434\u043E\u043C \u0442\u043E\u0432\u0430\u0440\u0430 \u2014 \u043E\u0442\u043C\u0435\u043D\u0438\u0442\u0435 \u0441\u0430\u043C \u043F\u0440\u0438\u0445\u043E\u0434");
  await patch(c, SPECS.finance, id, { status: "cancelled" });
});
var saveCategory = async (token, { row }) => tx(async (c) => {
  requirePermission(await requireUser(token, c), "financeCategories");
  const name = String(row.name ?? "").trim();
  if (!name) throw new UserError("\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438");
  const existing = await categoryById(c, row.id);
  if (existing) {
    if (existing.system && row.archived) throw new UserError("\u0421\u0438\u0441\u0442\u0435\u043C\u043D\u0443\u044E \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E \u043D\u0435\u043B\u044C\u0437\u044F \u0443\u0431\u0440\u0430\u0442\u044C \u0432 \u0430\u0440\u0445\u0438\u0432");
    await patch(c, SPECS.financeCategories, row.id, { name, archived: Boolean(row.archived) });
  } else {
    await upsert(c, SPECS.financeCategories, { id: row.id, kind: row.kind, name, archived: Boolean(row.archived), system: null });
  }
});
var stockQty = (kind, next) => round3(kind === "product" ? next : Math.max(next, 0));
var createStockDoc = async (token, { row }) => tx(async (c) => {
  const user = await requireUser(token, c);
  requirePermission(user, row.kind === "receipt" ? "stockReceipt" : "stockWriteoff");
  checkDate(row.date);
  if (!Array.isArray(row.lines) || row.lines.length === 0) throw new UserError("\u0414\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u0445\u043E\u0442\u044F \u0431\u044B \u043E\u0434\u043D\u0443 \u043F\u043E\u0437\u0438\u0446\u0438\u044E");
  if (await byId(c, SPECS.stockDocs, row.id)) throw new UserError("\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442 \u0443\u0436\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D");
  const items = [];
  for (const line of row.lines) {
    if (!Number.isFinite(line.qty) || line.qty <= 0) throw new UserError("\u041A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E \u0434\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F");
    if (line.unitCost < 0) throw new UserError("\u0426\u0435\u043D\u0430 \u0437\u0430\u043A\u0443\u043F\u043A\u0438 \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u0431\u044B\u0442\u044C \u043E\u0442\u0440\u0438\u0446\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0439");
    const item = await byId(c, SPECS.catalog, line.itemId);
    if (!item || item.stock === null) throw new UserError("\u041F\u043E\u0437\u0438\u0446\u0438\u044F \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430 \u0438\u043B\u0438 \u043D\u0435 \u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u043D\u0430 \u0441\u043A\u043B\u0430\u0434\u0435");
    if (item.kind === "product" ? round3(line.qty) !== line.qty : !Number.isInteger(line.qty)) {
      throw new UserError(
        item.kind === "product" ? "\u041A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E \u043F\u0440\u043E\u0434\u0443\u043A\u0442\u0430 \u0443\u043A\u0430\u0437\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u0441 \u0442\u043E\u0447\u043D\u043E\u0441\u0442\u044C\u044E \u0434\u043E 0,001" : "\u041A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E \u0434\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C \u0446\u0435\u043B\u044B\u043C \u0438 \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0443\u043B\u044F"
      );
    }
    if (row.kind === "writeoff" && item.kind !== "product" && line.qty > item.stock) {
      throw new UserError(`\u041D\u0435\u043B\u044C\u0437\u044F \u0441\u043F\u0438\u0441\u0430\u0442\u044C ${line.qty}: \u043D\u0430 \u0441\u043A\u043B\u0430\u0434\u0435 \xAB${item.name}\xBB \u0442\u043E\u043B\u044C\u043A\u043E ${item.stock}`);
    }
    items.push({ item, line });
  }
  const ids = row.lines.map((line) => line.itemId);
  if (new Set(ids).size !== ids.length) throw new UserError("\u041A\u0430\u0436\u0434\u0430\u044F \u043F\u043E\u0437\u0438\u0446\u0438\u044F \u0434\u043E\u043B\u0436\u043D\u0430 \u0431\u044B\u0442\u044C \u0432 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0435 \u043E\u0434\u0438\u043D \u0440\u0430\u0437");
  for (const { item, line } of items) {
    const delta = row.kind === "receipt" ? line.qty : -line.qty;
    const fields = { stock: stockQty(item.kind, (item.stock ?? 0) + delta) };
    if (row.kind === "receipt" && item.kind === "product" && line.unitCost > 0) {
      const have = Math.max(item.stock ?? 0, 0);
      const old = item.cost_price ?? line.unitCost;
      fields.cost_price = Math.round((have * old + line.qty * line.unitCost) / (have + line.qty) * 100) / 100;
    }
    await patch(c, SPECS.catalog, item.id, fields);
  }
  const number = await nextNumber(c, DOC_PREFIX[row.kind]);
  const today = todayOnServer();
  let financeId = null;
  const total = row.lines.reduce((sum, line) => sum + line.qty * line.unitCost, 0);
  if (row.kind === "receipt" && total > 0) {
    await ensureDefaultCategories(c);
    financeId = `fin-${row.id}`;
    await upsert(c, SPECS.finance, {
      id: financeId,
      number: await nextNumber(c, DOC_PREFIX.expense),
      kind: "expense",
      date: row.date,
      amount: Math.round(total),
      categoryId: "cat-purchase",
      eventId: null,
      counterparty: String(row.counterparty).trim(),
      method: row.method,
      comment: `\u041F\u0440\u0438\u0445\u043E\u0434 \u0442\u043E\u0432\u0430\u0440\u0430 ${number}`,
      source: "stock",
      stockDocId: row.id,
      status: "posted",
      createdBy: user.id,
      createdAt: today
    });
  }
  await upsert(c, SPECS.stockDocs, {
    id: row.id,
    number,
    kind: row.kind,
    date: row.date,
    lines: row.lines,
    counterparty: String(row.counterparty).trim(),
    reason: String(row.reason).trim(),
    comment: String(row.comment).trim(),
    eventId: null,
    financeId,
    status: "posted",
    createdBy: user.id,
    createdAt: today
  });
});
var writeoffEventProducts = async (token, { eventId }) => tx(async (c) => {
  const user = await requireUser(token, c);
  requirePermission(user, "stockWriteoff");
  const event = await byId(c, SPECS.events, eventId);
  if (!event) throw new UserError("\u041C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E");
  if (event.status === "draft" || event.status === "cancelled") {
    throw new UserError("\u0421\u043F\u0438\u0441\u044B\u0432\u0430\u0442\u044C \u043F\u0440\u043E\u0434\u0443\u043A\u0442\u044B \u043C\u043E\u0436\u043D\u043E \u043F\u043E \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D\u043D\u043E\u043C\u0443 \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u044E");
  }
  const docs = (await query("select * from stock_docs", [], c)).map((row) => toApp(row));
  const done = techCardWrittenOff(eventId, docs);
  if (done) throw new UserError(`\u041F\u0440\u043E\u0434\u0443\u043A\u0442\u044B \u0443\u0436\u0435 \u0441\u043F\u0438\u0441\u0430\u043D\u044B \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u043C ${done.number}`);
  const catalogRows = await query("select * from catalog", [], c);
  const catalog = catalogRows.map((row) => toApp(row));
  const { needs } = eventProductNeeds(toApp(event), catalog);
  if (needs.size === 0) throw new UserError("\u0423 \u0431\u043B\u044E\u0434 \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u044F \u043D\u0435\u0442 \u0442\u0435\u0445\u043D\u043E\u043B\u043E\u0433\u0438\u0447\u0435\u0441\u043A\u0438\u0445 \u043A\u0430\u0440\u0442");
  const byItem = new Map(catalog.map((item) => [item.id, item]));
  const lines = [];
  for (const [productId, qty] of needs) {
    const product = byItem.get(productId);
    if (!product || product.stock === null) continue;
    await patch(c, SPECS.catalog, productId, { stock: round3(product.stock - qty) });
    lines.push({ itemId: productId, qty, unitCost: product.costPrice ?? 0 });
  }
  await upsert(c, SPECS.stockDocs, {
    id: `tc-${eventId}-${Date.now().toString(36)}`,
    number: await nextNumber(c, DOC_PREFIX.writeoff),
    kind: "writeoff",
    date: todayOnServer(),
    lines,
    counterparty: "",
    reason: `${TECHCARD_REASON}: \xAB${event.title}\xBB`,
    comment: "",
    eventId,
    financeId: null,
    status: "posted",
    createdBy: user.id,
    createdAt: todayOnServer()
  });
});
var cancelStockDoc = async (token, { id }) => tx(async (c) => {
  const user = await requireUser(token, c);
  const doc = await byId(c, SPECS.stockDocs, id);
  if (!doc) throw new UserError("\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D");
  requirePermission(user, doc.kind === "receipt" ? "stockReceipt" : "stockWriteoff");
  if (doc.status === "cancelled") return;
  const items = [];
  for (const line of doc.lines) {
    const item = await byId(c, SPECS.catalog, line.itemId);
    if (!item || item.stock === null) continue;
    if (doc.kind === "receipt" && item.stock < line.qty) {
      throw new UserError(`\u041D\u0435\u043B\u044C\u0437\u044F \u043E\u0442\u043C\u0435\u043D\u0438\u0442\u044C: \u043D\u0430 \u0441\u043A\u043B\u0430\u0434\u0435 \xAB${item.name}\xBB \u043E\u0441\u0442\u0430\u043B\u043E\u0441\u044C ${item.stock}, \u0430 \u043F\u043E\u0441\u0442\u0443\u043F\u0438\u043B\u043E ${line.qty}`);
    }
    items.push({ item, line });
  }
  for (const { item, line } of items) {
    const delta = doc.kind === "receipt" ? -line.qty : line.qty;
    await patch(c, SPECS.catalog, item.id, { stock: stockQty(item.kind, (item.stock ?? 0) + delta) });
  }
  if (doc.finance_id) await patch(c, SPECS.finance, doc.finance_id, { status: "cancelled" });
  await patch(c, SPECS.stockDocs, id, { status: "cancelled" });
});
var handlers = {
  getSession,
  signIn,
  signOut,
  listPeople,
  changePassword,
  updateProfile,
  signOutOthers,
  createUser,
  updateUser,
  deleteUser,
  setPermissions,
  loadSnapshot: snapshot,
  upsert: upsertRow,
  remove,
  applyReturnAct,
  createOperation,
  updateOperation,
  cancelOperation,
  saveCategory,
  writeoffEventProducts,
  addCatalogTerm,
  renameCatalogTerm,
  removeCatalogTerm,
  listPortfolio,
  savePortfolio,
  removePortfolio,
  createStockDoc,
  cancelStockDoc
};

// server/api.ts
var json = (status, data, headers = {}) => ({
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  body: JSON.stringify(data)
});
var CORS = { "Access-Control-Allow-Origin": "*" };
var str = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
function sameSecret(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
var LANDING_FORMAT = {
  \u0421\u0432\u0430\u0434\u044C\u0431\u0430: "wedding",
  "\u0411\u0430\u043D\u043A\u0435\u0442 / \u044E\u0431\u0438\u043B\u0435\u0439": "banquet",
  \u041A\u043E\u0440\u043F\u043E\u0440\u0430\u0442\u0438\u0432: "corporate",
  "\u0424\u0443\u0440\u0448\u0435\u0442 / \u043F\u0440\u0435\u0437\u0435\u043D\u0442\u0430\u0446\u0438\u044F": "buffet",
  "\u041A\u043E\u0444\u0435-\u0431\u0440\u0435\u0439\u043A / \u043A\u043E\u043D\u0444\u0435\u0440\u0435\u043D\u0446\u0438\u044F": "coffee_break"
};
async function landingOrder(req) {
  const secret = process.env.LANDING_ORDERS_SECRET;
  if (!secret) return json(503, { ok: false, error: "not_configured" });
  const auth = req.headers.authorization ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!sameSecret(token, secret)) return json(401, { ok: false, error: "unauthorized" });
  const body = req.body && typeof req.body === "object" ? req.body : null;
  if (!body) return json(400, { ok: false, error: "bad_request" });
  const data = {
    occasion: str(body.occasion, 80),
    date: str(body.date, 10),
    guests: Math.round(Number(body.guests)),
    name: str(body.name, 80),
    phone: str(body.phone, 40),
    comment: str(body.comment, 1e3)
  };
  if (!data.occasion || !/^\d{4}-\d{2}-\d{2}$/.test(data.date) || !Number.isFinite(data.guests) || data.guests < 1 || data.guests > 5e3 || data.name.length < 2 || data.phone.replace(/\D/g, "").length < 9) {
    return json(400, { ok: false, error: "invalid" });
  }
  const id = `ord-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const comment = [`\u041F\u043E\u0432\u043E\u0434: ${data.occasion}`, data.comment].filter(Boolean).join("\n");
  await tx(async (c) => {
    await c.query(
      `insert into orders (id, contact_name, phone, source, format, date, guests, budget, comment, status, event_id, created_at)
       values ($1, $2, $3, '\u0421\u0430\u0439\u0442', $4, $5, $6, null, $7, 'new', null, $8)`,
      [id, data.name, data.phone, LANDING_FORMAT[data.occasion] ?? "banquet", data.date, data.guests, comment, todayOnServer()]
    );
  });
  return json(200, { ok: true, id });
}
var MENU_FORMATS2 = [
  { id: "banquet", label: "\u0411\u0430\u043D\u043A\u0435\u0442" },
  { id: "buffet", label: "\u0424\u0443\u0440\u0448\u0435\u0442" },
  { id: "coffee_break", label: "\u041A\u043E\u0444\u0435-\u0431\u0440\u0435\u0439\u043A" }
];
var SECTION_GROUP = {
  dish: { type: "menu", group: "menu" },
  furniture: { type: "service", group: "furniture" },
  equipment: { type: "service", group: "tableware" },
  service: { type: "service", group: "staff" }
};
var TRANSLIT = {
  \u0430: "a",
  \u0431: "b",
  \u0432: "v",
  \u0433: "g",
  \u0434: "d",
  \u0435: "e",
  \u0451: "e",
  \u0436: "zh",
  \u0437: "z",
  \u0438: "i",
  \u0439: "y",
  \u043A: "k",
  \u043B: "l",
  \u043C: "m",
  \u043D: "n",
  \u043E: "o",
  \u043F: "p",
  \u0440: "r",
  \u0441: "s",
  \u0442: "t",
  \u0443: "u",
  \u0444: "f",
  \u0445: "h",
  \u0446: "ts",
  \u0447: "ch",
  \u0448: "sh",
  \u0449: "sch",
  \u044A: "",
  \u044B: "y",
  \u044C: "",
  \u044D: "e",
  \u044E: "yu",
  \u044F: "ya"
};
var slugify = (text) => [...text.toLowerCase()].map((char) => TRANSLIT[char] ?? char).join("").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";
var isPublished = (item) => !item.hidden && item.kind !== "product" && (item.kind !== "dish" || dishFormats({ formats: item.formats ?? void 0 }).length > 0);
async function landingMenu() {
  const rows = (await query("select * from catalog order by seq")).filter(isPublished);
  const sections = /* @__PURE__ */ new Map();
  for (const item of rows) {
    const meta = SECTION_GROUP[item.kind];
    if (!meta) continue;
    const key = `${item.kind}|${item.category}`;
    let section = sections.get(key);
    if (!section) {
      section = { id: `${meta.group}-${slugify(item.category)}`, name: item.category, type: meta.type, group: meta.group, items: [] };
      sections.set(key, section);
    }
    const formats = item.kind === "dish" ? dishFormats({ formats: item.formats ?? void 0 }) : null;
    section.items.push({
      id: item.id,
      name: item.name,
      description: item.description ?? "",
      unit: item.unit,
      price: item.price,
      ...item.kind === "dish" && item.weight ? { weight: item.weight } : {},
      ...formats ? { formats } : {},
      // Фото лежат в публичном хранилище: отдаём прямой адрес CDN.
      imageUrl: item.image_path ? publicUrl(item.image_path) : null
    });
  }
  return json(
    200,
    { currency: "UZS", formats: MENU_FORMATS2, sections: [...sections.values()] },
    { ...CORS, "Cache-Control": "public, max-age=60, stale-while-revalidate=300" }
  );
}
async function landingPortfolio() {
  const rows = await query("select * from portfolio where not hidden order by seq desc");
  const used = new Set(rows.map((row) => row.category));
  return json(
    200,
    {
      categories: PORTFOLIO_CATEGORIES.filter((item) => used.has(item.id)),
      items: rows.map((row) => ({
        id: row.id,
        category: row.category,
        title: row.title,
        imageUrl: publicUrl(row.image_path)
      }))
    },
    { ...CORS, "Cache-Control": "public, max-age=60, stale-while-revalidate=300" }
  );
}
async function landingImage(id) {
  const rows = await query("select * from catalog where id = $1", [id]);
  const item = rows[0];
  if (!item || !item.image_path || !isPublished(item)) {
    return { status: 404, headers: CORS, body: "Not found" };
  }
  return { status: 302, headers: { ...CORS, Location: publicUrl(item.image_path), "Cache-Control": "public, max-age=3600" }, body: "" };
}
async function rpc(req) {
  const body = req.body ?? {};
  const handler2 = typeof body.method === "string" ? handlers[body.method] : void 0;
  if (!handler2) return json(404, { error: "\u041D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0439 \u043C\u0435\u0442\u043E\u0434" });
  const auth = req.headers.authorization ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  try {
    const result = await handler2(token, body.args ?? {});
    return json(200, { result: result ?? null }, { "Cache-Control": "no-store" });
  } catch (error) {
    if (error instanceof UserError) return json(200, { error: error.message }, { "Cache-Control": "no-store" });
    console.error(body.method, error);
    return json(500, { error: "\u041E\u0448\u0438\u0431\u043A\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0430. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0435\u0449\u0451 \u0440\u0430\u0437." });
  }
}
async function route(req) {
  const { method, path } = req;
  try {
    if (method === "OPTIONS") {
      return {
        status: 204,
        headers: { ...CORS, "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" },
        body: ""
      };
    }
    if (path === "/api/rpc" && method === "POST") return await rpc(req);
    if (path === "/landing/order" && method === "POST") return await landingOrder(req);
    if (path === "/landing/menu" && method === "GET") return await landingMenu();
    if (path === "/landing/portfolio" && method === "GET") return await landingPortfolio();
    if (path.startsWith("/landing/menu/image/") && method === "GET") {
      return await landingImage(decodeURIComponent(path.slice("/landing/menu/image/".length)));
    }
    return json(404, { error: "\u041D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E" });
  } catch (error) {
    console.error(path, error);
    return json(500, { error: "\u041E\u0448\u0438\u0431\u043A\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0430" });
  }
}

// server/vercel.ts
async function handler(request, response) {
  const url = new URL(request.url ?? "/", "http://localhost");
  const path = url.searchParams.get("route") ?? url.pathname;
  const result = await route({
    method: request.method ?? "GET",
    path: path.startsWith("/") ? path : `/${path}`,
    headers: request.headers,
    body: request.body
  });
  response.writeHead(result.status, result.headers);
  response.end(result.body);
}
export {
  handler as default
};
