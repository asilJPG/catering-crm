import type {
  CatalogItem,
  CatalogTerm,
  DocStatus,
  FinanceOperation,
  Kit,
  MenuFormat,
  MoneyKind,
  PaymentMethod,
  Reservation,
  StockDoc,
  StockDocKind,
  CateringEvent,
  EventFormat,
  EventStatus,
  ItemKind,
  SellKind,
  OrderStatus,
} from './types';

/** Валюта всей CRM — меняется в одном месте. */
export const CURRENCY = 'сум';

const numberFormat = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 0});

export function money(value: number): string {
  return `${numberFormat.format(Math.round(value))} ${CURRENCY}`;
}

export function formatDate(iso: string): string {
  if (!iso) return '—';
  const date = new Date(`${iso}T00:00:00`);
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatDateShort(iso: string): string {
  if (!iso) return '—';
  const date = new Date(`${iso}T00:00:00`);
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
    weekday: 'short',
  });
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function addDaysISO(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const KIND_LABEL: Record<ItemKind, string> = {
  dish: 'Блюда и напитки',
  furniture: 'Мебель',
  equipment: 'Посуда и оборудование',
  service: 'Персонал и услуги',
  product: 'Продукты',
};

/** Виды, которые продаются и попадают в смету (продукты — нет). */
export const KIND_ORDER: SellKind[] = [
  'dish',
  'furniture',
  'equipment',
  'service',
];

export const FORMAT_LABEL: Record<EventFormat, string> = {
  banquet: 'Банкет',
  buffet: 'Фуршет',
  coffee_break: 'Кофе-брейк',
  wedding: 'Свадьба',
  corporate: 'Корпоратив',
  bbq: 'Барбекю',
};

/** Форматы, по которым делится меню: банкет, фуршет, кофе-брейк. */
export const MENU_FORMATS: MenuFormat[] = ['banquet', 'buffet', 'coffee_break'];

/**
 * Форматы блюда. Если поле никогда не заполняли (старые блюда), считаем, что блюдо подходит ко всем
 * форматам: так меню на сайте не пустеет после выкладки. Явный пустой список — «не показывать на сайте».
 */
export const dishFormats = (item: Pick<CatalogItem, 'formats'>): MenuFormat[] =>
  item.formats ?? MENU_FORMATS;

export const FORMAT_OPTIONS = (
  Object.keys(FORMAT_LABEL) as EventFormat[]
).map(value => ({value, label: FORMAT_LABEL[value]}));

type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

export const EVENT_STATUS: Record<EventStatus, {label: string; tone: BadgeTone}> =
  {
    draft: {label: 'Черновик', tone: 'neutral'},
    confirmed: {label: 'Подтверждено', tone: 'info'},
    in_progress: {label: 'В работе', tone: 'warning'},
    done: {label: 'Проведено', tone: 'success'},
    cancelled: {label: 'Отменено', tone: 'error'},
  };

export const EVENT_STATUS_OPTIONS = (
  Object.keys(EVENT_STATUS) as EventStatus[]
).map(value => ({value, label: EVENT_STATUS[value].label}));

export const ORDER_STATUS: Record<OrderStatus, {label: string; tone: BadgeTone}> =
  {
    new: {label: 'Новая', tone: 'info'},
    in_work: {label: 'В работе', tone: 'warning'},
    converted: {label: 'Мероприятие создано', tone: 'success'},
    rejected: {label: 'Отказ', tone: 'error'},
  };

export type EventTotals = {
  byKind: Record<SellKind, number>;
  subtotal: number;
  discountAmount: number;
  /** Обслуживание: процент от суммы после скидки. */
  serviceAmount: number;
  total: number;
  perGuest: number;
  due: number;
};

/** Обслуживание по умолчанию для нового мероприятия, %. */
export const DEFAULT_SERVICE_FEE = 20;

/**
 * Смета мероприятия. `paid` — сумма проведённых приходов по нему (см. `paidFor`):
 * оплаты ведутся в кассе, поле `prepaid` больше не используется.
 */
export function eventTotals(
  event: Pick<CateringEvent, 'lines' | 'discount' | 'serviceFee' | 'guests'>,
  catalog: CatalogItem[],
  paid = 0,
): EventTotals {
  const byId = new Map(catalog.map(item => [item.id, item]));
  const byKind: Record<SellKind, number> = {
    dish: 0,
    furniture: 0,
    equipment: 0,
    service: 0,
  };
  for (const line of event.lines) {
    const item = byId.get(line.itemId);
    if (item && item.kind !== 'product') byKind[item.kind] += item.price * line.qty;
  }
  const subtotal = KIND_ORDER.reduce((sum, kind) => sum + byKind[kind], 0);
  const discountAmount = (subtotal * (event.discount || 0)) / 100;
  const serviceAmount = ((subtotal - discountAmount) * (event.serviceFee || 0)) / 100;
  const total = subtotal - discountAmount + serviceAmount;
  return {
    byKind,
    subtotal,
    discountAmount,
    serviceAmount,
    total,
    perGuest: event.guests > 0 ? total / event.guests : 0,
    due: total - paid,
  };
}

/** Статусы, при которых мероприятие занимает позиции на складе. */
export const RESERVING_STATUSES: EventStatus[] = ['confirmed', 'in_progress'];

export const isReserving = (status: EventStatus) =>
  RESERVING_STATUSES.includes(status);

export const eventEnd = (event: Pick<CateringEvent, 'date' | 'endDate'>) =>
  event.endDate && event.endDate >= event.date ? event.endDate : event.date;

function daysBetween(start: string, end: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  // Защита от опечатки в годе: не считаем больше двух месяцев.
  while (cursor <= last && days.length < 62) {
    days.push(toISODate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

/** Занятость склада по подтверждённым мероприятиям: по строке на каждую позицию. */
export function reservationsFromEvents(events: CateringEvent[]): Reservation[] {
  return events
    .filter(event => isReserving(event.status))
    .flatMap(event =>
      event.lines.map(line => ({
        eventId: event.id,
        itemId: line.itemId,
        qty: line.qty,
        date: event.date,
        endDate: eventEnd(event),
      })),
    );
}

/** Сколько единиц позиции занято подтверждёнными мероприятиями в конкретный день. */
export function reservedOnDay(
  reservations: Reservation[],
  itemId: string,
  day: string,
  excludeEventId?: string,
): number {
  let reserved = 0;
  for (const entry of reservations) {
    if (entry.itemId !== itemId || entry.eventId === excludeEventId) continue;
    if (day >= entry.date && day <= entry.endDate) reserved += entry.qty;
  }
  return reserved;
}

/**
 * Сколько единиц можно взять на период: остаток на складе минус самый загруженный день
 * периода среди других подтверждённых мероприятий. Для блюд и услуг склад не считается.
 */
export function freeStock(
  item: CatalogItem,
  reservations: Reservation[],
  start: string,
  end: string,
  excludeEventId?: string,
): number | null {
  if (item.stock === null) return null;
  let peak = 0;
  for (const day of daysBetween(start, end || start)) {
    peak = Math.max(peak, reservedOnDay(reservations, item.id, day, excludeEventId));
  }
  return item.stock - peak;
}

/** Позиции мероприятия, которых не хватает на складе на его даты. */
export function shortagesFor(
  event: CateringEvent,
  reservations: Reservation[],
  catalog: CatalogItem[],
): string[] {
  const byId = new Map(catalog.map(item => [item.id, item]));
  return event.lines.flatMap(line => {
    const item = byId.get(line.itemId);
    if (!item) return [];
    const free = freeStock(item, reservations, event.date, eventEnd(event), event.id);
    return free !== null && line.qty > free
      ? [`${item.name}: нужно ${line.qty}, свободно ${Math.max(free, 0)}`]
      : [];
  });
}

/** Стоимость комплекта — сумма его позиций. */
export function kitPrice(kit: Kit, catalog: CatalogItem[]): number {
  const byId = new Map(catalog.map(item => [item.id, item]));
  return kit.items.reduce(
    (sum, entry) => sum + (byId.get(entry.itemId)?.price ?? 0) * entry.qty,
    0,
  );
}

// ── Учёт ──

export const MONEY_KIND_LABEL: Record<MoneyKind, string> = {
  income: 'Приход',
  expense: 'Расход',
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Наличные',
  card: 'Карта',
  transfer: 'Перечисление',
};

export const PAYMENT_METHOD_OPTIONS = (Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map(
  value => ({value, label: PAYMENT_METHOD_LABEL[value]}),
);

export const STOCK_DOC_LABEL: Record<StockDocKind, string> = {
  receipt: 'Приход товара',
  writeoff: 'Списание',
};

/** Проведённые операции: отменённые в суммах не участвуют. */
export const posted = <T extends {status: DocStatus}>(rows: T[]) =>
  rows.filter(row => row.status === 'posted');

/** Сколько клиент заплатил за мероприятие: проведённые приходы по нему. */
export function paidFor(eventId: string, finance: FinanceOperation[]): number {
  return posted(finance)
    .filter(op => op.kind === 'income' && op.eventId === eventId)
    .reduce((sum, op) => sum + op.amount, 0);
}

/** Расходы, отнесённые на мероприятие. */
export function expensesFor(eventId: string, finance: FinanceOperation[]): number {
  return posted(finance)
    .filter(op => op.kind === 'expense' && op.eventId === eventId)
    .reduce((sum, op) => sum + op.amount, 0);
}

/** Сумма документа склада по ценам закупки. */
export const stockDocTotal = (doc: Pick<StockDoc, 'lines'>) =>
  doc.lines.reduce((sum, line) => sum + line.qty * line.unitCost, 0);

/** Месяц в формате YYYY-MM для фильтров и отчётов. */
export const monthOf = (iso: string) => iso.slice(0, 7);

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const label = new Date(y, m - 1, 1).toLocaleDateString('ru-RU', {month: 'long', year: 'numeric'});
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Последние `count` месяцев от текущего, новые первыми. */
export function recentMonths(count = 12): string[] {
  const now = new Date();
  return Array.from({length: count}, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

/**
 * Значения справочника для выпадающего списка: записи справочника плюс всё, что уже есть у позиций
 * (так данные, внесённые до появления справочника, не теряются). Для категорий — только своего вида.
 */
export function termNames(
  catalog: Pick<CatalogItem, 'kind' | 'category' | 'unit'>[],
  terms: CatalogTerm[],
  type: CatalogTerm['type'],
  kind?: ItemKind,
): string[] {
  const names = new Set<string>();
  // `?? []`: пока сервер не обновлён, в ответе этого поля ещё нет.
  for (const term of terms ?? []) {
    if (term.type === type && (type === 'unit' || term.kind === kind)) names.add(term.name);
  }
  for (const item of catalog) {
    if (type === 'unit') names.add(item.unit);
    else if (item.kind === kind) names.add(item.category);
  }
  names.delete('');
  return [...names].sort((a, b) => a.localeCompare(b, 'ru'));
}

// ── Тех. карты и продукты ──

/**
 * Базовая единица тех. карты для продукта: граммы для «кг», миллилитры для «л», иначе штуки.
 * `factor` — сколько базовых единиц в одной единице хранения продукта.
 */
export function productBase(unit: string): {factor: number; label: string} {
  const normalized = unit.trim().toLowerCase().replace(/\./g, '');
  if (normalized === 'кг') return {factor: 1000, label: 'г'};
  if (normalized === 'л') return {factor: 1000, label: 'мл'};
  return {factor: 1, label: unit.trim() || 'шт.'};
}

/** Остатки продуктов дробные: округляем до грамма, чтобы не копились хвосты вида 0.30000000000000004. */
export const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** Себестоимость одной порции: сумма брутто каждого продукта на его себестоимость. */
export function dishCost(item: Pick<CatalogItem, 'techCard'>, byId: Map<string, CatalogItem>): number {
  return (item.techCard?.lines ?? []).reduce((sum, line) => {
    const product = byId.get(line.productId);
    if (!product) return sum;
    return sum + (line.gross / productBase(product.unit).factor) * (product.costPrice ?? 0);
  }, 0);
}

/**
 * Сколько продуктов нужно на мероприятие по тех. картам блюд: порции × брутто.
 * Ключ — id продукта, значение — количество в единицах хранения (кг, л, шт.).
 * `dishesWithoutCard` — блюда, у которых тех. карты нет (их продукты не учтены).
 */
export function eventProductNeeds(
  event: Pick<CateringEvent, 'lines'>,
  catalog: CatalogItem[],
): {needs: Map<string, number>; dishesWithoutCard: string[]} {
  const byId = new Map(catalog.map(item => [item.id, item]));
  const needs = new Map<string, number>();
  const dishesWithoutCard: string[] = [];
  for (const line of event.lines) {
    const dish = byId.get(line.itemId);
    if (!dish || dish.kind !== 'dish') continue;
    const card = dish.techCard;
    if (!card || card.lines.length === 0) {
      dishesWithoutCard.push(dish.name);
      continue;
    }
    for (const part of card.lines) {
      const product = byId.get(part.productId);
      if (!product) continue;
      const qty = (line.qty * part.gross) / productBase(product.unit).factor;
      needs.set(product.id, round3((needs.get(product.id) ?? 0) + qty));
    }
  }
  return {needs, dishesWithoutCard};
}

/** Причина списания по тех. картам: по ней находим уже сделанный документ мероприятия. */
export const TECHCARD_REASON = 'Списание по тех. картам';

/** Списаны ли уже продукты по этому мероприятию (действующий документ). */
export const techCardWrittenOff = (eventId: string, docs: StockDoc[]) =>
  docs.find(
    doc =>
      doc.kind === 'writeoff' &&
      doc.status === 'posted' &&
      doc.eventId === eventId &&
      doc.reason.startsWith(TECHCARD_REASON),
  );
