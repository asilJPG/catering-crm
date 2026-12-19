import {FORMAT_LABEL, eventTotals, expensesFor, paidFor} from './format';
import type {CatalogItem, CateringEvent, Client, EventStatus, FinanceOperation} from './types';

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

/** Итоги по строкам заказов: сумма по смете, сколько оплачено (все оплаты) и остаток. */
export function orderTotals(rows: OrderRow[]) {
  const total = rows.reduce((s, row) => s + row.total, 0);
  const paid = rows.reduce((s, row) => s + row.paid, 0);
  const due = rows.reduce((s, row) => s + row.due, 0);
  const guests = rows.reduce((s, row) => s + row.guests, 0);
  return {total, paid, due, guests, avgCheck: rows.length > 0 ? total / rows.length : 0};
}

// ── Расшифровка цифр: из каких документов они сложились ──

/** Адрес документа кассы: журнал доходов или расходов, отфильтрованный до этого документа. */
export const operationHref = (op: Pick<FinanceOperation, 'id' | 'kind'>) =>
  `/finance/${op.kind === 'income' ? 'income' : 'expenses'}?doc=${encodeURIComponent(op.id)}`;

/** Журнал доходов по одному заказу. */
export const eventPaymentsHref = (eventId: string) => `/finance/income?event=${encodeURIComponent(eventId)}`;

/** Карточка позиции каталога: раздел по виду позиции и ?item=<id>, чтобы она сразу открылась. */
export function catalogItemHref(item: Pick<CatalogItem, 'id' | 'kind'>): string {
  const section =
    item.kind === 'dish'
      ? 'menu'
      : item.kind === 'product'
        ? 'products'
        : item.kind === 'service'
          ? 'services'
          : 'rental';
  return `/catalog/${section}?item=${encodeURIComponent(item.id)}`;
}
