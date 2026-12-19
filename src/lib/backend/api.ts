import type {AppUser, CatalogTerm, FinanceCategory, ItemKind, NewFinanceOperation, NewStockDoc, PortfolioItem, ReturnAct} from '../types';
import type {Backend, Collection, NewUserInput, OperationPatch, Snapshot, UserPatch} from './types';

// Клиент серверного API (Vercel Functions + Supabase). Интерфейс не ходит в таблицы напрямую:
// доступ к ним закрыт, все правила проверяет сервер (server/handlers.ts).

const TOKEN_KEY = 'luma-api-token';
const DEVICE_KEY = 'luma-api-device';

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Без хранилища вход не переживёт перезагрузку страницы.
  }
}

/** Случайный идентификатор браузера: по нему сервер ограничивает перебор пароля. */
function deviceId(): string {
  let id = readStorage(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    writeStorage(DEVICE_KEY, id);
  }
  return id;
}

const NETWORK = 'Не удалось выполнить действие. Проверьте соединение и попробуйте ещё раз.';

export function createApiBackend(base = ''): Backend {
  const token = () => readStorage(TOKEN_KEY) ?? '';

  async function call<T = void>(method: string, args: unknown = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${base}/api/rpc`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', ...(token() ? {Authorization: `Bearer ${token()}`} : {})},
        body: JSON.stringify({method, args}),
      });
    } catch {
      throw new Error(NETWORK);
    }
    let data: {result?: T; error?: string} | null = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (data?.error) throw new Error(data.error);
    if (!response.ok || !data) throw new Error(NETWORK);
    return data.result as T;
  }

  return {
    async getSession() {
      if (!token()) return null;
      try {
        const user = await call<AppUser | null>('getSession');
        if (!user) writeStorage(TOKEN_KEY, null);
        return user;
      } catch {
        return null;
      }
    },

    async signIn(password) {
      const result = await call<{token: string; user: AppUser}>('signIn', {password, deviceId: deviceId()});
      writeStorage(TOKEN_KEY, result.token);
      return result.user;
    },

    async signOut() {
      const saved = token();
      writeStorage(TOKEN_KEY, null);
      if (saved) {
        await fetch(`${base}/api/rpc`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: `Bearer ${saved}`},
          body: JSON.stringify({method: 'signOut', args: {}}),
        }).catch(() => {});
      }
    },

    loadSnapshot: () => call<Snapshot>('loadSnapshot'),
    upsert: (collection: Collection, row) => call('upsert', {collection, row}),
    remove: (collection, id) => call('remove', {collection, id}),
    applyReturnAct: (eventId: string, act: ReturnAct) => call('applyReturnAct', {eventId, act}),
    createOperation: (row: NewFinanceOperation) => call('createOperation', {row}),
    updateOperation: (id: string, patch: OperationPatch) => call('updateOperation', {id, patch}),
    cancelOperation: id => call('cancelOperation', {id}),
    saveCategory: (row: Pick<FinanceCategory, 'id' | 'kind' | 'name' | 'archived'>) => call('saveCategory', {row}),
    writeoffEventProducts: eventId => call('writeoffEventProducts', {eventId}),
    addCatalogTerm: (type: CatalogTerm['type'], kind: ItemKind | undefined, name: string) =>
      call('addCatalogTerm', {type, kind, name}),
    renameCatalogTerm: (type: CatalogTerm['type'], kind: ItemKind | undefined, from: string, to: string) =>
      call('renameCatalogTerm', {type, kind, from, to}),
    removeCatalogTerm: (type: CatalogTerm['type'], kind: ItemKind | undefined, name: string) =>
      call('removeCatalogTerm', {type, kind, name}),
    fixUnits: () => call<{changed: number; skipped: number; removedTerms: number}>('fixUnits'),
    listPortfolio: () => call<PortfolioItem[]>('listPortfolio'),
    savePortfolio: row => call('savePortfolio', row),
    removePortfolio: id => call('removePortfolio', {id}),
    createStockDoc: (row: NewStockDoc) => call('createStockDoc', {row}),
    cancelStockDoc: id => call('cancelStockDoc', {id}),
    setupStaff: () => call('setupStaff'),
    saveStaff: row => call('saveStaff', {row}),
    removeStaff: id => call('removeStaff', {id}),
    setEventStaff: (eventId, staffId, status, positionId) =>
      call('setEventStaff', {eventId, staffId, status, positionId}),
    changePassword: (current, next) => call('changePassword', {current, next}),
    updateProfile: name => call<AppUser>('updateProfile', {name}),
    signOutOthers: async () => (await call<{closed: number}>('signOutOthers')).closed,
    listPeople: () => call<AppUser[]>('listPeople'),
    createUser: (input: NewUserInput) => call('createUser', input),
    updateUser: (id, patch: UserPatch) => call('updateUser', {id, ...patch}),
    deleteUser: id => call('deleteUser', {id}),
    setPermissions: (id, permissions) => call('setPermissions', {id, permissions}),
  };
}
