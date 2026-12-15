import {useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Divider} from '@astryxdesign/core/Divider';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {StackItem} from '@astryxdesign/core/Stack';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {useCurrentUser} from '../lib/auth';
import {newId} from '../lib/format';
import {DEFAULT_SETTINGS, sortCategories, staffFor} from '../lib/menu';
import {useStore} from '../lib/store';
import type {AppSettings, StaffRule} from '../lib/types';

const NO_ITEM = 'none';
const EXAMPLES = [20, 50, 100, 200];

/** Персонал по числу гостей и порядок подачи меню: видят все, меняют директор и администратор. */
export default function MenuSettings() {
  const {catalog, settings, saveSettings} = useStore();
  const {can} = useCurrentUser();
  const canEdit = can.editCatalog;

  const dishCategories = [
    ...new Set(catalog.filter(item => item.kind === 'dish').map(item => item.category)),
  ];
  const [staff, setStaff] = useState<StaffRule[]>(settings.staff);
  const [order, setOrder] = useState<string[]>(() =>
    sortCategories(dishCategories, settings.dishCategoryOrder),
  );
  const [status, setStatus] = useState<{type: 'info' | 'error'; text: string} | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Категории, которые появились в каталоге после открытия страницы, — в конец списка.
  const shownOrder = [...order, ...dishCategories.filter(name => !order.includes(name))];

  const services = catalog.filter(item => item.kind === 'service');
  const serviceOptions = [
    {value: NO_ITEM, label: 'Нет в каталоге — только расчёт'},
    ...services.map(item => ({value: item.id, label: item.name})),
  ];

  const patchRule = (id: string, changes: Partial<StaffRule>) => {
    setStatus(null);
    setStaff(prev => prev.map(rule => (rule.id === id ? {...rule, ...changes} : rule)));
  };

  const move = (index: number, delta: number) => {
    setStatus(null);
    const next = [...shownOrder];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setOrder(next);
  };

  const hasEmptyName = staff.some(rule => !rule.name.trim());

  const save = async () => {
    // Сохраняем и порядок категорий, которых сейчас нет в каталоге: они пригодятся, если их вернут.
    const rest = settings.dishCategoryOrder.filter(name => !shownOrder.includes(name));
    const row: AppSettings = {
      staff: staff.map(rule => ({
        ...rule,
        name: rule.name.trim(),
        perGuests: Math.max(1, Math.round(rule.perGuests) || 1),
        min: Math.max(0, Math.round(rule.min) || 0),
      })),
      dishCategoryOrder: [...shownOrder, ...rest],
    };
    setIsSaving(true);
    try {
      await saveSettings(row);
      setStatus({type: 'info', text: 'Сохранено'});
    } catch (error) {
      setStatus({
        type: 'error',
        text: error instanceof Error ? error.message : 'Не удалось сохранить',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const reset = () => {
    setStatus(null);
    setStaff(DEFAULT_SETTINGS.staff);
    setOrder(sortCategories(dishCategories, DEFAULT_SETTINGS.dishCategoryOrder));
  };

  return (
    <PageFrame
      title="Персонал и порядок меню"
      subtitle="Сколько людей нужно на мероприятие и в каком порядке идут блюда"
      actions={
        canEdit ? (
          <>
            <Button label="Как было по умолчанию" variant="ghost" onClick={reset} />
            <Button
              label={isSaving ? 'Сохраняем…' : 'Сохранить'}
              variant="primary"
              isDisabled={isSaving || hasEmptyName}
              onClick={save}
            />
          </>
        ) : undefined
      }>
      {!canEdit ? (
        <Banner
          status="info"
          title="Менять настройки может директор или администратор"
          description="Расчёт персонала и порядок меню действуют во всех мероприятиях."
        />
      ) : null}
      {status ? <Banner status={status.type} title={status.text} /> : null}

      <Card>
        <VStack gap={4}>
          <VStack gap={1}>
            <Heading level={3}>Персонал по числу гостей</Heading>
            <Text type="supporting" color="secondary">
              На каждые N гостей — один человек, округление вверх, но не меньше минимума. Если
              должность есть в каталоге, её можно одной кнопкой поставить в смету мероприятия.
            </Text>
          </VStack>
          {staff.map((rule, index) => (
            <VStack gap={3} key={rule.id}>
              {index > 0 ? <Divider /> : null}
              {!canEdit ? (
                <HStack hAlign="between" vAlign="center" gap={3}>
                  <Text type="body">{rule.name}</Text>
                  <Text type="supporting" color="secondary">
                    1 на {rule.perGuests} гостей, минимум {rule.min}
                  </Text>
                </HStack>
              ) : (
              <HStack gap={3} vAlign="end" wrap="wrap">
                <StackItem size="fill">
                  <Grid columns={{minWidth: 160, repeat: 'fit'}} gap={3}>
                    <TextInput
                      label="Должность"
                      value={rule.name}
                      status={
                        !rule.name.trim()
                          ? {type: 'error', message: 'Введите название'}
                          : undefined
                      }
                      onChange={name => patchRule(rule.id, {name})}
                    />
                    <NumberInput
                      label="1 человек на … гостей"
                      min={1}
                      isIntegerOnly
                      value={rule.perGuests}
                      onChange={perGuests => patchRule(rule.id, {perGuests})}
                    />
                    <NumberInput
                      label="Минимум человек"
                      min={0}
                      isIntegerOnly
                      value={rule.min}
                      onChange={min => patchRule(rule.id, {min})}
                    />
                    <Selector
                      label="Позиция в каталоге"
                      options={serviceOptions}
                      value={
                        rule.itemId && services.some(item => item.id === rule.itemId)
                          ? rule.itemId
                          : NO_ITEM
                      }
                      onChange={value =>
                        patchRule(rule.id, {itemId: value === NO_ITEM ? undefined : value})
                      }
                    />
                  </Grid>
                </StackItem>
                {canEdit ? (
                  <IconButton
                    label={`Убрать: ${rule.name || 'должность'}`}
                    variant="ghost"
                    icon={<Icon icon={TrashIcon} size="sm" />}
                    onClick={() => {
                      setStatus(null);
                      setStaff(prev => prev.filter(entry => entry.id !== rule.id));
                    }}
                  />
                ) : null}
              </HStack>
              )}
            </VStack>
          ))}
          {canEdit ? (
            <HStack>
              <Button
                label="Добавить должность"
                variant="secondary"
                icon={<Icon icon={PlusIcon} size="sm" />}
                onClick={() => {
                  setStatus(null);
                  setStaff(prev => [
                    ...prev,
                    {id: newId('staff'), name: '', perGuests: 20, min: 1},
                  ]);
                }}
              />
            </HStack>
          ) : null}
          <Divider />
          <VStack gap={1}>
            <Text type="label" color="secondary">
              Как это посчитается
            </Text>
            {EXAMPLES.map(guests => (
              <Text type="supporting" key={guests}>
                {guests} гостей:{' '}
                {staffFor(guests, staff, catalog)
                  .map(need => `${need.rule.name} ${need.count}`)
                  .join(', ') || '—'}
              </Text>
            ))}
          </VStack>
        </VStack>
      </Card>

      <Card>
        <VStack gap={4}>
          <VStack gap={1}>
            <Heading level={3}>Порядок подачи меню</Heading>
            <Text type="supporting" color="secondary">
              В этом порядке категории блюд идут при выборе меню, в смете мероприятия и в PDF.
              Категории — из раздела «Меню» каталога.
            </Text>
          </VStack>
          {shownOrder.length === 0 ? (
            <Text type="supporting" color="secondary">
              В каталоге пока нет блюд.
            </Text>
          ) : null}
          {shownOrder.map((name, index) => (
            <VStack gap={2} key={name}>
              {index > 0 ? <Divider /> : null}
              <HStack gap={3} vAlign="center" hAlign="between">
                <HStack gap={3} vAlign="center">
                  <Text type="supporting" color="secondary" hasTabularNumbers>
                    {index + 1}
                  </Text>
                  <Text type="body">{name}</Text>
                </HStack>
                {canEdit ? (
                  <HStack gap={1}>
                    <IconButton
                      label={`Выше: ${name}`}
                      variant="ghost"
                      size="sm"
                      isDisabled={index === 0}
                      icon={<Icon icon={ArrowUpIcon} size="sm" />}
                      onClick={() => move(index, -1)}
                    />
                    <IconButton
                      label={`Ниже: ${name}`}
                      variant="ghost"
                      size="sm"
                      isDisabled={index === shownOrder.length - 1}
                      icon={<Icon icon={ArrowDownIcon} size="sm" />}
                      onClick={() => move(index, 1)}
                    />
                  </HStack>
                ) : null}
              </HStack>
            </VStack>
          ))}
        </VStack>
      </Card>
    </PageFrame>
  );
}
