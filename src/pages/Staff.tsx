import {useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Selector} from '@astryxdesign/core/Selector';
import {Switch} from '@astryxdesign/core/Switch';
import {
  Table,
  pixel,
  proportional,
  useTableSortable,
  useTableSortableState,
} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {PlusIcon} from '@heroicons/react/24/outline';
import {FormDialog} from '../components/FormDialog';
import {PageFrame} from '../components/PageFrame';
import {useCurrentUser} from '../lib/auth';
import {formatDateShort, newId, todayISO} from '../lib/format';
import {
  cleanTelegram,
  positionName,
  positionOptions,
  telegramUrl,
  upcomingFor,
} from '../lib/staff';
import {useStore} from '../lib/store';
import type {StaffMember} from '../lib/types';

type Filter = 'active' | 'all';

const emptyPerson = (): StaffMember => ({
  id: '',
  name: '',
  phone: '',
  telegram: '',
  note: '',
  active: true,
  createdAt: '',
});

const NO_POSITION = '';
const ALL_POSITIONS = '__all__';

/** Пока таблиц нет: администратор создаёт их кнопкой, остальным объясняем, к кому идти. */
function SetupCard() {
  const {setupStaff} = useStore();
  const {user} = useCurrentUser();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setConfirming(false);
    setBusy(true);
    setError(null);
    try {
      await setupStaff();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось включить раздел');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <VStack gap={3}>
        {error ? <Banner status="error" title={error} /> : null}
        <EmptyState
          title="Раздел ещё не включён"
          description={
            user.role === 'admin'
              ? 'Для персонала в базе нужны две новые таблицы: список людей и кто на каком заказе. Существующие данные не меняются.'
              : 'Раздел включает администратор: в базе нужно создать таблицы для персонала.'
          }
          actions={
            user.role === 'admin' ? (
              <Button
                label={busy ? 'Включаем…' : 'Включить раздел'}
                variant="primary"
                isDisabled={busy}
                onClick={() => setConfirming(true)}
              />
            ) : undefined
          }
        />
      </VStack>
      <AlertDialog
        isOpen={confirming}
        onOpenChange={setConfirming}
        title="Создать таблицы персонала в базе?"
        description="Появятся таблицы staff и event_staff. Заказы, клиенты, каталог и деньги не меняются."
        cancelLabel="Отмена"
        actionLabel="Создать"
        actionVariant="primary"
        onAction={run}
      />
    </Card>
  );
}

export default function Staff() {
  const {staff, staffReady, eventStaff, events, catalog, saveStaff, removeStaff} = useStore();
  // Переходы из каталога: ?person=<id> — открыть карточку, ?new=<должность> — новый человек на должность.
  const [params, setParams] = useSearchParams();
  const linkedPerson = staff.find(person => person.id === params.get('person')) ?? null;
  const newFor = params.get('new');
  const [filter, setFilter] = useState<Filter>(linkedPerson && !linkedPerson.active ? 'all' : 'active');
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState(ALL_POSITIONS);
  const [draft, setDraft] = useState<StaffMember | null>(
    linkedPerson ?? (newFor !== null ? {...emptyPerson(), positionId: newFor || undefined} : null),
  );
  const [toRemove, setToRemove] = useState<StaffMember | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = todayISO();
  const positions = positionOptions(catalog);
  const query = search.trim().toLowerCase();
  const digits = query.replace(/\D/g, '');
  const matches = (person: StaffMember) =>
    !query ||
    person.name.toLowerCase().includes(query) ||
    (digits !== '' && person.phone.replace(/\D/g, '').includes(digits)) ||
    (person.telegram !== '' && person.telegram.toLowerCase().includes(query.replace(/^@/, '')));
  const visible = staff.filter(
    person =>
      (filter === 'all' || person.active) &&
      (position === ALL_POSITIONS || (person.positionId ?? NO_POSITION) === position) &&
      matches(person),
  );

  const openDraft = (person: StaffMember) => {
    setError(null);
    setDraft(person);
  };

  const closeDraft = () => {
    setDraft(null);
    if (params.has('person') || params.has('new')) setParams({}, {replace: true});
  };

  const nextEvents = (id: string) => upcomingFor(id, eventStaff, events, today);

  const {sortedData, sortConfig} = useTableSortableState<StaffMember>({
    data: visible,
    comparators: {
      position: (a, b) =>
        positionName(catalog, a.positionId).localeCompare(positionName(catalog, b.positionId), 'ru'),
      upcoming: (a, b) => nextEvents(a.id).length - nextEvents(b.id).length,
    },
  });
  const sortPlugin = useTableSortable<StaffMember>(sortConfig);

  const columns: TableColumn<StaffMember>[] = [
    {
      key: 'name',
      header: 'ФИО',
      sortable: true,
      width: proportional(3, {minWidth: 200}),
      renderCell: person => (
        <VStack gap={0}>
          <HStack gap={2} vAlign="center">
            <Link label={`Карточка: ${person.name}`} onClick={() => openDraft(person)}>
              <Text type="body" weight="medium">
                {person.name}
              </Text>
            </Link>
            {person.active ? null : <Badge variant="neutral" label="Не работает" />}
          </HStack>
          {person.note ? (
            <Text type="supporting" color="secondary">
              {person.note}
            </Text>
          ) : null}
        </VStack>
      ),
    },
    {
      key: 'position',
      header: 'Должность',
      sortable: true,
      width: proportional(2, {minWidth: 140}),
      renderCell: person => positionName(catalog, person.positionId) || '—',
    },
    {
      key: 'phone',
      header: 'Контакты',
      width: pixel(180),
      renderCell: person => (
        <VStack gap={0.5}>
          <Link href={`tel:${person.phone.replace(/[^\d+]/g, '')}`}>{person.phone}</Link>
          {person.telegram ? (
            <Link href={telegramUrl(person.telegram)} isExternalLink>
              @{person.telegram}
            </Link>
          ) : null}
        </VStack>
      ),
    },
    {
      key: 'upcoming',
      header: 'Ближайшие выходы',
      sortable: true,
      width: proportional(2, {minWidth: 170}),
      renderCell: person => {
        const list = nextEvents(person.id);
        if (list.length === 0) return '—';
        return (
          <Link href={`/events/${list[0].id}`}>
            {formatDateShort(list[0].date)}
            {list.length > 1 ? ` и ещё ${list.length - 1}` : ''}
          </Link>
        );
      },
    },
    {
      key: 'actions',
      header: '',
      width: pixel(60),
      align: 'end',
      renderCell: person => (
        <MoreMenu
          size="sm"
          label="Действия с человеком"
          items={[
            {label: 'Изменить', onClick: () => openDraft(person)},
            {label: 'Удалить', onClick: () => setToRemove(person)},
          ]}
        />
      ),
    },
  ];

  const submit = async () => {
    if (!draft) return;
    const row = {
      ...draft,
      id: draft.id || newId('st'),
      name: draft.name.trim(),
      phone: draft.phone.trim(),
      telegram: cleanTelegram(draft.telegram),
      createdAt: draft.createdAt || today,
    };
    try {
      setError(null);
      await saveStaff(row);
      closeDraft();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить');
    }
  };

  const remove = async () => {
    if (!toRemove) return;
    const person = toRemove;
    setToRemove(null);
    try {
      setError(null);
      await removeStaff(person.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось удалить');
    }
  };

  if (!staffReady) {
    return (
      <PageFrame title="Персонал" subtitle="Официанты, повара, бармены и все, кто выходит на мероприятия">
        <SetupCard />
      </PageFrame>
    );
  }

  return (
    <PageFrame
      title="Персонал"
      subtitle="Официанты, повара, бармены и все, кто выходит на мероприятия. Кто на какой заказ выходит, отмечается в карточке заказа"
      actions={
        <Button
          label="Добавить человека"
          variant="primary"
          icon={<Icon icon={PlusIcon} size="sm" />}
          onClick={() => openDraft(emptyPerson())}
        />
      }
    >
      {error && !draft ? <Banner status="error" title={error} onDismiss={() => setError(null)} /> : null}

      <HStack gap={3} wrap="wrap" vAlign="center">
        <SegmentedControl label="Кого показать" value={filter} onChange={v => setFilter(v as Filter)}>
          <SegmentedControlItem
            value="active"
            label={`Работают (${staff.filter(person => person.active).length})`}
          />
          <SegmentedControlItem value="all" label={`Все (${staff.length})`} />
        </SegmentedControl>
        <Selector
          label="Должность"
          isLabelHidden
          width={220}
          options={[
            {value: ALL_POSITIONS, label: 'Все должности'},
            ...positions,
            {value: NO_POSITION, label: 'Без должности'},
          ]}
          value={position}
          onChange={setPosition}
        />
        <TextInput
          label="Поиск"
          isLabelHidden
          type="search"
          width={280}
          placeholder="ФИО, телефон или ник"
          value={search}
          onChange={setSearch}
        />
      </HStack>

      <Card padding={0}>
        {visible.length > 0 ? (
          <Table data={sortedData} columns={columns} plugins={{sort: sortPlugin}} idKey="id" hasHover />
        ) : (
          <EmptyState
            title={staff.length === 0 ? 'Персонала пока нет' : 'Никого не нашли'}
            description={
              staff.length === 0
                ? 'Добавьте официантов, поваров и барменов: ФИО, телефон и ник в Telegram.'
                : 'Измените поиск или покажите всех.'
            }
          />
        )}
      </Card>

      <FormDialog
        isOpen={draft !== null}
        title={draft?.id ? 'Человек из персонала' : 'Новый человек в персонале'}
        isSubmitDisabled={!draft || !draft.name.trim() || draft.phone.replace(/\D/g, '').length < 7}
        onClose={closeDraft}
        onSubmit={submit}
      >
        {draft ? (
          <>
            {error ? <Banner status="error" title={error} /> : null}
            <TextInput
              label="ФИО"
              isRequired
              value={draft.name}
              onChange={name => setDraft({...draft, name})}
            />
            <TextInput
              label="Телефон"
              type="tel"
              isRequired
              placeholder="+998 90 123 45 67"
              value={draft.phone}
              onChange={phone => setDraft({...draft, phone})}
            />
            <TextInput
              label="Ник в Telegram"
              isOptional
              description="Можно с @ или ссылкой t.me — сохраним только ник"
              placeholder="@nickname"
              value={draft.telegram}
              onChange={telegram => setDraft({...draft, telegram})}
            />
            <Selector
              label="Должность"
              description="Из каталога «Персонал и услуги»"
              options={[{value: NO_POSITION, label: 'Не указана'}, ...positions]}
              value={draft.positionId ?? NO_POSITION}
              onChange={value => setDraft({...draft, positionId: value || undefined})}
            />
            <TextArea
              label="Заметка"
              isOptional
              value={draft.note}
              onChange={note => setDraft({...draft, note})}
            />
            {draft.id ? (
              <Switch
                label="Работает"
                value={draft.active}
                onChange={active => setDraft({...draft, active})}
              />
            ) : null}
          </>
        ) : null}
      </FormDialog>

      <AlertDialog
        isOpen={toRemove !== null}
        onOpenChange={open => {
          if (!open) setToRemove(null);
        }}
        title="Удалить из персонала?"
        description={`${toRemove?.name ?? ''} пропадёт из списка. Если человек уже стоял на заказах, удалить не получится: выключите «Работает».`}
        cancelLabel="Отмена"
        actionLabel="Удалить"
        actionVariant="destructive"
        onAction={remove}
      />
    </PageFrame>
  );
}
