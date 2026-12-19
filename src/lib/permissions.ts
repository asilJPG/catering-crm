import type {Role} from './types';

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Администратор',
  director: 'Директор',
  manager: 'Менеджер',
};

/** Роли, которые админ может выдавать при создании пользователя. */
export const ASSIGNABLE_ROLES: Role[] = ['manager', 'director', 'admin'];

/**
 * Права доступа. Один ключ = один раздел (страница и действия в нём) либо отдельная
 * возможность. Администратор страницы «Сотрудники» включает и выключает их каждому
 * пользователю; роль задаёт лишь набор по умолчанию для новых сотрудников.
 * Сервер проверяет те же ключи независимо от интерфейса.
 */
export const PERMISSION_KEYS = [
  // Заказы
  'orders',
  'events',
  'eventsAll',
  'calendar',
  'clients',
  'clientsEdit',
  // Работа
  'tasks',
  'notes',
  'staff',
  // Склад
  'stock',
  'stockPurchase',
  'stockReceipt',
  'stockWriteoff',
  'stockJournal',
  // Деньги
  'financeIncome',
  'financeExpense',
  'financeReport',
  'financeCategories',
  'costPrice',
  // Каталог
  'catalogMenu',
  'catalogProducts',
  'catalogRental',
  'catalogServices',
  'catalogKits',
  'catalogTerms',
  'portfolio',
  // Настройки
  'users',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export type PermissionGroup = {
  title: string;
  items: {key: PermissionKey; label: string; hint: string}[];
};

/** Разделы для страницы прав: порядок и подписи совпадают с боковым меню. */
export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    title: 'Заказы',
    items: [
      {key: 'orders', label: 'Онлайн-заявки', hint: 'Заявки с сайта и перевод их в мероприятие'},
      {key: 'events', label: 'Мероприятия', hint: 'Создание и правка своих мероприятий'},
      {
        key: 'eventsAll',
        label: 'Чужие мероприятия',
        hint: 'Видеть и править мероприятия других сотрудников',
      },
      {key: 'calendar', label: 'Календарь', hint: 'Занятость площадок и склада по дням'},
      {key: 'clients', label: 'Клиенты', hint: 'База заказчиков и история мероприятий'},
      {key: 'clientsEdit', label: 'Правка клиентов', hint: 'Менять карточки существующих клиентов'},
    ],
  },
  {
    title: 'Работа',
    items: [
      {key: 'tasks', label: 'Задачи', hint: 'Общий список задач команды'},
      {key: 'notes', label: 'Заметки', hint: 'Общие заметки команды'},
      {
        key: 'staff',
        label: 'Персонал',
        hint: 'Список официантов, поваров и других, кто выходит на мероприятия',
      },
    ],
  },
  {
    title: 'Склад',
    items: [
      {key: 'stock', label: 'Остатки', hint: 'Текущие остатки мебели, посуды и продуктов'},
      {key: 'stockPurchase', label: 'Что закупить', hint: 'Нехватка под подтверждённые мероприятия'},
      {key: 'stockReceipt', label: 'Приход товара', hint: 'Поступления от поставщиков, ПТ-документы'},
      {key: 'stockWriteoff', label: 'Списание', hint: 'Списание продуктов и боя, СП-документы'},
      {key: 'stockJournal', label: 'История движения', hint: 'Журнал всех складских документов'},
    ],
  },
  {
    title: 'Деньги',
    items: [
      {key: 'financeIncome', label: 'Доходы', hint: 'Приходы кассы, оплаты клиентов'},
      {key: 'financeExpense', label: 'Расходы', hint: 'Расходы кассы, оплата поставщикам'},
      {key: 'financeReport', label: 'Статистика', hint: 'Заказы, доходы, долги клиентов, расходы и прибыль'},
      {key: 'financeCategories', label: 'Статьи', hint: 'Справочник статей доходов и расходов'},
      {
        key: 'costPrice',
        label: 'Себестоимость',
        hint: 'Себестоимость позиций и технологические карты',
      },
    ],
  },
  {
    title: 'Каталог',
    items: [
      {key: 'catalogMenu', label: 'Блюда', hint: 'Добавление и правка позиций меню'},
      {key: 'catalogProducts', label: 'Продукты', hint: 'Сырьё для тех. карт и приходов'},
      {key: 'catalogRental', label: 'Мебель и посуда', hint: 'Инвентарь, который выдаётся на выезд'},
      {key: 'catalogServices', label: 'Персонал и услуги', hint: 'Официанты, повара, доставка'},
      {key: 'catalogKits', label: 'Комплекты', hint: 'Готовые наборы мебели и посуды'},
      {key: 'catalogTerms', label: 'Папки и единицы', hint: 'Категории каталога и единицы измерения'},
      {key: 'portfolio', label: 'Портфолио сайта', hint: 'Фото событий для раздела «Портфолио» на лендинге'},
    ],
  },
  {
    title: 'Настройки',
    items: [
      {
        key: 'users',
        label: 'Сотрудники и права',
        hint: 'Заводить сотрудников и раздавать им доступы',
      },
    ],
  },
];

const ALL: PermissionKey[] = [...PERMISSION_KEYS];

/** Набор по умолчанию для роли: применяется, пока админ не задал права вручную. */
export const DEFAULT_PERMISSIONS: Record<Role, PermissionKey[]> = {
  admin: ALL,
  // Директор видит и ведёт всё, кроме раздачи прав.
  director: ALL.filter(key => key !== 'users'),
  // Менеджер ведёт свои мероприятия и заказы; склад, деньги и каталог ему закрыты.
  manager: ['orders', 'events', 'calendar', 'clients', 'tasks', 'notes'],
};

/**
 * Итоговые права пользователя: явно заданный список, иначе набор роли.
 * Администратору права не урезаются — иначе некому будет их вернуть.
 */
export function effectivePermissions(user: {
  role: Role;
  permissions?: string[] | null;
}): PermissionKey[] {
  if (user.role === 'admin') return ALL;
  if (!user.permissions) return DEFAULT_PERMISSIONS[user.role];
  const granted = new Set(user.permissions);
  return ALL.filter(key => granted.has(key));
}

export function hasPermission(
  user: {role: Role; permissions?: string[] | null},
  key: PermissionKey,
): boolean {
  return effectivePermissions(user).includes(key);
}

/**
 * Права в виде объекта для интерфейса. Ключи-разделы доступны как есть,
 * плюс несколько производных для мест, где решение зависит от нескольких разделов.
 */
export function permissionsFor(user: {role: Role; permissions?: string[] | null}) {
  const granted = new Set(effectivePermissions(user));
  const has = (key: PermissionKey) => granted.has(key);
  return {
    has,
    /** Видит мероприятия всех, а не только созданные самим. */
    viewAllEvents: has('eventsAll'),
    /** Меняет существующих клиентов. */
    editClients: has('clientsEdit'),
    /** Заводит новых клиентов — нужно, чтобы оформить мероприятие. */
    addClients: has('clients') || has('events'),
    manageUsers: has('users'),
    /** Видит себестоимость, тех. карты и денежные суммы в каталоге. */
    viewFinance: has('costPrice'),
    /** Хоть какой-то доступ к складу: показывать раздел целиком. */
    manageStock:
      has('stock') ||
      has('stockPurchase') ||
      has('stockReceipt') ||
      has('stockWriteoff') ||
      has('stockJournal'),
    /** Хоть какой-то доступ к деньгам. */
    viewMoney:
      has('financeIncome') ||
      has('financeExpense') ||
      has('financeReport') ||
      has('financeCategories'),
  };
}

/** Права на правку позиции каталога по её виду: продукты отделены от меню. */
export function catalogPermissionFor(kind: string): PermissionKey {
  switch (kind) {
    case 'product':
      return 'catalogProducts';
    case 'furniture':
    case 'equipment':
      return 'catalogRental';
    case 'service':
      return 'catalogServices';
    default:
      return 'catalogMenu';
  }
}
