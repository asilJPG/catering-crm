import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Selector} from '@astryxdesign/core/Selector';
import {Switch} from '@astryxdesign/core/Switch';
import {Tab, TabList} from '@astryxdesign/core/TabList';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {ArrowUpTrayIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {backend} from '../lib/backend';
import {fileToDataUrl} from '../lib/image';
import {PORTFOLIO_CATEGORIES} from '../lib/types';
import type {PortfolioCategory, PortfolioItem} from '../lib/types';

const labelOf = (id: PortfolioCategory) => PORTFOLIO_CATEGORIES.find(c => c.id === id)?.label ?? id;
const newId = () => `pf-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function Portfolio() {
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [filter, setFilter] = useState<'all' | PortfolioCategory>('all');
  const [uploadCategory, setUploadCategory] = useState<PortfolioCategory>('wedding');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [toRemove, setToRemove] = useState<PortfolioItem | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const reload = useCallback(
    () =>
      backend
        .listPortfolio()
        .then(setItems)
        .catch(e => setError(e instanceof Error ? e.message : 'Не удалось загрузить фото')),
    [],
  );
  useEffect(() => {
    reload();
  }, [reload]);

  const shown = useMemo(
    () => (filter === 'all' ? items : items.filter(item => item.category === filter)),
    [items, filter],
  );
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) map.set(item.category, (map.get(item.category) ?? 0) + 1);
    return map;
  }, [items]);

  const run = async (task: () => Promise<void>) => {
    setError(null);
    try {
      await task();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить действие');
    }
  };

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = [...files];
    setError(null);
    let failed = 0;
    for (const [index, file] of list.entries()) {
      setProgress(`Загружаю ${index + 1} из ${list.length}…`);
      try {
        // Фото для сайта крупнее, чем для каталога: 1600 px по большей стороне.
        const image = await fileToDataUrl(file, 1600);
        await backend.savePortfolio({
          id: newId(),
          category: uploadCategory,
          title: '',
          hidden: false,
          image,
        });
      } catch {
        failed += 1;
      }
    }
    setProgress(null);
    if (fileInput.current) fileInput.current.value = '';
    if (failed > 0) setError(`Не загрузилось файлов: ${failed}. Проверьте, что это картинки.`);
    await reload();
  };

  const patch = (item: PortfolioItem, changes: Partial<PortfolioItem>) =>
    run(() =>
      backend.savePortfolio({
        id: item.id,
        category: changes.category ?? item.category,
        title: changes.title ?? item.title,
        hidden: changes.hidden ?? item.hidden,
      }),
    );

  return (
    <PageFrame
      title="Портфолио сайта"
      subtitle="Фото, которые показываются в разделе «События, которые мы накрывали» на лендинге"
      actions={
        <HStack gap={2} vAlign="end">
          <Selector
            label="Категория для новых фото"
            width={220}
            options={PORTFOLIO_CATEGORIES.map(c => ({value: c.id, label: c.label}))}
            value={uploadCategory}
            onChange={value => setUploadCategory(value as PortfolioCategory)}
          />
          <Button
            label={progress ?? 'Загрузить фото'}
            icon={<Icon icon={ArrowUpTrayIcon} size="sm" />}
            variant="primary"
            isDisabled={progress !== null}
            onClick={() => fileInput.current?.click()}
          />
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={e => upload(e.target.files)}
          />
        </HStack>
      }
    >
      {error ? <Banner status="error" title={error} /> : null}

      <TabList
        value={filter}
        onChange={value => setFilter(value as 'all' | PortfolioCategory)}
        aria-label="Категории"
      >
        <Tab value="all" label={`Все · ${items.length}`} />
        {PORTFOLIO_CATEGORIES.map(c => (
          <Tab key={c.id} value={c.id} label={`${c.label} · ${counts.get(c.id) ?? 0}`} />
        ))}
      </TabList>

      {shown.length === 0 ? (
        <Card>
          <EmptyState
            title="Фото пока нет"
            description="Выберите категорию и нажмите «Загрузить фото»: можно сразу несколько. Они появятся на сайте в течение минуты."
          />
        </Card>
      ) : (
        <div
          style={{
            display: 'grid',
            gap: 16,
            gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
          }}
        >
          {shown.map(item => (
            <Card key={item.id} padding={0}>
              <VStack gap={0}>
                <div
                  style={{
                    aspectRatio: '4 / 3',
                    overflow: 'hidden',
                    opacity: item.hidden ? 0.45 : 1,
                  }}
                >
                  <img
                    src={item.image}
                    alt={item.title || labelOf(item.category)}
                    loading="lazy"
                    style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block'}}
                  />
                </div>
                <VStack gap={3} padding={3}>
                  <HStack hAlign="between" vAlign="center">
                    <Badge variant="neutral" label={labelOf(item.category)} />
                    {item.hidden ? <Badge variant="warning" label="Скрыто" /> : null}
                  </HStack>
                  <TextInput
                    label="Подпись"
                    isOptional
                    value={item.title}
                    onChange={title =>
                      setItems(prev => prev.map(p => (p.id === item.id ? {...p, title} : p)))
                    }
                    onBlur={() => patch(item, {})}
                  />
                  <Selector
                    label="Категория"
                    options={PORTFOLIO_CATEGORIES.map(c => ({value: c.id, label: c.label}))}
                    value={item.category}
                    onChange={value => patch(item, {category: value as PortfolioCategory})}
                  />
                  <Switch
                    label="Показывать на сайте"
                    labelSpacing="spread"
                    value={!item.hidden}
                    onChange={show => patch(item, {hidden: !show})}
                  />
                  <Button label="Удалить" variant="secondary" onClick={() => setToRemove(item)} />
                </VStack>
              </VStack>
            </Card>
          ))}
        </div>
      )}

      <AlertDialog
        isOpen={toRemove !== null}
        onOpenChange={open => {
          if (!open) setToRemove(null);
        }}
        title="Удалить фото?"
        description="Фото пропадёт и из CRM, и с сайта. Это нельзя отменить."
        cancelLabel="Отмена"
        actionLabel="Удалить"
        actionVariant="destructive"
        onAction={() => {
          const target = toRemove;
          setToRemove(null);
          if (target) run(() => backend.removePortfolio(target.id));
        }}
      />
      <Text type="supporting" color="secondary">
        На сайт попадают только фото с включённым переключателем «Показывать на сайте».
      </Text>
    </PageFrame>
  );
}
