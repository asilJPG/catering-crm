import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, Layout, LayoutContent, LayoutFooter, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {useCurrentUser} from '../lib/auth';
import {todayISO} from '../lib/format';
import {telegramUrl, upcomingFor} from '../lib/staff';
import {useStore} from '../lib/store';
import type {CatalogItem, StaffMember} from '../lib/types';

/** Люди из персонала на одной должности каталога («Бармен», «Официант»…); по клику — карточка человека. */
export function RoleStaffDialog({role, onClose}: {role: CatalogItem; onClose: () => void}) {
  const {staff, staffReady, eventStaff, events} = useStore();
  const {can} = useCurrentUser();
  const today = todayISO();
  const people = staff
    .filter(person => person.positionId === role.id)
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'ru'));
  const canEdit = can.has('staff');

  const columns: TableColumn<StaffMember>[] = [
    {
      key: 'name',
      header: 'ФИО',
      width: proportional(3, {minWidth: 180}),
      renderCell: person => (
        <HStack gap={2} vAlign="center" wrap="wrap">
          {canEdit ? (
            <Link href={`/staff?person=${encodeURIComponent(person.id)}`}>{person.name}</Link>
          ) : (
            <Text type="body">{person.name}</Text>
          )}
          {person.active ? null : <Badge variant="neutral" label="Не работает" />}
        </HStack>
      ),
    },
    {
      key: 'contacts',
      header: 'Связь',
      width: proportional(2, {minWidth: 160}),
      renderCell: person => (
        <VStack gap={0}>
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
      header: 'Выходов впереди',
      width: pixel(130),
      align: 'end',
      renderCell: person => upcomingFor(person.id, eventStaff, events, today).length || '—',
    },
  ];

  return (
    <Dialog
      isOpen
      onOpenChange={open => {
        if (!open) onClose();
      }}
      maxHeight="90vh"
      width={640}
    >
      <Layout
        header={
          <DialogHeader
            title={role.name}
            subtitle={
              staffReady
                ? people.length > 0
                  ? `Людей на этой должности: ${people.filter(person => person.active).length}`
                  : 'На этой должности пока никого'
                : undefined
            }
            onOpenChange={() => onClose()}
          />
        }
        content={
          <LayoutContent isScrollable>
            {!staffReady ? (
              <EmptyState
                title="Раздел «Персонал» ещё не включён"
                description="Администратор включает его кнопкой на странице «Персонал». После этого здесь появятся люди на этой должности."
              />
            ) : people.length > 0 ? (
              <Table data={people} columns={columns} idKey="id" density="compact" />
            ) : (
              <EmptyState
                title="Никого нет"
                description={`Добавьте людей в «Персонале» и выберите им должность «${role.name}».`}
              />
            )}
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <HStack gap={2} hAlign="end">
              <Button label="Закрыть" variant="secondary" onClick={onClose} />
              {staffReady && canEdit ? (
                <Button
                  label="Добавить человека"
                  variant="primary"
                  href={`/staff?new=${encodeURIComponent(role.id)}`}
                />
              ) : null}
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
