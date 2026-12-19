import {useMemo, useState} from 'react';
import {useNavigate, useSearchParams} from 'react-router-dom';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {Selector} from '@astryxdesign/core/Selector';
import {
  Table,
  pixel,
  proportional,
  useTableSortable,
  useTableSortableState,
} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {MagnifyingGlassIcon, PlusIcon} from '@heroicons/react/24/outline';
import {OperationDialog} from '../../components/OperationDialog';
import {PageFrame} from '../../components/PageFrame';
import {
  PAYMENT_METHOD_LABEL,
  formatDateShort,
  monthLabel,
  monthOf,
  money,
  recentMonths,
} from '../../lib/format';
import {useStore} from '../../lib/store';
import type {FinanceOperation, MoneyKind} from '../../lib/types';

const ALL = 'all';

/** Журнал приходов или расходов с фильтрами, итогом за период и печатью акта. */
export default function Operations({kind}: {kind: MoneyKind}) {
  const {finance, financeCategories, events, cancelOperation} = useStore();
  const navigate = useNavigate();
  // Переход из статистики: ?doc=<id> — один документ, ?event=<id> — все документы по заказу.
  const [params, setParams] = useSearchParams();
  const docId = params.get('doc');
  const eventFilter = params.get('event');
  const linkedDoc = docId ? finance.find(op => op.id === docId) : undefined;
  const [month, setMonth] = useState(
    docId || eventFilter ? ALL : monthOf(new Date().toISOString()),
  );
  const [categoryId, setCategoryId] = useState(ALL);
  const [query, setQuery] = useState(linkedDoc?.number ?? '');
  const [editing, setEditing] = useState<FinanceOperation | 'new' | null>(null);
  const [toCancel, setToCancel] = useState<FinanceOperation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const categoryName = useMemo(
    () => new Map(financeCategories.map(category => [category.id, category.name])),
    [financeCategories],
  );
  const eventTitle = useMemo(() => new Map(events.map(event => [event.id, event.title])), [events]);

  const needle = query.trim().toLowerCase();
  const rows = finance
    .filter(op => op.kind === kind)
    .filter(op => !eventFilter || op.eventId === eventFilter)
    .filter(op => month === ALL || monthOf(op.date) === month)
    .filter(op => categoryId === ALL || op.categoryId === categoryId)
    .filter(
      op =>
        !needle ||
        op.number.toLowerCase().includes(needle) ||
        op.counterparty.toLowerCase().includes(needle) ||
        op.comment.toLowerCase().includes(needle) ||
        (eventTitle.get(op.eventId ?? '') ?? '').toLowerCase().includes(needle),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));

  const postedRows = rows.filter(op => op.status === 'posted');
  const total = postedRows.reduce((sum, op) => sum + op.amount, 0);
  const byMethod = (['cash', 'card', 'transfer'] as const).map(method => ({
    method,
    sum: postedRows.filter(op => op.method === method).reduce((s, op) => s + op.amount, 0),
  }));

  const title = kind === 'income' ? 'Доходы' : 'Расходы';
  const noun = kind === 'income' ? 'доход' : 'расход';

  const {sortedData, sortConfig} = useTableSortableState<FinanceOperation>({
    data: rows,
    comparators: {
      categoryId: (a, b) =>
        (categoryName.get(a.categoryId) ?? '').localeCompare(
          categoryName.get(b.categoryId) ?? '',
          'ru',
        ),
      method: (a, b) =>
        PAYMENT_METHOD_LABEL[a.method].localeCompare(PAYMENT_METHOD_LABEL[b.method], 'ru'),
      amount: (a, b) => a.amount - b.amount,
    },
  });
  const sortPlugin = useTableSortable<FinanceOperation>(sortConfig);

  const columns: TableColumn<FinanceOperation>[] = [
    {
      key: 'number',
      header: '№',
      sortable: true,
      width: pixel(90),
      renderCell: op => (
        <Text type="body" weight="medium" hasStrikethrough={op.status === 'cancelled'}>
          {op.number}
        </Text>
      ),
    },
    {
      key: 'date',
      header: 'Дата',
      sortable: true,
      width: pixel(132),
      renderCell: op => formatDateShort(op.date),
    },
    {
      key: 'categoryId',
      header: 'Категория',
      sortable: true,
      width: proportional(2, {minWidth: 160}),
      renderCell: op => categoryName.get(op.categoryId) ?? '—',
    },
    {
      key: 'counterparty',
      header: kind === 'income' ? 'От кого / мероприятие' : 'Кому / мероприятие',
      width: proportional(3, {minWidth: 200}),
      renderCell: op => (
        <VStack gap={0.5}>
          <Text type="body">{op.counterparty || '—'}</Text>
          {op.eventId ? (
            <Link href={`/events/${op.eventId}`}>
              {eventTitle.get(op.eventId) ?? 'Мероприятие удалено'}
            </Link>
          ) : null}
          {op.comment ? (
            <Text type="supporting" color="secondary" maxLines={1}>
              {op.comment}
            </Text>
          ) : null}
        </VStack>
      ),
    },
    {
      key: 'method',
      header: 'Способ',
      sortable: true,
      width: pixel(120),
      renderCell: op => PAYMENT_METHOD_LABEL[op.method],
    },
    {
      key: 'amount',
      header: 'Сумма',
      sortable: true,
      width: pixel(150),
      align: 'end',
      renderCell: op => (
        <Text
          type="body"
          weight="semibold"
          hasTabularNumbers
          hasStrikethrough={op.status === 'cancelled'}
        >
          {money(op.amount)}
        </Text>
      ),
    },
    {
      key: 'status',
      header: '',
      width: pixel(120),
      renderCell: op =>
        op.status === 'cancelled' ? (
          <Badge variant="neutral" label="Отменён" />
        ) : op.source === 'stock' ? (
          <Badge variant="info" label="Приход товара" />
        ) : null,
    },
    {
      key: 'actions',
      header: '',
      width: pixel(60),
      align: 'end',
      renderCell: op => (
        <MoreMenu
          size="sm"
          label="Действия с документом"
          items={[
            {label: 'Печать акта', onClick: () => navigate(`/print/finance/${op.id}`)},
            ...(op.status === 'posted' && op.source === 'manual'
              ? [
                  {label: 'Изменить', onClick: () => setEditing(op)},
                  {label: 'Отменить', onClick: () => setToCancel(op)},
                ]
              : []),
          ]}
        />
      ),
    },
  ];

  const categoryOptions = [
    {value: ALL, label: 'Все категории'},
    ...financeCategories
      .filter(category => category.kind === kind)
      .map(category => ({value: category.id, label: category.name})),
  ];

  return (
    <PageFrame
      title={title}
      subtitle={
        kind === 'income'
          ? 'Оплаты клиентов за мероприятия и другие поступления денег'
          : 'Все траты компании: продукты, зарплаты, транспорт, закупки'
      }
      actions={
        <Button
          label={`Новый ${noun}`}
          variant="primary"
          icon={<Icon icon={PlusIcon} size="sm" />}
          onClick={() => setEditing('new')}
        />
      }
    >
      {docId || eventFilter ? (
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Text type="body">
            {eventFilter
              ? `Документы по заказу «${eventTitle.get(eventFilter) ?? 'заказ'}»`
              : linkedDoc
                ? `Документ ${linkedDoc.number}`
                : 'Документ не найден'}
          </Text>
          <Button
            label="Показать все"
            variant="secondary"
            size="sm"
            onClick={() => {
              setParams({});
              setQuery('');
              setMonth(monthOf(new Date().toISOString()));
            }}
          />
        </HStack>
      ) : null}
      <HStack gap={3} wrap="wrap" vAlign="end">
        <Selector
          label="Период"
          isLabelHidden
          width={200}
          options={[
            ...recentMonths(12).map(value => ({value, label: monthLabel(value)})),
            {value: ALL, label: 'За всё время'},
          ]}
          value={month}
          onChange={setMonth}
        />
        <Selector
          label="Категория"
          isLabelHidden
          width={240}
          options={categoryOptions}
          value={categoryId}
          onChange={setCategoryId}
        />
        <TextInput
          label="Поиск"
          isLabelHidden
          type="search"
          width={280}
          placeholder="Номер, контрагент, мероприятие"
          startIcon={MagnifyingGlassIcon}
          hasClear
          value={query}
          onChange={setQuery}
        />
      </HStack>

      <Grid columns={{minWidth: 180, repeat: 'fit'}} gap={3}>
        <Card>
          <VStack gap={1}>
            <Text type="label" color="secondary">
              {kind === 'income' ? 'Пришло за период' : 'Потрачено за период'}
            </Text>
            <Heading level={3}>{money(total)}</Heading>
            <Text type="supporting" color="secondary">
              {postedRows.length} документов
            </Text>
          </VStack>
        </Card>
        {byMethod.map(entry => (
          <Card key={entry.method}>
            <VStack gap={1}>
              <Text type="label" color="secondary">
                {PAYMENT_METHOD_LABEL[entry.method]}
              </Text>
              <Heading level={3}>{money(entry.sum)}</Heading>
            </VStack>
          </Card>
        ))}
      </Grid>

      <Card padding={0}>
        {rows.length > 0 ? (
          <Table
            data={sortedData}
            columns={columns}
            plugins={{sort: sortPlugin}}
            idKey="id"
            hasHover
            verticalAlign="top"
          />
        ) : (
          <EmptyState
            title={`За этот период ${kind === 'income' ? 'доходов' : 'расходов'} нет`}
            description="Смените период или внесите первый документ."
          />
        )}
      </Card>

      {editing ? (
        <OperationDialog
          kind={kind}
          operation={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <AlertDialog
        isOpen={toCancel !== null || error !== null}
        onOpenChange={open => {
          if (!open) {
            setToCancel(null);
            setError(null);
          }
        }}
        title={error ? 'Не удалось отменить' : `Отменить ${toCancel?.number ?? ''}?`}
        description={
          error ??
          'Документ останется в журнале с пометкой «Отменён» и перестанет учитываться в суммах и отчётах.'
        }
        cancelLabel="Закрыть"
        actionLabel={error ? 'Понятно' : 'Отменить документ'}
        actionVariant={error ? 'primary' : 'destructive'}
        onAction={async () => {
          if (error || !toCancel) {
            setError(null);
            setToCancel(null);
            return;
          }
          try {
            await cancelOperation(toCancel.id);
            setToCancel(null);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Ошибка');
          }
        }}
      />
    </PageFrame>
  );
}
