import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {VStack} from '@astryxdesign/core/Layout';
import {
  Table,
  pixel,
  proportional,
  useTableSortable,
  useTableSortableState,
} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {PageFrame} from '../../components/PageFrame';
import {
  eventEnd,
  eventProductNeeds,
  isReserving,
  money,
  round3,
  techCardWrittenOff,
  todayISO,
} from '../../lib/format';
import {useStore} from '../../lib/store';

type Row = {
  id: string;
  name: string;
  unit: string;
  need: number;
  have: number;
  toBuy: number;
  cost: number;
  events: number;
};

/**
 * Что закупить: сумма потребностей по тех. картам всех предстоящих подтверждённых мероприятий,
 * по которым продукты ещё не списаны, минус остаток на складе.
 */
export default function Purchase() {
  const {events, catalog, stockDocs} = useStore();
  const today = todayISO();
  const byId = new Map(catalog.map(item => [item.id, item]));

  const upcoming = events.filter(
    event =>
      isReserving(event.status) &&
      eventEnd(event) >= today &&
      !techCardWrittenOff(event.id, stockDocs),
  );

  const totals = new Map<string, {need: number; events: Set<string>}>();
  const withoutCard = new Set<string>();
  for (const event of upcoming) {
    const {needs, dishesWithoutCard} = eventProductNeeds(event, catalog);
    dishesWithoutCard.forEach(name => withoutCard.add(name));
    for (const [productId, qty] of needs) {
      const entry = totals.get(productId) ?? {need: 0, events: new Set<string>()};
      entry.need = round3(entry.need + qty);
      entry.events.add(event.id);
      totals.set(productId, entry);
    }
  }

  const rows: Row[] = [...totals]
    .map(([id, entry]) => {
      const product = byId.get(id);
      const have = product?.stock ?? 0;
      const toBuy = round3(Math.max(entry.need - have, 0));
      return {
        id,
        name: product?.name ?? 'Продукт удалён',
        unit: product?.unit ?? '',
        need: entry.need,
        have,
        toBuy,
        cost: toBuy * (product?.costPrice ?? 0),
        events: entry.events.size,
      };
    })
    .sort((a, b) => b.toBuy - a.toBuy || a.name.localeCompare(b.name, 'ru'));

  const {sortedData, sortConfig} = useTableSortableState<Row>({
    data: rows,
    comparators: {
      events: (a, b) => a.events - b.events,
      need: (a, b) => a.need - b.need,
      have: (a, b) => a.have - b.have,
      toBuy: (a, b) => a.toBuy - b.toBuy,
      cost: (a, b) => a.cost - b.cost,
    },
  });
  const sortPlugin = useTableSortable<Row>(sortConfig);

  const columns: TableColumn<Row>[] = [
    {
      key: 'name',
      header: 'Продукт',
      sortable: true,
      width: proportional(3, {minWidth: 180}),
    },
    {key: 'events', header: 'Мероприятий', sortable: true, width: pixel(145), align: 'end'},
    {
      key: 'need',
      header: 'Нужно всего',
      sortable: true,
      width: pixel(162),
      align: 'end',
      renderCell: r => `${r.need} ${r.unit}`,
    },
    {
      key: 'have',
      header: 'На складе',
      sortable: true,
      width: pixel(152),
      align: 'end',
      renderCell: r => `${r.have} ${r.unit}`,
    },
    {
      key: 'toBuy',
      header: 'Докупить',
      sortable: true,
      width: pixel(150),
      align: 'end',
      renderCell: r =>
        r.toBuy > 0 ? (
          <Badge variant="error" label={`${r.toBuy} ${r.unit}`} />
        ) : (
          <Badge variant="success" label="Хватает" />
        ),
    },
    {
      key: 'cost',
      header: 'Примерно на',
      sortable: true,
      width: pixel(150),
      align: 'end',
      renderCell: r => (r.cost > 0 ? money(Math.round(r.cost)) : '—'),
    },
  ];
  const sum = rows.reduce((total, row) => total + row.cost, 0);

  return (
    <PageFrame
      title="Что закупить"
      subtitle="Продукты под предстоящие подтверждённые мероприятия по технологическим картам блюд"
    >
      {withoutCard.size > 0 ? (
        <Banner
          status="warning"
          title="У части блюд нет тех. карты"
          description={`Их продукты не учтены: ${[...withoutCard].join(', ')}`}
        />
      ) : null}
      <Card padding={0}>
        {rows.length > 0 ? (
          <Table
            data={sortedData}
            columns={columns}
            plugins={{sort: sortPlugin}}
            idKey="id"
            hasHover
          />
        ) : (
          <EmptyState
            title="Закупать нечего"
            description="Нет предстоящих подтверждённых мероприятий с блюдами, у которых заполнена тех. карта."
          />
        )}
      </Card>
      {rows.length > 0 && sum > 0 ? (
        <VStack>
          <Text type="supporting" color="secondary">
            Примерная стоимость закупки по себестоимости продуктов: {money(Math.round(sum))}
          </Text>
        </VStack>
      ) : null}
    </PageFrame>
  );
}
