import {useState} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {DrillDialog} from '../../components/DrillDialog';
import type {Drill, DrillRow} from '../../components/DrillDialog';
import {Metric} from '../../components/Metric';
import {PageFrame} from '../../components/PageFrame';
import {PeriodPicker, inPeriod, periodFor} from '../../components/PeriodPicker';
import type {Period} from '../../components/PeriodPicker';
import {PAYMENT_METHOD_LABEL, formatDateShort, money, posted} from '../../lib/format';
import {COUNTED, eventPaymentsHref, guestsWord, operationHref, orderRows, orderTotals} from '../../lib/stats';
import type {OrderRow} from '../../lib/stats';
import {useStore} from '../../lib/store';

/**
 * Статистика за период — нарочно простая: четыре цифры и список заказов.
 * Заказы берутся по дате мероприятия (без черновиков и отменённых);
 * «Оплачено» — все оплаты клиента по этим заказам, «Осталось получить» — их долг.
 * Каждая цифра нажимается и показывает документы, из которых сложилась.
 */
export default function FinanceReport() {
  const {finance, events, catalog, clients} = useStore();
  const [period, setPeriod] = useState<Period>(() => periodFor('this_month'));
  const [drill, setDrill] = useState<Drill | null>(null);

  const counted = events.filter(event => inPeriod(period, event.date) && COUNTED.includes(event.status));
  const rows = orderRows(counted, catalog, finance, clients);
  const totals = orderTotals(rows);
  const knownClients = new Set(clients.map(client => client.id));

  // Оплаты по заказам периода — документы, из которых сложилось «Оплачено».
  const ids = new Set(rows.map(row => row.id));
  const titleOf = new Map(rows.map(row => [row.id, row.title]));
  const payments = posted(finance)
    .filter(op => op.kind === 'income' && op.eventId && ids.has(op.eventId))
    .sort((a, b) => a.date.localeCompare(b.date));

  const orderDrillRow = (row: OrderRow, amount: number | null): DrillRow => ({
    id: row.id,
    title: row.title,
    details: [formatDateShort(row.date), row.client, `${row.guests} ${guestsWord(row.guests)}`].join(' · '),
    amount,
    href: `/events/${row.id}`,
  });

  const drills = {
    count: (): Drill => ({
      title: `Заказов: ${rows.length}`,
      explain: 'Подтверждённые, идущие и проведённые заказы с датой мероприятия в этом периоде.',
      rows: rows.map(row => orderDrillRow(row, null)),
    }),
    total: (): Drill => ({
      title: 'На сумму',
      explain: 'Сумма смет этих заказов.',
      rows: rows.map(row => orderDrillRow(row, row.total)),
      total: totals.total,
    }),
    paid: (): Drill => ({
      title: 'Оплачено',
      explain: 'Все проведённые оплаты клиентов по заказам этого периода.',
      rows: payments.map(op => ({
        id: op.id,
        title: `${op.number} · ${titleOf.get(op.eventId ?? '') ?? 'заказ'}`,
        details: [formatDateShort(op.date), PAYMENT_METHOD_LABEL[op.method], op.counterparty].filter(Boolean).join(' · '),
        amount: op.amount,
        href: operationHref(op),
      })),
      total: payments.reduce((s, op) => s + op.amount, 0),
    }),
    due: (): Drill => ({
      title: 'Осталось получить',
      explain: 'Заказы, по которым клиент заплатил меньше сметы: сумма по смете минус оплаты.',
      rows: rows.filter(row => row.due > 0).map(row => orderDrillRow(row, row.due)),
      total: totals.due,
    }),
  };

  const columns: TableColumn<OrderRow>[] = [
    {
      key: 'title',
      header: 'Заказ',
      width: proportional(3, {minWidth: 200}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Link href={`/events/${row.id}`}>{row.title}</Link>
          <Text type="supporting" color="secondary">
            {formatDateShort(row.date)} · {row.guests} {guestsWord(row.guests)}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'client',
      header: 'Клиент',
      width: proportional(2, {minWidth: 140}),
      renderCell: row =>
        knownClients.has(row.clientId) ? <Link href={`/clients/${row.clientId}`}>{row.client}</Link> : row.client,
    },
    {
      key: 'total',
      header: 'Сумма',
      width: pixel(140),
      align: 'end',
      renderCell: row => <Link href={`/events/${row.id}`}>{money(row.total)}</Link>,
    },
    {
      key: 'paid',
      header: 'Оплачено',
      width: pixel(140),
      align: 'end',
      renderCell: row => (row.paid > 0 ? <Link href={eventPaymentsHref(row.id)}>{money(row.paid)}</Link> : money(0)),
    },
    {
      key: 'due',
      header: 'Осталось',
      width: pixel(140),
      align: 'end',
      renderCell: row =>
        row.due > 0 ? (
          <Text type="body" weight="semibold" hasTabularNumbers>
            {money(row.due)}
          </Text>
        ) : (
          'оплачен'
        ),
    },
  ];

  return (
    <PageFrame title="Статистика" subtitle="Нажмите на цифру, чтобы увидеть документы, из которых она сложилась">
      <PeriodPicker value={period} onChange={setPeriod} />

      <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
        <Metric
          label="Заказов"
          value={String(rows.length)}
          hint={`${totals.guests} ${guestsWord(totals.guests)}`}
          onClick={() => setDrill(drills.count())}
        />
        <Metric
          label="На сумму"
          value={money(totals.total)}
          hint="по сметам заказов"
          onClick={() => setDrill(drills.total())}
        />
        <Metric
          label="Оплачено"
          value={money(totals.paid)}
          hint={`документов оплаты: ${payments.length}`}
          onClick={() => setDrill(drills.paid())}
        />
        <Metric
          label="Осталось получить"
          value={money(totals.due)}
          hint="клиенты ещё должны"
          onClick={() => setDrill(drills.due())}
        />
      </Grid>

      <Card padding={0}>
        {rows.length > 0 ? (
          <Table data={rows} columns={columns} idKey="id" hasHover />
        ) : (
          <EmptyState isCompact title="За этот период заказов нет" />
        )}
      </Card>
      <Text type="supporting" color="secondary">
        Черновики и отменённые заказы не считаются. Сумма ведёт в заказ, оплата — в документы оплаты по нему.
      </Text>

      <DrillDialog drill={drill} onClose={() => setDrill(null)} />
    </PageFrame>
  );
}
