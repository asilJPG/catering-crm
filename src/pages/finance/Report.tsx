import {useState} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {Metric} from '../../components/Metric';
import {PageFrame} from '../../components/PageFrame';
import {PeriodPicker, inPeriod, periodFor} from '../../components/PeriodPicker';
import type {Period} from '../../components/PeriodPicker';
import {formatDateShort, money} from '../../lib/format';
import {COUNTED, guestsWord, orderRows, orderTotals} from '../../lib/stats';
import type {OrderRow} from '../../lib/stats';
import {useStore} from '../../lib/store';

/**
 * Статистика за период — нарочно простая: четыре цифры и список заказов.
 * Заказы берутся по дате мероприятия (без черновиков и отменённых);
 * «Оплачено» — все оплаты клиента по этим заказам, «Осталось получить» — их долг.
 */
export default function FinanceReport() {
  const {finance, events, catalog, clients} = useStore();
  const [period, setPeriod] = useState<Period>(() => periodFor('this_month'));

  const counted = events.filter(event => inPeriod(period, event.date) && COUNTED.includes(event.status));
  const rows = orderRows(counted, catalog, finance, clients);
  const totals = orderTotals(rows);
  const knownClients = new Set(clients.map(client => client.id));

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
    {key: 'total', header: 'Сумма', width: pixel(140), align: 'end', renderCell: row => money(row.total)},
    {key: 'paid', header: 'Оплачено', width: pixel(140), align: 'end', renderCell: row => money(row.paid)},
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
    <PageFrame title="Статистика" subtitle="Сколько заказов, на какую сумму, сколько заплатили и сколько должны">
      <Card>
        <PeriodPicker value={period} onChange={setPeriod} />
      </Card>

      <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
        <Metric label="Заказов" value={String(rows.length)} hint={`${totals.guests} ${guestsWord(totals.guests)}`} />
        <Metric label="На сумму" value={money(totals.total)} hint="по сметам заказов" />
        <Metric label="Оплачено" value={money(totals.paid)} hint="клиенты уже заплатили" />
        <Metric label="Осталось получить" value={money(totals.due)} hint="клиенты ещё должны" />
      </Grid>

      <Card padding={0}>
        {rows.length > 0 ? (
          <Table data={rows} columns={columns} idKey="id" hasHover />
        ) : (
          <EmptyState isCompact title="За этот период заказов нет" />
        )}
      </Card>
      <Text type="supporting" color="secondary">
        Черновики и отменённые заказы не считаются.
      </Text>
    </PageFrame>
  );
}
