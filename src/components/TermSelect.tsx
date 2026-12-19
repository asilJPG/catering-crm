import {useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Selector} from '@astryxdesign/core/Selector';
import {TextInput} from '@astryxdesign/core/TextInput';
import {termNames} from '../lib/format';
import {useStore} from '../lib/store';
import type {CatalogTerm, ItemKind} from '../lib/types';

const CREATE = '__create__';

/**
 * Выпадающий список категорий или единиц измерения. Последняя строка списка — «Создать…»:
 * открывает поле для нового названия, которое сразу сохраняется в справочнике и выбирается.
 */
export function TermSelect({
  type,
  kind,
  label,
  description,
  value,
  onChange,
  width = '100%',
}: {
  type: CatalogTerm['type'];
  kind?: ItemKind;
  label: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
  width?: number | string;
}) {
  const {catalog, catalogTerms, addCatalogTerm} = useStore();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const names = termNames(catalog, catalogTerms, type, kind);
  // Значение, которого ещё нет в списке (например, у новой позиции), показываем как есть.
  const all = value && !names.includes(value) ? [...names, value] : names;
  const noun = type === 'unit' ? 'единицу' : 'папку';

  const submit = async () => {
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (!trimmed) return;
    setError(null);
    // Уже есть такая — просто выбираем её, без ошибки «уже существует».
    if (!all.includes(trimmed)) {
      try {
        await addCatalogTerm(type, kind, trimmed);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Не удалось создать');
        return;
      }
    }
    onChange(trimmed);
    setCreating(false);
    setName('');
  };

  if (creating) {
    return (
      <VStack gap={2}>
        <TextInput
          label={type === 'unit' ? 'Новая единица' : 'Новая папка'}
          hasAutoFocus
          placeholder={type === 'unit' ? 'Например: кг, набор, час' : 'Например: Супы'}
          value={name}
          onChange={setName}
        />
        {error ? <Banner status="error" title={error} /> : null}
        <HStack gap={2}>
          <Button label="Добавить" size="sm" isDisabled={!name.trim()} onClick={submit} />
          <Button
            label="Отмена"
            size="sm"
            variant="secondary"
            onClick={() => {
              setCreating(false);
              setName('');
              setError(null);
            }}
          />
        </HStack>
      </VStack>
    );
  }

  return (
    <Selector
      label={label}
      width={width}
      description={description}
      placeholder={`Выберите ${type === 'unit' ? 'единицу' : 'папку'}`}
      hasSearch
      options={[
        ...all.map(item => ({value: item, label: item})),
        {value: CREATE, label: `+ Создать ${noun}…`},
      ]}
      value={value}
      onChange={next => (next === CREATE ? setCreating(true) : onChange(next))}
    />
  );
}
