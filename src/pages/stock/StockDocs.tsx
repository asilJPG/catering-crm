import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Icon} from '@astryxdesign/core/Icon';
import {VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {
  Table,
  pixel,
  proportional,
  useTableSortable,
  useTableSortableState,
} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {PlusIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../../components/PageFrame';
import {StockDocDialog} from '../../components/StockDocDialog';
import {formatDateShort, money, stockDocTotal} from '../../lib/format';
import {useStore} from '../../lib/store';
import type {StockDoc, StockDocKind} from '../../lib/types';

/** Журнал поступлений или списаний. Документы не удаляются — отменяются с обратным движением. */
export default function StockDocs({kind}: {kind: StockDocKind}) {
  const {stockDocs, catalog, events, cancelStockDoc} = useStore();
  const navigate = useNavigate();
  const [isCreating, setIsCreating] = useState(false);
  const [toCancel, setToCancel] = useState<StockDoc | null>(null);
  const [error, setError] = useState<string | null>(null);

  const names = new Map(catalog.map(item => [item.id, item.name]));
  const eventTitle = new Map(events.map(event => [event.id, event.title]));
  const rows = stockDocs
    .filter(doc => doc.kind === kind)
    .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
  const isReceipt = kind === 'receipt';

  const {sortedData, sortConfig} = useTableSortableState<StockDoc>({
    data: rows,
    comparators: {
      lines: (a, b) => a.lines.length - b.lines.length,
      total: (a, b) => stockDocTotal(a) - stockDocTotal(b),
    },
  });
  const sortPlugin = useTableSortable<StockDoc>(sortConfig);

  const columns: TableColumn<StockDoc>[] = [
    {
      key: 'number',
      header: '№',
      sortable: true,
      width: pixel(100),
      renderCell: doc => (
        <Text type="body" weight="medium" hasStrikethrough={doc.status === 'cancelled'}>
          {doc.number}
        </Text>
      ),
    },
    {
      key: 'date',
      header: 'Дата',
      sortable: true,
      width: pixel(132),
      renderCell: doc => formatDateShort(doc.date),
    },
    {
      key: 'lines',
      header: 'Позиции',
      sortable: true,
      width: proportional(3, {minWidth: 240}),
      renderCell: doc => (
        <VStack gap={0.5}>
          {doc.lines.slice(0, 3).map(line => (
            <Text key={line.itemId} type="body">
              {names.get(line.itemId) ?? 'Позиция удалена'} × {line.qty}
            </Text>
          ))}
          {doc.lines.length > 3 ? (
            <Text type="supporting" color="secondary">
              и ещё {doc.lines.length - 3}
            </Text>
          ) : null}
        </VStack>
      ),
    },
    {
      key: 'counterparty',
      header: isReceipt ? 'Поставщик' : 'Причина',
      width: proportional(2, {minWidth: 180}),
      renderCell: doc => (
        <VStack gap={0.5}>
          <Text type="body">{(isReceipt ? doc.counterparty : doc.reason) || '—'}</Text>
          {doc.eventId ? (
            <Link href={`/events/${doc.eventId}`}>
              {eventTitle.get(doc.eventId) ?? 'Мероприятие'}
            </Link>
          ) : null}
          {doc.comment ? (
            <Text type="supporting" color="secondary" maxLines={2}>
              {doc.comment}
            </Text>
          ) : null}
        </VStack>
      ),
    },
    ...(isReceipt
      ? [
          {
            key: 'total',
            header: 'Сумма закупки',
            sortable: true,
            width: pixel(150),
            align: 'end',
            renderCell: doc => (stockDocTotal(doc) > 0 ? money(stockDocTotal(doc)) : '—'),
          } satisfies TableColumn<StockDoc>,
        ]
      : []),
    {
      key: 'status',
      header: '',
      width: pixel(110),
      renderCell: doc =>
        doc.status === 'cancelled' ? <Badge variant="neutral" label="Отменён" /> : null,
    },
    {
      key: 'actions',
      header: '',
      width: pixel(60),
      align: 'end',
      renderCell: doc => (
        <MoreMenu
          size="sm"
          label="Действия с документом"
          items={[
            {label: 'Печать акта', onClick: () => navigate(`/print/stock/${doc.id}`)},
            ...(doc.status === 'posted'
              ? [{label: 'Отменить', onClick: () => setToCancel(doc)}]
              : []),
          ]}
        />
      ),
    },
  ];

  return (
    <PageFrame
      title={isReceipt ? 'Приход товара' : 'Списание'}
      subtitle={
        isReceipt
          ? 'Закупка и приход мебели, посуды и оборудования на склад'
          : 'Бой, потери и износ. Недостача по актам возврата попадает сюда автоматически.'
      }
      actions={
        <Button
          label={isReceipt ? 'Оформить приход' : 'Оформить списание'}
          variant="primary"
          icon={<Icon icon={PlusIcon} size="sm" />}
          onClick={() => setIsCreating(true)}
        />
      }
    >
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
            title={isReceipt ? 'Прихода товара пока не было' : 'Списаний пока не было'}
            description="Документ меняет остатки сразу после проведения."
          />
        )}
      </Card>
      {isCreating ? <StockDocDialog kind={kind} onClose={() => setIsCreating(false)} /> : null}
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
          (isReceipt
            ? 'Остатки уменьшатся обратно, а связанный расход на закупку будет отменён.'
            : 'Списанные позиции вернутся на склад.')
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
            await cancelStockDoc(toCancel.id);
            setToCancel(null);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Ошибка');
          }
        }}
      />
    </PageFrame>
  );
}
