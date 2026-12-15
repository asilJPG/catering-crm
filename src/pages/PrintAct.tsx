import {useParams} from 'react-router-dom';
import {Button} from '@astryxdesign/core/Button';
import {Divider} from '@astryxdesign/core/Divider';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {
  PAYMENT_METHOD_LABEL,
  formatDate,
  money,
  stockDocTotal,
} from '../lib/format';
import {useStore} from '../lib/store';

type LineRow = {id: string; name: string; unit: string; qty: number; price: string; sum: string};

function Field({label, value}: {label: string; value: string}) {
  return (
    <HStack gap={3} vAlign="start">
      <Text type="body" color="secondary">
        {label}:
      </Text>
      <Text type="body">{value || '—'}</Text>
    </HStack>
  );
}

/** Строки подписей внизу акта. */
function Signatures({left, right}: {left: string; right: string}) {
  return (
    <Grid columns={2} gap={6}>
      {[left, right].map(role => (
        <VStack gap={1} key={role}>
          <Text type="body">{role}</Text>
          <Text type="body">______________________ / ______________</Text>
          <Text type="supporting" color="secondary">
            подпись / расшифровка
          </Text>
        </VStack>
      ))}
    </Grid>
  );
}

/**
 * Печатный акт документа учёта: кассовая операция или складской документ.
 * Как и смета, открывается без меню; «Сохранить PDF» — печать браузера.
 */
export default function PrintAct({kind}: {kind: 'finance' | 'stock'}) {
  const {docId} = useParams();
  const {finance, financeCategories, stockDocs, catalog, events, people} = useStore();
  const author = (id?: string) => people.find(person => person.id === id)?.name ?? '';
  const eventTitle = (id: string | null) => events.find(event => event.id === id)?.title ?? '';

  const op = kind === 'finance' ? finance.find(entry => entry.id === docId) : undefined;
  const doc = kind === 'stock' ? stockDocs.find(entry => entry.id === docId) : undefined;
  if (!op && !doc) {
    return <EmptyState title="Документ не найден" actions={<Button label="Назад" variant="secondary" href="/" />} />;
  }

  const backHref = op
    ? op.kind === 'income' ? '/finance/income' : '/finance/expenses'
    : doc!.kind === 'receipt' ? '/stock/receipts' : '/stock/writeoffs';

  let title: string;
  let body: React.ReactNode;
  if (op) {
    const category = financeCategories.find(entry => entry.id === op.categoryId)?.name ?? '';
    title = op.kind === 'income' ? `Приходный документ № ${op.number}` : `Расходный документ № ${op.number}`;
    body = (
      <VStack gap={4}>
        <VStack gap={2}>
          <Field label="Дата" value={formatDate(op.date)} />
          <Field label="Категория" value={category} />
          <Field label={op.kind === 'income' ? 'Принято от' : 'Выдано'} value={op.counterparty} />
          {op.eventId ? <Field label="Мероприятие" value={eventTitle(op.eventId)} /> : null}
          <Field label="Способ оплаты" value={PAYMENT_METHOD_LABEL[op.method]} />
          <Field label="Основание" value={op.comment} />
        </VStack>
        <Divider />
        <HStack hAlign="between">
          <Heading level={3}>Сумма</Heading>
          <Heading level={3}>{money(op.amount)}</Heading>
        </HStack>
        <Divider />
        <Signatures
          left={op.kind === 'income' ? 'Принял' : 'Выдал'}
          right={op.kind === 'income' ? 'Внёс' : 'Получил'}
        />
      </VStack>
    );
  } else {
    const stock = doc!;
    const byId = new Map(catalog.map(item => [item.id, item]));
    const isReceipt = stock.kind === 'receipt';
    title = isReceipt ? `Акт прихода товара № ${stock.number}` : `Акт списания № ${stock.number}`;
    const rows: LineRow[] = stock.lines.map(line => ({
      id: line.itemId,
      name: byId.get(line.itemId)?.name ?? 'Позиция удалена',
      unit: byId.get(line.itemId)?.unit ?? 'шт.',
      qty: line.qty,
      price: line.unitCost ? money(line.unitCost) : '—',
      sum: line.unitCost ? money(line.unitCost * line.qty) : '—',
    }));
    const columns: TableColumn<LineRow>[] = [
      {key: 'name', header: 'Позиция', width: proportional(4, {minWidth: 220})},
      {key: 'qty', header: 'Кол-во', width: pixel(100), align: 'end', renderCell: row => `${row.qty} ${row.unit}`},
      ...(isReceipt
        ? [
            {key: 'price', header: 'Цена', width: pixel(130), align: 'end'} satisfies TableColumn<LineRow>,
            {key: 'sum', header: 'Сумма', width: pixel(140), align: 'end'} satisfies TableColumn<LineRow>,
          ]
        : []),
    ];
    body = (
      <VStack gap={4}>
        <VStack gap={2}>
          <Field label="Дата" value={formatDate(stock.date)} />
          {isReceipt ? <Field label="Поставщик" value={stock.counterparty} /> : <Field label="Причина" value={stock.reason} />}
          {stock.eventId ? <Field label="Мероприятие" value={eventTitle(stock.eventId)} /> : null}
          {stock.comment ? <Field label="Комментарий" value={stock.comment} /> : null}
        </VStack>
        <Table data={rows} columns={columns} idKey="id" density="compact" />
        {isReceipt && stockDocTotal(stock) > 0 ? (
          <HStack hAlign="between">
            <Heading level={4}>Итого по закупке</Heading>
            <Heading level={4}>{money(stockDocTotal(stock))}</Heading>
          </HStack>
        ) : null}
        <Divider />
        <Signatures left={isReceipt ? 'Принял на склад' : 'Списал'} right={isReceipt ? 'Сдал' : 'Утвердил'} />
      </VStack>
    );
  }

  const status = (op ?? doc)!.status;
  return (
    <div className="estimate-page">
      <div className="no-print estimate-toolbar">
        <HStack gap={2} hAlign="between" vAlign="center">
          <Button label="Назад" variant="secondary" href={backHref} />
          <Button label="Сохранить PDF" variant="primary" onClick={() => window.print()} />
        </HStack>
        <Text type="supporting" color="secondary">
          В окне печати выберите «Сохранить как PDF».
        </Text>
      </div>
      <div className="estimate-sheet">
        <VStack gap={5}>
          <HStack hAlign="between" vAlign="start" gap={4}>
            <VStack gap={1}>
              <Heading level={2}>AYYOM Catering</Heading>
              <Text type="supporting" color="secondary">
                {status === 'cancelled' ? 'ДОКУМЕНТ ОТМЕНЁН' : 'Документ учёта'}
              </Text>
            </VStack>
            <Text type="supporting" color="secondary">
              Составил: {author((op ?? doc)!.createdBy) || '—'}
            </Text>
          </HStack>
          <Heading level={3}>{title}</Heading>
          {body}
        </VStack>
      </div>
    </div>
  );
}
