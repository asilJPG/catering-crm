import {useMemo, useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {DateInput} from '@astryxdesign/core/DateInput';
import type {DateInputProps} from '@astryxdesign/core/DateInput';
import {Divider} from '@astryxdesign/core/Divider';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {StackItem} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {TrashIcon} from '@heroicons/react/24/outline';
import {
  CURRENCY,
  PAYMENT_METHOD_OPTIONS,
  money,
  newId,
  stockDocTotal,
  todayISO,
} from '../lib/format';
import {useStore} from '../lib/store';
import type {PaymentMethod, StockDocKind} from '../lib/types';
import {FormDialog} from './FormDialog';
import {NewStockItemDialog} from './NewStockItemDialog';

type ISODate = NonNullable<DateInputProps['value']>;
type Line = {key: string; itemId: string; qty: number | null; unitCost: number | null};

/** Служебное значение списка: не товар, а команда «создать новый». */
const NEW_ITEM = '__new_item__';

const WRITEOFF_REASONS = ['Бой', 'Потеря', 'Износ', 'Порча', 'Инвентаризация', 'Другое'];

/**
 * Поступление или списание со склада. Сервер проводит документ целиком или никак:
 * проверяет остатки, меняет их, для поступления с ценой создаёт расход «Закупка для склада».
 */
export function StockDocDialog({
  kind,
  itemId,
  onClose,
}: {
  kind: StockDocKind;
  /** Позиция, с которой открыли диалог (из остатков). */
  itemId?: string;
  onClose: () => void;
}) {
  const {catalog, createStockDoc} = useStore();
  const stockItems = useMemo(
    () =>
      catalog
        .filter(item => item.stock !== null)
        .sort((a, b) => a.category.localeCompare(b.category, 'ru') || a.name.localeCompare(b.name, 'ru')),
    [catalog],
  );
  const byId = useMemo(() => new Map(stockItems.map(item => [item.id, item])), [stockItems]);
  const itemOptions = stockItems.map(item => ({
    value: item.id,
    label: item.name,
    description: `${item.category} · на складе ${item.stock}`,
  }));
  // В конце списка прихода — создание нового товара, чтобы не уходить в каталог.
  const options =
    kind === 'receipt'
      ? [
          ...itemOptions,
          {
            value: NEW_ITEM,
            label: '+ Новый товар',
            description: 'Если товара ещё нет в каталоге — создать его здесь',
          },
        ]
      : itemOptions;

  const [date, setDate] = useState(todayISO());
  const [counterparty, setCounterparty] = useState('');
  const [reason, setReason] = useState(WRITEOFF_REASONS[0]);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [comment, setComment] = useState('');
  const [lines, setLines] = useState<Line[]>([
    {key: newId('l'), itemId: itemId ?? stockItems[0]?.id ?? '', qty: 1, unitCost: kind === 'receipt' ? null : 0},
  ]);
  const [creatingFor, setCreatingFor] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const setLine = (key: string, changes: Partial<Line>) =>
    setLines(prev => prev.map(line => (line.key === key ? {...line, ...changes} : line)));

  const clean = lines.map(line => ({itemId: line.itemId, qty: line.qty ?? 0, unitCost: line.unitCost ?? 0}));
  const total = stockDocTotal({lines: clean});
  const duplicates = new Set(clean.map(line => line.itemId)).size !== clean.length;
  const isValid =
    !!date &&
    clean.length > 0 &&
    !duplicates &&
    clean.every(
      line =>
        line.itemId &&
        (byId.get(line.itemId)?.kind === 'product' || Number.isInteger(line.qty)) &&
        line.qty > 0 &&
        line.unitCost >= 0,
    );

  // Продукты разрешено списывать в минус, но сначала спрашиваем.
  const shortLines =
    kind === 'writeoff'
      ? clean.filter(line => {
          const item = byId.get(line.itemId);
          return item?.kind === 'product' && line.qty > (item.stock ?? 0);
        })
      : [];

  const submit = async (confirmed = false) => {
    if (!isValid || isBusy) return;
    if (shortLines.length > 0 && !confirmed) {
      setIsConfirming(true);
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      await createStockDoc({
        id: newId(kind === 'receipt' ? 'rcpt' : 'wo'),
        kind,
        date,
        lines: clean,
        counterparty: kind === 'receipt' ? counterparty : '',
        reason: kind === 'writeoff' ? reason : '',
        comment,
        method,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось провести документ');
    } finally {
      setIsBusy(false);
    }
  };

  const isReceipt = kind === 'receipt';
  return (
    <FormDialog
      isOpen
      width={680}
      title={isReceipt ? 'Приход товара на склад' : 'Списание со склада'}
      subtitle={
        isReceipt
          ? 'Остатки увеличатся сразу. Если указать цену закупки, сумма автоматически попадёт в расходы.'
          : 'Остатки уменьшатся сразу. Мебель и посуду больше остатка списать нельзя; продукты можно, остаток уйдёт в минус.'
      }
      submitLabel="Провести документ"
      isSubmitDisabled={!isValid || isBusy}
      onClose={onClose}
      onSubmit={() => void submit()}>
      {error ? <Banner status="error" title={error} /> : null}
      <HStack gap={3}>
        <DateInput
          label="Дата"
          isRequired
          width="100%"
          value={(date || undefined) as ISODate | undefined}
          onChange={value => setDate(value ?? '')}
        />
        {isReceipt ? (
          <Selector
            label="Как оплачено"
            width="100%"
            options={PAYMENT_METHOD_OPTIONS}
            value={method}
            onChange={value => setMethod(value as PaymentMethod)}
          />
        ) : (
          <Selector
            label="Причина"
            width="100%"
            options={WRITEOFF_REASONS}
            value={reason}
            onChange={setReason}
          />
        )}
      </HStack>
      {isReceipt ? (
        <TextInput
          label="Поставщик"
          isOptional
          value={counterparty}
          onChange={setCounterparty}
        />
      ) : null}

      <Divider />
      <VStack gap={2}>
        <Text type="label" color="secondary">
          Позиции
        </Text>
        {lines.map((line, index) => {
          const item = byId.get(line.itemId);
          return (
            <HStack key={line.key} gap={2} vAlign="end">
              <StackItem size="fill">
                <Selector
                  label={`Позиция ${index + 1}`}
                  isLabelHidden
                  hasSearch
                  options={options}
                  value={line.itemId}
                  onChange={value =>
                    value === NEW_ITEM ? setCreatingFor(line.key) : setLine(line.key, {itemId: value})
                  }
                />
              </StackItem>
              <NumberInput
                label={`Количество ${index + 1}`}
                isLabelHidden
                width={110}
                min={item?.kind === 'product' ? 0.001 : 1}
                max={!isReceipt && item?.stock !== null && item?.kind !== 'product' ? (item?.stock ?? undefined) : undefined}
                isIntegerOnly={item?.kind !== 'product'}
                hasNumberSteppers
                units={item?.kind === 'product' ? item.unit : 'шт.'}
                value={line.qty}
                onChange={qty => setLine(line.key, {qty})}
              />
              {isReceipt ? (
                <NumberInput
                  label={`Цена закупки ${index + 1}`}
                  isLabelHidden
                  width={160}
                  min={0}
                  units={CURRENCY}
                  placeholder="Цена за шт."
                  hasClear
                  value={line.unitCost}
                  onChange={unitCost => setLine(line.key, {unitCost})}
                />
              ) : null}
              <IconButton
                label="Убрать строку"
                variant="ghost"
                icon={<Icon icon={TrashIcon} size="sm" />}
                isDisabled={lines.length === 1}
                onClick={() => setLines(prev => prev.filter(entry => entry.key !== line.key))}
              />
            </HStack>
          );
        })}
        <HStack hAlign="between" vAlign="center">
          <Button
            label="Добавить позицию"
            variant="ghost"
            size="sm"
            onClick={() =>
              setLines(prev => [
                ...prev,
                {key: newId('l'), itemId: stockItems[0]?.id ?? '', qty: 1, unitCost: isReceipt ? null : 0},
              ])
            }
          />
          {isReceipt ? (
            <Text type="body" weight="semibold" hasTabularNumbers>
              Сумма закупки: {money(total)}
            </Text>
          ) : null}
        </HStack>
        {duplicates ? (
          <Text type="supporting" color="secondary">
            Одна позиция указана дважды — объедините строки.
          </Text>
        ) : null}
      </VStack>
      <TextArea label="Комментарий" isOptional value={comment} onChange={setComment} />
      {creatingFor ? (
        <NewStockItemDialog
          onClose={() => setCreatingFor(null)}
          onCreated={item => {
            setLine(creatingFor, {itemId: item.id});
            setCreatingFor(null);
          }}
        />
      ) : null}
      <AlertDialog
        isOpen={isConfirming}
        onOpenChange={open => {
          if (!open) setIsConfirming(false);
        }}
        title="На складе не хватает продуктов"
        description={`${shortLines
          .map(line => {
            const item = byId.get(line.itemId);
            return `${item?.name}: списываете ${line.qty} ${item?.unit}, есть ${item?.stock ?? 0} ${item?.unit}`;
          })
          .join('; ')}. Остаток уйдёт в минус и погасится следующим приходом.`}
        cancelLabel="Отмена"
        actionLabel="Всё равно списать"
        onAction={() => {
          setIsConfirming(false);
          void submit(true);
        }}
      />
    </FormDialog>
  );
}
