import {useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Selector} from '@astryxdesign/core/Selector';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {XMarkIcon} from '@heroicons/react/24/outline';
import {useCurrentUser} from '../lib/auth';
import {
  STAFF_STATUS,
  STAFF_STATUS_OPTIONS,
  groupMessage,
  positionName,
  telegramUrl,
} from '../lib/staff';
import {useStore} from '../lib/store';
import type {CateringEvent, StaffMember, StaffStatus} from '../lib/types';

type Row = {id: string; person: StaffMember; position: string; status: StaffStatus};

const STATUS_ORDER: StaffStatus[] = ['going', 'invited', 'declined'];

/** Кто выходит на мероприятие: добавить человека из персонала и отметить, выходит он или нет. */
export function EventStaffCard({event}: {event: CateringEvent}) {
  const {staff, staffReady, eventStaff, catalog, setEventStaff} = useStore();
  const {can} = useCurrentUser();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!staffReady) {
    return (
      <Card>
        <VStack gap={2}>
          <Heading level={3}>Персонал на мероприятие</Heading>
          <Text type="supporting" color="secondary">
            {can.has('staff')
              ? 'Сначала включите раздел «Персонал» в меню слева.'
              : 'Раздел «Персонал» ещё не включён администратором.'}
          </Text>
        </VStack>
      </Card>
    );
  }

  const run = async (task: () => Promise<void>) => {
    try {
      setError(null);
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить');
    }
  };

  const assigned = eventStaff.filter(row => row.eventId === event.id);
  const byPerson = new Map(staff.map(person => [person.id, person]));
  const rows: Row[] = assigned
    .flatMap(row => {
      const person = byPerson.get(row.staffId);
      if (!person) return [];
      return [
        {
          id: row.staffId,
          person,
          position: positionName(catalog, row.positionId ?? person.positionId),
          status: row.status,
        },
      ];
    })
    .sort(
      (a, b) =>
        STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
        a.position.localeCompare(b.position, 'ru') ||
        a.person.name.localeCompare(b.person.name, 'ru'),
    );

  const taken = new Set(assigned.map(row => row.staffId));
  const candidates = staff
    .filter(person => person.active && !taken.has(person.id))
    .map(person => {
      const position = positionName(catalog, person.positionId);
      return {value: person.id, label: position ? `${person.name} · ${position}` : person.name};
    });

  const count = (status: StaffStatus) => rows.filter(row => row.status === status).length;

  // Что по смете: позиции «Персонал и услуги» с количеством (у почасовых — часы, а не люди).
  const needs = event.lines
    .map(line => ({item: catalog.find(item => item.id === line.itemId), qty: line.qty}))
    .filter(entry => entry.item?.kind === 'service')
    .map(entry => `${entry.item!.name} ${entry.qty} ${entry.item!.unit}`);

  const copy = async () => {
    const text = groupMessage(event, catalog, assigned, staff);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Браузер не дал скопировать текст');
    }
  };

  const columns: TableColumn<Row>[] = [
    {
      key: 'name',
      header: 'Кто',
      width: proportional(3, {minWidth: 200}),
      renderCell: row => (
        <VStack gap={0}>
          <Text type="body" weight="medium">
            {row.person.name}
          </Text>
          {row.position ? (
            <Text type="supporting" color="secondary">
              {row.position}
            </Text>
          ) : null}
        </VStack>
      ),
    },
    {
      key: 'contacts',
      header: 'Связь',
      width: proportional(2, {minWidth: 170}),
      renderCell: row => (
        <VStack gap={0}>
          <Link href={`tel:${row.person.phone.replace(/[^\d+]/g, '')}`}>{row.person.phone}</Link>
          {row.person.telegram ? (
            <Link href={telegramUrl(row.person.telegram)} isExternalLink>
              @{row.person.telegram}
            </Link>
          ) : null}
        </VStack>
      ),
    },
    {
      key: 'status',
      header: 'Отметка',
      width: pixel(180),
      renderCell: row => (
        <Selector
          label={`Отметка: ${row.person.name}`}
          isLabelHidden
          size="sm"
          width={160}
          options={STAFF_STATUS_OPTIONS}
          value={row.status}
          onChange={value => run(() => setEventStaff(event.id, row.id, value as StaffStatus))}
        />
      ),
    },
    {
      key: 'remove',
      header: '',
      width: pixel(56),
      align: 'end',
      renderCell: row => (
        <IconButton
          label={`Убрать ${row.person.name} с мероприятия`}
          variant="ghost"
          size="sm"
          icon={<Icon icon={XMarkIcon} size="sm" />}
          onClick={() => run(() => setEventStaff(event.id, row.id, null))}
        />
      ),
    },
  ];

  return (
    <Card>
      <VStack gap={3}>
        <HStack hAlign="between" vAlign="center" wrap="wrap" gap={3}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Heading level={3}>Персонал на мероприятие</Heading>
            {rows.length > 0 ? (
              <>
                <Badge variant={STAFF_STATUS.going.tone} label={`Выходят: ${count('going')}`} />
                {count('invited') > 0 ? (
                  <Badge variant={STAFF_STATUS.invited.tone} label={`Ждём ответа: ${count('invited')}`} />
                ) : null}
                {count('declined') > 0 ? (
                  <Badge variant={STAFF_STATUS.declined.tone} label={`Не выходят: ${count('declined')}`} />
                ) : null}
              </>
            ) : null}
          </HStack>
          <Button
            label={copied ? 'Скопировано' : 'Текст для группы'}
            variant="secondary"
            size="sm"
            onClick={copy}
          />
        </HStack>

        {needs.length > 0 ? (
          <Text type="supporting" color="secondary">
            По смете: {needs.join(', ')}
          </Text>
        ) : null}

        {error ? <Banner status="error" title={error} onDismiss={() => setError(null)} /> : null}

        {rows.length > 0 ? (
          <Table data={rows} columns={columns} idKey="id" density="compact" />
        ) : (
          <Text type="supporting" color="secondary">
            На мероприятие пока никого не поставили.
          </Text>
        )}

        {staff.length === 0 ? (
          <Text type="supporting" color="secondary">
            {can.has('staff') ? (
              <>
                Список людей пуст. Добавьте их в разделе <Link href="/staff">Персонал</Link>.
              </>
            ) : (
              'Список людей пуст: его ведут в разделе «Персонал».'
            )}
          </Text>
        ) : candidates.length > 0 ? (
          <Selector
            label="Поставить на мероприятие"
            description="Человек появится в списке с отметкой «Позвали». Когда подтвердит, поменяйте на «Выходит»"
            placeholder="Выберите человека"
            hasSearch
            searchPlaceholder="ФИО или должность"
            width={420}
            options={candidates}
            value=""
            onChange={staffId => {
              if (staffId) run(() => setEventStaff(event.id, staffId, 'invited'));
            }}
          />
        ) : (
          <Text type="supporting" color="secondary">
            Все, кто работает, уже в списке.
          </Text>
        )}
      </VStack>
    </Card>
  );
}
