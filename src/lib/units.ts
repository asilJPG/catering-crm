import type {CatalogItem, CatalogTerm} from './types';

/**
 * Наведение порядка в единицах измерения (по просьбе заказчика, 19.12.2026):
 *  - все блюда — «порц.»;
 *  - все напитки (блюда из папки с «напит» в названии) — «л»;
 *  - продукты, которые входят в тех. карты, — «кг».
 * Мебель, посуду, услуги и продукты вне тех. карт не трогаем.
 *
 * Продукт в граммах или миллилитрах переводится в кг пересчётом: остаток ÷ 1000, себестоимость × 1000.
 * Брутто в тех. картах хранится в граммах (для кг) или в единицах (для г) — цифры не меняются.
 * Продукт в штуках, упаковках и т. п. не переводим: брутто в тех. картах тогда в штуках и
 * превратилось бы в граммы. Такие продукты показываем, чтобы поправить руками.
 */

export const DISH_UNIT = 'порц.';
export const DRINK_UNIT = 'л';
export const PRODUCT_UNIT = 'кг';

export const isDrink = (item: Pick<CatalogItem, 'kind' | 'category'>) =>
  item.kind === 'dish' && /напит/i.test(item.category);

const norm = (unit: string) => unit.trim().toLowerCase().replace(/\./g, '');

export type UnitChange = {
  id: string;
  name: string;
  kind: CatalogItem['kind'];
  from: string;
  to: string;
  /** Пересчёт остатка и себестоимости из граммов/миллилитров в кг. */
  convert: boolean;
  /** Пояснение для человека: на что обратить внимание. */
  note?: string;
};

export type UnitSkip = {id: string; name: string; unit: string; reason: string};

export type UnitPlan = {
  changes: UnitChange[];
  skipped: UnitSkip[];
  /** Единицы из справочника, которыми после изменений никто не пользуется — уберём из списка. */
  unusedTerms: string[];
  /** Единицы, которых нет в справочнике, — добавим. */
  missingTerms: string[];
};

export function planUnitFix(
  catalog: Pick<CatalogItem, 'id' | 'kind' | 'category' | 'name' | 'unit' | 'techCard'>[],
  terms: Pick<CatalogTerm, 'type' | 'name'>[],
): UnitPlan {
  const inTechCards = new Set<string>();
  for (const item of catalog) for (const line of item.techCard?.lines ?? []) inTechCards.add(line.productId);

  const changes: UnitChange[] = [];
  const skipped: UnitSkip[] = [];
  const finalUnit = new Map<string, string>();

  for (const item of catalog) {
    let to: string | null = null;
    let convert = false;
    let note: string | undefined;
    if (item.kind === 'dish') {
      to = isDrink(item) ? DRINK_UNIT : DISH_UNIT;
      const was = norm(item.unit);
      if (was === 'кг' && to === DISH_UNIT) note = 'было «за кг» — проверьте цену за порцию';
      if (to === DRINK_UNIT && was !== 'л') note = 'было «за штуку/порцию» — проверьте цену за литр';
    } else if (item.kind === 'product' && inTechCards.has(item.id)) {
      const was = norm(item.unit);
      if (was === 'кг') to = PRODUCT_UNIT;
      else if (was === 'г' || was === 'гр' || was === 'мл') {
        to = PRODUCT_UNIT;
        convert = true;
        note = 'остаток и себестоимость пересчитаны в кг';
      } else if (was === 'л') {
        to = PRODUCT_UNIT;
        note = 'жидкость: считаем 1 л ≈ 1 кг';
      } else {
        skipped.push({
          id: item.id,
          name: item.name,
          unit: item.unit,
          reason: 'в тех. картах указан в штуках — после перевода в кг граммовка собьётся, поправьте вручную',
        });
      }
    }
    if (to && to !== item.unit) {
      changes.push({id: item.id, name: item.name, kind: item.kind, from: item.unit, to, convert, note});
    }
    finalUnit.set(item.id, to ?? item.unit);
  }

  const used = new Set(finalUnit.values());
  const termNames = new Set(terms.filter(term => term.type === 'unit').map(term => term.name));
  const unusedTerms = [...termNames].filter(name => !used.has(name)).sort((a, b) => a.localeCompare(b, 'ru'));
  const missingTerms = [DISH_UNIT, DRINK_UNIT, PRODUCT_UNIT].filter(name => !termNames.has(name) && used.has(name));
  return {changes, skipped, unusedTerms, missingTerms};
}
