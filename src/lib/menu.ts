import type {
  AppSettings,
  CatalogItem,
  CateringEvent,
  EventFormat,
  EventLine,
  MenuType,
  StaffRule,
} from './types';

// Меню по типу мероприятия, порядок подачи и расчёт персонала по числу гостей.
// Модуль без React: его можно импортировать и на сервере Convex.

export const MENU_TYPE_LABEL: Record<MenuType, string> = {
  banquet: 'Банкет',
  furshet: 'Фуршет',
};

export const MENU_TYPES: MenuType[] = ['banquet', 'furshet'];

/** Фуршет и кофе-брейк едят стоя — им фуршетное меню, остальным банкетное. */
export function defaultMenuType(format: EventFormat): MenuType {
  return format === 'buffet' || format === 'coffee_break' ? 'furshet' : 'banquet';
}

export function menuTypeOf(event: Pick<CateringEvent, 'format' | 'menuType'>): MenuType {
  return event.menuType ?? defaultMenuType(event.format);
}

/** Блюдо без отметки показывается в обоих меню, пока его не отметят в каталоге. */
export function fitsMenu(item: CatalogItem, menu: MenuType): boolean {
  return !item.menus || item.menus.length === 0 || item.menus.includes(menu);
}

/**
 * Порядок подачи по умолчанию. Здесь и категории, которых пока нет в каталоге
 * (супы, вторые блюда): если их заведут, они сразу встанут на своё место.
 */
export const DEFAULT_DISH_ORDER = [
  'Холодные закуски',
  'Ассорти и плато',
  'Канапе и брускетты',
  'Салаты',
  'Горячие закуски',
  'Супы',
  'Первые блюда',
  'Горячее',
  'Вторые блюда',
  'Фрукты и ягоды',
  'Орехи и сладости',
  'Выпечка',
  'Десерты',
  'Напитки',
];

/** Минимум из голосового Азима ака: на 20 гостей — один повар, один официант, одна посудомойка. */
export const DEFAULT_STAFF: StaffRule[] = [
  {id: 'cook', name: 'Повар', perGuests: 40, min: 1},
  {id: 'waiter', name: 'Официант', perGuests: 20, min: 1, itemId: 'staff-waiter'},
  {id: 'dishwasher', name: 'Посудомойка', perGuests: 50, min: 1, itemId: 'staff-dishwasher'},
];

export const DEFAULT_SETTINGS: AppSettings = {
  staff: DEFAULT_STAFF,
  dishCategoryOrder: DEFAULT_DISH_ORDER,
};

/** Настройки с сервера или по умолчанию, если их ещё не сохраняли. */
export function normalizeSettings(raw: AppSettings | null | undefined): AppSettings {
  if (!raw) return DEFAULT_SETTINGS;
  return {
    staff: raw.staff ?? DEFAULT_STAFF,
    dishCategoryOrder:
      raw.dishCategoryOrder && raw.dishCategoryOrder.length > 0
        ? raw.dishCategoryOrder
        : DEFAULT_DISH_ORDER,
  };
}

/** Категории в порядке подачи: сначала по настройке, затем неизвестные — по алфавиту. */
export function sortCategories(categories: string[], order: string[]): string[] {
  const rank = (name: string) => {
    const index = order.indexOf(name);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  return [...new Set(categories)].sort(
    (a, b) => rank(a) - rank(b) || a.localeCompare(b, 'ru'),
  );
}

/** Строки мероприятия: блюда — в порядке подачи, остальное — как было. */
export function sortLinesForServing(
  lines: EventLine[],
  byId: Map<string, CatalogItem>,
  order: string[],
): EventLine[] {
  const categories = sortCategories(
    lines.map(line => byId.get(line.itemId)?.category ?? ''),
    order,
  );
  const rank = (line: EventLine) => {
    const item = byId.get(line.itemId);
    return item?.kind === 'dish' ? categories.indexOf(item.category) : -1;
  };
  return lines
    .map((line, index) => ({line, index}))
    .sort((a, b) => rank(a.line) - rank(b.line) || a.index - b.index)
    .map(entry => entry.line);
}

export type StaffNeed = {
  rule: StaffRule;
  count: number;
  /** Позиция каталога, которую можно поставить в смету, если есть. */
  item: CatalogItem | null;
};

/** Позиция каталога для должности: по сохранённой ссылке или по началу названия. */
export function staffItem(rule: StaffRule, catalog: CatalogItem[]): CatalogItem | null {
  const services = catalog.filter(item => item.kind === 'service');
  const byLink = rule.itemId ? services.find(item => item.id === rule.itemId) : undefined;
  if (byLink) return byLink;
  const stem = rule.name.trim().toLowerCase().slice(0, 6);
  if (stem.length < 3) return null;
  return services.find(item => item.name.toLowerCase().startsWith(stem)) ?? null;
}

/** Сколько людей каждой должности нужно на столько гостей (с округлением вверх). */
export function staffFor(
  guests: number,
  rules: StaffRule[],
  catalog: CatalogItem[],
): StaffNeed[] {
  const safeGuests = Math.max(0, Math.floor(guests) || 0);
  return rules
    .filter(rule => rule.name.trim())
    .map(rule => {
      const per = rule.perGuests > 0 ? rule.perGuests : 1;
      const byGuests = safeGuests > 0 ? Math.ceil(safeGuests / per) : 0;
      return {
        rule,
        count: Math.max(byGuests, Math.max(0, Math.round(rule.min))),
        item: staffItem(rule, catalog),
      };
    });
}
