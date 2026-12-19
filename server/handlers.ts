// Методы API: то же, что делали функции Convex (convex/auth.ts, data.ts, accounting.ts).
import {catalogPermissionFor, PERMISSION_KEYS} from '../src/lib/permissions.ts';
import {
  eventProductNeeds,
  isReserving,
  reservationsFromEvents,
  round3,
  shortagesFor,
  TECHCARD_REASON,
  techCardWrittenOff,
} from '../src/lib/format.ts';
import type {CatalogItem, CateringEvent, StockDoc} from '../src/lib/types.ts';
import {planUnitFix} from '../src/lib/units.ts';
import {STAFF_SQL} from './staff-sql.ts';
import {
  byId,
  can,
  checkPassword,
  DOC_PREFIX,
  ensureDefaultCategories,
  hashPassword,
  LOGIN_WINDOW_MS,
  MAX_FAILURES_PER_DEVICE,
  MAX_FAILURES_TOTAL,
  newToken,
  nextNumber,
  patch,
  publicUrl,
  query,
  removeFile,
  requireAdmin,
  requirePermission,
  requireUser,
  resolveImage,
  SESSION_MS,
  SPECS,
  todayOnServer,
  toApp,
  toAppUser,
  tx,
  upsert,
  userFor,
  UserError,
  withImage,
  type Row,
} from './core.ts';

type Args = Row;
type Handler = (token: string, args: Args) => Promise<unknown>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const checkDate = (date: string) => {
  if (!DATE_RE.test(date)) throw new UserError('Укажите дату');
};
const ROLES = ['admin', 'director', 'manager'];
const FOREIGN_EVENT = 'Это мероприятие создал другой сотрудник';

// ── Вход и сотрудники ──

const getSession: Handler = async token => {
  const user = await userFor(token);
  return user ? toAppUser(user) : null;
};

const signIn: Handler = async (_token, {password, deviceId}) => {
  if (!password || String(password).length > 200) throw new UserError('Введите пароль');
  const passHash = hashPassword(String(password));
  const token = newToken();
  const device = String(deviceId ?? '').slice(0, 100);
  // Неудачи записываем и считаем, поэтому результат возвращаем из транзакции, а не бросаем исключение:
  // при исключении запись о попытке откатилась бы.
  const result = await tx(async c => {
    const since = Date.now() - LOGIN_WINDOW_MS;
    const perDevice = await query('select count(*)::int as n from login_attempts where device_id = $1 and at >= $2', [device, since], c);
    const total = await query('select count(*)::int as n from login_attempts where at >= $1', [since], c);
    if (perDevice[0].n >= MAX_FAILURES_PER_DEVICE || total[0].n >= MAX_FAILURES_TOTAL) {
      return {error: 'Слишком много попыток. Подождите 10 минут.'};
    }
    const found = (await query('select * from users where pass_hash = $1', [passHash], c))[0];
    if (!found) {
      await c.query('insert into login_attempts (device_id, at) values ($1, $2)', [device, Date.now()]);
      return {error: 'Неверный пароль'};
    }
    if (!found.active) return {error: 'Учётная запись отключена. Обратитесь к администратору.'};
    await c.query('insert into sessions (token, user_id, expires_at) values ($1, $2, $3)', [token, found.id, Date.now() + SESSION_MS]);
    return {user: toAppUser(found)};
  });
  if ('error' in result) throw new UserError(result.error as string);
  return {token, user: result.user};
};

const signOut: Handler = async token => {
  if (token) await query('delete from sessions where token = $1', [token]);
};

const listPeople: Handler = async token => {
  await requireUser(token);
  const users = await query('select * from users');
  return users.map(toAppUser).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
};

/** Смена своего пароля: нужен текущий. Остальные открытые сессии закрываются, текущая остаётся. */
const changePassword: Handler = async (token, {current, next}) =>
  tx(async c => {
    const user = await requireUser(token, c);
    if (!current || String(current).length > 200 || String(next ?? '').length > 200) {
      throw new UserError('Введите текущий и новый пароль');
    }
    if (hashPassword(String(current)) !== user.pass_hash) throw new UserError('Текущий пароль указан неверно');
    checkPassword(String(next ?? ''));
    const passHash = hashPassword(String(next));
    if (passHash === user.pass_hash) throw new UserError('Новый пароль совпадает с текущим');
    const owner = (await query('select id from users where pass_hash = $1', [passHash], c))[0];
    if (owner) throw new UserError('Такой пароль уже используется. Придумайте другой.');
    await c.query('update users set pass_hash = $2 where id = $1', [user.id, passHash]);
    await c.query('delete from sessions where user_id = $1 and token <> $2', [user.id, token]);
  });

/** Своё имя может менять любой сотрудник; роль, права и доступ — только администратор. */
const updateProfile: Handler = async (token, {name}) => {
  const user = await requireUser(token);
  const next = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!next) throw new UserError('Укажите имя');
  if (next.length > 80) throw new UserError('Слишком длинное имя');
  await query('update users set name = $2 where id = $1', [user.id, next]);
  return toAppUser({...user, name: next});
};

/** Выход со всех остальных устройств: закрываем все сессии, кроме текущей. */
const signOutOthers: Handler = async token => {
  const user = await requireUser(token);
  const rows = await query('delete from sessions where user_id = $1 and token <> $2 returning token', [user.id, token]);
  return {closed: rows.length};
};

const createUser: Handler = async (token, {name, role, password}) =>
  tx(async c => {
    requireAdmin(await userFor(token, c));
    if (!String(name ?? '').trim()) throw new UserError('Укажите имя');
    if (!ROLES.includes(role)) throw new UserError('Неизвестная роль');
    checkPassword(String(password ?? ''));
    const passHash = hashPassword(String(password));
    const taken = await query('select 1 from users where pass_hash = $1', [passHash], c);
    if (taken.length > 0) throw new UserError('Такой пароль уже используется. Придумайте другой.');
    await c.query('insert into users (name, role, active, pass_hash) values ($1, $2, true, $3)', [String(name).trim(), role, passHash]);
  });

const updateUser: Handler = async (token, {id, name, role, active, password}) =>
  tx(async c => {
    const admin = requireAdmin(await userFor(token, c));
    if (password) checkPassword(String(password));
    const target = (await query('select * from users where id = $1', [id], c))[0];
    if (!target) throw new UserError('Сотрудник не найден');
    if (id === admin.id) throw new UserError('Свою учётную запись менять здесь нельзя');
    const fields: Row = {};
    if (name && String(name).trim()) fields.name = String(name).trim();
    if (role) {
      if (!ROLES.includes(role)) throw new UserError('Неизвестная роль');
      fields.role = role;
    }
    if (active !== undefined) fields.active = Boolean(active);
    if (password) {
      const passHash = hashPassword(String(password));
      const owner = (await query('select id from users where pass_hash = $1', [passHash], c))[0];
      if (owner && owner.id !== id) throw new UserError('Такой пароль уже используется. Придумайте другой.');
      fields.pass_hash = passHash;
    }
    await patch(c, {table: 'users', cols: []}, id, fields);
    // Отключённого или с новым паролем выбрасываем из открытых сессий.
    if (active === false || password) await c.query('delete from sessions where user_id = $1', [id]);
  });

const deleteUser: Handler = async (token, {id}) =>
  tx(async c => {
    const admin = requireAdmin(await userFor(token, c));
    const target = (await query('select id from users where id = $1', [id], c))[0];
    if (!target) throw new UserError('Сотрудник не найден');
    if (id === admin.id) throw new UserError('Свою учётную запись удалить нельзя');
    await c.query('delete from users where id = $1', [id]); // сессии уходят каскадом
  });

/** Выдача прав: пустой список — доступа нет никуда, кроме главной. Администратору права не режем. */
const setPermissions: Handler = async (token, {id, permissions}) =>
  tx(async c => {
    requireAdmin(await userFor(token, c));
    const target = (await query('select role from users where id = $1', [id], c))[0];
    if (!target) throw new UserError('Сотрудник не найден');
    if (target.role === 'admin') throw new UserError('У администратора всегда полный доступ');
    const known = new Set<string>(PERMISSION_KEYS);
    const list = (Array.isArray(permissions) ? permissions : []).filter((key: string) => known.has(key));
    await c.query('update users set permissions = $2 where id = $1', [id, list]);
  });

// ── Персонал на выход ──

/** Таблицы персонала появляются после настройки; до неё раздел просто пустой, остальное работает. */
async function loadStaffTables(): Promise<{staff: Row[]; eventStaff: Row[]} | null> {
  try {
    const [staff, eventStaff] = await Promise.all([
      query('select * from staff order by name'),
      query('select * from event_staff order by seq'),
    ]);
    return {staff, eventStaff};
  } catch (error) {
    if ((error as {code?: string}).code === '42P01') return null; // таблицы ещё нет
    throw error;
  }
}

const STAFF_STATUSES = ['invited', 'going', 'declined'];

/** Ник в Telegram без «@» и ссылки t.me: так его проще сверять, когда подключим бота. */
const cleanTelegram = (raw: unknown) =>
  String(raw ?? '')
    .trim()
    .replace(/^https?:\/\/(www\.)?t(elegram)?\.me\//i, '')
    .replace(/^@+/, '')
    .split(/[/?\s]/)[0]
    .slice(0, 64);

/** Создать таблицы персонала в базе. Только администратор и только по кнопке. */
const setupStaff: Handler = async token => {
  requireAdmin(await userFor(token));
  await tx(async c => {
    await c.query(STAFF_SQL);
  });
};

const saveStaff: Handler = async (token, {row}) =>
  tx(async c => {
    requirePermission(await requireUser(token, c), 'staff');
    const name = String(row?.name ?? '').trim().replace(/\s+/g, ' ');
    const phone = String(row?.phone ?? '').trim();
    if (!name) throw new UserError('Укажите ФИО');
    if (name.length > 120) throw new UserError('Слишком длинное ФИО');
    if (phone.replace(/\D/g, '').length < 7) throw new UserError('Укажите телефон');
    if (typeof row.id !== 'string' || !row.id) throw new UserError('Некорректные данные');
    const existing = await byId(c, SPECS.staff, row.id);
    await upsert(c, SPECS.staff, {
      id: row.id,
      name,
      phone: phone.slice(0, 40),
      telegram: cleanTelegram(row.telegram),
      positionId: row.positionId || null,
      note: String(row.note ?? '').trim().slice(0, 500),
      active: row.active !== false,
      createdAt: existing ? existing.created_at : todayOnServer(),
    });
  });

const removeStaff: Handler = async (token, {id}) =>
  tx(async c => {
    requirePermission(await requireUser(token, c), 'staff');
    const used = await query('select 1 from event_staff where staff_id = $1 limit 1', [id], c);
    if (used.length > 0) {
      throw new UserError('Человек уже стоял на заказах. Чтобы не потерять историю, выключите «Работает» вместо удаления');
    }
    await c.query('delete from staff where id = $1', [id]);
  });

/** Поставить человека на мероприятие, сменить его отметку или снять (status = null). */
const setEventStaff: Handler = async (token, {eventId, staffId, status, positionId}) =>
  tx(async c => {
    const user = await requireUser(token, c);
    requirePermission(user, 'events');
    const event = await byId(c, SPECS.events, eventId);
    if (!event) throw new UserError('Мероприятие не найдено');
    if (!can(user, 'eventsAll') && event.created_by !== user.id) throw new UserError(FOREIGN_EVENT);
    if (status === null || status === undefined) {
      await c.query('delete from event_staff where event_id = $1 and staff_id = $2', [eventId, staffId]);
      return;
    }
    if (!STAFF_STATUSES.includes(status)) throw new UserError('Неизвестная отметка');
    const person = await byId(c, SPECS.staff, staffId);
    if (!person) throw new UserError('Человек не найден');
    const current = (await query('select * from event_staff where event_id = $1 and staff_id = $2', [eventId, staffId], c))[0];
    await upsert(c, SPECS.eventStaff, {
      id: current?.id ?? `es-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      eventId,
      staffId,
      positionId: (positionId === undefined ? current?.position_id ?? person.position_id : positionId) || null,
      status,
      updatedAt: new Date().toISOString(),
    });
  });

// ── Снимок данных ──

const snapshot: Handler = async token => {
  const user = await requireUser(token);
  const seeMoney =
    can(user, 'financeIncome') || can(user, 'financeExpense') || can(user, 'financeReport') || can(user, 'financeCategories');
  const seeStock =
    can(user, 'stock') || can(user, 'stockPurchase') || can(user, 'stockReceipt') || can(user, 'stockWriteoff') || can(user, 'stockJournal');
  const seeProducts = can(user, 'catalogProducts') || seeStock;
  const seeCost = can(user, 'costPrice');
  const none = async () => [] as Row[];
  const [catalog, kits, clients, orders, allEvents, users, finance, financeCategories, stockDocs, catalogTerms, tasks, notes] =
    await Promise.all([
      query('select * from catalog order by seq desc'),
      query('select * from kits order by seq desc'),
      query('select * from clients order by seq desc'),
      query('select * from orders order by seq desc'),
      query('select * from events order by seq desc'),
      query('select * from users order by seq'),
      seeMoney ? query('select * from finance order by seq desc') : none(),
      seeMoney ? query('select * from finance_categories order by seq') : none(),
      seeStock ? query('select * from stock_docs order by seq desc') : none(),
      query('select * from catalog_terms order by seq'),
      query('select * from tasks order by seq desc'),
      query('select * from notes order by seq desc'),
    ]);
  const staffTables = await loadStaffTables();
  const events = allEvents.map(row => toApp(row));
  const visible = can(user, 'eventsAll') ? events : events.filter(event => event.createdBy === user.id);
  const visibleIds = new Set(visible.map(event => event.id));
  // Продукты, тех. карты и себестоимость — коммерческая тайна: по отдельным правам.
  const withProducts = (seeProducts ? catalog : catalog.filter(item => item.kind !== 'product')).map(withImage);
  const catalogVisible = seeCost
    ? withProducts
    : withProducts.map(({techCard: _t, costPrice: _c, ...item}) => item);
  return {
    db: {
      catalog: catalogVisible,
      kits: kits.map(withImage),
      clients: clients.map(row => toApp(row)),
      orders: orders.map(row => toApp(row)),
      events: visible,
      finance: finance.map(row => toApp(row)),
      financeCategories: financeCategories.map(row => toApp(row)),
      stockDocs: stockDocs.map(row => toApp(row)),
      catalogTerms: catalogTerms.map(row => toApp(row)),
      tasks: tasks.map(row => toApp(row)),
      notes: notes.map(row => toApp(row)),
      staff: staffTables ? staffTables.staff.map(row => toApp(row)) : [],
      // Менеджер видит только тех, кто стоит на его мероприятиях.
      eventStaff: staffTables
        ? staffTables.eventStaff.map(row => toApp(row)).filter(row => visibleIds.has(row.eventId))
        : [],
      staffReady: staffTables !== null,
    },
    reservations: reservationsFromEvents(events as unknown as CateringEvent[]),
    people: users.map(toAppUser),
  };
};

// ── Сохранение записей ──

const COLLECTIONS = ['catalog', 'kits', 'clients', 'orders', 'events', 'tasks', 'notes'];

const saveCatalogItem = async (token: string, row: Row) =>
  tx(async c => {
    const user = await requireUser(token, c);
    requirePermission(user, catalogPermissionFor(row.kind));
    if (row.kind === 'product' && (row.stock === null || row.stock === undefined)) {
      throw new UserError('Продукт хранится на складе: укажите остаток');
    }
    if (row.techCard) {
      if (row.kind !== 'dish') throw new UserError('Тех. карта есть только у блюд');
      const ids = row.techCard.lines.map((line: Row) => line.productId);
      if (new Set(ids).size !== ids.length) throw new UserError('Продукт в тех. карте указан дважды');
      for (const line of row.techCard.lines) {
        if (!(line.gross > 0) || line.net < 0 || line.net > line.gross) {
          throw new UserError('Брутто должно быть больше нуля, нетто не больше брутто');
        }
        const product = await byId(c, SPECS.catalog, line.productId);
        if (!product || product.kind !== 'product') throw new UserError('В тех. карте указан несуществующий продукт');
      }
    }
    const existing = await byId(c, SPECS.catalog, row.id);
    const image = await resolveImage('', row.id, row.image, existing?.image_path ?? null);
    await upsert(c, SPECS.catalog, {
      ...row,
      stock: row.stock ?? null,
      hidden: row.hidden === true,
      imagePath: image.path,
    });
    return image.obsolete;
  }).then(removeFile);

const saveKit = async (token: string, row: Row) =>
  tx(async c => {
    requirePermission(await requireUser(token, c), 'catalogKits');
    const existing = await byId(c, SPECS.kits, row.id);
    const image = await resolveImage('kits/', row.id, row.image, existing?.image_path ?? null);
    await upsert(c, SPECS.kits, {...row, imagePath: image.path});
    return image.obsolete;
  }).then(removeFile);

const saveClient = async (token: string, row: Row) =>
  tx(async c => {
    const user = await requireUser(token, c);
    if (await byId(c, SPECS.clients, row.id)) requirePermission(user, 'clientsEdit');
    await upsert(c, SPECS.clients, row);
  });

const saveOrder = async (token: string, row: Row) =>
  tx(async c => {
    await requireUser(token, c);
    await upsert(c, SPECS.orders, row);
  });

/** Автора проставляет сервер при создании и не даёт переписать при правке. */
const saveAuthored = (spec: typeof SPECS.tasks | typeof SPECS.notes) => async (token: string, row: Row) =>
  tx(async c => {
    const user = await requireUser(token, c);
    const existing = await byId(c, spec, row.id);
    await upsert(c, spec, {...row, createdBy: existing ? existing.created_by : user.id});
  });

const saveEvent = async (token: string, row: Row) =>
  tx(async c => {
    const user = await requireUser(token, c);
    const existing = await byId(c, SPECS.events, row.id);
    if (existing && !can(user, 'eventsAll') && existing.created_by !== user.id) throw new UserError(FOREIGN_EVENT);

    // Автора и акт возврата клиент менять не может: акт оформляется отдельным методом.
    const {returnAct: _act, createdBy: _author, ...rest} = row;
    const next: Row = {
      ...rest,
      orderId: rest.orderId ?? null,
      createdBy: existing ? existing.created_by : user.id,
      ...(existing?.return_act ? {returnAct: existing.return_act} : {}),
    };

    // Склад проверяем в той же транзакции, что и запись: два менеджера не займут одни и те же позиции.
    if (isReserving(next.status)) {
      const [catalog, events] = await Promise.all([query('select * from catalog', [], c), query('select * from events', [], c)]);
      const reservations = reservationsFromEvents(
        events.filter(event => event.id !== next.id).map(event => toApp(event)) as unknown as CateringEvent[],
      );
      const missing = shortagesFor(next as unknown as CateringEvent, reservations, catalog.map(item => toApp(item)) as unknown as CatalogItem[]);
      if (missing.length > 0) throw new UserError(`Не хватает на складе: ${missing.join('; ')}`);
    }
    await upsert(c, SPECS.events, next);
  });

const SAVERS: Record<string, (token: string, row: Row) => Promise<unknown>> = {
  catalog: saveCatalogItem,
  kits: saveKit,
  clients: saveClient,
  orders: saveOrder,
  events: saveEvent,
  tasks: saveAuthored(SPECS.tasks),
  notes: saveAuthored(SPECS.notes),
};

const upsertRow: Handler = async (token, {collection, row}) => {
  if (!COLLECTIONS.includes(collection) || !row || typeof row.id !== 'string') throw new UserError('Некорректные данные');
  await SAVERS[collection](token, row);
};

/** Акт возврата: в одной транзакции закрывает мероприятие и списывает недостающее со склада. */
const applyReturnAct: Handler = async (token, {eventId, act}) =>
  tx(async c => {
    const user = await requireUser(token, c);
    const event = await byId(c, SPECS.events, eventId);
    if (!event) throw new UserError('Мероприятие не найдено');
    if (!can(user, 'eventsAll') && event.created_by !== user.id) throw new UserError(FOREIGN_EVENT);
    if (event.return_act) throw new UserError('Акт возврата по этому мероприятию уже оформлен');

    for (const line of act.lines) {
      if (line.issued < 0 || line.returned < 0 || line.returned > line.issued) {
        throw new UserError('В акте возвращено больше, чем выдано');
      }
    }
    const writeoffLines: {itemId: string; qty: number; unitCost: number}[] = [];
    for (const line of act.lines) {
      const lost = line.issued - line.returned;
      if (lost <= 0) continue;
      const item = await byId(c, SPECS.catalog, line.itemId);
      if (item && item.stock !== null) {
        const qty = Math.min(lost, item.stock);
        await patch(c, SPECS.catalog, item.id, {stock: item.stock - qty});
        if (qty > 0) writeoffLines.push({itemId: line.itemId, qty, unitCost: 0});
      }
    }
    // Недостачу по акту фиксируем документом списания: она видна в движении товара.
    if (writeoffLines.length > 0) {
      await upsert(c, SPECS.stockDocs, {
        id: `act-${event.id}`,
        number: await nextNumber(c, DOC_PREFIX.writeoff),
        kind: 'writeoff',
        date: act.date,
        lines: writeoffLines,
        counterparty: '',
        reason: `Не вернулось с мероприятия «${event.title}»`,
        comment: act.lines.filter((line: Row) => line.note).map((line: Row) => line.note).join('; '),
        eventId: event.id,
        financeId: null,
        status: 'posted',
        createdBy: user.id,
        createdAt: todayOnServer(),
      });
    }
    await patch(c, SPECS.events, event.id, {status: 'done', return_act: act});
  });

const remove: Handler = async (token, {collection, id}) => {
  if (!COLLECTIONS.includes(collection)) throw new UserError('Некорректные данные');
  const obsolete = await tx(async c => {
    const user = await requireUser(token, c);
    // Задачи и заметки: удаляет любой сотрудник.
    if (collection === 'tasks' || collection === 'notes') {
      await c.query(`delete from ${collection} where id = $1`, [id]);
      return null;
    }
    if (collection === 'events') {
      const event = await byId(c, SPECS.events, id);
      if (!event) return null;
      if (!can(user, 'eventsAll') && event.created_by !== user.id) throw new UserError(FOREIGN_EVENT);
      // Деньги не должны терять мероприятие: сначала отмените оплаты и расходы по нему.
      const linked = await query("select 1 from finance where event_id = $1 and status = 'posted' limit 1", [id], c);
      if (linked.length > 0) throw new UserError('По мероприятию есть оплаты или расходы — сначала отмените их');
      await c.query('delete from events where id = $1', [id]);
      return null;
    }
    if (collection === 'catalog') {
      const item = await byId(c, SPECS.catalog, id);
      if (!item) return null;
      requirePermission(user, catalogPermissionFor(item.kind));
      // Продукт нельзя удалить, пока он есть в тех. картах: иначе у блюда пропадёт часть состава.
      const dishes = await query("select name from catalog where tech_card is not null and tech_card -> 'lines' @> $1::jsonb", [JSON.stringify([{productId: id}])], c);
      if (dishes.length > 0) {
        const names = dishes.slice(0, 3).map(d => `«${d.name}»`).join(', ');
        throw new UserError(`Продукт есть в тех. картах: ${names}${dishes.length > 3 ? ' и др.' : ''}. Сначала уберите его оттуда`);
      }
      await c.query('delete from catalog where id = $1', [id]);
      return item.image_path as string | null;
    }
    const spec = collection === 'kits' ? SPECS.kits : SPECS.clients;
    requirePermission(user, collection === 'kits' ? 'catalogKits' : collection === 'clients' ? 'clientsEdit' : 'orders');
    const doc = await byId(c, spec, id);
    await c.query(`delete from ${collection} where id = $1`, [id]);
    return (doc?.image_path as string | null) ?? null;
  });
  await removeFile(obsolete);
  // Заявки удаляются тем же путём, что и клиенты, но с правом «orders» — см. выше.
};

// ── Справочник каталога: категории и единицы ──

const termName = (raw: unknown) => {
  const name = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!name) throw new UserError('Укажите название');
  if (name.length > 60) throw new UserError('Слишком длинное название');
  return name;
};

const findTerm = async (c: Parameters<typeof query>[2], type: string, kind: string | undefined, name: string) =>
  (
    await query(
      `select * from catalog_terms where type = $1 and name = $2 and ($1 = 'unit' or kind = $3)`,
      [type, name, kind ?? null],
      c,
    )
  )[0] ?? null;

const itemsUsing = (c: Parameters<typeof query>[2], type: string, kind: string | undefined, name: string) =>
  type === 'unit'
    ? query('select id from catalog where unit = $1', [name], c)
    : query('select id from catalog where kind = $1 and category = $2', [kind ?? null, name], c);

const addCatalogTerm: Handler = async (token, {type, kind, name: raw}) =>
  tx(async c => {
    requirePermission(await requireUser(token, c), 'catalogTerms');
    if (type !== 'category' && type !== 'unit') throw new UserError('Некорректные данные');
    if (type === 'category' && !kind) throw new UserError('Не указан раздел категории');
    const name = termName(raw);
    if ((await findTerm(c, type, kind, name)) || (await itemsUsing(c, type, kind, name)).length > 0) {
      throw new UserError(type === 'unit' ? 'Такая единица уже есть' : 'Такая категория уже есть');
    }
    await c.query('insert into catalog_terms (type, kind, name) values ($1, $2, $3)', [type, type === 'category' ? kind : null, name]);
  });

const renameCatalogTerm: Handler = async (token, {type, kind, from, to: rawTo}) =>
  tx(async c => {
    requirePermission(await requireUser(token, c), 'catalogTerms');
    const to = termName(rawTo);
    if (to === from) return;
    if ((await findTerm(c, type, kind, to)) || (await itemsUsing(c, type, kind, to)).length > 0) {
      throw new UserError('Такое название уже есть');
    }
    if (type === 'unit') await c.query('update catalog set unit = $2 where unit = $1', [from, to]);
    else await c.query('update catalog set category = $3 where kind = $1 and category = $2', [kind, from, to]);
    const term = await findTerm(c, type, kind, from);
    if (term) await c.query('update catalog_terms set name = $2 where seq = $1', [term.seq, to]);
    else await c.query('insert into catalog_terms (type, kind, name) values ($1, $2, $3)', [type, type === 'category' ? kind : null, to]);
  });

const removeCatalogTerm: Handler = async (token, {type, kind, name}) =>
  tx(async c => {
    requirePermission(await requireUser(token, c), 'catalogTerms');
    const used = await itemsUsing(c, type, kind, name);
    if (used.length > 0) throw new UserError(`Используется в позициях: ${used.length}. Сначала переименуйте или перенесите их`);
    const term = await findTerm(c, type, kind, name);
    if (term) await c.query('delete from catalog_terms where seq = $1', [term.seq]);
  });

/**
 * Порядок в единицах измерения (см. `planUnitFix`): блюда — «порц.», напитки — «л»,
 * продукты из тех. карт — «кг». Один раз и целиком в транзакции; возвращает, что поменялось.
 */
const fixUnits: Handler = async token =>
  tx(async c => {
    const user = await requireUser(token, c);
    requirePermission(user, 'catalogTerms');
    requirePermission(user, catalogPermissionFor('dish'));
    requirePermission(user, catalogPermissionFor('product'));
    const items = (await query('select id, kind, category, name, unit, tech_card from catalog order by seq', [], c)).map(row => ({
      id: row.id,
      kind: row.kind,
      category: row.category,
      name: row.name,
      unit: row.unit,
      techCard: row.tech_card ?? undefined,
    }));
    const terms = (await query('select type, name from catalog_terms', [], c)) as {type: 'unit' | 'category'; name: string}[];
    const plan = planUnitFix(items, terms);
    for (const change of plan.changes) {
      if (change.convert) {
        await c.query(
          'update catalog set unit = $2, stock = case when stock is null then null else round((stock / 1000)::numeric, 3)::double precision end, cost_price = case when cost_price is null then null else cost_price * 1000 end where id = $1',
          [change.id, change.to],
        );
      } else {
        await c.query('update catalog set unit = $2 where id = $1', [change.id, change.to]);
      }
    }
    for (const name of plan.unusedTerms) await c.query("delete from catalog_terms where type = 'unit' and name = $1", [name]);
    for (const name of plan.missingTerms) await c.query("insert into catalog_terms (type, kind, name) values ('unit', null, $1)", [name]);
    return {changed: plan.changes.length, skipped: plan.skipped.length, removedTerms: plan.unusedTerms.length};
  });

// ── Портфолио для лендинга ──

export const PORTFOLIO_CATEGORIES = [
  {id: 'wedding', label: 'Свадьбы'},
  {id: 'corporate', label: 'Корпоративы'},
  {id: 'buffet', label: 'Фуршеты'},
  {id: 'banquet', label: 'Банкеты'},
  {id: 'coffee_break', label: 'Кофе-брейки'},
  {id: 'dishes', label: 'Блюда'},
];

const listPortfolio: Handler = async token => {
  requirePermission(await requireUser(token), 'portfolio');
  const rows = await query('select * from portfolio order by seq desc');
  return rows.map(row => {
    const {imagePath, ...rest} = toApp(row) as Row;
    return {...rest, hidden: Boolean(rest.hidden), image: publicUrl(imagePath)};
  });
};

/** Новое фото (приходит data URL) или правка категории, подписи и видимости существующего. */
const savePortfolio: Handler = async (token, {id, category, title, hidden, image}) =>
  tx(async c => {
    requirePermission(await requireUser(token, c), 'portfolio');
    if (typeof id !== 'string' || !id) throw new UserError('Некорректные данные');
    if (!PORTFOLIO_CATEGORIES.some(item => item.id === category)) throw new UserError('Выберите категорию');
    const existing = await byId(c, SPECS.portfolio, id);
    if (!existing && typeof image !== 'string') throw new UserError('Выберите фото');
    const file = typeof image === 'string' ? await resolveImage('portfolio/', id, image, existing?.image_path ?? null) : null;
    await upsert(c, SPECS.portfolio, {
      id,
      category,
      title: String(title ?? '').trim().slice(0, 120),
      hidden: Boolean(hidden),
      imagePath: file?.path ?? existing?.image_path,
      createdAt: existing?.created_at ?? todayOnServer(),
    });
    return file?.obsolete ?? null;
  }).then(removeFile);

const removePortfolio: Handler = async (token, {id}) => {
  const path = await tx(async c => {
    requirePermission(await requireUser(token, c), 'portfolio');
    const row = await byId(c, SPECS.portfolio, id);
    await c.query('delete from portfolio where id = $1', [id]);
    return (row?.image_path as string | undefined) ?? null;
  });
  await removeFile(path);
};

// ── Касса и склад ──

const categoryById = (c: Parameters<typeof query>[2], id: string) => byId(c as never, SPECS.financeCategories, id);

const createOperation: Handler = async (token, {row}) =>
  tx(async c => {
    const user = await requireUser(token, c);
    requirePermission(user, row.kind === 'income' ? 'financeIncome' : 'financeExpense');
    checkDate(row.date);
    if (!(row.amount > 0)) throw new UserError('Сумма должна быть больше нуля');
    if (await byId(c, SPECS.finance, row.id)) throw new UserError('Операция уже сохранена');
    await ensureDefaultCategories(c);
    const category = await categoryById(c, row.categoryId);
    if (!category || category.archived) throw new UserError('Выберите категорию');
    if (category.kind !== row.kind) throw new UserError('Категория не подходит к типу операции');
    if (category.system === 'purchase') throw new UserError('Закупку для склада оформляйте в «Приходе товара»');
    if (category.system === 'event-payment' && !row.eventId) throw new UserError('Выберите заказ, за который оплата');
    if (row.eventId && !(await byId(c, SPECS.events, row.eventId))) throw new UserError('Заказ не найден');
    await upsert(c, SPECS.finance, {
      ...row,
      eventId: row.eventId ?? null,
      amount: Math.round(row.amount),
      counterparty: String(row.counterparty).trim(),
      comment: String(row.comment).trim(),
      number: await nextNumber(c, DOC_PREFIX[row.kind as 'income' | 'expense']),
      source: 'manual',
      stockDocId: null,
      status: 'posted',
      createdBy: user.id,
      createdAt: todayOnServer(),
    });
  });

/** Правка внесённой руками операции; номер, тип и статус не меняются. */
const updateOperation: Handler = async (token, {id, patch: p}) =>
  tx(async c => {
    const user = await requireUser(token, c);
    const op = await byId(c, SPECS.finance, id);
    if (!op) throw new UserError('Операция не найдена');
    requirePermission(user, op.kind === 'income' ? 'financeIncome' : 'financeExpense');
    if (op.status !== 'posted') throw new UserError('Отменённую операцию изменить нельзя');
    if (op.source !== 'manual') throw new UserError('Этот расход создан приходом товара — меняйте сам приход');
    checkDate(p.date);
    if (!(p.amount > 0)) throw new UserError('Сумма должна быть больше нуля');
    const category = await categoryById(c, p.categoryId);
    if (!category || category.archived || category.kind !== op.kind) throw new UserError('Выберите категорию');
    if (category.system === 'purchase') throw new UserError('Закупку для склада оформляйте в «Приходе товара»');
    if (category.system === 'event-payment' && !p.eventId) throw new UserError('Выберите заказ, за который оплата');
    await patch(c, SPECS.finance, id, {
      date: p.date,
      amount: Math.round(p.amount),
      category_id: p.categoryId,
      event_id: p.eventId ?? null,
      counterparty: String(p.counterparty).trim(),
      method: p.method,
      comment: String(p.comment).trim(),
    });
  });

const cancelOperation: Handler = async (token, {id}) =>
  tx(async c => {
    const user = await requireUser(token, c);
    const op = await byId(c, SPECS.finance, id);
    if (!op) throw new UserError('Операция не найдена');
    requirePermission(user, op.kind === 'income' ? 'financeIncome' : 'financeExpense');
    if (op.status === 'cancelled') return;
    if (op.source === 'stock') throw new UserError('Этот расход создан приходом товара — отмените сам приход');
    await patch(c, SPECS.finance, id, {status: 'cancelled'});
  });

const saveCategory: Handler = async (token, {row}) =>
  tx(async c => {
    requirePermission(await requireUser(token, c), 'financeCategories');
    const name = String(row.name ?? '').trim();
    if (!name) throw new UserError('Укажите название категории');
    const existing = await categoryById(c, row.id);
    if (existing) {
      if (existing.system && row.archived) throw new UserError('Системную категорию нельзя убрать в архив');
      await patch(c, SPECS.financeCategories, row.id, {name, archived: Boolean(row.archived)});
    } else {
      await upsert(c, SPECS.financeCategories, {id: row.id, kind: row.kind, name, archived: Boolean(row.archived), system: null});
    }
  });

const stockQty = (kind: string, next: number) => round3(kind === 'product' ? next : Math.max(next, 0));

const createStockDoc: Handler = async (token, {row}) =>
  tx(async c => {
    const user = await requireUser(token, c);
    requirePermission(user, row.kind === 'receipt' ? 'stockReceipt' : 'stockWriteoff');
    checkDate(row.date);
    if (!Array.isArray(row.lines) || row.lines.length === 0) throw new UserError('Добавьте хотя бы одну позицию');
    if (await byId(c, SPECS.stockDocs, row.id)) throw new UserError('Документ уже сохранён');

    // Сначала проверяем все строки, потом меняем остатки: документ проводится целиком или никак.
    const items: {item: Row; line: Row}[] = [];
    for (const line of row.lines) {
      if (!Number.isFinite(line.qty) || line.qty <= 0) throw new UserError('Количество должно быть больше нуля');
      if (line.unitCost < 0) throw new UserError('Цена закупки не может быть отрицательной');
      const item = await byId(c, SPECS.catalog, line.itemId);
      if (!item || item.stock === null) throw new UserError('Позиция не найдена или не хранится на складе');
      // Продукты считаются в кг и литрах, поэтому количество дробное (до грамма); прочее — штуки.
      if (item.kind === 'product' ? round3(line.qty) !== line.qty : !Number.isInteger(line.qty)) {
        throw new UserError(
          item.kind === 'product'
            ? 'Количество продукта указывается с точностью до 0,001'
            : 'Количество должно быть целым и больше нуля',
        );
      }
      // Продукты можно списать в минус (интерфейс спрашивает подтверждение); остальное — только в пределах остатка.
      if (row.kind === 'writeoff' && item.kind !== 'product' && line.qty > item.stock) {
        throw new UserError(`Нельзя списать ${line.qty}: на складе «${item.name}» только ${item.stock}`);
      }
      items.push({item, line});
    }
    const ids = row.lines.map((line: Row) => line.itemId);
    if (new Set(ids).size !== ids.length) throw new UserError('Каждая позиция должна быть в документе один раз');

    for (const {item, line} of items) {
      const delta = row.kind === 'receipt' ? line.qty : -line.qty;
      const fields: Row = {stock: stockQty(item.kind, (item.stock ?? 0) + delta)};
      // Себестоимость продукта — средневзвешенная по приходам: (остаток × старая + приход × новая) / сумма.
      if (row.kind === 'receipt' && item.kind === 'product' && line.unitCost > 0) {
        const have = Math.max(item.stock ?? 0, 0);
        const old = item.cost_price ?? line.unitCost;
        fields.cost_price = Math.round(((have * old + line.qty * line.unitCost) / (have + line.qty)) * 100) / 100;
      }
      await patch(c, SPECS.catalog, item.id, fields);
    }

    const number = await nextNumber(c, DOC_PREFIX[row.kind as 'receipt' | 'writeoff']);
    const today = todayOnServer();
    let financeId: string | null = null;
    const total = row.lines.reduce((sum: number, line: Row) => sum + line.qty * line.unitCost, 0);
    if (row.kind === 'receipt' && total > 0) {
      await ensureDefaultCategories(c);
      financeId = `fin-${row.id}`;
      await upsert(c, SPECS.finance, {
        id: financeId,
        number: await nextNumber(c, DOC_PREFIX.expense),
        kind: 'expense',
        date: row.date,
        amount: Math.round(total),
        categoryId: 'cat-purchase',
        eventId: null,
        counterparty: String(row.counterparty).trim(),
        method: row.method,
        comment: `Приход товара ${number}`,
        source: 'stock',
        stockDocId: row.id,
        status: 'posted',
        createdBy: user.id,
        createdAt: today,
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
      status: 'posted',
      createdBy: user.id,
      createdAt: today,
    });
  });

/**
 * Списание продуктов по тех. картам блюд мероприятия: порции × брутто каждого продукта.
 * Один действующий документ на мероприятие. Не хватает на складе — остаток уходит в минус.
 */
const writeoffEventProducts: Handler = async (token, {eventId}) =>
  tx(async c => {
    const user = await requireUser(token, c);
    requirePermission(user, 'stockWriteoff');
    const event = await byId(c, SPECS.events, eventId);
    if (!event) throw new UserError('Мероприятие не найдено');
    if (event.status === 'draft' || event.status === 'cancelled') {
      throw new UserError('Списывать продукты можно по подтверждённому мероприятию');
    }
    const docs = (await query('select * from stock_docs', [], c)).map(row => toApp(row)) as unknown as StockDoc[];
    const done = techCardWrittenOff(eventId, docs);
    if (done) throw new UserError(`Продукты уже списаны документом ${done.number}`);

    const catalogRows = await query('select * from catalog', [], c);
    const catalog = catalogRows.map(row => toApp(row)) as unknown as CatalogItem[];
    const {needs} = eventProductNeeds(toApp(event) as unknown as CateringEvent, catalog);
    if (needs.size === 0) throw new UserError('У блюд мероприятия нет технологических карт');

    const byItem = new Map(catalog.map(item => [item.id, item]));
    const lines = [];
    for (const [productId, qty] of needs) {
      const product = byItem.get(productId);
      if (!product || product.stock === null) continue;
      await patch(c, SPECS.catalog, productId, {stock: round3(product.stock - qty)});
      lines.push({itemId: productId, qty, unitCost: product.costPrice ?? 0});
    }
    await upsert(c, SPECS.stockDocs, {
      id: `tc-${eventId}-${Date.now().toString(36)}`,
      number: await nextNumber(c, DOC_PREFIX.writeoff),
      kind: 'writeoff',
      date: todayOnServer(),
      lines,
      counterparty: '',
      reason: `${TECHCARD_REASON}: «${event.title}»`,
      comment: '',
      eventId,
      financeId: null,
      status: 'posted',
      createdBy: user.id,
      createdAt: todayOnServer(),
    });
  });

/** Отмена документа: обратное движение по складу и отмена связанного расхода. */
const cancelStockDoc: Handler = async (token, {id}) =>
  tx(async c => {
    const user = await requireUser(token, c);
    const doc = await byId(c, SPECS.stockDocs, id);
    if (!doc) throw new UserError('Документ не найден');
    requirePermission(user, doc.kind === 'receipt' ? 'stockReceipt' : 'stockWriteoff');
    if (doc.status === 'cancelled') return;

    const items: {item: Row; line: Row}[] = [];
    for (const line of doc.lines) {
      const item = await byId(c, SPECS.catalog, line.itemId);
      if (!item || item.stock === null) continue;
      // Отмена поступления уменьшает остаток: нельзя уйти в минус, если товар уже списан.
      if (doc.kind === 'receipt' && item.stock < line.qty) {
        throw new UserError(`Нельзя отменить: на складе «${item.name}» осталось ${item.stock}, а поступило ${line.qty}`);
      }
      items.push({item, line});
    }
    for (const {item, line} of items) {
      const delta = doc.kind === 'receipt' ? -line.qty : line.qty;
      await patch(c, SPECS.catalog, item.id, {stock: stockQty(item.kind, (item.stock ?? 0) + delta)});
    }
    if (doc.finance_id) await patch(c, SPECS.finance, doc.finance_id, {status: 'cancelled'});
    await patch(c, SPECS.stockDocs, id, {status: 'cancelled'});
  });

export const handlers: Record<string, Handler> = {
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
  fixUnits,
  listPortfolio,
  savePortfolio,
  removePortfolio,
  createStockDoc,
  cancelStockDoc,
  setupStaff,
  saveStaff,
  removeStaff,
  setEventStaff,
};
