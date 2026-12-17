import {useState} from 'react';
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
import {PageFrame} from '../../components/PageFrame';
import {StockDocDialog} from '../../components/StockDocDialog';
import {useCurrentUser} from '../../lib/auth';
import {KIND_LABEL, money, reservedOnDay, todayISO} from '../../lib/format';
import {useStore} from '../../lib/store';
import type {CatalogItem, StockDocKind} from '../../lib/types';

type Row = CatalogItem & {reserved: number; free: number};
const ALL = 'all';

/** Остатки склада: всего, занято сегодня подтверждёнными мероприятиями и свободно. */
export default function StockBalance() {
  const {catalog, reservations} = useStore();
  const {can} = useCurrentUser();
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
    ...(can.manageStock
      ? [
          {
            key: 'actions',
            header: '',
            width: pixel(60),
            align: 'end',
            renderCell: row => (
              <MoreMenu
                size="sm"
                label="Движение по позиции"
                items={[
                  {
                    label: 'Приход товара',
                    onClick: () => setDialog({kind: 'receipt', itemId: row.id}),
                  },
                  {label: 'Списание', onClick: () => setDialog({kind: 'writeoff', itemId: row.id})},
                ]}
              />
            ),
          } satisfies TableColumn<Row>,
        ]
      : []),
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
      {dialog ? (
        <StockDocDialog kind={dialog.kind} itemId={dialog.itemId} onClose={() => setDialog(null)} />
      ) : null}
    </PageFrame>
  );
}
