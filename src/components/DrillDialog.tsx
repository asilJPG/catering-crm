import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, Layout, LayoutContent, LayoutFooter, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {money} from '../lib/format';

/** Строка расшифровки: документ, из которого сложилась цифра, и куда по нему перейти. */
export type DrillRow = {
  id: string;
  title: string;
  /** Дата, клиент, способ оплаты и т. п. */
  details: string;
  /** Сумма документа; null — без суммы (например, в расшифровке числа заказов). */
  amount: number | null;
  /** Куда ведёт нажатие: карточка заказа, документ в журнале. */
  href: string;
};

export type Drill = {
  title: string;
  /** Как считается цифра, одной фразой. */
  explain: string;
  rows: DrillRow[];
  total?: number;
};

/** Окно «из чего сложилась цифра»: список документов, каждый открывается по нажатию. */
export function DrillDialog({drill, onClose}: {drill: Drill | null; onClose: () => void}) {
  const hasAmounts = drill?.rows.some(row => row.amount !== null) ?? false;
  const columns: TableColumn<DrillRow>[] = [
    {
      key: 'title',
      header: 'Документ',
      width: proportional(3, {minWidth: 220}),
      renderCell: row => (
        <VStack gap={0.5}>
          <Link href={row.href}>{row.title}</Link>
          {row.details ? (
            <Text type="supporting" color="secondary">
              {row.details}
            </Text>
          ) : null}
        </VStack>
      ),
    },
    ...(hasAmounts
      ? [
          {
            key: 'amount',
            header: 'Сумма',
            width: pixel(150),
            align: 'end',
            renderCell: row => (row.amount === null ? '' : money(row.amount)),
          } satisfies TableColumn<DrillRow>,
        ]
      : []),
  ];

  return (
    <Dialog
      isOpen={drill !== null}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      purpose="info"
      maxHeight="85vh"
      width={640}>
      {drill ? (
        <Layout
          header={<DialogHeader title={drill.title} subtitle={drill.explain} onOpenChange={() => onClose()} />}
          content={
            <LayoutContent isScrollable>
              {drill.rows.length > 0 ? (
                <Table data={drill.rows} columns={columns} idKey="id" density="compact" hasHover />
              ) : (
                <EmptyState isCompact title="Документов нет" />
              )}
            </LayoutContent>
          }
          footer={
            drill.total !== undefined ? (
              <LayoutFooter>
                <HStack hAlign="between" gap={3}>
                  <Text type="body">Итого, документов: {drill.rows.length}</Text>
                  <Text type="body" weight="semibold" hasTabularNumbers>
                    {money(drill.total)}
                  </Text>
                </HStack>
              </LayoutFooter>
            ) : undefined
          }
        />
      ) : null}
    </Dialog>
  );
}
