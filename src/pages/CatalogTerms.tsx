import {useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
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
import {FormDialog} from '../components/FormDialog';
import {PageFrame} from '../components/PageFrame';
import {UnitFixCard} from '../components/UnitFixCard';
import {DrillDialog} from '../components/DrillDialog';
import type {Drill} from '../components/DrillDialog';
import {catalogItemHref} from '../lib/stats';
import {useCurrentUser} from '../lib/auth';
import {KIND_LABEL, KIND_ORDER, termNames} from '../lib/format';
import {useStore} from '../lib/store';
import type {CatalogTerm, ItemKind} from '../lib/types';

type Row = {name: string; count: number};
type Target = {type: CatalogTerm['type']; kind?: ItemKind};
type Draft = Target & {from: string | null; name: string};

/**
 * Справочники каталога: категории (у каждого раздела свои) и единицы измерения.
 * Те же списки подставляются в выпадающие поля карточки позиции.
 */
export default function CatalogTerms({type}: {type: CatalogTerm['type']}) {
  const {catalog, catalogTerms, addCatalogTerm, renameCatalogTerm, removeCatalogTerm} = useStore();
  const {can} = useCurrentUser();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toRemove, setToRemove] = useState<(Target & {name: string}) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drill, setDrill] = useState<Drill | null>(null);

  /** Какие позиции относятся к единице или папке — каждая открывается по нажатию. */
  const showItems = (name: string, kind?: ItemKind) => {
    const items = catalog
      .filter(item => (type === 'unit' ? item.unit === name : item.kind === kind && item.category === name))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    setDrill({
      title: type === 'unit' ? `Единица «${name}»: ${items.length}` : `Папка «${name}»: ${items.length}`,
      explain: 'Позиции каталога. Нажмите на название, чтобы открыть карточку.',
      rows: items.map(item => ({
        id: item.id,
        title: item.name,
        details: type === 'unit' ? `${KIND_LABEL[item.kind]} · ${item.category}` : item.unit,
        amount: null,
        href: catalogItemHref(item),
      })),
    });
  };

  const rowsFor = (kind?: ItemKind): Row[] =>
    termNames(catalog, catalogTerms, type, kind).map(name => ({
      name,
      count: catalog.filter(item =>
        type === 'unit' ? item.unit === name : item.kind === kind && item.category === name,
      ).length,
    }));

  const run = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить');
    }
  };

  const {sortConfig, applySort} = useTableSortableState<Row>({
    data: [],
    comparators: {count: (a, b) => a.count - b.count},
  });
  const sortPlugin = useTableSortable<Row>(sortConfig);

  const columnsFor = (kind?: ItemKind): TableColumn<Row>[] => [
    {
      key: 'name',
      sortable: true,
      header: type === 'unit' ? 'Единица' : 'Папка',
      width: proportional(3, {minWidth: 160}),
      renderCell: row =>
        row.count > 0 ? (
          <Link onClick={() => showItems(row.name, kind)}>{row.name}</Link>
        ) : (
          <Text type="body" weight="medium">
            {row.name}
          </Text>
        ),
    },
    {
      key: 'count',
      header: 'Позиций',
      sortable: true,
      width: pixel(125),
      align: 'end',
      renderCell: row =>
        row.count > 0 ? <Link onClick={() => showItems(row.name, kind)}>{String(row.count)}</Link> : '0',
    },
    ...(can.has('catalogTerms')
      ? [
          {
            key: 'actions',
            header: '',
            width: pixel(60),
            align: 'end' as const,
            renderCell: (row: Row) => (
              <MoreMenu
                size="sm"
                label="Действия"
                items={[
                  {
                    label: 'Переименовать',
                    onClick: () => setDraft({type, kind, from: row.name, name: row.name}),
                  },
                  {label: 'Удалить', onClick: () => setToRemove({type, kind, name: row.name})},
                ]}
              />
            ),
          },
        ]
      : []),
  ];

  const section = (title: string, kind?: ItemKind) => {
    const rows = rowsFor(kind);
    return (
      <Card key={kind ?? 'units'}>
        <VStack gap={3}>
          <HStack hAlign="between" vAlign="center">
            <Heading level={3}>{title}</Heading>
            {can.has('catalogTerms') ? (
              <Button
                label={type === 'unit' ? 'Новая единица' : 'Новая папка'}
                variant="secondary"
                size="sm"
                icon={<Icon icon={PlusIcon} size="sm" />}
                onClick={() => setDraft({type, kind, from: null, name: ''})}
              />
            ) : null}
          </HStack>
          {rows.length > 0 ? (
            <Table
              data={applySort(rows)}
              columns={columnsFor(kind)}
              plugins={{sort: sortPlugin}}
              idKey="name"
              density="compact"
            />
          ) : (
            <EmptyState isCompact title="Пока пусто" description="Добавьте первое значение." />
          )}
        </VStack>
      </Card>
    );
  };

  const isUnit = type === 'unit';
  return (
    <PageFrame
      title={isUnit ? 'Единицы измерения' : 'Папки каталога'}
      subtitle={
        isUnit
          ? 'Из этого списка выбирается единица в карточке позиции: порция, шт., чел. и другие.'
          : 'Папки, в которые раскладываются позиции. В карточке позиции папка выбирается из списка; на сайте папки блюд становятся разделами.'
      }
    >
      {error ? <Banner status="error" title={error} /> : null}
      {isUnit && can.has('catalogTerms') ? <UnitFixCard /> : null}
      {isUnit ? (
        section('Все единицы')
      ) : (
        <Grid columns={{minWidth: 420, repeat: 'fit'}} gap={4}>
          {KIND_ORDER.map(kind => section(KIND_LABEL[kind], kind))}
        </Grid>
      )}
      <Text type="supporting" color="secondary">
        Переименование меняет значение у всех позиций. Удалить можно только то, чем не пользуется ни
        одна позиция.
      </Text>

      <FormDialog
        isOpen={draft !== null}
        title={draft?.from === null ? (isUnit ? 'Новая единица' : 'Новая папка') : 'Переименовать'}
        isSubmitDisabled={!draft || !draft.name.trim()}
        onClose={() => setDraft(null)}
        onSubmit={() => {
          if (!draft) return;
          const current = draft;
          setDraft(null);
          void run(() =>
            current.from === null
              ? addCatalogTerm(current.type, current.kind, current.name)
              : renameCatalogTerm(current.type, current.kind, current.from, current.name),
          );
        }}
      >
        {draft ? (
          <TextInput
            label="Название"
            isRequired
            hasAutoFocus
            placeholder={isUnit ? 'Например: набор' : 'Например: Супы'}
            value={draft.name}
            onChange={name => setDraft({...draft, name})}
          />
        ) : null}
      </FormDialog>

      <AlertDialog
        isOpen={toRemove !== null}
        onOpenChange={open => {
          if (!open) setToRemove(null);
        }}
        title="Удалить из списка?"
        description={`«${toRemove?.name ?? ''}» исчезнет из выпадающего списка. Если им пользуются позиции, удалить не получится.`}
        cancelLabel="Отмена"
        actionLabel="Удалить"
        actionVariant="destructive"
        onAction={() => {
          const target = toRemove;
          setToRemove(null);
          if (target) void run(() => removeCatalogTerm(target.type, target.kind, target.name));
        }}
      />
      <DrillDialog drill={drill} onClose={() => setDrill(null)} />
    </PageFrame>
  );
}
