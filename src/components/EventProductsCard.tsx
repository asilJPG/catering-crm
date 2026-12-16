import {useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {eventProductNeeds, money, techCardWrittenOff} from '../lib/format';
import {useStore} from '../lib/store';
import type {CateringEvent} from '../lib/types';

type Row = {id: string; name: string; need: number; have: number; unit: string; cost: number};

/**
 * Продукты на мероприятие по тех. картам блюд: сколько нужно и сколько есть на складе.
 * Кнопка «Списать продукты» создаёт один документ списания; повторно — только после его отмены.
 */
export function EventProductsCard({event}: {event: CateringEvent}) {
  const {catalog, stockDocs, writeoffEventProducts} = useStore();
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);

  const {needs, dishesWithoutCard} = eventProductNeeds(event, catalog);
  const done = techCardWrittenOff(event.id, stockDocs);
  const byId = new Map(catalog.map(item => [item.id, item]));
  const rows: Row[] = [...needs]
    .map(([id, need]) => {
      const product = byId.get(id);
      return {
        id,
        name: product?.name ?? 'Продукт удалён',
        need,
        have: product?.stock ?? 0,
        unit: product?.unit ?? '',
        cost: need * (product?.costPrice ?? 0),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));

  if (rows.length === 0 && dishesWithoutCard.length === 0) return null;
  const short = rows.filter(row => row.have < row.need);

  const writeoff = async () => {
    setError(null);
    setIsBusy(true);
    try {
      await writeoffEventProducts(event.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось списать');
    } finally {
      setIsBusy(false);
    }
  };

  const columns: TableColumn<Row>[] = [
    {key: 'name', header: 'Продукт', width: proportional(3, {minWidth: 180})},
    {
      key: 'need',
      header: 'Нужно',
      width: pixel(130),
      align: 'end',
      renderCell: row => `${row.need} ${row.unit}`,
    },
    {
      key: 'have',
      header: 'На складе',
      width: pixel(130),
      align: 'end',
      renderCell: row => `${row.have} ${row.unit}`,
    },
    {
      key: 'status',
      header: '',
      width: pixel(150),
      align: 'end',
      renderCell: row =>
        done ? null : row.have >= row.need ? (
          <Badge variant="success" label="Хватает" />
        ) : (
          <Badge variant="error" label={`Не хватает ${Math.round((row.need - row.have) * 1000) / 1000}`} />
        ),
    },
    {
      key: 'cost',
      header: 'Себестоимость',
      width: pixel(150),
      align: 'end',
      renderCell: row => (row.cost > 0 ? money(Math.round(row.cost)) : '—'),
    },
  ];
  const total = rows.reduce((sum, row) => sum + row.cost, 0);
  const canWriteoff = rows.length > 0 && !done && event.status !== 'draft' && event.status !== 'cancelled';

  return (
    <Card>
      <VStack gap={3}>
        <HStack hAlign="between" vAlign="center" wrap="wrap" gap={3}>
          <Heading level={3}>Продукты по тех. картам</Heading>
          {canWriteoff ? (
            <Button
              label="Списать продукты"
              variant="secondary"
              isDisabled={isBusy}
              onClick={() => (short.length > 0 ? setIsConfirming(true) : void writeoff())}
            />
          ) : null}
        </HStack>
        {done ? (
          <Banner
            status="success"
            title={`Продукты списаны: документ ${done.number}`}
            description="Отменить списание можно в разделе «Склад → Списание»."
          />
        ) : null}
        {error ? <Banner status="error" title={error} /> : null}
        {!done && short.length > 0 ? (
          <Banner
            status="info"
            title="На складе не хватает, списание всё равно возможно"
            description={`Остаток уйдёт в минус и погасится следующим приходом: ${short.map(row => row.name).join(', ')}`}
          />
        ) : null}
        {dishesWithoutCard.length > 0 ? (
          <Banner
            status="warning"
            title="У части блюд нет тех. карты"
            description={`Их продукты не учтены: ${[...new Set(dishesWithoutCard)].join(', ')}`}
          />
        ) : null}
        {rows.length > 0 ? (
          <Table data={rows} columns={columns} idKey="id" density="compact" />
        ) : null}
        {rows.length > 0 && total > 0 ? (
          <Text type="supporting" color="secondary">
            Себестоимость продуктов: {money(Math.round(total))}
          </Text>
        ) : null}
      </VStack>
      <AlertDialog
        isOpen={isConfirming}
        onOpenChange={open => {
          if (!open) setIsConfirming(false);
        }}
        title="На складе не хватает продуктов"
        description={`${short
          .map(
            row =>
              `${row.name}: нужно ${row.need} ${row.unit}, есть ${row.have} ${row.unit}`,
          )
          .join('; ')}. Если списать всё равно, остаток уйдёт в минус и погасится следующим приходом.`}
        cancelLabel="Отмена"
        actionLabel="Всё равно списать"
        onAction={() => {
          setIsConfirming(false);
          void writeoff();
        }}
      />
    </Card>
  );
}
