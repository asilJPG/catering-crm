import {eventEnd, formatDate} from './format';
import type {CatalogItem, CateringEvent, EventStaff, StaffMember, StaffStatus} from './types';

type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

export const STAFF_STATUS: Record<StaffStatus, {label: string; tone: BadgeTone}> = {
  invited: {label: 'Позвали', tone: 'info'},
  going: {label: 'Выходит', tone: 'success'},
  declined: {label: 'Не выходит', tone: 'error'},
};

export const STAFF_STATUS_OPTIONS = (Object.keys(STAFF_STATUS) as StaffStatus[]).map(value => ({
  value,
  label: STAFF_STATUS[value].label,
}));

/** Ник без «@» и ссылки t.me — так же чистит сервер. */
export function cleanTelegram(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(www\.)?t(elegram)?\.me\//i, '')
    .replace(/^@+/, '')
    .split(/[/?\s]/)[0]
    .slice(0, 64);
}

export const telegramUrl = (nick: string) => `https://t.me/${encodeURIComponent(nick)}`;

/** Должности для выбора: позиции каталога «Персонал и услуги». */
export function positionOptions(catalog: CatalogItem[]) {
  return catalog
    .filter(item => item.kind === 'service')
    .map(item => ({value: item.id, label: item.name}))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru'));
}

export function positionName(catalog: CatalogItem[], id: string | undefined): string {
  if (!id) return '';
  return catalog.find(item => item.id === id)?.name ?? '';
}

/** Ближайшие мероприятия человека (сегодня и позже, кроме отменённых и не выходящих). */
export function upcomingFor(
  staffId: string,
  eventStaff: EventStaff[],
  events: CateringEvent[],
  today: string,
): CateringEvent[] {
  const byId = new Map(events.map(event => [event.id, event]));
  return eventStaff
    .filter(row => row.staffId === staffId && row.status !== 'declined')
    .map(row => byId.get(row.eventId))
    .filter(
      (event): event is CateringEvent =>
        !!event && event.status !== 'cancelled' && eventEnd(event) >= today,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Текст для группы персонала: что за мероприятие, когда, где, кого нужно и кто уже выходит.
 * Пока бота нет, его копируют и отправляют в группу вручную.
 */
export function groupMessage(
  event: CateringEvent,
  catalog: CatalogItem[],
  rows: EventStaff[],
  staff: StaffMember[],
): string {
  const byItem = new Map(catalog.map(item => [item.id, item]));
  const byPerson = new Map(staff.map(person => [person.id, person]));
  const dates =
    eventEnd(event) !== event.date
      ? `${formatDate(event.date)} — ${formatDate(eventEnd(event))}`
      : formatDate(event.date);
  const needs = event.lines
    .map(line => ({item: byItem.get(line.itemId), qty: line.qty}))
    .filter(entry => entry.item?.kind === 'service')
    .map(entry => `${entry.item!.name} — ${entry.qty} ${entry.item!.unit}`);

  const person = (row: EventStaff) => {
    const who = byPerson.get(row.staffId);
    if (!who) return null;
    const position = positionName(catalog, row.positionId ?? who.positionId);
    return [who.name, position ? `(${position})` : '', who.telegram ? `@${who.telegram}` : '']
      .filter(Boolean)
      .join(' ');
  };
  const list = (status: StaffStatus) =>
    rows
      .filter(row => row.status === status)
      .map(person)
      .filter(Boolean)
      .map((line, index) => `${index + 1}. ${line}`);

  const going = list('going');
  const invited = list('invited');
  return [
    event.title,
    `Дата: ${dates}, ${event.startTime}–${event.endTime}`,
    `Место: ${event.venue || 'уточняется'}`,
    `Гостей: ${event.guests}`,
    needs.length > 0 ? `\nНужно:\n${needs.map(line => `• ${line}`).join('\n')}` : '',
    going.length > 0 ? `\nВыходят:\n${going.join('\n')}` : '',
    invited.length > 0 ? `\nЖдём ответа:\n${invited.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
