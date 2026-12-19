import {useState} from 'react';
import {useParams} from 'react-router-dom';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {ArrowLeftIcon, PencilSquareIcon} from '@heroicons/react/24/outline';
import {FormDialog} from '../components/FormDialog';
import {DrillDialog} from '../components/DrillDialog';
import type {Drill, DrillRow} from '../components/DrillDialog';
import {Metric} from '../components/Metric';
import {PageFrame} from '../components/PageFrame';
import {PeriodPicker, inPeriod, periodFor} from '../components/PeriodPicker';
import type {Period} from '../components/PeriodPicker';
import {useCurrentUser} from '../lib/auth';
import {
  EVENT_STATUS,
  FORMAT_LABEL,
  KIND_LABEL,
  ORDER_STATUS,
  PAYMENT_METHOD_LABEL,
  formatDate,
  formatDateShort,
  money,
  posted,
} from '../lib/format';
import {COUNTED, guestsWord, operationHref, orderRows, orderTotals, ordersWord} from '../lib/stats';
import type {OrderRow} from '../lib/stats';
import {useStore} from '../lib/store';
import type {CateringEvent, Client, FinanceOperation, Order} from '../lib/types';
import {ClientFields} from './Clients';

type ItemRow = {id: string; name: string; kind: string; unit: string; orders: number; qty: number; amount: number};

const digits = (phone: string) => phone.replace(/\D/g, '').slice(-9);

/** Карточка клиента: его заказы, что он заказывал, оплаты и долг — за выбранный период. */
export default function ClientDetail() {
  const {clientId = ''} = useParams();
  const {clients, events, catalog, finance, orders, saveClient} = useStore();
  const {can} = useCurrentUser();
  const [period, setPeriod] = useState<Period>(() => periodFor('all'));
  const [draft, setDraft] = useState<Client | null>(null);
  const [drill, setDrill] = useState<Drill | null>(null);

  const fmt = money;

  const client = clients.find(row => row.id === clientId);
  if (!client) {
    return (
      <PageFrame title="Клиент не найден">
        <EmptyState
          title="Такого клиента нет"
          description="Возможно, его удалили или ссылка неверная."
          actions={<Button label="К списку клиентов" variant="secondary" href="/clients" />}
        />
      </PageFrame>
    );
  }

  const own = events.filter(event => event.clientId === client.id);
  const inRange = own.filter(event => inPeriod(period, event.date));
  const counted = inRange.filter(event => COUNTED.includes(event.status));
  const rows = orderRows(counted, catalog, finance, clients);
  const totals = orderTotals(rows);
  const allRows = orderRows(inRange, catalog, finance, clients);

  const lastOrder = [...own]
    .filter(event => COUNTED.includes(event.status))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const firstOrder = [...own]
    .filter(event => COUNTED.includes(event.status))
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  // Что заказывал: позиции из смет подтверждённых и проведённых заказов периода.
  const byId = new Map(catalog.map(item => [item.id, item]));
  const itemMap = new Map<string, ItemRow>();
  for (const event of counted) {
    const seen = new Set<string>();
    for (const line of event.lines) {
      const item = byId.get(line.itemId);
      if (!item || item.kind === 'product' || line.qty <= 0) continue;
      const row = itemMap.get(item.id) ?? {
        id: item.id,
        name: item.name,
        kind: KIND_LABEL[item.kind],
        unit: item.unit,
        orders: 0,
        qty: 0,
        amount: 0,
      };
      if (!seen.has(item.id)) {
        row.orders += 1;
        seen.add(item.id);
      }
      row.qty += line.qty;
      row.amount += item.price * line.qty;
      itemMap.set(item.id, row);
    }
  }
  const items = [...itemMap.values()].sort((a, b) => b.amount - a.amount || b.qty - a.qty);

  // Оплаты клиента за период: приходы по его заказам.
  const eventIds = new Set(own.map(event => event.id));
  const eventTitle = new Map(own.map(event => [event.id, event.title]));
  const payments = posted(finance)
    .filter(op => op.kind === 'income' && op.eventId && eventIds.has(op.eventId) && inPeriod(period, op.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  // Оплаты по заказам, которые вошли в цифры (по любой дате оплаты).
  const countedIds = new Set(counted.map(event => event.id));
  const orderPayments = posted(finance)
    .filter(op => op.kind === 'income' && op.eventId && countedIds.has(op.eventId))
    .sort((a, b) => a.date.localeCompare(b.date));
  const orderDrillRow = (row: OrderRow, amount: number | null): DrillRow => ({
    id: row.id,
    title: row.title,
    details: [formatDateShort(row.date), row.format, `${row.guests} ${guestsWord(row.guests)}`].filter(Boolean).join(' · '),
    amount,
    href: `/events/${row.id}`,
  });

  // Онлайн-заявки этого клиента: по его заказам или по номеру телефона.
  const phone = digits(client.phone);
  const requests = orders
    .filter(order => (order.eventId && eventIds.has(order.eventId)) || (phone.length >= 7 && digits(order.phone) === phone))
    .filter(order => inPeriod(period, order.createdAt))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const orderColumns: TableColumn<OrderRow>[] = [
    {
      key: 'title',
      header: 'Заказ',
      width: proportional(3, {minWidth: 220}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Link href={`/events/${row.id}`}>{row.title}</Link>
          <Text type="supporting" color="secondary">
            {[formatDateShort(row.date), row.format, `${row.guests} ${guestsWord(row.guests)}`].filter(Boolean).join(' · ')}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'status',
      header: 'Статус',
      width: pixel(150),
      renderCell: row => <Badge variant={EVENT_STATUS[row.status].tone} label={EVENT_STATUS[row.status].label} />,
    },
    {key: 'total', header: 'Сумма заказа', width: pixel(150), align: 'end', renderCell: row => fmt(row.total)},
    ...(can.viewMoney
      ? ([
          {key: 'paid', header: 'Оплачено', width: pixel(140), align: 'end', renderCell: row => fmt(row.paid)},
          {
            key: 'due',
            header: 'Осталось',
            width: pixel(130),
            align: 'end',
            renderCell: row => (row.due > 0 && COUNTED.includes(row.status) ? fmt(row.due) : '—'),
          },
        ] satisfies TableColumn<OrderRow>[])
      : []),
  ];

  const itemColumns: TableColumn<ItemRow>[] = [
    {
      key: 'name',
      header: 'Позиция',
      width: proportional(3, {minWidth: 200}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Text type="body">{row.name}</Text>
          <Text type="supporting" color="secondary">
            {row.kind}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'orders',
      header: 'В заказах',
      width: pixel(110),
      align: 'end',
      renderCell: row => `${row.orders} из ${counted.length}`,
    },
    {
      key: 'qty',
      header: 'Всего',
      width: pixel(130),
      align: 'end',
      renderCell: row => `${new Intl.NumberFormat('ru-RU').format(row.qty)} ${row.unit}`,
    },
    {key: 'amount', header: 'На сумму', width: pixel(150), align: 'end', renderCell: row => fmt(row.amount)},
  ];

  const paymentColumns: TableColumn<FinanceOperation>[] = [
    {
      key: 'date',
      header: 'Оплата',
      width: proportional(3, {minWidth: 200}),
      renderCell: op => (
        <VStack gap={0.5}>
          <Link href={operationHref(op)}>
            {formatDate(op.date)} · {PAYMENT_METHOD_LABEL[op.method]}
          </Link>
          <Text type="supporting" color="secondary">
            {[op.number, op.eventId ? eventTitle.get(op.eventId) : ''].filter(Boolean).join(' · ')}
          </Text>
        </VStack>
      ),
    },
    {key: 'amount', header: 'Сумма', width: pixel(150), align: 'end', renderCell: op => fmt(op.amount)},
  ];

  const requestColumns: TableColumn<Order>[] = [
    {
      key: 'createdAt',
      header: 'Заявка',
      width: proportional(3, {minWidth: 200}),
      renderCell: order => (
        <VStack gap={0.5}>
          <Text type="body">
            {FORMAT_LABEL[order.format]}, {order.guests} {guestsWord(order.guests)}
          </Text>
          <Text type="supporting" color="secondary">
            {[`пришла ${formatDateShort(order.createdAt.slice(0, 10))}`, order.date ? `на ${formatDateShort(order.date)}` : '', order.source]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'status',
      header: 'Статус',
      width: pixel(150),
      renderCell: order => <Badge variant={ORDER_STATUS[order.status].tone} label={ORDER_STATUS[order.status].label} />,
    },
  ];

  const contacts = [client.company, client.phone, client.email].filter(Boolean).join(' · ');
  const lastHint = (event: CateringEvent | undefined) => (event ? `${formatDate(event.date)} · ${event.title}` : 'ещё не было');

  return (
    <PageFrame
      title={client.name}
      subtitle={contacts || 'Клиент'}
      actions={
        <HStack gap={2}>
          <Button
            label="Все клиенты"
            variant="secondary"
            href="/clients"
            icon={<Icon icon={ArrowLeftIcon} size="sm" />}
          />
          {can.editClients ? (
            <Button
              label="Изменить"
              variant="secondary"
              icon={<Icon icon={PencilSquareIcon} size="sm" />}
              onClick={() => setDraft(client)}
            />
          ) : null}
        </HStack>
      }>
      <PeriodPicker
        value={period}
        onChange={setPeriod}
        presets={['all', 'this_month', 'last_month', 'this_year', 'last_year', 'custom']}
      />

      <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
        <Metric
          label="Заказов"
          value={String(counted.length)}
          hint={`${totals.guests} ${guestsWord(totals.guests)} · последний: ${lastHint(lastOrder)}`}
          onClick={() =>
            setDrill({
              title: `Заказов: ${counted.length}`,
              explain: 'Подтверждённые, идущие и проведённые заказы клиента за период.',
              rows: rows.map(row => orderDrillRow(row, null)),
            })
          }
        />
        <Metric
          label="Сумма заказов"
          value={fmt(totals.total)}
          hint={counted.length > 0 ? `средний чек ${fmt(totals.avgCheck)}` : undefined}
          onClick={() =>
            setDrill({
              title: 'Сумма заказов',
              explain: 'Сумма смет этих заказов.',
              rows: rows.map(row => orderDrillRow(row, row.total)),
              total: totals.total,
            })
          }
        />
        {can.viewMoney ? (
          <>
            <Metric
              label="Оплатил"
              value={fmt(totals.paid)}
              hint={`по ${counted.length} ${ordersWord(counted.length)}`}
              onClick={() =>
                setDrill({
                  title: 'Оплатил',
                  explain: 'Все проведённые оплаты по этим заказам.',
                  rows: orderPayments.map(op => ({
                    id: op.id,
                    title: `${op.number} · ${eventTitle.get(op.eventId ?? '') ?? 'заказ'}`,
                    details: [formatDateShort(op.date), PAYMENT_METHOD_LABEL[op.method]].join(' · '),
                    amount: op.amount,
                    href: operationHref(op),
                  })),
                  total: orderPayments.reduce((s, op) => s + op.amount, 0),
                })
              }
            />
            <Metric
              label="Должен"
              value={fmt(totals.due)}
              hint={totals.due > 0 ? 'осталось оплатить' : 'долгов нет'}
              onClick={() =>
                setDrill({
                  title: 'Должен',
                  explain: 'Заказы, по которым оплачено меньше сметы.',
                  rows: rows.filter(row => row.due > 0).map(row => orderDrillRow(row, row.due)),
                  total: totals.due,
                })
              }
            />
          </>
        ) : null}
      </Grid>
      <DrillDialog drill={drill} onClose={() => setDrill(null)} />
      {firstOrder ? (
        <Text type="supporting" color="secondary">
          Клиент с {formatDate(firstOrder.date)}.
        </Text>
      ) : null}

      <Card>
        <VStack gap={3}>
          <Heading level={3}>История заказов</Heading>
          {allRows.length > 0 ? (
            <Table
              data={[...allRows].sort((a, b) => b.date.localeCompare(a.date))}
              columns={orderColumns}
              idKey="id"
              density="compact"
              hasHover
            />
          ) : (
            <EmptyState isCompact title="За этот период заказов нет" />
          )}
        </VStack>
      </Card>

      <Card>
        <VStack gap={3}>
          <Heading level={3}>Что заказывал</Heading>
          <Text type="supporting" color="secondary">
            Позиции из смет подтверждённых и проведённых заказов, самые дорогие сверху.
          </Text>
          {items.length > 0 ? (
            <Table data={items} columns={itemColumns} idKey="id" density="compact" />
          ) : (
            <Text type="supporting" color="secondary">
              Пока нечего показать.
            </Text>
          )}
        </VStack>
      </Card>

      <Grid columns={{minWidth: 380, repeat: 'fit'}} gap={4}>
        {can.viewMoney ? (
          <Card>
            <VStack gap={3}>
              <Heading level={3}>Оплаты</Heading>
              {payments.length > 0 ? (
                <Table data={payments} columns={paymentColumns} idKey="id" density="compact" />
              ) : (
                <Text type="supporting" color="secondary">
                  За этот период оплат нет.
                </Text>
              )}
            </VStack>
          </Card>
        ) : null}
        <Card>
          <VStack gap={3}>
            <Heading level={3}>Онлайн-заявки</Heading>
            {requests.length > 0 ? (
              <Table data={requests} columns={requestColumns} idKey="id" density="compact" />
            ) : (
              <Text type="supporting" color="secondary">
                Заявок с сайта от этого клиента нет.
              </Text>
            )}
          </VStack>
        </Card>
      </Grid>

      <FormDialog
        isOpen={draft !== null}
        title="Клиент"
        isSubmitDisabled={!draft || !draft.name.trim() || !draft.phone.trim()}
        onClose={() => setDraft(null)}
        onSubmit={() => {
          if (draft) saveClient(draft);
          setDraft(null);
        }}>
        {draft ? <ClientFields value={draft} onChange={setDraft} /> : null}
      </FormDialog>
    </PageFrame>
  );
}
