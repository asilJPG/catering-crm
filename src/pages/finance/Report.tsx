import {useEffect, useMemo, useState} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Selector} from '@astryxdesign/core/Selector';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {Metric} from '../../components/Metric';
import {PageFrame} from '../../components/PageFrame';
import {PeriodPicker, inPeriod, periodFor} from '../../components/PeriodPicker';
import type {Period} from '../../components/PeriodPicker';
import {EVENT_STATUS, eventTotals, formatDate, formatDateShort, paidFor, posted} from '../../lib/format';
import {
  COUNTED,
  UNIT_OPTIONS,
  guestsWord,
  makeFormatter,
  orderRows,
  orderTotals,
  ordersWord,
  readUnit,
  saveUnit,
} from '../../lib/stats';
import type {MoneyUnit, OrderRow} from '../../lib/stats';
import {useStore} from '../../lib/store';
import type {FinanceOperation} from '../../lib/types';

type DebtorRow = {
  id: string;
  clientId: string;
  name: string;
  phone: string;
  orders: number;
  total: number;
  paid: number;
  due: number;
};

const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');
const sum = (rows: FinanceOperation[]) => rows.reduce((s, op) => s + op.amount, 0);

/**
 * Статистика кейтеринга за период.
 * Деньги в кассе (поступило и потрачено) — по дате документа.
 * Заказы, их суммы и долги клиентов — по дате мероприятия; «оплачено» = все оплаты по заказу.
 */
export default function FinanceReport() {
  const {finance, events, catalog, clients, orders} = useStore();
  const [period, setPeriod] = useState<Period>(() => periodFor('this_month'));
  const [unit, setUnit] = useState<MoneyUnit>(readUnit);

  useEffect(() => saveUnit(unit), [unit]);
  const fmt = useMemo(() => makeFormatter(unit), [unit]);

  // ── Касса за период ──
  const ops = posted(finance).filter(op => inPeriod(period, op.date));
  const received = sum(ops.filter(op => op.kind === 'income'));
  const spent = sum(ops.filter(op => op.kind === 'expense'));

  // ── Заказы за период (по дате мероприятия) ──
  const periodEvents = events.filter(event => inPeriod(period, event.date));
  const counted = periodEvents.filter(event => COUNTED.includes(event.status));
  const drafts = periodEvents.filter(event => event.status === 'draft').length;
  const cancelled = periodEvents.filter(event => event.status === 'cancelled').length;
  const doneCount = counted.filter(event => event.status === 'done').length;
  const requests = orders.filter(order => inPeriod(period, order.createdAt));
  const converted = requests.filter(order => order.status === 'converted').length;

  const rows = orderRows(counted, catalog, finance, clients);
  const totals = orderTotals(rows);

  // Долг по всем заказам за всё время — для сравнения с периодом.
  const allDebt = events
    .filter(event => COUNTED.includes(event.status))
    .reduce((s, event) => s + Math.max(eventTotals(event, catalog, paidFor(event.id, finance)).due, 0), 0);

  // Должники: остаток по заказам периода, по клиентам.
  const clientById = new Map(clients.map(client => [client.id, client]));
  const debtorMap = new Map<string, DebtorRow>();
  for (const row of rows) {
    if (row.due <= 0) continue;
    const key = row.clientId || row.id;
    const client = clientById.get(row.clientId);
    const current = debtorMap.get(key) ?? {
      id: key,
      clientId: client ? client.id : '',
      name: client?.name ?? row.client,
      phone: client?.phone ?? '',
      orders: 0,
      total: 0,
      paid: 0,
      due: 0,
    };
    current.orders += 1;
    current.total += row.total;
    current.paid += Math.min(row.paid, row.total);
    current.due += row.due;
    debtorMap.set(key, current);
  }
  const debtors = [...debtorMap.values()].sort((a, b) => b.due - a.due);

  const clientLink = (clientId: string, name: string) =>
    clientId ? <Link href={`/clients/${clientId}`}>{name}</Link> : <Text type="body">{name}</Text>;

  const orderColumns: TableColumn<OrderRow>[] = [
    {
      key: 'title',
      header: 'Заказ',
      width: proportional(3, {minWidth: 220}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Link href={`/events/${row.id}`}>{row.title}</Link>
          <Text type="supporting" color="secondary">
            {[formatDateShort(row.date), row.format, EVENT_STATUS[row.status].label.toLowerCase()]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'client',
      header: 'Клиент',
      width: proportional(2, {minWidth: 140}),
      renderCell: row => clientLink(clientById.has(row.clientId) ? row.clientId : '', row.client),
    },
    {key: 'guests', header: 'Гостей', width: pixel(80), align: 'end'},
    {key: 'total', header: 'Сумма заказа', width: pixel(150), align: 'end', renderCell: row => fmt(row.total)},
    {key: 'paid', header: 'Оплачено', width: pixel(140), align: 'end', renderCell: row => fmt(row.paid)},
    {
      key: 'due',
      header: 'Осталось',
      width: pixel(130),
      align: 'end',
      renderCell: row => (row.due > 0 ? fmt(row.due) : '—'),
    },
  ];

  const debtorColumns: TableColumn<DebtorRow>[] = [
    {
      key: 'name',
      header: 'Клиент',
      width: proportional(2, {minWidth: 180}),
      renderCell: row => (
        <VStack gap={0.5}>
          {clientLink(row.clientId, row.name)}
          <Text type="supporting" color="secondary">
            {[row.phone, `${row.orders} ${ordersWord(row.orders)}`].filter(Boolean).join(' · ')}
          </Text>
        </VStack>
      ),
    },
    {key: 'total', header: 'Сумма заказов', width: pixel(150), align: 'end', renderCell: row => fmt(row.total)},
    {key: 'paid', header: 'Оплачено', width: pixel(130), align: 'end', renderCell: row => fmt(row.paid)},
    {
      key: 'due',
      header: 'Осталось',
      width: pixel(130),
      align: 'end',
      renderCell: row => (
        <Text type="body" weight="semibold" hasTabularNumbers>
          {fmt(row.due)}
        </Text>
      ),
    },
  ];

  const countHint = [
    `${totals.guests} ${guestsWord(totals.guests)}`,
    doneCount > 0 ? `проведено ${doneCount}` : '',
    drafts > 0 ? `черновиков ${drafts}` : '',
    cancelled > 0 ? `отменено ${cancelled}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const periodLabel =
    period.from === period.to ? formatDate(period.from) : `${formatDate(period.from)} — ${formatDate(period.to)}`;

  return (
    <PageFrame
      title="Статистика"
      subtitle={`Заказы, деньги и долги клиентов · ${periodLabel}`}
      actions={
        <Selector
          label="Суммы в"
          isLabelHidden
          width={150}
          options={UNIT_OPTIONS}
          value={unit}
          onChange={value => setUnit(value as MoneyUnit)}
        />
      }>
      <Card>
        <PeriodPicker value={period} onChange={setPeriod} />
      </Card>

      <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
        <Metric label="Заказов" value={String(counted.length)} hint={countHint} />
        <Metric label="Поступило денег" value={fmt(received)} hint="оплаты клиентов и другие приходы в кассу" />
        <Metric label="Потрачено" value={fmt(spent)} hint="все расходы из кассы" />
        <Metric
          label="Прибыль"
          value={fmt(received - spent)}
          hint={
            received > 0
              ? `поступило минус потрачено · ${Math.round(((received - spent) / received) * 100)}%`
              : 'поступило минус потрачено'
          }
        />
      </Grid>

      <VStack gap={3}>
        <Heading level={3}>Заказы</Heading>
        <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
          <Metric
            label="Средний чек"
            value={fmt(totals.avgCheck)}
            hint={totals.guests > 0 ? `${fmt(totals.total / totals.guests)} на гостя` : undefined}
          />
          <Metric
            label="Онлайн-заявки"
            value={String(requests.length)}
            hint={
              requests.length > 0
                ? `стали заказом ${converted} (${share(converted, requests.length)})`
                : 'за период заявок нет'
            }
          />
        </Grid>
        <Card>
          {rows.length > 0 ? (
            <Table data={rows} columns={orderColumns} idKey="id" density="compact" hasHover />
          ) : (
            <EmptyState isCompact title="За этот период заказов нет" />
          )}
        </Card>
      </VStack>

      <VStack gap={3}>
        <Heading level={3}>Оплаты клиентов</Heading>
        <Text type="supporting" color="secondary">
          По заказам за период: на сколько заказали, сколько уже заплатили и сколько ещё должны.
        </Text>
        <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
          <Metric
            label="Сумма заказов"
            value={fmt(totals.total)}
            hint={`${rows.length} ${ordersWord(rows.length)} по смете`}
          />
          <Metric
            label="Клиенты оплатили"
            value={fmt(totals.paid)}
            hint={`${share(totals.paid, totals.total)} от суммы заказов`}
          />
          <Metric
            label="Осталось получить"
            value={fmt(totals.due)}
            hint={`а по всем заказам за всё время: ${fmt(allDebt)}`}
          />
        </Grid>
        <Card>
          <VStack gap={3}>
            <Heading level={4}>Кто должен</Heading>
            {debtors.length > 0 ? (
              <Table data={debtors} columns={debtorColumns} idKey="id" density="compact" hasHover />
            ) : (
              <Text type="supporting" color="secondary">
                По заказам этого периода всё оплачено.
              </Text>
            )}
          </VStack>
        </Card>
      </VStack>
    </PageFrame>
  );
}
