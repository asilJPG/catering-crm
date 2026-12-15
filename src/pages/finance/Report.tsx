import {useMemo, useState} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {Selector} from '@astryxdesign/core/Selector';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {PageFrame} from '../../components/PageFrame';
import {
  eventTotals,
  expensesFor,
  formatDateShort,
  monthLabel,
  monthOf,
  money,
  paidFor,
  posted,
  recentMonths,
} from '../../lib/format';
import {useStore} from '../../lib/store';
import type {MoneyKind} from '../../lib/types';

type EventRow = {
  id: string;
  title: string;
  date: string;
  total: number;
  paid: number;
  expenses: number;
  profit: number;
  due: number;
};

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

/**
 * Отчёт о прибыли кассовым методом: приходы и расходы по дате документа.
 * Прибыль мероприятия = оплачено клиентом − расходы, отнесённые на мероприятие.
 */
export default function FinanceReport() {
  const {finance, financeCategories, events, catalog} = useStore();
  const [month, setMonth] = useState(monthOf(new Date().toISOString()));

  const ops = useMemo(() => posted(finance).filter(op => monthOf(op.date) === month), [finance, month]);
  const sum = (kind: MoneyKind) => ops.filter(op => op.kind === kind).reduce((s, op) => s + op.amount, 0);
  const income = sum('income');
  const expense = sum('expense');

  // Долг клиентов — по всем подтверждённым и проведённым мероприятиям, а не только за месяц.
  const debt = events
    .filter(event => ['confirmed', 'in_progress', 'done'].includes(event.status))
    .reduce((s, event) => s + Math.max(eventTotals(event, catalog, paidFor(event.id, finance)).due, 0), 0);

  const byCategory = (kind: MoneyKind) => {
    const total = sum(kind);
    return financeCategories
      .filter(category => category.kind === kind)
      .map(category => ({
        id: category.id,
        name: category.name,
        amount: ops.filter(op => op.categoryId === category.id).reduce((s, op) => s + op.amount, 0),
      }))
      .filter(row => row.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .map(row => ({...row, share: total > 0 ? row.amount / total : 0}));
  };

  const eventRows: EventRow[] = events
    .filter(event => monthOf(event.date) === month && event.status !== 'cancelled')
    .map(event => {
      const paid = paidFor(event.id, finance);
      const expenses = expensesFor(event.id, finance);
      const totals = eventTotals(event, catalog, paid);
      return {
        id: event.id,
        title: event.title,
        date: event.date,
        total: totals.total,
        paid,
        expenses,
        profit: paid - expenses,
        due: Math.max(totals.due, 0),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const eventColumns: TableColumn<EventRow>[] = [
    {
      key: 'title',
      header: 'Мероприятие',
      width: proportional(3, {minWidth: 200}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Link href={`/events/${row.id}`}>{row.title}</Link>
          <Text type="supporting" color="secondary">
            {formatDateShort(row.date)}
          </Text>
        </VStack>
      ),
    },
    {key: 'total', header: 'По смете', width: pixel(140), align: 'end', renderCell: row => money(row.total)},
    {key: 'paid', header: 'Оплачено', width: pixel(140), align: 'end', renderCell: row => money(row.paid)},
    {key: 'due', header: 'Долг', width: pixel(130), align: 'end', renderCell: row => (row.due > 0 ? money(row.due) : '—')},
    {key: 'expenses', header: 'Расходы', width: pixel(140), align: 'end', renderCell: row => money(row.expenses)},
    {
      key: 'profit',
      header: 'Прибыль',
      width: pixel(140),
      align: 'end',
      renderCell: row => (
        <Text type="body" weight="semibold" hasTabularNumbers>
          {money(row.profit)}
        </Text>
      ),
    },
  ];

  const categoryCard = (kind: MoneyKind) => {
    const rows = byCategory(kind);
    return (
      <Card>
        <VStack gap={3}>
          <Heading level={3}>{kind === 'income' ? 'Приходы по статьям' : 'Расходы по статьям'}</Heading>
          {rows.length === 0 ? (
            <Text type="supporting" color="secondary">
              За этот месяц ничего нет.
            </Text>
          ) : (
            rows.map(row => (
              <VStack gap={1} key={row.id}>
                <HStack hAlign="between" gap={3}>
                  <Text type="body">{row.name}</Text>
                  <Text type="body" weight="medium" hasTabularNumbers>
                    {money(row.amount)}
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
            ))
          )}
        </VStack>
      </Card>
    );
  };

  return (
    <PageFrame
      title="Отчёт о прибыли"
      subtitle="Деньги по дате документа: что пришло, что потрачено и сколько осталось"
      actions={
        <Selector
          label="Месяц"
          isLabelHidden
          width={200}
          options={recentMonths(24).map(value => ({value, label: monthLabel(value)}))}
          value={month}
          onChange={setMonth}
        />
      }>
      <Grid columns={{minWidth: 200, repeat: 'fit'}} gap={4}>
        <Metric label="Приход" value={money(income)} hint={monthLabel(month)} />
        <Metric label="Расход" value={money(expense)} hint={monthLabel(month)} />
        <Metric
          label="Прибыль"
          value={money(income - expense)}
          hint={income > 0 ? `Рентабельность ${Math.round(((income - expense) / income) * 100)}%` : undefined}
        />
        <Metric label="Долги клиентов" value={money(debt)} hint="По всем подтверждённым мероприятиям" />
      </Grid>

      <Grid columns={{minWidth: 380, repeat: 'fit'}} gap={4}>
        {categoryCard('expense')}
        {categoryCard('income')}
      </Grid>

      <Card>
        <VStack gap={3}>
          <Heading level={3}>Мероприятия месяца</Heading>
          {eventRows.length > 0 ? (
            <Table data={eventRows} columns={eventColumns} idKey="id" density="compact" hasHover />
          ) : (
            <EmptyState isCompact title="В этом месяце мероприятий нет" />
          )}
        </VStack>
      </Card>
    </PageFrame>
  );
}
