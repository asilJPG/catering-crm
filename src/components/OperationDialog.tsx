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
  eventTotals,
  formatDateShort,
  newId,
  paidFor,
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
  const {financeCategories, events, clients, catalog, finance, createOperation, updateOperation} = useStore();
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

  const paymentCategoryId =
    categories.find(category => category.system === 'event-payment')?.id ??
    (categories.some(category => category.id === 'cat-event-payment') ? 'cat-event-payment' : '');
  const defaultCategory =
    kind === 'income' && eventId && paymentCategoryId
      ? paymentCategoryId
      : (categories.find(category => !category.archived)?.id ?? '');

  /** Что подставить в оплату по заказу: клиент, остаток к оплате и основание. */
  const prefillFor = (id: string | null) => {
    const event = id ? events.find(row => row.id === id) : undefined;
    if (!event) return null;
    const client = clients.find(row => row.id === event.clientId);
    const paid = paidFor(event.id, finance);
    const due = Math.max(Math.round(eventTotals(event, catalog, paid).due), 0);
    return {
      amount: due > 0 ? due : null,
      counterparty: client ? [client.name, client.company].filter(Boolean).join(', ') : '',
      comment: `${paid > 0 ? 'Доплата' : 'Оплата'} по заказу «${event.title}»`,
    };
  };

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
          ...(kind === 'income' && defaultCategory === paymentCategoryId ? (prefillFor(eventId ?? null) ?? {}) : {}),
        },
  );
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const patch = (changes: Partial<Draft>) => setDraft(prev => ({...prev, ...changes}));

  /** Оплата заказа без заказа не сохраняется: иначе непонятно, кто сколько заплатил. */
  const needsEvent = kind === 'income' && !!paymentCategoryId && draft.categoryId === paymentCategoryId;

  const eventOptions = [
    ...(needsEvent ? [] : [{value: NO_EVENT, label: 'Без заказа'}]),
    ...[...events]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(event => ({
        value: event.id,
        label: event.title,
        description: formatDateShort(event.date),
      })),
  ];

  const isValid = !!draft.date && (draft.amount ?? 0) > 0 && !!draft.categoryId && (!needsEvent || !!draft.eventId);

  // Выбрали заказ для оплаты — подставляем клиента, остаток и основание (поля можно поправить).
  const chooseEvent = (value: string) => {
    const id = value === NO_EVENT ? null : value;
    if (!needsEvent || operation) return patch({eventId: id});
    const fill = prefillFor(id);
    patch({eventId: id, ...(fill ?? {})});
  };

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

  const noun = kind === 'income' ? 'доход' : 'расход';
  return (
    <FormDialog
      isOpen
      title={operation ? `${operation.number}: изменить ${noun}` : `Новый ${noun}`}
      subtitle={
        kind === 'income'
          ? 'Оплата клиента или другой доход. Номер документа присвоится автоматически.'
          : 'Любая трата компании. Закупку товара на склад оформляйте в «Приходе товара».'
      }
      submitLabel={operation ? 'Сохранить' : `Сохранить ${noun}`}
      isSubmitDisabled={!isValid || isBusy}
      onClose={onClose}
      onSubmit={submit}>
      {error ? <Banner status="error" title={error} /> : null}
      {categories.length === 0 ? (
        <Banner
          status="warning"
          title="Категории ещё не созданы"
          description="Добавьте их в разделе «Категории»."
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
          label="Категория"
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
        label="Заказ"
        isOptional={!needsEvent}
        isRequired={needsEvent}
        hasSearch
        placeholder="Выберите заказ"
        options={eventOptions}
        value={draft.eventId ?? (needsEvent ? '' : NO_EVENT)}
        onChange={chooseEvent}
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
