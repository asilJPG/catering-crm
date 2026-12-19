import type {
  AppUser,
  Database,
  CatalogTerm,
  FinanceCategory,
  ItemKind,
  FinanceOperation,
  NewFinanceOperation,
  NewStockDoc,
  PortfolioItem,
  Reservation,
  StaffMember,
  StaffStatus,
  ReturnAct,
  Role,
} from '../types';

export type Collection = 'catalog' | 'kits' | 'clients' | 'events' | 'orders' | 'tasks' | 'notes';

export type NewUserInput = {
  name: string;
  role: Role;
  password: string;
};

export type UserPatch = {
  name?: string;
  role?: Role;
  active?: boolean;
  /** Новый пароль; пустой — не менять. */
  password?: string;
};

/** Всё, что интерфейс получает от хранилища за один раз. */
export type Snapshot = {
  db: Database;
  /** Занятость склада всеми подтверждёнными мероприятиями, включая те, которых пользователь не видит. */
  reservations: Reservation[];
  people: AppUser[];
};

/** Всё, что приложению нужно от хранилища: вход, данные и управление пользователями. */
export interface Backend {
  getSession(): Promise<AppUser | null>;
  /** Вход по одному паролю: у каждого сотрудника он свой и не повторяется. */
  signIn(password: string): Promise<AppUser>;
  signOut(): Promise<void>;

  loadSnapshot(user: AppUser): Promise<Snapshot>;
  /** Живая подписка: вызывается при каждом изменении данных (только Convex). Возвращает отписку. */
  subscribe?(onChange: (snapshot: Snapshot) => void): () => void;
  upsert(collection: Collection, row: {id: string}): Promise<void>;
  remove(collection: Collection, id: string): Promise<void>;
  /** Акт возврата: закрывает мероприятие и списывает недостающее со склада одной операцией. */
  applyReturnAct(eventId: string, act: ReturnAct): Promise<void>;

  // Учёт (только директор и администратор). Номер, статус и автора документа ставит сервер.
  createOperation(row: NewFinanceOperation): Promise<void>;
  updateOperation(id: string, patch: OperationPatch): Promise<void>;
  cancelOperation(id: string): Promise<void>;
  saveCategory(row: Pick<FinanceCategory, 'id' | 'kind' | 'name' | 'archived'>): Promise<void>;
  writeoffEventProducts(eventId: string): Promise<void>;
  addCatalogTerm(
    type: CatalogTerm['type'],
    kind: ItemKind | undefined,
    name: string,
  ): Promise<void>;
  renameCatalogTerm(
    type: CatalogTerm['type'],
    kind: ItemKind | undefined,
    from: string,
    to: string,
  ): Promise<void>;
  removeCatalogTerm(
    type: CatalogTerm['type'],
    kind: ItemKind | undefined,
    name: string,
  ): Promise<void>;
  /** Блюда — «порц.», напитки — «л», продукты из тех. карт — «кг» (см. `planUnitFix`). */
  fixUnits(): Promise<{changed: number; skipped: number; removedTerms: number}>;
  /** Портфолио лендинга. Новое фото передаётся data URL в `image`; у существующего `image` не шлём. */
  listPortfolio(): Promise<PortfolioItem[]>;
  savePortfolio(row: Pick<PortfolioItem, 'id' | 'category' | 'title' | 'hidden'> & {image?: string}): Promise<void>;
  removePortfolio(id: string): Promise<void>;
  createStockDoc(row: NewStockDoc): Promise<void>;
  cancelStockDoc(id: string): Promise<void>;

  /** Персонал: создать таблицы (только админ, один раз), сохранить и удалить человека. */
  setupStaff(): Promise<void>;
  saveStaff(row: StaffMember): Promise<void>;
  removeStaff(id: string): Promise<void>;
  /** Поставить человека на мероприятие или сменить отметку; null — снять с мероприятия. */
  setEventStaff(eventId: string, staffId: string, status: StaffStatus | null, positionId?: string | null): Promise<void>;

  /** Смена собственного пароля: нужен текущий. */
  changePassword(current: string, next: string): Promise<void>;
  /** Своё имя; возвращает обновлённого пользователя. */
  updateProfile(name: string): Promise<AppUser>;
  /** Закрывает сессии на всех других устройствах; возвращает, сколько закрыто. */
  signOutOthers(): Promise<number>;
  listPeople(): Promise<AppUser[]>;
  createUser(input: NewUserInput): Promise<void>;
  updateUser(id: string, patch: UserPatch): Promise<void>;
  deleteUser(id: string): Promise<void>;
  setPermissions(id: string, permissions: string[]): Promise<void>;
}

export type OperationPatch = Pick<
  FinanceOperation,
  'date' | 'amount' | 'categoryId' | 'eventId' | 'counterparty' | 'method' | 'comment'
>;

export const MIN_PASSWORD_LENGTH = 6;

/** Пароль — единственный ключ для входа, поэтому он длиннее обычного. */
export function validatePassword(password: string): string | null {
  return password.length >= MIN_PASSWORD_LENGTH
    ? null
    : `Пароль должен быть не короче ${MIN_PASSWORD_LENGTH} символов`;
}

export const PASSWORD_TAKEN = 'Такой пароль уже используется. Придумайте другой.';
