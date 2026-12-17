import {useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {
  Table,
  pixel,
  proportional,
  useTableSortable,
  useTableSortableState,
} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {PlusIcon} from '@heroicons/react/24/outline';
import {FormDialog} from '../../components/FormDialog';
import {PageFrame} from '../../components/PageFrame';
import {money, newId, posted} from '../../lib/format';
import {useStore} from '../../lib/store';
import type {FinanceCategory, MoneyKind} from '../../lib/types';

type Row = FinanceCategory & {count: number; total: number};
type Draft = {id: string; kind: MoneyKind; name: string; archived: boolean; isNew: boolean};

/** Статьи доходов и расходов: по ним группируются операции и строится отчёт. */
export default function Categories() {
  const {financeCategories, finance, saveCategory} = useStore();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rowsFor = (kind: MoneyKind): Row[] =>
    financeCategories
      .filter(category => category.kind === kind)
      .map(category => {
        const ops = posted(finance).filter(op => op.categoryId === category.id);
        return {...category, count: ops.length, total: ops.reduce((s, op) => s + op.amount, 0)};
      })
      .sort(
        (a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, 'ru'),
      );

  const toggleArchive = async (row: Row) => {
    setError(null);
    try {
      await saveCategory({id: row.id, kind: row.kind, name: row.name, archived: !row.archived});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить');
    }
  };

  const {sortConfig, applySort} = useTableSortableState<Row>({
    data: [],
    comparators: {count: (a, b) => a.count - b.count, total: (a, b) => a.total - b.total},
  });
  const sortPlugin = useTableSortable<Row>(sortConfig);

  const columns: TableColumn<Row>[] = [
    {
      key: 'name',
      header: 'Категория',
      sortable: true,
      width: proportional(3, {minWidth: 180}),
      renderCell: row => (
        <HStack gap={2} vAlign="center">
          <Text type="body" weight="medium" color={row.archived ? 'secondary' : 'primary'}>
            {row.name}
          </Text>
          {row.system ? <Badge variant="info" label="Системная" /> : null}
          {row.archived ? <Badge variant="neutral" label="В архиве" /> : null}
        </HStack>
      ),
    },
    {key: 'count', header: 'Операций', sortable: true, width: pixel(125), align: 'end'},
    {
      key: 'total',
      header: 'Сумма за всё время',
      sortable: true,
      width: pixel(170),
      align: 'end',
      renderCell: row => money(row.total),
    },
    {
      key: 'actions',
      header: '',
      width: pixel(60),
      align: 'end',
      renderCell: row => (
        <MoreMenu
          size="sm"
          label="Действия с категорией"
          items={[
            {
              label: 'Переименовать',
              onClick: () =>
                setDraft({
                  id: row.id,
                  kind: row.kind,
                  name: row.name,
                  archived: row.archived,
                  isNew: false,
                }),
            },
            ...(row.system
              ? []
              : [
                  {
                    label: row.archived ? 'Вернуть из архива' : 'Убрать в архив',
                    onClick: () => toggleArchive(row),
                  },
                ]),
          ]}
        />
      ),
    },
  ];

  const section = (kind: MoneyKind) => {
    const rows = rowsFor(kind);
    return (
      <Card>
        <VStack gap={3}>
          <HStack hAlign="between" vAlign="center">
            <Heading level={3}>
              {kind === 'income' ? 'Категории доходов' : 'Категории расходов'}
            </Heading>
            <Button
              label="Новая категория"
              variant="secondary"
              size="sm"
              icon={<Icon icon={PlusIcon} size="sm" />}
              onClick={() =>
                setDraft({id: newId('cat'), kind, name: '', archived: false, isNew: true})
              }
            />
          </HStack>
          {rows.length > 0 ? (
            <Table
              data={applySort(rows)}
              columns={columns}
              plugins={{sort: sortPlugin}}
              idKey="id"
              density="compact"
            />
          ) : (
            <EmptyState isCompact title="Категорий нет" description="Добавьте первую категорию." />
          )}
        </VStack>
      </Card>
    );
  };

  return (
    <PageFrame
      title="Категории доходов и расходов"
      subtitle="По категориям группируются доходы и расходы и считается прибыль. Категории с операциями не удаляются, а уходят в архив."
    >
      {error ? <Banner status="error" title={error} /> : null}
      <Grid columns={{minWidth: 420, repeat: 'fit'}} gap={4}>
        {section('expense')}
        {section('income')}
      </Grid>
      <Text type="supporting" color="secondary">
        Системные категории нужны автоматике: «Оплата мероприятия» — для оплат из карточки
        мероприятия, «Закупка для склада» — для расходов, которые создаёт приход товара.
      </Text>

      <FormDialog
        isOpen={draft !== null}
        title={draft?.isNew ? 'Новая категория' : 'Переименовать категорию'}
        isSubmitDisabled={!draft || !draft.name.trim()}
        onClose={() => setDraft(null)}
        onSubmit={async () => {
          if (!draft) return;
          setError(null);
          try {
            await saveCategory({
              id: draft.id,
              kind: draft.kind,
              name: draft.name,
              archived: draft.archived,
            });
            setDraft(null);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Не удалось сохранить');
            setDraft(null);
          }
        }}
      >
        {draft ? (
          <TextInput
            label="Название"
            isRequired
            hasAutoFocus
            placeholder={
              draft.kind === 'income' ? 'Например: Аренда посуды' : 'Например: Химчистка текстиля'
            }
            value={draft.name}
            onChange={name => setDraft({...draft, name})}
          />
        ) : null}
      </FormDialog>
    </PageFrame>
  );
}
