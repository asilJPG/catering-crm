import {useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Badge} from '@astryxdesign/core/Badge';
import {MultiSelector} from '@astryxdesign/core/MultiSelector';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {Tab, TabList} from '@astryxdesign/core/TabList';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {FileInput} from '@astryxdesign/core/FileInput';
import {Thumbnail} from '@astryxdesign/core/Thumbnail';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {
  MagnifyingGlassIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import {TermSelect} from '../components/TermSelect';
import {FormDialog} from '../components/FormDialog';
import {KitsManager} from '../components/KitsManager';
import {PageFrame} from '../components/PageFrame';
import {useCurrentUser} from '../lib/auth';
import {
  CURRENCY,
  dishFormats,
  FORMAT_LABEL,
  KIND_LABEL,
  MENU_FORMATS,
  KIND_ORDER,
  money,
  newId,
  reservedOnDay,
  todayISO,
} from '../lib/format';
import {fileToDataUrl} from '../lib/image';
import {useStore} from '../lib/store';
import {visualFor} from '../lib/visual';
import type {CatalogItem, ItemKind, MenuFormat} from '../lib/types';

const ALL_CATEGORIES = '__all__';

const hasStock = (kind: ItemKind) => kind === 'furniture' || kind === 'equipment';

/** Разделы справочника: у каждого свой пункт меню. */
export type CatalogSection = 'menu' | 'rental' | 'services' | 'kits';

const SECTIONS: Record<CatalogSection, {title: string; subtitle: string; kinds: ItemKind[]}> = {
  menu: {title: 'Меню', subtitle: 'Блюда и напитки с ценами, описаниями и фото', kinds: ['dish']},
  rental: {
    title: 'Мебель и посуда',
    subtitle: 'Всё, что выдаётся на мероприятия со склада: цены аренды и общий остаток',
    kinds: ['furniture', 'equipment'],
  },
  services: {title: 'Персонал и услуги', subtitle: 'Официанты, повара, доставка и монтаж', kinds: ['service']},
  kits: {title: 'Комплекты', subtitle: 'Готовые наборы: выбираются в мероприятие целиком', kinds: []},
};

export default function Catalog({section}: {section: CatalogSection}) {
  const config = SECTIONS[section];
  const {catalog, reservations, saveCatalogItem, removeCatalogItem} = useStore();
  const today = todayISO();
  const {can} = useCurrentUser();
  const [tab, setTab] = useState<ItemKind | 'kits'>(config.kinds[0] ?? 'kits');
  const kind: ItemKind = tab === 'kits' ? 'furniture' : tab;
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<CatalogItem | null>(null);
  const [toRemove, setToRemove] = useState<CatalogItem | null>(null);

  const [category, setCategory] = useState(ALL_CATEGORIES);
  // Категории — в порядке каталога (снимок приходит новыми первыми, поэтому разворачиваем),
  // с числом позиций: из них строятся вкладки над таблицей.
  const categoryCounts = new Map<string, number>();
  for (const item of [...catalog].reverse()) {
    if (item.kind !== kind) continue;
    categoryCounts.set(item.category, (categoryCounts.get(item.category) ?? 0) + 1);
  }
  const categories = [...categoryCounts.keys()];
  const kindTotal = [...categoryCounts.values()].reduce((sum, count) => sum + count, 0);
  // Выбранной категории могло не остаться (например, после удаления последней позиции) — тогда «Все».
  const activeCategory = categoryCounts.has(category) ? category : ALL_CATEGORIES;

  const needle = query.trim().toLowerCase();
  const visible = catalog
    .filter(item => item.kind === kind)
    .filter(item => activeCategory === ALL_CATEGORIES || item.category === activeCategory)
    .filter(
      item =>
        !needle ||
        item.name.toLowerCase().includes(needle) ||
        item.category.toLowerCase().includes(needle),
    )
    .sort(
      (a, b) =>
        a.category.localeCompare(b.category, 'ru') ||
        a.name.localeCompare(b.name, 'ru'),
    );


  const startNew = () =>
    setDraft({
      id: '',
      kind,
      // Открыта вкладка категории — новая позиция создаётся сразу в ней.
      category: activeCategory !== ALL_CATEGORIES ? activeCategory : (categories[0] ?? ''),
      name: '',
      unit: kind === 'dish' ? 'порц.' : kind === 'service' ? 'чел.' : 'шт.',
      price: 0,
      stock: hasStock(kind) ? 0 : null,
      // Новое блюдо по умолчанию подходит ко всем форматам; лишнее снимают в форме.
      ...(kind === 'dish' ? {formats: [...MENU_FORMATS]} : {}),
    });

  const patch = (changes: Partial<CatalogItem>) =>
    setDraft(prev => (prev ? {...prev, ...changes} : prev));

  const submit = () => {
    if (!draft) return;
    saveCatalogItem({
      ...draft,
      id: draft.id || newId('it'),
      name: draft.name.trim(),
      category: draft.category.trim() || 'Без категории',
      stock: hasStock(draft.kind) ? (draft.stock ?? 0) : null,
    });
    setDraft(null);
  };

  const columns: TableColumn<CatalogItem>[] = [
    ...(kind !== 'service'
      ? [
          {
            key: 'image',
            header: '',
            width: pixel(72),
            renderCell: item =>
              item.image ? (
                <Thumbnail src={item.image} alt={item.name} label={item.name} />
              ) : (
                <Text size="2xl">{visualFor(item).emoji}</Text>
              ),
          } satisfies TableColumn<CatalogItem>,
        ]
      : []),
    {
      key: 'name',
      header: 'Название',
      width: proportional(3, {minWidth: 240}),
      renderCell: item => (
        <Text type="body" weight="medium">
          {item.name}
        </Text>
      ),
    },
    {key: 'category', header: 'Категория', width: proportional(2, {minWidth: 160})},
    ...(kind === 'dish'
      ? [
          {
            key: 'formats',
            header: 'Форматы',
            width: proportional(2, {minWidth: 190}),
            renderCell: item => {
              const formats = dishFormats(item);
              if (formats.length === 0) return <Badge variant="neutral" label="Не на сайте" />;
              if (formats.length === MENU_FORMATS.length) return 'Все форматы';
              return formats.map(format => FORMAT_LABEL[format]).join(', ');
            },
          } satisfies TableColumn<CatalogItem>,
        ]
      : []),
    {key: 'unit', header: 'Ед.', width: pixel(90)},
    {
      key: 'price',
      header: 'Цена',
      width: pixel(130),
      align: 'end',
      renderCell: item => money(item.price),
    },
    ...(hasStock(kind)
      ? [
          {
            key: 'stock',
            header: 'Всего',
            width: pixel(90),
            align: 'end',
            renderCell: item => item.stock ?? '—',
          } satisfies TableColumn<CatalogItem>,
          {
            key: 'reserved',
            header: 'Занято сегодня',
            width: pixel(140),
            align: 'end',
            renderCell: item => reservedOnDay(reservations, item.id, today),
          } satisfies TableColumn<CatalogItem>,
          {
            key: 'free',
            header: 'Свободно сегодня',
            width: pixel(150),
            align: 'end',
            renderCell: item => {
              const free = (item.stock ?? 0) - reservedOnDay(reservations, item.id, today);
              return (
                <Badge
                  variant={free <= 0 ? 'error' : 'neutral'}
                  label={String(free)}
                />
              );
            },
          } satisfies TableColumn<CatalogItem>,
        ]
      : []),
    {
      key: 'actions',
      header: '',
      width: pixel(100),
      align: 'end',
      renderCell: item => (
        <HStack gap={1} hAlign="end">
          <IconButton
            label="Изменить позицию"
            variant="ghost"
            size="sm"
            icon={<Icon icon={PencilSquareIcon} size="sm" />}
            onClick={() => setDraft(item)}
          />
          <IconButton
            label="Удалить позицию"
            variant="ghost"
            size="sm"
            icon={<Icon icon={TrashIcon} size="sm" />}
            onClick={() => setToRemove(item)}
          />
        </HStack>
      ),
    },
  ];

  return (
    <PageFrame
      title={config.title}
      subtitle={can.editCatalog ? config.subtitle : `${config.subtitle}. Только просмотр`}
      actions={
        can.editCatalog && tab !== 'kits' ? (
          <Button
            label="Добавить позицию"
            variant="primary"
            icon={<Icon icon={PlusIcon} size="sm" />}
            onClick={startNew}
          />
        ) : undefined
      }>
      {config.kinds.length > 1 ? (
        <TabList
          value={tab}
          onChange={value => {
            setTab(value as ItemKind);
            setCategory(ALL_CATEGORIES);
          }}>
          {config.kinds.map(value => (
            <Tab key={value} value={value} label={KIND_LABEL[value]} />
          ))}
        </TabList>
      ) : null}

      {tab === 'kits' ? <KitsManager canEdit={can.editCatalog} /> : null}

      {tab !== 'kits' && categories.length > 1 ? (
        <TabList
          value={activeCategory}
          onChange={setCategory}
          overflow="scroll"
          size="sm">
          <Tab
            value={ALL_CATEGORIES}
            label="Все"
            endContent={
              <Text type="supporting" color="secondary">
                {kindTotal}
              </Text>
            }
          />
          {categories.map(name => (
            <Tab
              key={name}
              value={name}
              label={name}
              endContent={
                <Text type="supporting" color="secondary">
                  {categoryCounts.get(name)}
                </Text>
              }
            />
          ))}
        </TabList>
      ) : null}

      {tab !== 'kits' ? (
      <HStack>
        <TextInput
          label="Поиск по каталогу"
          isLabelHidden
          type="search"
          width={320}
          placeholder="Название или категория"
          startIcon={MagnifyingGlassIcon}
          hasClear
          value={query}
          onChange={setQuery}
        />
      </HStack>
      ) : null}

      {tab !== 'kits' ? (
      <Card padding={0}>
        {visible.length > 0 ? (
          <Table
            data={visible}
            columns={columns.filter(column => can.editCatalog || column.key !== 'actions')}
            idKey="id"
            hasHover
          />
        ) : (
          <EmptyState
            title="Позиций нет"
            description="Добавьте позицию, чтобы её можно было выбрать в мероприятии."
            actions={
              can.editCatalog ? (
                <Button
                  label="Добавить позицию"
                  variant="secondary"
                  onClick={startNew}
                />
              ) : undefined
            }
          />
        )}
      </Card>
      ) : null}

      <FormDialog
        isOpen={draft !== null}
        title={draft?.id ? 'Позиция каталога' : 'Новая позиция'}
        isSubmitDisabled={!draft || !draft.name.trim()}
        onClose={() => setDraft(null)}
        onSubmit={submit}>
        {draft ? (
          <>
            <Selector
              label="Раздел"
              options={KIND_ORDER.map(value => ({
                value,
                label: KIND_LABEL[value],
              }))}
              value={draft.kind}
              onChange={value => patch({kind: value as ItemKind})}
            />
            <TextInput
              label="Название"
              isRequired
              value={draft.name}
              onChange={name => patch({name})}
            />
            {draft.kind !== 'service' ? (
              <VStack gap={2}>
                {draft.image ? (
                  <Thumbnail
                    src={draft.image}
                    alt={draft.name || 'Фото позиции'}
                    label="Фото позиции"
                    showRemoveOn="always"
                    onRemove={() => patch({image: undefined})}
                  />
                ) : null}
                <FileInput
                  label="Фото"
                  isOptional
                  accept="image/*"
                  placeholder="Выбрать фото"
                  description="Любое фото — оно сожмётся автоматически"
                  value={null}
                  onChange={async file => {
                    const picked = Array.isArray(file) ? file[0] : file;
                    if (!picked) return;
                    try {
                      patch({image: await fileToDataUrl(picked)});
                    } catch {
                      // Не картинка или файл не открылся — оставляем как было.
                    }
                  }}
                />
              </VStack>
            ) : null}
            {draft.kind === 'dish' ? (
              <MultiSelector
                label="К каким форматам относится блюдо"
                description="Можно выбрать один, два или все три. Если не выбрано ничего, блюдо на сайте не показывается."
                placeholder="Выберите форматы"
                triggerDisplay="labels"
                hasSelectAll
                selectAllLabel="Все форматы"
                options={MENU_FORMATS.map(format => ({value: format, label: FORMAT_LABEL[format]}))}
                value={dishFormats(draft)}
                onChange={values => patch({formats: values as MenuFormat[]})}
              />
            ) : null}
            {draft.kind === 'dish' || draft.kind === 'furniture' ? (
              <TextArea
                label="Описание"
                isOptional
                value={draft.description ?? ''}
                onChange={description => patch({description})}
              />
            ) : null}
            <TermSelect
              type="category"
              kind={draft.kind}
              label="Категория"
              value={draft.category}
              onChange={category => patch({category})}
            />
            <HStack gap={3} vAlign="start">
              <NumberInput
                label="Цена"
                width="100%"
                min={0}
                units={CURRENCY}
                value={draft.price}
                onChange={price => patch({price})}
              />
              <TermSelect
                type="unit"
                label="Единица"
                value={draft.unit}
                onChange={unit => patch({unit})}
              />
            </HStack>
            {hasStock(draft.kind) ? (
              <NumberInput
                label="Всего на складе"
                description="Всего единиц в наличии. Подтверждённые мероприятия занимают их на свои даты"
                min={0}
                isIntegerOnly
                value={draft.stock ?? 0}
                onChange={stock => patch({stock})}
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
        title="Удалить позицию?"
        description={`«${toRemove?.name ?? ''}» исчезнет из каталога и из всех мероприятий, где она выбрана.`}
        cancelLabel="Отмена"
        actionLabel="Удалить"
        actionVariant="destructive"
        onAction={() => {
          if (toRemove) removeCatalogItem(toRemove.id);
          setToRemove(null);
        }}
      />
    </PageFrame>
  );
}
