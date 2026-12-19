import {useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {
  Table,
  pixel,
  proportional,
  useTableSortable,
  useTableSortableState,
} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {PencilSquareIcon, PlusIcon} from '@heroicons/react/24/outline';
import {FormDialog} from '../components/FormDialog';
import {PageFrame} from '../components/PageFrame';
import {eventTotals, money, newId, paidFor} from '../lib/format';
import {COUNTED} from '../lib/stats';
import {useCurrentUser} from '../lib/auth';
import {useStore} from '../lib/store';
import type {Client} from '../lib/types';

const emptyClient = (): Client => ({
  id: '',
  name: '',
  company: '',
  phone: '',
  email: '',
});

export function ClientFields({
  value,
  onChange,
}: {
  value: Client;
  onChange: (client: Client) => void;
}) {
  return (
    <>
      <TextInput
        label="Имя"
        isRequired
        value={value.name}
        onChange={name => onChange({...value, name})}
      />
      <TextInput
        label="Компания"
        isOptional
        value={value.company}
        onChange={company => onChange({...value, company})}
      />
      <TextInput
        label="Телефон"
        type="tel"
        isRequired
        value={value.phone}
        onChange={phone => onChange({...value, phone})}
      />
      <TextInput
        label="Email"
        type="email"
        isOptional
        value={value.email}
        onChange={email => onChange({...value, email})}
      />
    </>
  );
}

export default function Clients() {
  const {clients, events, catalog, finance, saveClient} = useStore();
  const {can} = useCurrentUser();
  const [draft, setDraft] = useState<Client | null>(null);

  const statsFor = (clientId: string) => {
    const own = events.filter(event => event.clientId === clientId && event.status !== 'cancelled');
    return {
      count: own.length,
      total: own.reduce((sum, event) => sum + eventTotals(event, catalog).total, 0),
      // Долг: по подтверждённым и проведённым заказам — сумма по смете минус все оплаты.
      due: own
        .filter(event => COUNTED.includes(event.status))
        .reduce((sum, event) => sum + Math.max(eventTotals(event, catalog, paidFor(event.id, finance)).due, 0), 0),
    };
  };

  const {sortedData, sortConfig} = useTableSortableState<Client>({
    data: clients,
    comparators: {
      events: (a, b) => statsFor(a.id).count - statsFor(b.id).count,
      total: (a, b) => statsFor(a.id).total - statsFor(b.id).total,
      due: (a, b) => statsFor(a.id).due - statsFor(b.id).due,
    },
  });
  const sortPlugin = useTableSortable<Client>(sortConfig);

  const columns: TableColumn<Client>[] = [
    {
      key: 'name',
      header: 'Клиент',
      sortable: true,
      width: proportional(3, {minWidth: 200}),
      renderCell: client => (
        <VStack gap={0.5}>
          <Link href={`/clients/${client.id}`}>
            <Text type="body" weight="medium">
              {client.name}
            </Text>
          </Link>
          {client.company ? (
            <Text type="supporting" color="secondary">
              {client.company}
            </Text>
          ) : null}
        </VStack>
      ),
    },
    {
      key: 'phone',
      header: 'Контакты',
      sortable: true,
      width: proportional(2, {minWidth: 170}),
      renderCell: client => (
        <VStack gap={0.5}>
          <Text type="body">{client.phone || '—'}</Text>
          {client.email ? (
            <Text type="supporting" color="secondary">
              {client.email}
            </Text>
          ) : null}
        </VStack>
      ),
    },
    {
      key: 'events',
      header: 'Заказов',
      sortable: true,
      width: pixel(110),
      align: 'end',
      renderCell: client => statsFor(client.id).count,
    },
    {
      key: 'total',
      header: 'На сумму',
      sortable: true,
      width: pixel(150),
      align: 'end',
      renderCell: client => money(statsFor(client.id).total),
    },
    ...(can.viewMoney
      ? [
          {
            key: 'due',
            header: 'Долг',
            sortable: true,
            width: pixel(150),
            align: 'end',
            renderCell: client => {
              const due = statsFor(client.id).due;
              return due > 0 ? (
                <Text type="body" weight="semibold" hasTabularNumbers>
                  {money(due)}
                </Text>
              ) : (
                '—'
              );
            },
          } satisfies TableColumn<Client>,
        ]
      : []),
    ...(can.editClients
      ? [
          {
            key: 'actions',
            header: '',
            width: pixel(56),
            align: 'end',
            renderCell: client => (
              <IconButton
                label="Изменить клиента"
                variant="ghost"
                size="sm"
                icon={<Icon icon={PencilSquareIcon} size="sm" />}
                onClick={() => setDraft(client)}
              />
            ),
          } satisfies TableColumn<Client>,
        ]
      : []),
  ];

  const submit = () => {
    if (!draft) return;
    saveClient({...draft, id: draft.id || newId('c')});
    setDraft(null);
  };

  return (
    <PageFrame
      title="Клиенты"
      subtitle="База заказчиков. Нажмите на имя, чтобы открыть историю и статистику клиента"
      actions={
        <Button
          label="Новый клиент"
          variant="primary"
          icon={<Icon icon={PlusIcon} size="sm" />}
          onClick={() => setDraft(emptyClient())}
        />
      }
    >
      <Card padding={0}>
        {clients.length > 0 ? (
          <Table
            data={sortedData}
            columns={columns}
            plugins={{sort: sortPlugin}}
            idKey="id"
            hasHover
          />
        ) : (
          <EmptyState
            title="Клиентов пока нет"
            description="Добавьте первого клиента или создайте его из заявки."
          />
        )}
      </Card>

      <FormDialog
        isOpen={draft !== null}
        title={draft?.id ? 'Клиент' : 'Новый клиент'}
        isSubmitDisabled={!draft || !draft.name.trim() || !draft.phone.trim()}
        onClose={() => setDraft(null)}
        onSubmit={submit}
      >
        {draft ? <ClientFields value={draft} onChange={setDraft} /> : null}
      </FormDialog>
    </PageFrame>
  );
}
