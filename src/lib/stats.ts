import {CURRENCY, FORMAT_LABEL, eventTotals, expensesFor, paidFor} from './format';
import type {CatalogItem, CateringEvent, Client, EventStatus, FinanceOperation} from './types';

// ── Единицы сумм в статистике ──

export type MoneyUnit = 'sum' | 'thousand' | 'million';

const UNIT_KEY = 'luma-stats-unit';

export const UNIT_OPTIONS: {value: MoneyUnit; label: string}[] = [
  {value: 'sum', label: CURRENCY},
  {value: 'thousand', label: `тыс. ${CURRENCY}`},
  {value: 'million', label: `млн ${CURRENCY}`},
];

const UNIT_DIVIDER: Record<MoneyUnit, number> = {sum: 1, thousand: 1_000, million: 1_000_000};
const UNIT_DIGITS: Record<MoneyUnit, number> = {sum: 0, thousand: 1, million: 2};

export function makeFormatter(unit: MoneyUnit) {
  const number = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: UNIT_DIGITS[unit],
  });
  const label = UNIT_OPTIONS.find(option => option.value === unit)?.label ?? CURRENCY;
  return (value: number) => `${number.format(value / UNIT_DIVIDER[unit])} ${label}`;
}

export function readUnit(): MoneyUnit {
  try {
    const saved = localStorage.getItem(UNIT_KEY);
    if (saved === 'sum' || saved === 'thousand' || saved === 'million') return saved;
  } catch {
    // localStorage недоступен — показываем в сумах.
  }
  return 'sum';
}

export function saveUnit(unit: MoneyUnit) {
  try {
    localStorage.setItem(UNIT_KEY, unit);
  } catch {
    // не страшно, просто не запомним выбор
  }
}

// ── Слова ──

export function plural(n: number, one: string, few: string, many: string) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export const ordersWord = (n: number) => plural(n, 'заказ', 'заказа', 'заказов');
export const guestsWord = (n: number) => plural(n, 'гость', 'гостя', 'гостей');

// ── Заказы ──

/** Заказ (мероприятие) считается в статистике, если он не черновик и не отменён. */
export const COUNTED: EventStatus[] = ['confirmed', 'in_progress', 'done'];

export type OrderRow = {
  id: string;
  title: string;
  date: string;
  clientId: string;
  client: string;
  format: string;
  status: EventStatus;
  guests: number;
  /** Сумма по смете. */
  total: number;
  /** Все проведённые оплаты клиента по заказу. */
  paid: number;
  /** Сколько клиент ещё должен. */
  due: number;
  expenses: number;
  profit: number;
};

export function orderRows(
  events: CateringEvent[],
  catalog: CatalogItem[],
  finance: FinanceOperation[],
  clients: Client[],
): OrderRow[] {
  const clientById = new Map(clients.map(client => [client.id, client]));
  return events
    .map(event => {
      const paid = paidFor(event.id, finance);
      const expenses = expensesFor(event.id, finance);
      const totals = eventTotals(event, catalog, paid);
      return {
        id: event.id,
        title: event.title,
        date: event.date,
        clientId: event.clientId,
        client: clientById.get(event.clientId)?.name ?? '—',
        format: FORMAT_LABEL[event.format] ?? '',
        status: event.status,
        guests: event.guests,
        total: totals.total,
        paid,
        due: Math.max(totals.due, 0),
        expenses,
        profit: paid - expenses,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Итоги по строкам заказов: сумма по смете, сколько оплачено (не больше сметы) и остаток. */
export function orderTotals(rows: OrderRow[]) {
  const total = rows.reduce((s, row) => s + row.total, 0);
  const paid = rows.reduce((s, row) => s + Math.min(row.paid, row.total), 0);
  const due = rows.reduce((s, row) => s + row.due, 0);
  const guests = rows.reduce((s, row) => s + row.guests, 0);
  return {total, paid, due, guests, avgCheck: rows.length > 0 ? total / rows.length : 0};
}
