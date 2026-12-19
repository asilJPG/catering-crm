import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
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
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {MagnifyingGlassIcon, MinusCircleIcon, TruckIcon} from '@heroicons/react/24/outline';
import {DrillDialog} from '../../components/DrillDialog';
import type {Drill, DrillRow} from '../../components/DrillDialog';
import {PageFrame} from '../../components/PageFrame';
import {StockDocDialog} from '../../components/StockDocDialog';
import {useCurrentUser} from '../../lib/auth';
import {EVENT_STATUS, KIND_LABEL, STOCK_DOC_LABEL, formatDateShort, money, reservedOnDay, todayISO} from '../../lib/format';
import {catalogItemHref} from '../../lib/stats';
import {useStore} from '../../lib/store';
import type {CatalogItem, StockDoc, StockDocKind} from '../../lib/types';

type Row = CatalogItem & {reserved: number; free: number};
const ALL = 'all';

/** Остатки склада: всего, занято сегодня подтверждёнными мероприятиями и свободно. */
export default function StockBalance() {
  const {catalog, reservations, stockDocs, events, kits} = useStore();
  const {can} = useCurrentUser();
  const navigate = useNavigate();
  const [drill, setDrill] = useState<Drill | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(ALL);
  const [dialog, setDialog] = useState<{kind: StockDocKind; itemId?: string} | null>(null);
  const today = todayISO();

  const items = catalog.filter(item => item.stock !== null);
  const categories = [...new Set(items.map(item => item.category))].sort((a, b) =>
    a.localeCompare(b, 'ru'),
  );
  const needle = query.trim().toLowerCase();
  const rows: Row[] = items
    .filter(item => category === ALL || item.category === category)
    .filter(item => !needle || item.name.toLowerCase().includes(needle))
    .map(item => {
      const reserved = reservedOnDay(reservations, item.id, today);
      return {...item, reserved, free: (item.stock ?? 0) - reserved};
    })
    .sort(
      (a, b) => a.category.localeCompare(b.category, 'ru') || a.name.localeCompare(b.name, 'ru'),
    );

  const {sortedData, sortConfig} = useTableSortableState<Row>({
    data: rows,
    comparators: {
      price: (a, b) => a.price - b.price,
      stock: (a, b) => (a.stock ?? 0) - (b.stock ?? 0),
      reserved: (a, b) => a.reserved - b.reserved,
      free: (a, b) => a.free - b.free,
    },
  });
  const sortPlugin = useTableSortable<Row>(sortConfig);

  // ── Документы по позиции (как «Движение товара» в iiko) ──
  const docsWith = (itemId: string, kind?: StockDocKind) =>
    stockDocs
      .filter(doc => doc.status === 'posted' && (!kind || doc.kind === kind))
      .filter(doc => doc.lines.some(line => line.itemId === itemId))
      .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
  const qtyIn = (doc: StockDoc, itemId: string) =>
    doc.lines.filter(line => line.itemId === itemId).reduce((sum, line) => sum + line.qty, 0);
  const docRow = (doc: StockDoc, item: CatalogItem): DrillRow => ({
    id: doc.id,
    title: `${STOCK_DOC_LABEL[doc.kind]} ${doc.number}`,
    details: [
      formatDateShort(doc.date),
      `${doc.kind === 'receipt' ? '+' : '−'}${qtyIn(doc, item.id)} ${item.unit}`,
      doc.kind === 'receipt' ? doc.counterparty : doc.reason,
    ]
      .filter(Boolean)
      .join(' · '),
    amount: null,
    href: `/print/stock/${doc.id}`,
  });
  const eventRowsWith = (itemId: string) =>
    events
      .filter(event => event.status !== 'cancelled' && event.lines.some(line => line.itemId === itemId))
      .sort((a, b) => b.date.localeCompare(a.date));

  const receiptsDrill = (item: CatalogItem, docs: StockDoc[]): Drill => ({
    title: `Приход: ${item.name}`,
    explain: 'Проведённые документы прихода, где есть эта позиция.',
    rows: docs.map(doc => docRow(doc, item)),
  });
  const movementDrill = (item: CatalogItem): Drill => {
    const docRows = docsWith(item.id).map(doc => ({date: doc.date, row: docRow(doc, item)}));
    const orderRows = eventRowsWith(item.id)
      .filter(event => event.status !== 'draft')
      .map(event => ({
        date: event.date,
        row: {
          id: `event-${event.id}`,
          title: `Заказ: ${event.title}`,
          details: [
            formatDateShort(event.date),
            `занято ${event.lines.filter(line => line.itemId === item.id).reduce((sum, line) => sum + line.qty, 0)} ${item.unit}`,
            EVENT_STATUS[event.status].label.toLowerCase(),
          ].join(' · '),
          amount: null,
          href: `/events/${event.id}`,
        } satisfies DrillRow,
      }));
    return {
      title: `Движение: ${item.name}`,
      explain: 'Приход и списание со склада, а также заказы, на которые позиция занята. Новые сверху.',
      rows: [...docRows, ...orderRows].sort((a, b) => b.date.localeCompare(a.date)).map(entry => entry.row),
    };
  };
  const usageDrill = (item: CatalogItem): Drill => ({
    title: `Где используется: ${item.name}`,
    explain: 'Комплекты и заказы (кроме отменённых), в которые входит позиция.',
    rows: [
      ...kits
        .filter(kit => kit.items.some(entry => entry.itemId === item.id))
        .map(kit => ({
          id: `kit-${kit.id}`,
          title: `Комплект: ${kit.name}`,
          details: `${kit.items.find(entry => entry.itemId === item.id)?.qty ?? 0} ${item.unit} в комплекте`,
          amount: null,
          href: `/catalog/kits?item=${encodeURIComponent(kit.id)}`,
        })),
      ...eventRowsWith(item.id).map(event => ({
        id: `event-${event.id}`,
        title: `Заказ: ${event.title}`,
        details: [formatDateShort(event.date), EVENT_STATUS[event.status].label.toLowerCase()].join(' · '),
        amount: null,
        href: `/events/${event.id}`,
      })),
    ],
  });

  const columns: TableColumn<Row>[] = [
    {
      key: 'name',
      header: 'Позиция',
      sortable: true,
      width: proportional(3, {minWidth: 220}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Text type="body" weight="medium">
            {row.name}
          </Text>
          <Text type="supporting" color="secondary">
            {KIND_LABEL[row.kind]} · {row.category}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'price',
      header: 'Аренда',
      sortable: true,
      width: pixel(150),
      align: 'end',
      renderCell: row => money(row.price),
    },
    {key: 'stock', header: 'Всего', sortable: true, width: pixel(110), align: 'end'},
    {key: 'reserved', header: 'Занято сегодня', sortable: true, width: pixel(165), align: 'end'},
    {
      key: 'free',
      header: 'Свободно',
      sortable: true,
      width: pixel(132),
      align: 'end',
      renderCell: row => (
        <Badge
          variant={
            row.free <= 0 ? 'error' : row.free < (row.stock ?? 0) * 0.2 ? 'warning' : 'neutral'
          }
          label={String(row.free)}
        />
      ),
    },
    {
      key: 'actions',
      header: '',
      width: pixel(60),
      align: 'end',
      renderCell: row => {
        const receipts = docsWith(row.id, 'receipt');
        return (
          <MoreMenu
            size="sm"
            label="Действия с позицией"
            items={[
              {label: 'Открыть позицию', onClick: () => navigate(catalogItemHref(row))},
              ...(can.manageStock
                ? [
                    receipts.length > 0
                      ? {
                          label: `Документы прихода (${receipts.length})`,
                          onClick: () => setDrill(receiptsDrill(row, receipts)),
                        }
                      : {label: 'Прихода ещё не было', isDisabled: true},
                    {label: 'Движение товара', onClick: () => setDrill(movementDrill(row))},
                  ]
                : []),
              {label: 'Где используется', onClick: () => setDrill(usageDrill(row))},
              ...(can.manageStock
                ? [
                    {type: 'divider' as const},
                    {label: 'Приход товара', onClick: () => setDialog({kind: 'receipt', itemId: row.id})},
                    {label: 'Списание', onClick: () => setDialog({kind: 'writeoff', itemId: row.id})},
                  ]
                : []),
            ]}
          />
        );
      },
    },
  ];

  return (
    <PageFrame
      title="Остатки"
      subtitle="Мебель, посуда и оборудование на складе. Занятость считается по подтверждённым мероприятиям."
      actions={
        can.manageStock ? (
          <HStack gap={2}>
            <Button
              label="Списание"
              variant="secondary"
              icon={<Icon icon={MinusCircleIcon} size="sm" />}
              onClick={() => setDialog({kind: 'writeoff'})}
            />
            <Button
              label="Приход товара"
              variant="primary"
              icon={<Icon icon={TruckIcon} size="sm" />}
              onClick={() => setDialog({kind: 'receipt'})}
            />
          </HStack>
        ) : undefined
      }
    >
      <HStack gap={3} wrap="wrap">
        <TextInput
          label="Поиск"
          isLabelHidden
          type="search"
          width={300}
          placeholder="Название позиции"
          startIcon={MagnifyingGlassIcon}
          hasClear
          value={query}
          onChange={setQuery}
        />
        <Selector
          label="Категория"
          isLabelHidden
          width={240}
          options={[{value: ALL, label: 'Все категории'}, ...categories]}
          value={category}
          onChange={setCategory}
        />
      </HStack>
      <Card padding={0}>
        <Table
          data={sortedData}
          columns={columns}
          plugins={{sort: sortPlugin}}
          idKey="id"
          hasHover
        />
      </Card>
      <DrillDialog drill={drill} onClose={() => setDrill(null)} />
      {dialog ? (
        <StockDocDialog kind={dialog.kind} itemId={dialog.itemId} onClose={() => setDialog(null)} />
      ) : null}
    </PageFrame>
  );
}
