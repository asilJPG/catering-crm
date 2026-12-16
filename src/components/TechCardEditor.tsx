import {useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Divider} from '@astryxdesign/core/Divider';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {TrashIcon} from '@heroicons/react/24/outline';
import {useCurrentUser} from '../lib/auth';
import {dishCost, money, newId, productBase} from '../lib/format';
import {useStore} from '../lib/store';
import type {CatalogItem, TechCard, TechLine} from '../lib/types';

const NEW_PRODUCT = '__new__';
const PRODUCT_UNITS = ['кг', 'л', 'шт.'];

/**
 * Технологическая карта блюда: из чего и сколько уходит на одну порцию.
 * Количества — в граммах, миллилитрах или штуках (по единице продукта). Брутто берётся со склада,
 * нетто остаётся в блюде после обработки; разница — потери. Себестоимость считается по брутто.
 */
export function TechCardEditor({
  dish,
  onChange,
}: {
  dish: CatalogItem;
  onChange: (card: TechCard) => void;
}) {
  const {catalog, saveCatalogItem} = useStore();
  const {can} = useCurrentUser();
  const [adding, setAdding] = useState<{name: string; unit: string} | null>(null);

  const card = dish.techCard ?? {lines: []};
  const products = catalog
    .filter(item => item.kind === 'product')
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const byId = new Map(catalog.map(item => [item.id, item]));

  const setLines = (lines: TechLine[]) => onChange({...card, lines});
  const setLine = (index: number, changes: Partial<TechLine>) =>
    setLines(card.lines.map((line, i) => (i === index ? {...line, ...changes} : line)));

  const usedIds = new Set(card.lines.map(line => line.productId));
  const free = products.filter(product => !usedIds.has(product.id));

  const addProduct = (productId: string) =>
    setLines([...card.lines, {productId, gross: 0, net: 0}]);

  const createProduct = async () => {
    if (!adding?.name.trim()) return;
    const id = newId('prd');
    await saveCatalogItem({
      id,
      kind: 'product',
      category: 'Прочее',
      name: adding.name.trim(),
      unit: adding.unit,
      price: 0,
      stock: 0,
    });
    setAdding(null);
    addProduct(id);
  };

  const cost = dishCost(dish, byId);
  const netTotal = card.lines.reduce((sum, line) => {
    const product = byId.get(line.productId);
    // Выход считаем в граммах только для продуктов в кг и л (в штуках граммы не определены).
    return product && productBase(product.unit).factor === 1000 ? sum + line.net : sum;
  }, 0);
  const hasPieces = card.lines.some(line => {
    const product = byId.get(line.productId);
    return product && productBase(product.unit).factor === 1;
  });
  const missingCost = card.lines.some(line => !byId.get(line.productId)?.costPrice);

  return (
    <VStack gap={3}>
      {products.length === 0 && !adding ? (
        <Banner
          status="info"
          title="Продуктов пока нет"
          description="Добавьте продукт кнопкой ниже или в разделе «Каталог → Продукты». Цена появится после первого прихода товара."
        />
      ) : null}

      {card.lines.map((line, index) => {
        const product = byId.get(line.productId);
        const base = product ? productBase(product.unit) : {factor: 1, label: ''};
        const loss = line.gross > 0 ? Math.round((1 - line.net / line.gross) * 100) : 0;
        const lineCost = product ? (line.gross / base.factor) * (product.costPrice ?? 0) : 0;
        return (
          <Card key={line.productId} padding={3}>
            <VStack gap={2}>
              <HStack hAlign="between" vAlign="center">
                <Text type="body" weight="medium">
                  {product?.name ?? 'Продукт удалён'}
                </Text>
                <IconButton
                  label="Убрать из тех. карты"
                  variant="ghost"
                  size="sm"
                  icon={<Icon icon={TrashIcon} size="sm" />}
                  onClick={() => setLines(card.lines.filter((_, i) => i !== index))}
                />
              </HStack>
              <HStack gap={3} vAlign="start">
                <NumberInput
                  label={`Брутто, ${base.label}`}
                  width="100%"
                  min={0}
                  value={line.gross}
                  onChange={gross => setLine(index, {gross, net: line.net === line.gross ? gross : Math.min(line.net, gross)})}
                />
                <NumberInput
                  label={`Нетто, ${base.label}`}
                  width="100%"
                  min={0}
                  max={line.gross || undefined}
                  value={line.net}
                  onChange={net => setLine(index, {net})}
                />
              </HStack>
              <HStack hAlign="between">
                <Text type="supporting" color="secondary">
                  Потери {loss}%
                </Text>
                {can.viewFinance ? (
                  <Text type="supporting" color="secondary">
                    {product?.costPrice ? money(Math.round(lineCost)) : 'нет цены продукта'}
                  </Text>
                ) : null}
              </HStack>
            </VStack>
          </Card>
        );
      })}

      {adding ? (
        <Card padding={3}>
          <VStack gap={2}>
            <TextInput
              label="Название продукта"
              hasAutoFocus
              placeholder="Например: Мука пшеничная"
              value={adding.name}
              onChange={name => setAdding({...adding, name})}
            />
            <Selector
              label="Единица хранения"
              description="Количества в тех. карте вводятся в граммах (кг), миллилитрах (л) или штуках"
              options={PRODUCT_UNITS.map(unit => ({value: unit, label: unit}))}
              value={adding.unit}
              onChange={unit => setAdding({...adding, unit})}
            />
            <HStack gap={2}>
              <Button label="Создать и добавить" size="sm" isDisabled={!adding.name.trim()} onClick={createProduct} />
              <Button label="Отмена" size="sm" variant="secondary" onClick={() => setAdding(null)} />
            </HStack>
          </VStack>
        </Card>
      ) : (
        <Selector
          label="Добавить продукт"
          placeholder="Выберите продукт"
          hasSearch
          options={[
            ...free.map(product => ({value: product.id, label: `${product.name}, ${product.unit}`})),
            {value: NEW_PRODUCT, label: '+ Создать продукт…'},
          ]}
          value=""
          onChange={value =>
            value === NEW_PRODUCT ? setAdding({name: '', unit: 'кг'}) : addProduct(value)
          }
        />
      )}

      {card.lines.length > 0 ? (
        <>
          <Divider />
          <VStack gap={1}>
            <HStack hAlign="between">
              <Text type="supporting" color="secondary">
                Выход нетто по тех. карте
              </Text>
              <Text type="body">
                {netTotal} г{hasPieces ? ' + штучные' : ''}
                {dish.weight ? ` (порция ${dish.weight} г)` : ''}
              </Text>
            </HStack>
            {can.viewFinance ? (
              <>
                <HStack hAlign="between">
                  <Text type="supporting" color="secondary">
                    Себестоимость порции
                  </Text>
                  <Text type="body" weight="medium">
                    {cost > 0 ? money(Math.round(cost)) : '—'}
                  </Text>
                </HStack>
                {cost > 0 && dish.price > 0 ? (
                  <>
                    <HStack hAlign="between">
                      <Text type="supporting" color="secondary">
                        Цена продажи
                      </Text>
                      <Text type="body">{money(dish.price)}</Text>
                    </HStack>
                    <HStack hAlign="between">
                      <Text type="supporting" color="secondary">
                        Доля себестоимости · наценка
                      </Text>
                      <Text type="body">
                        {Math.round((cost / dish.price) * 100)}% ·{' '}
                        {Math.round(((dish.price - cost) / cost) * 100)}%
                      </Text>
                    </HStack>
                  </>
                ) : null}
                {missingCost ? (
                  <Text type="supporting" color="secondary">
                    У части продуктов нет цены: себестоимость занижена. Цена появится после прихода товара
                    или её можно указать в карточке продукта.
                  </Text>
                ) : null}
              </>
            ) : null}
          </VStack>
        </>
      ) : (
        <Text type="supporting" color="secondary">
          Тех. карта пока пуста: добавьте продукты, из которых готовится одна порция.
        </Text>
      )}
    </VStack>
  );
}
