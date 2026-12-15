import {useMemo, useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {DateInput} from '@astryxdesign/core/DateInput';
import type {DateInputProps} from '@astryxdesign/core/DateInput';
import {HStack} from '@astryxdesign/core/Layout';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {
  CURRENCY,
  PAYMENT_METHOD_OPTIONS,
  formatDateShort,
  newId,
  todayISO,
} from '../lib/format';
import {useStore} from '../lib/store';
import type {FinanceOperation, MoneyKind, PaymentMethod} from '../lib/types';
import {FormDialog} from './FormDialog';

type ISODate = NonNullable<DateInputProps['value']>;

type Draft = {
  date: string;
  amount: number | null;
  categoryId: string;
  eventId: string | null;
  counterparty: string;
  method: PaymentMethod;
  comment: string;
};

const NO_EVENT = '__none__';

/**
 * Приход или расход: создание и правка. Номер, статус и автора ставит сервер;
 * его ошибки (нет прав, неверная статья) показываются здесь же.
 */
export function OperationDialog({
  kind,
  operation,
  eventId,
  onClose,
}: {
  kind: MoneyKind;
  /** Правка существующей операции; без неё — создание новой. */
  operation?: FinanceOperation;
  /** Заранее выбранное мероприятие (из карточки мероприятия). */
  eventId?: string;
  onClose: () => void;
}) {
  const {financeCategories, events, createOperation, updateOperation} = useStore();
  const categories = useMemo(
    () =>
      financeCategories.filter(
        category =>
          category.kind === kind &&
          category.system !== 'purchase' &&
          (!category.archived || category.id === operation?.categoryId),
      ),
    [financeCategories, kind, operation?.categoryId],
  );

  const defaultCategory =
    kind === 'income' && eventId
      ? 'cat-event-payment'
      : (categories.find(category => !category.archived)?.id ?? '');

  const [draft, setDraft] = useState<Draft>(() =>
    operation
      ? {
          date: operation.date,
          amount: operation.amount,
          categoryId: operation.categoryId,
          eventId: operation.eventId,
          counterparty: operation.counterparty,
          method: operation.method,
          comment: operation.comment,
        }
      : {
          date: todayISO(),
          amount: null,
          categoryId: defaultCategory,
          eventId: eventId ?? null,
          counterparty: '',
          method: 'cash',
          comment: '',
        },
  );
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const patch = (changes: Partial<Draft>) => setDraft(prev => ({...prev, ...changes}));

  const eventOptions = [
    {value: NO_EVENT, label: 'Без мероприятия'},
    ...[...events]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(event => ({
        value: event.id,
        label: event.title,
        description: formatDateShort(event.date),
      })),
  ];

  const isValid = !!draft.date && (draft.amount ?? 0) > 0 && !!draft.categoryId;

  const submit = async () => {
    if (!isValid || isBusy) return;
    setIsBusy(true);
    setError(null);
    const fields = {
      date: draft.date,
      amount: draft.amount ?? 0,
      categoryId: draft.categoryId,
      eventId: draft.eventId,
      counterparty: draft.counterparty,
      method: draft.method,
      comment: draft.comment,
    };
    try {
      if (operation) await updateOperation(operation.id, fields);
      else await createOperation({id: newId(kind === 'income' ? 'inc' : 'exp'), kind, ...fields});
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить');
    } finally {
      setIsBusy(false);
    }
  };

  const noun = kind === 'income' ? 'приход' : 'расход';
  return (
    <FormDialog
      isOpen
      title={operation ? `${operation.number}: изменить ${noun}` : `Новый ${noun}`}
      subtitle={
        kind === 'income'
          ? 'Оплата клиента или другой доход. Номер документа присвоится автоматически.'
          : 'Любая трата компании. Закупки товара на склад вносите поступлением.'
      }
      submitLabel={operation ? 'Сохранить' : `Провести ${noun}`}
      isSubmitDisabled={!isValid || isBusy}
      onClose={onClose}
      onSubmit={submit}>
      {error ? <Banner status="error" title={error} /> : null}
      {categories.length === 0 ? (
        <Banner
          status="warning"
          title="Статьи ещё не созданы"
          description="Добавьте статьи в разделе «Статьи доходов и расходов»."
        />
      ) : null}
      <HStack gap={3}>
        <DateInput
          label="Дата"
          isRequired
          width="100%"
          value={(draft.date || undefined) as ISODate | undefined}
          onChange={date => patch({date: date ?? ''})}
        />
        <NumberInput
          label="Сумма"
          isRequired
          width="100%"
          min={0}
          units={CURRENCY}
          hasClear
          value={draft.amount}
          onChange={amount => patch({amount})}
        />
      </HStack>
      <HStack gap={3}>
        <Selector
          label="Статья"
          isRequired
          width="100%"
          options={categories.map(category => ({value: category.id, label: category.name}))}
          value={draft.categoryId}
          onChange={categoryId => patch({categoryId})}
        />
        <Selector
          label="Способ оплаты"
          width="100%"
          options={PAYMENT_METHOD_OPTIONS}
          value={draft.method}
          onChange={method => patch({method: method as PaymentMethod})}
        />
      </HStack>
      <Selector
        label="Мероприятие"
        isOptional
        hasSearch
        options={eventOptions}
        value={draft.eventId ?? NO_EVENT}
        onChange={value => patch({eventId: value === NO_EVENT ? null : value})}
      />
      <TextInput
        label={kind === 'income' ? 'От кого' : 'Кому (поставщик, сотрудник)'}
        isOptional
        value={draft.counterparty}
        onChange={counterparty => patch({counterparty})}
      />
      <TextArea
        label="Основание и комментарий"
        isOptional
        value={draft.comment}
        onChange={comment => patch({comment})}
      />
    </FormDialog>
  );
}
