import {useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useStore} from '../lib/store';
import {DISH_UNIT, DRINK_UNIT, PRODUCT_UNIT, planUnitFix} from '../lib/units';

type NoteRow = {id: string; name: string; change: string; note: string};

/**
 * Предложение навести порядок в единицах: показывает, что поменяется, и меняет одной кнопкой.
 * Пересчёт делает сервер заново по своим данным, здесь — только превью.
 */
export function UnitFixCard() {
  const {catalog, catalogTerms, fixUnits} = useStore();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ok: boolean; text: string} | null>(null);

  const plan = planUnitFix(catalog, catalogTerms ?? []);
  const nothingToDo = plan.changes.length === 0 && plan.unusedTerms.length === 0 && plan.missingTerms.length === 0;

  if (nothingToDo) {
    return (
      <VStack gap={2}>
        {result ? <Banner status={result.ok ? 'success' : 'error'} title={result.text} /> : null}
        {plan.skipped.length > 0 ? (
          <Banner
            status="warning"
            title={`Продукты в штуках в тех. картах: ${plan.skipped.map(row => row.name).join(', ')}. Их единицу поправьте вручную.`}
          />
        ) : null}
      </VStack>
    );
  }

  const count = (to: string, kind?: 'dish' | 'product') =>
    plan.changes.filter(row => row.to === to && (!kind || row.kind === kind)).length;
  const dishes = count(DISH_UNIT, 'dish');
  const drinks = count(DRINK_UNIT, 'dish');
  const products = count(PRODUCT_UNIT, 'product');
  const converted = plan.changes.filter(row => row.convert).length;

  const notes: NoteRow[] = [
    ...plan.changes
      .filter(row => row.note && !row.convert)
      .map(row => ({id: row.id, name: row.name, change: `${row.from} → ${row.to}`, note: row.note ?? ''})),
    ...plan.skipped.map(row => ({id: row.id, name: row.name, change: `${row.unit}, не меняем`, note: row.reason})),
  ];

  const columns: TableColumn<NoteRow>[] = [
    {key: 'name', header: 'Позиция', width: proportional(2, {minWidth: 180})},
    {key: 'change', header: 'Единица', width: pixel(170)},
    {key: 'note', header: 'Что проверить', width: proportional(3, {minWidth: 220})},
  ];

  const apply = async () => {
    setConfirming(false);
    setBusy(true);
    setResult(null);
    try {
      await fixUnits();
      setResult({ok: true, text: `Готово: поменяли единицу у ${plan.changes.length} позиций.`});
    } catch (e) {
      setResult({ok: false, text: e instanceof Error ? e.message : 'Не удалось поменять единицы'});
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <VStack gap={3}>
        <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
          <Heading level={3}>Навести порядок в единицах</Heading>
          <Button
            label="Поменять единицы"
            variant="primary"
            isLoading={busy}
            onClick={() => setConfirming(true)}
          />
        </HStack>
        {result ? <Banner status={result.ok ? 'success' : 'error'} title={result.text} /> : null}
        <VStack gap={1}>
          <Text type="body">
            Блюда → «{DISH_UNIT}»: {dishes}
          </Text>
          <Text type="body">
            Напитки → «{DRINK_UNIT}»: {drinks}
          </Text>
          <Text type="body">
            Продукты из тех. карт → «{PRODUCT_UNIT}»: {products}
            {converted > 0 ? ` (у ${converted} из граммов: остаток и себестоимость пересчитаем в кг)` : ''}
          </Text>
          {plan.unusedTerms.length > 0 ? (
            <Text type="body">Уберём из списка, никто не использует: {plan.unusedTerms.join(', ')}</Text>
          ) : null}
          <Text type="supporting" color="secondary">
            Мебель, посуда, персонал и продукты вне тех. карт остаются как есть. Цены и количества в заказах не
            меняются, меняется только подпись единицы.
          </Text>
        </VStack>
        {notes.length > 0 ? (
          <VStack gap={2}>
            <Heading level={4}>Стоит проверить</Heading>
            <Table data={notes} columns={columns} idKey="id" density="compact" />
          </VStack>
        ) : null}
      </VStack>

      <AlertDialog
        isOpen={confirming}
        onOpenChange={open => {
          if (!open) setConfirming(false);
        }}
        title="Поменять единицы?"
        description={`Поменяется единица у ${plan.changes.length} позиций в каталоге. Это сразу видно всем сотрудникам и на сайте.`}
        cancelLabel="Отмена"
        actionLabel="Поменять"
        onAction={() => void apply()}
      />
    </Card>
  );
}
