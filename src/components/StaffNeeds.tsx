import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Divider} from '@astryxdesign/core/Divider';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {staffFor} from '../lib/menu';
import {useStore} from '../lib/store';
import type {EventLine} from '../lib/types';

/**
 * Сколько персонала нужно на мероприятие: считается сам из числа гостей по правилам из настроек.
 * Если у должности есть позиция в каталоге, её можно одной кнопкой поставить в смету.
 */
export function StaffNeeds({
  guests,
  lines,
  onApply,
}: {
  guests: number;
  lines: EventLine[];
  /** Поставить рассчитанное количество в смету. Без него карточка только показывает расчёт. */
  onApply?: (changes: {itemId: string; qty: number}[]) => void;
}) {
  const {catalog, settings} = useStore();
  const needs = staffFor(guests, settings.staff, catalog);
  if (needs.length === 0) return null;

  const inEstimate = new Map(lines.map(line => [line.itemId, line.qty]));
  const linked = needs.filter(need => need.item !== null);
  const isApplied = linked.every(need => inEstimate.get(need.item!.id) === need.count);
  const total = needs.reduce((sum, need) => sum + need.count, 0);

  return (
    <Card>
      <VStack gap={3}>
        <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
          <VStack gap={0.5}>
            <Heading level={3}>Персонал</Heading>
            <Text type="supporting" color="secondary">
              Расчёт на {guests} гостей · всего {total} чел.
            </Text>
          </VStack>
          {onApply && linked.length > 0 ? (
            <Button
              label={isApplied ? 'Уже в смете' : 'Поставить в смету'}
              variant={isApplied ? 'ghost' : 'secondary'}
              size="sm"
              isDisabled={isApplied}
              onClick={() =>
                onApply(linked.map(need => ({itemId: need.item!.id, qty: need.count})))
              }
            />
          ) : null}
        </HStack>
        {needs.map((need, index) => {
          const current = need.item ? (inEstimate.get(need.item.id) ?? 0) : null;
          return (
            <VStack gap={2} key={need.rule.id}>
              {index > 0 ? <Divider /> : null}
              <HStack hAlign="between" vAlign="center" gap={3}>
                <VStack gap={0.5}>
                  <Text type="body">{need.rule.name}</Text>
                  <Text type="supporting" color="secondary">
                    1 на {need.rule.perGuests} гостей
                    {need.rule.min > 0 ? `, минимум ${need.rule.min}` : ''}
                    {current === null
                      ? ' · нет в каталоге, только расчёт'
                      : ` · в смете ${current}`}
                  </Text>
                </VStack>
                <Text type="body" weight="semibold" hasTabularNumbers>
                  {need.count} чел.
                </Text>
              </HStack>
            </VStack>
          );
        })}
      </VStack>
    </Card>
  );
}
