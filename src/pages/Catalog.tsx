import {useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {MultiSelector} from '@astryxdesign/core/MultiSelector';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Link} from '@astryxdesign/core/Link';
import {Selector} from '@astryxdesign/core/Selector';
import {Switch} from '@astryxdesign/core/Switch';
import {Tab, TabList} from '@astryxdesign/core/TabList';
import {
  Table,
  pixel,
  proportional,
  useTableSortable,
  useTableSortableState,
} from '@astryxdesign/core/Table';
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
import {TechCardEditor} from '../components/TechCardEditor';
import {TermSelect} from '../components/TermSelect';
import {FormDialog} from '../components/FormDialog';
import {KitsManager} from '../components/KitsManager';
import {RoleStaffDialog} from '../components/RoleStaffDialog';
import {PageFrame} from '../components/PageFrame';
import {RowClickArea, RowMarker} from '../components/RowClick';
import {useCurrentUser} from '../lib/auth';
import {
  CURRENCY,
  dishCost,
  dishFormats,
  FORMAT_LABEL,
  KIND_LABEL,
  MENU_FORMATS,
  KIND_ORDER,
  money,
  newId,
  reservedOnDay,
  termNames,
  todayISO,
} from '../lib/format';
import {catalogPermissionFor} from '../lib/permissions';
import {fileToDataUrl} from '../lib/image';
import {useStore} from '../lib/store';
import {visualFor} from '../lib/visual';
import type {CatalogItem, ItemKind, MenuFormat} from '../lib/types';

const ALL_CATEGORIES = '__all__';

const hasStock = (kind: ItemKind) =>
  kind === 'furniture' || kind === 'equipment' || kind === 'product';

/** Разделы справочника: у каждого свой пункт меню. */
export type CatalogSection = 'menu' | 'products' | 'rental' | 'services' | 'kits';

const SECTIONS: Record<CatalogSection, {title: string; subtitle: string; kinds: ItemKind[]}> = {
  menu: {
    title: 'Блюда',
    subtitle: 'Блюда и напитки по папкам: цены, фото, состав для сайта и технологические карты',
    kinds: ['dish'],
  },
  products: {
    title: 'Продукты',
    subtitle:
      'Сырьё для технологических карт. Остаток и себестоимость считаются по приходам товара',
    kinds: ['product'],
  },
  rental: {
    title: 'Мебель и посуда',
    subtitle: 'Всё, что выдаётся на мероприятия со склада: цены аренды и общий остаток',
    kinds: ['furniture', 'equipment'],
  },
  services: {
    title: 'Персонал и услуги',
    subtitle: 'Официанты, повара, доставка и монтаж',
    kinds: ['service'],
  },
  kits: {
    title: 'Комплекты',
    subtitle: 'Готовые наборы: выбираются в мероприятие целиком',
    kinds: [],
  },
};

export default function Catalog({section}: {section: CatalogSection}) {
  const config = SECTIONS[section];
  const {catalog, catalogTerms, reservations, saveCatalogItem, removeCatalogItem, addCatalogTerm, staff, staffReady} =
    useStore();
  // Персонал: по клику на должность показываем людей на ней.
  const [roleView, setRoleView] = useState<CatalogItem | null>(null);
  const peopleOn = (id: string) =>
    staff.filter(person => person.active && person.positionId === id).length;
  const today = todayISO();
  const {can} = useCurrentUser();
  // ?item=<id> — открыть карточку позиции сразу (переход со справочника единиц).
  const [params] = useSearchParams();
  const linked = catalog.find(item => item.id === params.get('item'));
  const linkedHere = linked && config.kinds.includes(linked.kind) ? linked : null;
  const [tab, setTab] = useState<ItemKind | 'kits'>(linkedHere?.kind ?? config.kinds[0] ?? 'kits');
  const kind: ItemKind = tab === 'kits' ? 'furniture' : tab;
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<CatalogItem | null>(linkedHere);
  const [toRemove, setToRemove] = useState<CatalogItem | null>(null);

  const [cardTab, setCardTab] = useState<'main' | 'techcard' | 'method'>('main');
  const [category, setCategory] = useState(ALL_CATEGORIES);
  // Создание папки прямо со страницы: иначе её можно завести только в «Папках каталога».
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  // Папки: записи справочника (в том числе пустые) и всё, что уже есть у позиций; с числом позиций.
  const categories = termNames(catalog, catalogTerms, 'category', kind);
  const categoryCounts = new Map(
    categories.map(name => [
      name,
      catalog.filter(item => item.kind === kind && item.category === name).length,
    ]),
  );
  const kindTotal = catalog.filter(item => item.kind === kind).length;
  // Выбранной папки могло не остаться (например, после удаления) — тогда «Все».
  const activeCategory = categoryCounts.has(category) ? category : ALL_CATEGORIES;
  const byId = new Map(catalog.map(item => [item.id, item]));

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
      (a, b) => a.category.localeCompare(b.category, 'ru') || a.name.localeCompare(b.name, 'ru'),
    );

  const startNew = () => {
    setCardTab('main');
    setDraft({
      id: '',
      kind,
      // Открыта вкладка категории — новая позиция создаётся сразу в ней.
      category: activeCategory !== ALL_CATEGORIES ? activeCategory : (categories[0] ?? ''),
      name: '',
      unit:
        kind === 'dish' ? 'порц.' : kind === 'service' ? 'чел.' : kind === 'product' ? 'кг' : 'шт.',
      price: 0,
      stock: hasStock(kind) ? 0 : null,
      // Новое блюдо по умолчанию подходит ко всем форматам; лишнее снимают в форме.
      ...(kind === 'dish' ? {formats: [...MENU_FORMATS]} : {}),
    });
  };

  const patch = (changes: Partial<CatalogItem>) =>
    setDraft(prev => (prev ? {...prev, ...changes} : prev));

  const submit = () => {
    if (!draft) return;
    saveCatalogItem({
      ...draft,
      id: draft.id || newId('it'),
      name: draft.name.trim(),
      category: draft.category.trim() || 'Без папки',
      stock: hasStock(draft.kind) ? (draft.stock ?? 0) : null,
      weight: draft.kind === 'dish' && draft.weight ? draft.weight : undefined,
      techCard:
        draft.kind === 'dish' &&
        draft.techCard &&
        (draft.techCard.lines.length > 0 || draft.techCard.method?.trim())
          ? draft.techCard
          : undefined,
    });
    setDraft(null);
  };

  // Право на правку зависит от открытой вкладки: продукты отделены от меню.
  const canEdit = tab === 'kits' ? can.has('catalogKits') : can.has(catalogPermissionFor(tab));

  // Сортировка по заголовкам колонок. Значения считаются так же, как рисуются в ячейке.
  const {sortedData, sortConfig} = useTableSortableState<CatalogItem>({
    data: visible,
    comparators: {
      price: (a, b) => a.price - b.price,
      cost: (a, b) => dishCost(a, byId) - dishCost(b, byId),
      costPrice: (a, b) => (a.costPrice ?? 0) - (b.costPrice ?? 0),
      site: (a, b) => Number(!!a.hidden) - Number(!!b.hidden),
      stock: (a, b) =>
        kind === 'product'
          ? (a.stock ?? 0) - (b.stock ?? 0)
          : (a.stock ?? 0) -
            reservedOnDay(reservations, a.id, today) -
            ((b.stock ?? 0) - reservedOnDay(reservations, b.id, today)),
    },
  });
  const sortPlugin = useTableSortable<CatalogItem>(sortConfig);

  const columns: TableColumn<CatalogItem>[] = [
    ...(kind !== 'service'
      ? [
          {
            key: 'image',
            header: '',
            width: pixel(56),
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
      sortable: true,
      width: proportional(3, {minWidth: 90}),
      renderCell: item => {
        // Папка, форматы и выход живут второй строкой под названием: так таблица
        // умещается в ширину экрана и не прокручивается вбок.
        const meta: string[] = [];
        if (activeCategory === ALL_CATEGORIES && item.category) meta.push(item.category);
        if (item.hidden) meta.push('Скрыто с сайта');
        if (kind === 'dish') {
          const formats = dishFormats(item);
          meta.push(
            formats.length === 0
              ? 'Не на сайте'
              : formats.length === MENU_FORMATS.length
                ? 'Все форматы'
                : formats.map(format => FORMAT_LABEL[format]).join(', '),
          );
          if (item.weight) meta.push(`${item.weight} г`);
        }
        if (kind === 'service' && staffReady) {
          const count = peopleOn(item.id);
          meta.push(count > 0 ? `Людей: ${count}` : 'Людей нет');
        }
        return (
          <VStack gap={0}>
            <RowMarker id={item.id} />
            {kind === 'service' ? (
              <Link label={`Кто работает: ${item.name}`} onClick={() => setRoleView(item)}>
                <Text type="body" weight="medium">
                  {item.name}
                </Text>
              </Link>
            ) : (
              <Text type="body" weight="medium">
                {item.name}
              </Text>
            )}
            {meta.length > 0 && (
              <Text type="supporting" color="secondary">
                {meta.join(' · ')}
              </Text>
            )}
          </VStack>
        );
      },
    },
    ...(kind !== 'product'
      ? [
          {
            key: 'price',
            header: 'Цена',
            sortable: true,
            width: pixel(124),
            align: 'end',
            renderCell: item => (
              <VStack gap={0} hAlign="end">
                <Text type="body">{money(item.price)}</Text>
                <Text type="supporting" color="secondary">
                  за {item.unit}
                </Text>
              </VStack>
            ),
          } satisfies TableColumn<CatalogItem>,
        ]
      : []),
    // Себестоимость видит только тот, кто видит деньги: менеджеру сервер её не отдаёт.
    ...(kind === 'dish' && can.viewFinance
      ? [
          {
            key: 'cost',
            header: 'Себестоимость',
            sortable: true,
            width: pixel(158),
            align: 'end',
            renderCell: item => {
              if (!item.techCard || item.techCard.lines.length === 0) {
                return <Badge variant="neutral" label="Нет тех. карты" />;
              }
              const cost = dishCost(item, byId);
              if (cost <= 0) return <Badge variant="warning" label="Нет цен продуктов" />;
              const percent = item.price > 0 ? Math.round((cost / item.price) * 100) : 0;
              return `${money(Math.round(cost))} · ${percent}%`;
            },
          } satisfies TableColumn<CatalogItem>,
        ]
      : []),
    ...(kind === 'product'
      ? [
          {
            key: 'stock',
            header: 'Остаток',
            sortable: true,
            width: pixel(116),
            align: 'end',
            renderCell: item => `${item.stock ?? 0} ${item.unit}`,
          } satisfies TableColumn<CatalogItem>,
          {
            key: 'costPrice',
            header: 'Себестоимость',
            sortable: true,
            width: pixel(158),
            align: 'end',
            renderCell: item =>
              item.costPrice ? (
                `${money(item.costPrice)} / ${item.unit}`
              ) : (
                <Badge variant="neutral" label="Нет цены" />
              ),
          } satisfies TableColumn<CatalogItem>,
        ]
      : []),
    ...(hasStock(kind) && kind !== 'product'
      ? [
          {
            key: 'stock',
            header: 'Свободно',
            sortable: true,
            width: pixel(138),
            align: 'end',
            renderCell: item => {
              const reserved = reservedOnDay(reservations, item.id, today);
              const free = (item.stock ?? 0) - reserved;
              return (
                <VStack gap={0} hAlign="end">
                  <Badge variant={free <= 0 ? 'error' : 'neutral'} label={String(free)} />
                  <Text type="supporting" color="secondary">
                    из {item.stock ?? '—'}, занято {reserved}
                  </Text>
                </VStack>
              );
            },
          } satisfies TableColumn<CatalogItem>,
        ]
      : []),
    // Продукты на лендинг не уходят вообще, выключатель там не нужен.
    ...(kind !== 'product'
      ? [
          {
            key: 'site',
            header: 'На сайте',
            sortable: true,
            width: pixel(104),
            align: 'center',
            renderCell: item => (
              <Switch
                label={`Показывать «${item.name}» на сайте`}
                isLabelHidden
                size="sm"
                value={!item.hidden}
                isDisabled={!canEdit}
                onChange={show => saveCatalogItem({...item, hidden: show ? undefined : true})}
              />
            ),
          } satisfies TableColumn<CatalogItem>,
        ]
      : []),
    {
      key: 'actions',
      header: '',
      width: pixel(96),
      align: 'end',
      renderCell: item => (
        <HStack gap={1} hAlign="end">
          <IconButton
            label="Изменить позицию"
            variant="ghost"
            size="sm"
            icon={<Icon icon={PencilSquareIcon} size="sm" />}
            onClick={() => {
              setCardTab('main');
              setDraft(item);
            }}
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
      subtitle={canEdit ? config.subtitle : `${config.subtitle}. Только просмотр`}
      actions={
        canEdit && tab !== 'kits' ? (
          <Button
            label="Добавить позицию"
            variant="primary"
            icon={<Icon icon={PlusIcon} size="sm" />}
            onClick={startNew}
          />
        ) : undefined
      }
    >
      {config.kinds.length > 1 ? (
        <TabList
          value={tab}
          onChange={value => {
            setTab(value as ItemKind);
            setCategory(ALL_CATEGORIES);
          }}
        >
          {config.kinds.map(value => (
            <Tab key={value} value={value} label={KIND_LABEL[value]} />
          ))}
        </TabList>
      ) : null}

      {tab === 'kits' ? <KitsManager canEdit={canEdit} /> : null}

      {tab !== 'kits' ? (
        <VStack gap={3}>
          <HStack gap={2} vAlign="end" wrap="wrap">
            <Selector
              label="Папка"
              isLabelHidden
              width={260}
              options={[
                {value: ALL_CATEGORIES, label: `Все папки · ${kindTotal}`},
                ...categories.map(name => ({
                  value: name,
                  label: `${name} · ${categoryCounts.get(name) ?? 0}`,
                })),
              ]}
              value={activeCategory}
              onChange={value => setCategory(String(value))}
            />
            <TextInput
              label="Поиск по каталогу"
              isLabelHidden
              type="search"
              width={320}
              placeholder="Название или папка"
              startIcon={MagnifyingGlassIcon}
              hasClear
              value={query}
              onChange={setQuery}
            />
            {canEdit ? (
              <Button
                label="Новая папка"
                variant="secondary"
                icon={<Icon icon={PlusIcon} size="sm" />}
                onClick={() => {
                  setFolderError(null);
                  setNewFolder('');
                }}
              />
            ) : null}
          </HStack>
          <Card padding={0}>
            {visible.length > 0 ? (
              <RowClickArea
                // «Персонал и услуги» не открываем по строке: там у должностей своё нажатие.
                onRowClick={
                  canEdit && section !== 'services'
                    ? id => {
                        const item = catalog.find(row => row.id === id);
                        if (!item) return;
                        setCardTab('main');
                        setDraft(item);
                      }
                    : undefined
                }>
                <Table
                  data={sortedData}
                  columns={columns.filter(column => canEdit || column.key !== 'actions')}
                  plugins={{sort: sortPlugin}}
                  idKey="id"
                  hasHover
                />
              </RowClickArea>
            ) : (
              <EmptyState
                title="Позиций нет"
                description="Добавьте позицию, чтобы её можно было выбрать в мероприятии."
                actions={
                  canEdit ? (
                    <Button label="Добавить позицию" variant="secondary" onClick={startNew} />
                  ) : undefined
                }
              />
            )}
          </Card>
        </VStack>
      ) : null}

      {roleView ? <RoleStaffDialog role={roleView} onClose={() => setRoleView(null)} /> : null}

      <FormDialog
        isOpen={newFolder !== null}
        title="Новая папка"
        subtitle="Папка появится в списке, как только в неё попадёт позиция"
        submitLabel="Создать"
        isSubmitDisabled={!newFolder?.trim()}
        onClose={() => setNewFolder(null)}
        onSubmit={async () => {
          const name = (newFolder ?? '').trim().replace(/\s+/g, ' ');
          if (!name) return;
          setFolderError(null);
          try {
            if (!categories.includes(name)) await addCatalogTerm('category', kind, name);
            setCategory(name);
            setNewFolder(null);
          } catch (e) {
            setFolderError(e instanceof Error ? e.message : 'Не удалось создать папку');
          }
        }}
      >
        {folderError ? <Banner status="error" title={folderError} /> : null}
        <TextInput
          label="Название папки"
          hasAutoFocus
          value={newFolder ?? ''}
          onChange={value => setNewFolder(value)}
        />
      </FormDialog>

      <FormDialog
        isOpen={draft !== null}
        title={draft?.id ? 'Позиция каталога' : 'Новая позиция'}
        width={draft?.kind === 'dish' ? 680 : 520}
        isSubmitDisabled={!draft || !draft.name.trim()}
        onClose={() => setDraft(null)}
        onSubmit={submit}
      >
        {draft ? (
          <>
            {draft.kind === 'dish' ? (
              <TabList value={cardTab} onChange={value => setCardTab(value as typeof cardTab)}>
                <Tab value="main" label="Основное" />
                <Tab
                  value="techcard"
                  label="Тех. карта"
                  endContent={
                    draft.techCard?.lines.length ? (
                      <Text type="supporting" color="secondary">
                        {draft.techCard.lines.length}
                      </Text>
                    ) : undefined
                  }
                />
                <Tab value="method" label="Приготовление" />
              </TabList>
            ) : null}

            {draft.kind === 'dish' && cardTab === 'techcard' ? (
              <TechCardEditor dish={draft} onChange={techCard => patch({techCard})} />
            ) : null}

            {draft.kind === 'dish' && cardTab === 'method' ? (
              <TextArea
                label="Способ приготовления"
                description="Для кухни: порядок действий, температуры, время. На сайт не попадает."
                isOptional
                rows={10}
                value={draft.techCard?.method ?? ''}
                onChange={method => patch({techCard: {lines: draft.techCard?.lines ?? [], method}})}
              />
            ) : null}

            {draft.kind !== 'dish' || cardTab === 'main' ? (
              <>
                <Selector
                  label="Раздел"
                  options={([...KIND_ORDER, 'product'] as ItemKind[]).map(value => ({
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
                {draft.kind !== 'service' && draft.kind !== 'product' ? (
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
                {draft.kind !== 'product' ? (
                  <Switch
                    label="Показывать на сайте"
                    description="Выключите, чтобы позиция осталась в CRM, но пропала из меню на лендинге"
                    labelSpacing="spread"
                    value={!draft.hidden}
                    onChange={show => patch({hidden: show ? undefined : true})}
                  />
                ) : null}
                {draft.kind === 'dish' ? (
                  <MultiSelector
                    label="К каким форматам относится блюдо"
                    description="Можно выбрать один, два или все три. Если не выбрано ничего, блюдо на сайте не показывается."
                    placeholder="Выберите форматы"
                    triggerDisplay="labels"
                    hasSelectAll
                    selectAllLabel="Все форматы"
                    options={MENU_FORMATS.map(format => ({
                      value: format,
                      label: FORMAT_LABEL[format],
                    }))}
                    value={dishFormats(draft)}
                    onChange={values => patch({formats: values as MenuFormat[]})}
                  />
                ) : null}
                {draft.kind === 'dish' || draft.kind === 'furniture' ? (
                  <TextArea
                    label={draft.kind === 'dish' ? 'Состав (для сайта)' : 'Описание'}
                    isOptional
                    value={draft.description ?? ''}
                    onChange={description => patch({description})}
                  />
                ) : null}
                <TermSelect
                  type="category"
                  kind={draft.kind}
                  label="Папка"
                  value={draft.category}
                  onChange={category => patch({category})}
                />
                {draft.kind === 'product' ? (
                  <VStack gap={3}>
                    <Selector
                      label="Единица хранения"
                      description="Остаток и приход считаются в ней; в тех. картах вводятся граммы (кг), миллилитры (л) или штуки"
                      options={['кг', 'л', 'шт.'].map(unit => ({value: unit, label: unit}))}
                      value={draft.unit}
                      onChange={unit => patch({unit})}
                    />
                    {can.viewFinance ? (
                      <NumberInput
                        label={`Себестоимость за ${draft.unit}`}
                        description="Обновляется сама при каждом приходе товара с ценой (средневзвешенная). Здесь можно задать стартовое значение"
                        isOptional
                        min={0}
                        units={CURRENCY}
                        value={draft.costPrice ?? 0}
                        onChange={costPrice => patch({costPrice: costPrice || undefined})}
                      />
                    ) : null}
                    <NumberInput
                      label={`Остаток, ${draft.unit}`}
                      description="Меняется приходом и списанием; здесь можно исправить вручную"
                      min={0}
                      value={draft.stock ?? 0}
                      onChange={stock => patch({stock})}
                    />
                  </VStack>
                ) : (
                  // Цена и единица в сетке: единице всегда хватает места под значение.
                  <div style={{display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 180px', gap: 12, alignItems: 'start'}}>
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
                      width="100%"
                      value={draft.unit}
                      onChange={unit => patch({unit})}
                    />
                  </div>
                )}
                {draft.kind === 'dish' ? (
                  <NumberInput
                    label="Выход порции, г"
                    description="Вес одной порции. Показывается на сайте"
                    isOptional
                    min={0}
                    value={draft.weight ?? 0}
                    onChange={weight => patch({weight: weight || undefined})}
                  />
                ) : null}
                {hasStock(draft.kind) && draft.kind !== 'product' ? (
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
