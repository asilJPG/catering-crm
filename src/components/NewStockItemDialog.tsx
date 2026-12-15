import {useMemo, useState} from 'react';
import {HStack} from '@astryxdesign/core/Layout';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {TextInput} from '@astryxdesign/core/TextInput';
import {CURRENCY, newId} from '../lib/format';
import {useStore} from '../lib/store';
import type {CatalogItem, ItemKind} from '../lib/types';
import {FormDialog} from './FormDialog';

const KINDS: {value: ItemKind; label: string}[] = [
  {value: 'furniture', label: 'Мебель'},
  {value: 'equipment', label: 'Посуда и оборудование'},
];

/**
 * Быстрое создание товара, которого ещё нет в каталоге, — прямо из прихода на склад.
 * Остаток у нового товара 0: он появится после проведения прихода. Фото и описание
 * можно добавить позже в «Каталоге».
 */
export function NewStockItemDialog({
  onCreated,
  onClose,
}: {
  onCreated: (item: CatalogItem) => void;
  onClose: () => void;
}) {
  const {catalog, saveCatalogItem} = useStore();
  const [kind, setKind] = useState<ItemKind>('furniture');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState('шт.');
  const [price, setPrice] = useState<number | null>(null);

  const categories = useMemo(
    () => [...new Set(catalog.filter(item => item.kind === kind).map(item => item.category))],
    [catalog, kind],
  );

  const submit = () => {
    const item: CatalogItem = {
      id: newId('it'),
      kind,
      category: category.trim() || categories[0] || 'Без категории',
      name: name.trim(),
      unit: unit.trim() || 'шт.',
      price: price ?? 0,
      stock: 0,
    };
    saveCatalogItem(item);
    onCreated(item);
  };

  return (
    <FormDialog
      isOpen
      title="Новый товар"
      subtitle="Он сразу появится в каталоге. Остаток станет равен количеству из этого прихода."
      submitLabel="Создать и выбрать"
      isSubmitDisabled={!name.trim()}
      onClose={onClose}
      onSubmit={submit}>
      <TextInput
        label="Название"
        isRequired
        hasAutoFocus
        placeholder="Например: Стул Кьявари золотой"
        value={name}
        onChange={setName}
      />
      <Selector
        label="Раздел"
        options={KINDS}
        value={kind}
        onChange={value => setKind(value as ItemKind)}
      />
      <TextInput
        label="Категория"
        description={
          categories.length > 0
            ? `Уже есть: ${categories.slice(0, 5).join(', ')}`
            : 'Например: Стулья, Столы, Посуда'
        }
        value={category}
        onChange={setCategory}
      />
      <HStack gap={3}>
        <TextInput label="Единица" width="100%" value={unit} onChange={setUnit} />
        <NumberInput
          label="Цена аренды"
          width="100%"
          min={0}
          units={CURRENCY}
          hasClear
          value={price}
          onChange={setPrice}
        />
      </HStack>
    </FormDialog>
  );
}
