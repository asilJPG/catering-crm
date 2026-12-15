import {useState} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Selector} from '@astryxdesign/core/Selector';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {PageFrame} from '../../components/PageFrame';
import {STOCK_DOC_LABEL, formatDateShort, monthLabel, monthOf, recentMonths} from '../../lib/format';
import {useStore} from '../../lib/store';
import type {StockDoc} from '../../lib/types';

type Row = {
  id: string;
  date: string;
  doc: StockDoc;
  itemId: string;
  name: string;
  incoming: number;
  outgoing: number;
  basis: string;
};
const ALL = 'all';

/** Движение товара: каждая строка проведённого документа — приход или расход позиции. */
export default function StockJournal() {
  const {stockDocs, catalog} = useStore();
  const [month, setMonth] = useState(ALL);
  const [itemId, setItemId] = useState(ALL);
  const names = new Map(catalog.map(item => [item.id, item.name]));

  const rows: Row[] = stockDocs
    .filter(doc => doc.status === 'posted')
    .filter(doc => month === ALL || monthOf(doc.date) === month)
    .flatMap(doc =>
      doc.lines
        .filter(line => itemId === ALL || line.itemId === itemId)
        .map(line => ({
          id: `${doc.id}:${line.itemId}`,
          date: doc.date,
          doc,
          itemId: line.itemId,
          name: names.get(line.itemId) ?? 'Позиция удалена',
          incoming: doc.kind === 'receipt' ? line.qty : 0,
          outgoing: doc.kind === 'writeoff' ? line.qty : 0,
          basis: doc.kind === 'receipt' ? doc.counterparty : doc.reason,
        })),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.doc.number.localeCompare(a.doc.number));

  const columns: TableColumn<Row>[] = [
    {key: 'date', header: 'Дата', width: pixel(110), renderCell: row => formatDateShort(row.date)},
    {
      key: 'doc',
      header: 'Документ',
      width: pixel(170),
      renderCell: row => (
        <Link href={`/print/stock/${row.doc.id}`}>
          {STOCK_DOC_LABEL[row.doc.kind]} {row.doc.number}
        </Link>
      ),
    },
    {key: 'name', header: 'Позиция', width: proportional(3, {minWidth: 220})},
    {
      key: 'incoming',
      header: 'Приход',
      width: pixel(100),
      align: 'end',
      renderCell: row => (row.incoming ? <Text type="body" color="accent">+{row.incoming}</Text> : '—'),
    },
    {
      key: 'outgoing',
      header: 'Расход',
      width: pixel(100),
      align: 'end',
      renderCell: row => (row.outgoing ? `−${row.outgoing}` : '—'),
    },
    {key: 'basis', header: 'Основание', width: proportional(2, {minWidth: 180}), renderCell: row => row.basis || '—'},
  ];

  return (
    <PageFrame
      title="Движение товара"
      subtitle="История поступлений и списаний по каждой позиции. Выдача на мероприятия здесь не показывается: она лишь временно занимает склад.">
      <HStack gap={3} wrap="wrap">
        <Selector
          label="Период"
          isLabelHidden
          width={200}
          options={[{value: ALL, label: 'За всё время'}, ...recentMonths(12).map(value => ({value, label: monthLabel(value)}))]}
          value={month}
          onChange={setMonth}
        />
        <Selector
          label="Позиция"
          isLabelHidden
          hasSearch
          width={300}
          options={[
            {value: ALL, label: 'Все позиции'},
            ...catalog.filter(item => item.stock !== null).map(item => ({value: item.id, label: item.name})),
          ]}
          value={itemId}
          onChange={setItemId}
        />
      </HStack>
      <Card padding={0}>
        {rows.length > 0 ? (
          <Table data={rows} columns={columns} idKey="id" hasHover />
        ) : (
          <EmptyState title="Движений нет" description="Проведите поступление или списание." />
        )}
      </Card>
    </PageFrame>
  );
}
