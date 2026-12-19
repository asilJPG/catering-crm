/** То, что продаётся клиенту и выбирается в мероприятие. */
export type SellKind = 'dish' | 'furniture' | 'equipment' | 'service';
/** Всё, что хранится в каталоге: к продаваемому добавлены продукты (сырьё для тех. карт). */
export type ItemKind = SellKind | 'product';

export type Role = 'admin' | 'director' | 'manager';

export type AppUser = {
  id: string;
  login: string;
  name: string;
  role: Role;
  active: boolean;
  /** Явно выданные права; не задано — набор по роли (см. lib/permissions). */
  permissions?: string[];
};

export type KitItem = {itemId: string; qty: number};

/** Комплект мебели: при выборе в мероприятие добавляется всё, что внутри. */
export type Kit = {
  id: string;
  name: string;
  description?: string;
  image?: string;
  items: KitItem[];
};

/** Занятость позиции на склада в период мероприятия (только подтверждённые). */
export type Reservation = {
  eventId: string;
  itemId: string;
  qty: number;
  date: string;
  endDate: string;
};

/** Форматы мероприятий, под которые подбирается меню (совпадают с разделами лендинга). */
/** Запись справочника каталога: категория (у каждого вида позиций свои) или единица измерения. */
export type CatalogTerm = {
  type: 'category' | 'unit';
  kind?: ItemKind;
  name: string;
};

export type MenuFormat = 'banquet' | 'buffet' | 'coffee_break';

export type CatalogItem = {
  id: string;
  kind: ItemKind;
  category: string;
  name: string;
  /** Короткое описание для меню и каталога. */
  description?: string;
  /** Фото позиции (data URL, сжатое при загрузке). */
  image?: string;
  /**
   * Для блюд: к каким форматам относится (можно несколько). Пустой список — блюдо
   * не публикуется на лендинге.
   */
  formats?: MenuFormat[];
  /** Выключатель «Показывать на сайте»: true — позиция скрыта с лендинга. */
  hidden?: boolean;
  unit: string;
  price: number;
  /** Сколько единиц есть на складе. Для блюд и услуг не используется. У продуктов дробное. */
  stock: number | null;
  /** Блюдо: выход одной порции, г. */
  weight?: number;
  /** Блюдо: технологическая карта (состав порции и способ приготовления). */
  techCard?: TechCard;
  /** Продукт: себестоимость за единицу хранения (кг, л, шт.). Обновляется приходами по средневзвешенной. */
  costPrice?: number;
};

/**
 * Строка тех. карты: сколько продукта уходит на ОДНУ порцию. Количества в базовых единицах:
 * граммы для продуктов в кг, миллилитры для литров, штуки для прочего (см. `productBase`).
 * `gross` — брутто (сколько берём со склада), `net` — нетто (что попадает в блюдо после обработки).
 */
export type TechLine = {productId: string; gross: number; net: number};

export type TechCard = {
  lines: TechLine[];
  /** Способ приготовления, текстом. */
  method?: string;
};

export type Client = {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
};

export type EventStatus = 'draft' | 'confirmed' | 'in_progress' | 'done' | 'cancelled';

export type EventFormat = 'banquet' | 'buffet' | 'coffee_break' | 'wedding' | 'corporate' | 'bbq';

export type EventLine = {itemId: string; qty: number};

export type ReturnLine = {
  itemId: string;
  issued: number;
  returned: number;
  /** Что случилось с недостающими: разбито, потеряно, осталось на площадке. */
  note: string;
};

/** Акт возврата: ответственный фиксирует, сколько позиций вернулось с мероприятия. */
export type ReturnAct = {
  date: string;
  responsible: string;
  comment: string;
  lines: ReturnLine[];
};

export type CateringEvent = {
  id: string;
  title: string;
  clientId: string;
  format: EventFormat;
  date: string;
  /** Последний день, когда позиции заняты. Если не задан — равен дате начала. */
  endDate?: string;
  startTime: string;
  endTime: string;
  venue: string;
  guests: number;
  status: EventStatus;
  lines: EventLine[];
  discount: number;
  /** Обслуживание, % от суммы после скидки. Не задано (старые мероприятия) = 0. */
  serviceFee?: number;
  prepaid: number;
  notes: string;
  /** Ответственный за мероприятие: он сдаёт акт возврата. */
  responsible?: string;
  returnAct?: ReturnAct;
  /** Кто создал мероприятие: менеджер видит только свои. */
  createdBy?: string;
  /** Сколько комплектов выбрано (позиции комплектов уже внутри lines). */
  kits?: {kitId: string; qty: number}[];
  orderId: string | null;
  createdAt: string;
};

export type OrderStatus = 'new' | 'in_work' | 'converted' | 'rejected';

export type Order = {
  id: string;
  contactName: string;
  phone: string;
  source: string;
  format: EventFormat;
  date: string;
  guests: number;
  budget: number | null;
  comment: string;
  status: OrderStatus;
  eventId: string | null;
  createdAt: string;
};

/** Задача сотрудника: что сделать, к какому сроку и по какому мероприятию. */
export type TaskItem = {
  id: string;
  title: string;
  done: boolean;
  /** Срок, YYYY-MM-DD; пусто — без срока. */
  dueDate: string;
  /** Ответственный (id сотрудника) или пусто. */
  assignee: string;
  /** Привязка к мероприятию или null. */
  eventId: string | null;
  createdBy: string;
  createdAt: string;
};

/** Заметка: заголовок и текст, можно закрепить и привязать к мероприятию. */
export type NoteItem = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  eventId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/** Как человек отметился на мероприятие: позвали, выходит, не выходит. */
export type StaffStatus = 'invited' | 'going' | 'declined';

/** Человек на выход (официант, повар, бармен). Входа в CRM у него нет, это не пользователь системы. */
export type StaffMember = {
  id: string;
  /** ФИО. */
  name: string;
  phone: string;
  /** Ник в Telegram без «@»; пусто — не указан. */
  telegram: string;
  /** Должность: позиция каталога «Персонал и услуги» (Официант, Бармен…). */
  positionId?: string;
  note: string;
  /** Выключено — человек больше не работает, в мероприятие его не предлагаем. */
  active: boolean;
  createdAt: string;
};

/** Кто стоит на мероприятии и как отметился. */
export type EventStaff = {
  id: string;
  eventId: string;
  staffId: string;
  positionId?: string;
  status: StaffStatus;
  updatedAt: string;
};

export type Database = {
  catalog: CatalogItem[];
  kits: Kit[];
  clients: Client[];
  events: CateringEvent[];
  orders: Order[];
  tasks: TaskItem[];
  notes: NoteItem[];
  /** Касса и склад. Менеджер их не получает: для него эти списки пустые. */
  finance: FinanceOperation[];
  financeCategories: FinanceCategory[];
  catalogTerms: CatalogTerm[];
  stockDocs: StockDoc[];
  /** Персонал на выход и кто стоит на каком мероприятии. */
  staff: StaffMember[];
  eventStaff: EventStaff[];
  /** Таблицы персонала созданы в базе. false — раздел ещё не настроен администратором. */
  staffReady: boolean;
};

// ── Учёт: касса и склад ──

export type MoneyKind = 'income' | 'expense';
export type PaymentMethod = 'cash' | 'card' | 'transfer';
/** Документы учёта не удаляются: отменённый остаётся в истории с обратным движением. */
export type DocStatus = 'posted' | 'cancelled';

/** Статья прихода или расхода. Системные статьи нужны автоматике и не архивируются. */
export type FinanceCategory = {
  id: string;
  kind: MoneyKind;
  name: string;
  system?: 'purchase' | 'event-payment';
  archived: boolean;
};

/** Кассовая операция: приход (оплата клиента и прочее) или расход. */
export type FinanceOperation = {
  id: string;
  /** Номер документа: П-0001 для приходов, Р-0001 для расходов. */
  number: string;
  kind: MoneyKind;
  date: string;
  amount: number;
  categoryId: string;
  /** Оплата или расход по конкретному мероприятию. */
  eventId: string | null;
  /** Кто заплатил или кому заплатили. */
  counterparty: string;
  method: PaymentMethod;
  comment: string;
  /** manual — внесено руками, stock — создано документом поступления. */
  source: 'manual' | 'stock';
  stockDocId: string | null;
  status: DocStatus;
  createdBy?: string;
  createdAt: string;
};

export type StockDocKind = 'receipt' | 'writeoff';

export type StockDocLine = {itemId: string; qty: number; unitCost: number};

/** Складской документ: поступление (ПТ-0001) или списание (СП-0001). */
export type StockDoc = {
  id: string;
  number: string;
  kind: StockDocKind;
  date: string;
  lines: StockDocLine[];
  /** Поставщик для поступления. */
  counterparty: string;
  /** Причина списания. */
  reason: string;
  comment: string;
  /** Списание по акту возврата мероприятия. */
  eventId: string | null;
  /** Расход, созданный поступлением автоматически. */
  financeId: string | null;
  status: DocStatus;
  createdBy?: string;
  createdAt: string;
};

/** Что заполняет пользователь при создании операции; номер, статус и автора ставит сервер. */
export type NewFinanceOperation = Pick<
  FinanceOperation,
  | 'id'
  | 'kind'
  | 'date'
  | 'amount'
  | 'categoryId'
  | 'eventId'
  | 'counterparty'
  | 'method'
  | 'comment'
>;

export type NewStockDoc = Pick<
  StockDoc,
  'id' | 'kind' | 'date' | 'lines' | 'counterparty' | 'reason' | 'comment'
> & {
  /** Как оплачена закупка (для поступления — уходит в автоматический расход). */
  method: PaymentMethod;
};

/** Фото для раздела «Портфолио» на лендинге. */
export type PortfolioCategory = 'wedding' | 'corporate' | 'buffet' | 'banquet' | 'coffee_break' | 'dishes';

export type PortfolioItem = {
  id: string;
  category: PortfolioCategory;
  title: string;
  hidden: boolean;
  /** Публичный адрес фото в хранилище. */
  image: string;
  createdAt: string;
};

export const PORTFOLIO_CATEGORIES: {id: PortfolioCategory; label: string}[] = [
  {id: 'wedding', label: 'Свадьбы'},
  {id: 'corporate', label: 'Корпоративы'},
  {id: 'buffet', label: 'Фуршеты'},
  {id: 'banquet', label: 'Банкеты'},
  {id: 'coffee_break', label: 'Кофе-брейки'},
  {id: 'dishes', label: 'Блюда'},
];
