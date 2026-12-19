import {useEffect, useMemo, useState} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {DateInput} from '@astryxdesign/core/DateInput';
import type {DateInputProps} from '@astryxdesign/core/DateInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Selector} from '@astryxdesign/core/Selector';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {PageFrame} from '../../components/PageFrame';
import {
  CURRENCY,
  EVENT_STATUS,
  FORMAT_LABEL,
  eventTotals,
  expensesFor,
  formatDate,
  formatDateShort,
  monthLabel,
  monthOf,
  paidFor,
  posted,
  recentMonths,
  todayISO,
} from '../../lib/format';
import {useStore} from '../../lib/store';
import type {EventStatus, FinanceOperation, MoneyKind} from '../../lib/types';

type ISODate = NonNullable<DateInputProps['value']>;

/** Период статистики: месяц, год или свой диапазон «с … по …». */
type PeriodMode = 'month' | 'year' | 'custom';

/** В каких единицах показывать суммы. */
type MoneyUnit = 'sum' | 'thousand' | 'million';

const UNIT_KEY = 'luma-stats-unit';

const UNIT_OPTIONS: {value: MoneyUnit; label: string}[] = [
  {value: 'sum', label: CURRENCY},
  {value: 'thousand', label: `тыс. ${CURRENCY}`},
  {value: 'million', label: `млн ${CURRENCY}`},
];

const UNIT_DIVIDER: Record<MoneyUnit, number> = {sum: 1, thousand: 1_000, million: 1_000_000};
const UNIT_DIGITS: Record<MoneyUnit, number> = {sum: 0, thousand: 1, million: 2};

function makeFormatter(unit: MoneyUnit) {
  const number = new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: UNIT_DIGITS[unit],
  });
  const label = UNIT_OPTIONS.find(option => option.value === unit)?.label ?? CURRENCY;
  return (value: number) => `${number.format(value / UNIT_DIVIDER[unit])} ${label}`;
}

function readUnit(): MoneyUnit {
  try {
    const saved = localStorage.getItem(UNIT_KEY);
    if (saved === 'sum' || saved === 'thousand' || saved === 'million') return saved;
  } catch {
    // localStorage недоступен — показываем в сумах.
  }
  return 'sum';
}

/** Заказ (мероприятие) считается в статистике, если он не черновик и не отменён. */
const COUNTED: EventStatus[] = ['confirmed', 'in_progress', 'done'];

function plural(n: number, one: string, few: string, many: string) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const ordersWord = (n: number) => plural(n, 'заказ', 'заказа', 'заказов');

function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const day = new Date(y, m, 0).getDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}

function Metric({label, value, hint}: {label: string; value: string; hint?: string}) {
  return (
    <Card>
      <VStack gap={1}>
        <Text type="label" color="secondary">
          {label}
        </Text>
        <Heading level={2}>{value}</Heading>
        {hint ? (
          <Text type="supporting" color="secondary">
            {hint}
          </Text>
        ) : null}
      </VStack>
    </Card>
  );
}

type OrderRow = {
  id: string;
  title: string;
  date: string;
  clientId: string;
  client: string;
  format: string;
  status: EventStatus;
  guests: number;
  total: number;
  paid: number;
  due: number;
  expenses: number;
  profit: number;
};

type DebtorRow = {
  id: string;
  name: string;
  phone: string;
  orders: number;
  total: number;
  paid: number;
  due: number;
};

type BigExpenseRow = FinanceOperation & {categoryName: string; eventTitle: string};

/**
 * Статистика кейтеринга за выбранный период (месяц, год или свой диапазон).
 * Доходы и расходы — кассовым методом, по дате документа.
 * Заказы, их суммы и долги — по дате мероприятия; «оплачено» = все проведённые оплаты по заказу.
 */
export default function FinanceReport() {
  const {finance, financeCategories, events, catalog, clients, orders} = useStore();
  const today = todayISO();
  const thisMonth = monthOf(today);

  const [mode, setMode] = useState<PeriodMode>('month');
  const [month, setMonth] = useState(thisMonth);
  const [year, setYear] = useState(today.slice(0, 4));
  const [customFrom, setCustomFrom] = useState(`${thisMonth}-01`);
  const [customTo, setCustomTo] = useState(today);
  const [unit, setUnit] = useState<MoneyUnit>(readUnit);

  useEffect(() => {
    try {
      localStorage.setItem(UNIT_KEY, unit);
    } catch {
      // не страшно, просто не запомним выбор
    }
  }, [unit]);

  const fmt = useMemo(() => makeFormatter(unit), [unit]);

  // Годы, за которые есть данные, плюс текущий.
  const years = useMemo(() => {
    const set = new Set<string>([today.slice(0, 4)]);
    for (const op of finance) if (op.date) set.add(op.date.slice(0, 4));
    for (const event of events) if (event.date) set.add(event.date.slice(0, 4));
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [finance, events, today]);

  const range = useMemo(() => {
    if (mode === 'month') return {from: `${month}-01`, to: lastDayOfMonth(month), label: monthLabel(month)};
    if (mode === 'year') return {from: `${year}-01-01`, to: `${year}-12-31`, label: `${year} год`};
    const [from, to] = customFrom <= customTo ? [customFrom, customTo] : [customTo, customFrom];
    return {from, to, label: `${formatDate(from)} — ${formatDate(to)}`};
  }, [mode, month, year, customFrom, customTo]);

  const inRange = (iso: string | undefined) => {
    if (!iso) return false;
    const day = iso.slice(0, 10);
    return day >= range.from && day <= range.to;
  };

  const sum = (rows: FinanceOperation[]) => rows.reduce((s, op) => s + op.amount, 0);
  const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');

  const categoryById = new Map(financeCategories.map(category => [category.id, category]));
  const eventById = new Map(events.map(event => [event.id, event]));
  const clientById = new Map(clients.map(client => [client.id, client]));

  // ── Деньги за период (касса) ──
  const ops = posted(finance).filter(op => inRange(op.date));
  const incomeOps = ops.filter(op => op.kind === 'income');
  const expenseOps = ops.filter(op => op.kind === 'expense');
  const income = sum(incomeOps);
  const expense = sum(expenseOps);

  // ── Заказы за период (по дате мероприятия) ──
  const periodEvents = events.filter(event => inRange(event.date));
  const counted = periodEvents.filter(event => COUNTED.includes(event.status));
  const drafts = periodEvents.filter(event => event.status === 'draft').length;
  const cancelled = periodEvents.filter(event => event.status === 'cancelled').length;
  const doneCount = counted.filter(event => event.status === 'done').length;
  const guests = counted.reduce((s, event) => s + event.guests, 0);
  const requests = orders.filter(order => inRange(order.createdAt));
  const converted = requests.filter(order => order.status === 'converted').length;

  const orderRows: OrderRow[] = counted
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

  const ordersTotal = orderRows.reduce((s, row) => s + row.total, 0);
  const ordersPaid = orderRows.reduce((s, row) => s + Math.min(row.paid, row.total), 0);
  const ordersDue = orderRows.reduce((s, row) => s + row.due, 0);
  const avgCheck = orderRows.length > 0 ? ordersTotal / orderRows.length : 0;

  // Долг по всем заказам за всё время — для сравнения с долгом за период.
  const allDebt = events
    .filter(event => COUNTED.includes(event.status))
    .reduce((s, event) => s + Math.max(eventTotals(event, catalog, paidFor(event.id, finance)).due, 0), 0);

  // Должники: остаток по заказам периода, сгруппированный по клиенту.
  const debtorMap = new Map<string, DebtorRow>();
  for (const row of orderRows) {
    if (row.due <= 0) continue;
    const key = row.clientId || row.id;
    const client = clientById.get(row.clientId);
    const current = debtorMap.get(key) ?? {
      id: key,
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

  // ── Расходы: на что ушли деньги ──
  const isPurchase = (op: FinanceOperation) =>
    op.source === 'stock' || categoryById.get(op.categoryId)?.system === 'purchase';
  const purchaseExpense = sum(expenseOps.filter(isPurchase));
  const eventExpense = sum(expenseOps.filter(op => !isPurchase(op) && op.eventId));
  const generalExpense = expense - purchaseExpense - eventExpense;
  const expenseOnOrders = expenseOps.filter(op => op.eventId);
  const eventsWithExpenses = new Set(expenseOnOrders.map(op => op.eventId)).size;
  const avgPerOrder = eventsWithExpenses > 0 ? sum(expenseOnOrders) / eventsWithExpenses : 0;

  const bigExpenses: BigExpenseRow[] = [...expenseOps]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map(op => ({
      ...op,
      categoryName: categoryById.get(op.categoryId)?.name ?? '—',
      eventTitle: op.eventId ? (eventById.get(op.eventId)?.title ?? '') : '',
    }));

  const byCategory = (kind: MoneyKind) => {
    const rows = kind === 'income' ? incomeOps : expenseOps;
    const total = sum(rows);
    return financeCategories
      .filter(category => category.kind === kind)
      .map(category => ({
        id: category.id,
        name: category.name,
        amount: sum(rows.filter(op => op.categoryId === category.id)),
      }))
      .filter(row => row.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .map(row => ({...row, share: total > 0 ? row.amount / total : 0}));
  };

  // ── Колонки таблиц ──
  const orderColumns: TableColumn<OrderRow>[] = [
    {
      key: 'title',
      header: 'Заказ',
      width: proportional(3, {minWidth: 220}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Link href={`/events/${row.id}`}>{row.title}</Link>
          <Text type="supporting" color="secondary">
            {[formatDateShort(row.date), row.client, row.format, EVENT_STATUS[row.status].label.toLowerCase()]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </VStack>
      ),
    },
    {key: 'guests', header: 'Гостей', width: pixel(80), align: 'end'},
    {key: 'total', header: 'По смете', width: pixel(140), align: 'end', renderCell: row => fmt(row.total)},
    {key: 'paid', header: 'Оплачено', width: pixel(140), align: 'end', renderCell: row => fmt(row.paid)},
    {
      key: 'due',
      header: 'Остаток',
      width: pixel(130),
      align: 'end',
      renderCell: row => (row.due > 0 ? fmt(row.due) : '—'),
    },
    {key: 'expenses', header: 'Расходы', width: pixel(130), align: 'end', renderCell: row => fmt(row.expenses)},
    {
      key: 'profit',
      header: 'Прибыль',
      width: pixel(140),
      align: 'end',
      renderCell: row => (
        <Text type="body" weight="semibold" hasTabularNumbers>
          {fmt(row.profit)}
        </Text>
      ),
    },
  ];

  const debtorColumns: TableColumn<DebtorRow>[] = [
    {
      key: 'name',
      header: 'Клиент',
      width: proportional(2, {minWidth: 180}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Text type="body">{row.name}</Text>
          <Text type="supporting" color="secondary">
            {[row.phone, `${row.orders} ${ordersWord(row.orders)}`].filter(Boolean).join(' · ')}
          </Text>
        </VStack>
      ),
    },
    {key: 'total', header: 'По смете', width: pixel(130), align: 'end', renderCell: row => fmt(row.total)},
    {key: 'paid', header: 'Оплачено', width: pixel(130), align: 'end', renderCell: row => fmt(row.paid)},
    {
      key: 'due',
      header: 'Остаток',
      width: pixel(130),
      align: 'end',
      renderCell: row => (
        <Text type="body" weight="semibold" hasTabularNumbers>
          {fmt(row.due)}
        </Text>
      ),
    },
  ];

  const bigExpenseColumns: TableColumn<BigExpenseRow>[] = [
    {
      key: 'categoryName',
      header: 'Расход',
      width: proportional(3, {minWidth: 200}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Text type="body">{[row.categoryName, row.counterparty].filter(Boolean).join(' · ')}</Text>
          <Text type="supporting" color="secondary">
            {[formatDateShort(row.date), row.eventTitle, row.comment].filter(Boolean).join(' · ')}
          </Text>
        </VStack>
      ),
    },
    {key: 'amount', header: 'Сумма', width: pixel(150), align: 'end', renderCell: row => fmt(row.amount)},
  ];

  const categoryList = (kind: MoneyKind) => {
    const rows = byCategory(kind);
    if (rows.length === 0) {
      return (
        <Text type="supporting" color="secondary">
          За этот период ничего нет.
        </Text>
      );
    }
    return rows.map(row => (
      <VStack gap={1} key={row.id}>
        <HStack hAlign="between" gap={3}>
          <Text type="body">{row.name}</Text>
          <Text type="body" weight="medium" hasTabularNumbers>
            {fmt(row.amount)} · {Math.round(row.share * 100)}%
          </Text>
        </HStack>
        <ProgressBar
          label={`${row.name}: ${Math.round(row.share * 100)}%`}
          isLabelHidden
          value={Math.round(row.share * 100)}
          max={100}
          variant={kind === 'income' ? 'success' : 'accent'}
        />
      </VStack>
    ));
  };

  const countHint = [
    `${guests} ${plural(guests, 'гость', 'гостя', 'гостей')}`,
    doneCount > 0 ? `проведено ${doneCount}` : '',
    drafts > 0 ? `черновиков ${drafts}` : '',
    cancelled > 0 ? `отменено ${cancelled}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <PageFrame
      title="Статистика"
      subtitle={`Заказы, доходы, долги и расходы · ${range.label}`}
      actions={
        <Selector
          label="Единицы"
          isLabelHidden
          width={150}
          options={UNIT_OPTIONS}
          value={unit}
          onChange={value => setUnit(value as MoneyUnit)}
        />
      }>
      <Card>
        <HStack gap={3} vAlign="end" wrap="wrap">
          <SegmentedControl label="Период" value={mode} onChange={value => setMode(value as PeriodMode)}>
            <SegmentedControlItem value="month" label="Месяц" />
            <SegmentedControlItem value="year" label="Год" />
            <SegmentedControlItem value="custom" label="Свой период" />
          </SegmentedControl>
          {mode === 'month' ? (
            <Selector
              label="Месяц"
              isLabelHidden
              width={200}
              options={recentMonths(36).map(value => ({value, label: monthLabel(value)}))}
              value={month}
              onChange={setMonth}
            />
          ) : null}
          {mode === 'year' ? (
            <Selector
              label="Год"
              isLabelHidden
              width={140}
              options={years.map(value => ({value, label: value}))}
              value={year}
              onChange={setYear}
            />
          ) : null}
          {mode === 'custom' ? (
            <>
              <DateInput
                label="С"
                width={190}
                weekStartsOn="mon"
                max={customTo as ISODate}
                value={customFrom as ISODate}
                onChange={date => {
                  if (date) setCustomFrom(date);
                }}
              />
              <DateInput
                label="По"
                width={190}
                weekStartsOn="mon"
                min={customFrom as ISODate}
                value={customTo as ISODate}
                onChange={date => {
                  if (date) setCustomTo(date);
                }}
              />
            </>
          ) : null}
        </HStack>
      </Card>

      <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
        <Metric label="Заказов" value={String(counted.length)} hint={countHint} />
        <Metric label="Доходы" value={fmt(income)} hint="поступило денег за период" />
        <Metric label="Расходы" value={fmt(expense)} hint="потрачено за период" />
        <Metric
          label="Прибыль"
          value={fmt(income - expense)}
          hint={
            income > 0
              ? `Рентабельность ${Math.round(((income - expense) / income) * 100)}%`
              : 'доходы минус расходы'
          }
        />
      </Grid>

      <VStack gap={3}>
        <Heading level={3}>Заказы</Heading>
        <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
          <Metric
            label="Средний чек"
            value={fmt(avgCheck)}
            hint={guests > 0 ? `${fmt(ordersTotal / guests)} на гостя` : undefined}
          />
          <Metric
            label="Онлайн-заявки"
            value={String(requests.length)}
            hint={
              requests.length > 0
                ? `в заказ перешло ${converted} (${share(converted, requests.length)})`
                : 'за период заявок нет'
            }
          />
        </Grid>
        <Card>
          {orderRows.length > 0 ? (
            <Table data={orderRows} columns={orderColumns} idKey="id" density="compact" hasHover />
          ) : (
            <EmptyState isCompact title="За этот период заказов нет" />
          )}
        </Card>
      </VStack>

      <VStack gap={3}>
        <Heading level={3}>Доходы и долги клиентов</Heading>
        <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
          <Metric
            label="Сумма заказов"
            value={fmt(ordersTotal)}
            hint={`${orderRows.length} ${ordersWord(orderRows.length)} по смете`}
          />
          <Metric label="Оплачено" value={fmt(ordersPaid)} hint={`${share(ordersPaid, ordersTotal)} от суммы заказов`} />
          <Metric label="Остаток (долг)" value={fmt(ordersDue)} hint={`по всем заказам за всё время: ${fmt(allDebt)}`} />
        </Grid>
        <Grid columns={{minWidth: 380, repeat: 'fit'}} gap={4}>
          <Card>
            <VStack gap={3}>
              <Heading level={4}>Должники</Heading>
              {debtors.length > 0 ? (
                <Table data={debtors} columns={debtorColumns} idKey="id" density="compact" hasHover />
              ) : (
                <Text type="supporting" color="secondary">
                  По заказам этого периода всё оплачено.
                </Text>
              )}
            </VStack>
          </Card>
          <Card>
            <VStack gap={3}>
              <Heading level={4}>Доходы по категориям</Heading>
              {categoryList('income')}
            </VStack>
          </Card>
        </Grid>
      </VStack>

      <VStack gap={3}>
        <Heading level={3}>Расходы</Heading>
        <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
          <Metric label="На заказы" value={fmt(eventExpense)} hint={`${share(eventExpense, expense)} всех расходов`} />
          <Metric
            label="Закупка продуктов"
            value={fmt(purchaseExpense)}
            hint={`${share(purchaseExpense, expense)} · через «Приход товара»`}
          />
          <Metric
            label="Общие расходы"
            value={fmt(generalExpense)}
            hint={`${share(generalExpense, expense)} · не привязаны к заказу`}
          />
          <Metric
            label="Расход на один заказ"
            value={fmt(avgPerOrder)}
            hint={
              eventsWithExpenses > 0
                ? `в среднем по ${eventsWithExpenses} ${ordersWord(eventsWithExpenses)}`
                : 'нет расходов по заказам'
            }
          />
        </Grid>
        <Grid columns={{minWidth: 380, repeat: 'fit'}} gap={4}>
          <Card>
            <VStack gap={3}>
              <Heading level={4}>Расходы по категориям</Heading>
              {categoryList('expense')}
            </VStack>
          </Card>
          <Card>
            <VStack gap={3}>
              <Heading level={4}>Самые крупные расходы</Heading>
              {bigExpenses.length > 0 ? (
                <Table data={bigExpenses} columns={bigExpenseColumns} idKey="id" density="compact" />
              ) : (
                <Text type="supporting" color="secondary">
                  За этот период расходов нет.
                </Text>
              )}
            </VStack>
          </Card>
        </Grid>
      </VStack>
    </PageFrame>
  );
}
