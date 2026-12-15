export type ItemKind = 'dish' | 'furniture' | 'equipment' | 'service';

/** Для какого меню блюдо: банкет или фуршет. Блюдо без отметки есть в обоих. */
export type MenuType = 'banquet' | 'furshet';

export type Role = 'admin' | 'director' | 'manager';

export type AppUser = {
  id: string;
  login: string;
  name: string;
  role: Role;
  active: boolean;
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

export type CatalogItem = {
  id: string;
  kind: ItemKind;
  category: string;
  name: string;
  /** Короткое описание для меню и каталога. */
  description?: string;
  /** Фото позиции (data URL, сжатое при загрузке). */
  image?: string;
  unit: string;
  price: number;
  /** Сколько единиц есть на складе. Для блюд и услуг не используется. */
  stock: number | null;
  /** Только для блюд: в каких меню оно есть. Пусто или не задано — в обоих. */
  menus?: MenuType[];
};

export type Client = {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
};

export type EventStatus =
  | 'draft'
  | 'confirmed'
  | 'in_progress'
  | 'done'
  | 'cancelled';

export type EventFormat =
  | 'banquet'
  | 'buffet'
  | 'coffee_break'
  | 'wedding'
  | 'corporate'
  | 'bbq';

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
  /** Для какого меню подбираются блюда. Не задано — по формату (фуршет, кофе-брейк → фуршет). */
  menuType?: MenuType;
  status: EventStatus;
  lines: EventLine[];
  discount: number;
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

export type Database = {
  catalog: CatalogItem[];
  kits: Kit[];
  clients: Client[];
  events: CateringEvent[];
  orders: Order[];
  /** Касса и склад. Менеджер их не получает: для него эти списки пустые. */
  finance: FinanceOperation[];
  financeCategories: FinanceCategory[];
  stockDocs: StockDoc[];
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
  'id' | 'kind' | 'date' | 'amount' | 'categoryId' | 'eventId' | 'counterparty' | 'method' | 'comment'
>;

export type NewStockDoc = Pick<
  StockDoc,
  'id' | 'kind' | 'date' | 'lines' | 'counterparty' | 'reason' | 'comment'
> & {
  /** Как оплачена закупка (для поступления — уходит в автоматический расход). */
  method: PaymentMethod;
};

// ── Настройки: персонал по числу гостей и порядок подачи меню ──

/** Правило: одна должность на каждые `perGuests` гостей, но не меньше `min`. */
export type StaffRule = {
  id: string;
  name: string;
  perGuests: number;
  min: number;
  /** Позиция каталога (услуга), которую можно поставить в смету. */
  itemId?: string;
};

export type AppSettings = {
  staff: StaffRule[];
  /** Порядок категорий блюд — так меню идёт в мероприятии, смете и каталоге. */
  dishCategoryOrder: string[];
};
