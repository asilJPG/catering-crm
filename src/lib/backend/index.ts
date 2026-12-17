import {createConvexBackend} from './convex';
import type {Backend} from './types';

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;

/** Без адреса базы приложение не работает: вход сообщит, что именно не настроено. */
export const configError = convexUrl
  ? null
  : 'Не задан адрес базы данных (VITE_CONVEX_URL). Запустите `npx convex dev` — он создаст .env.local.';

const unavailable = async (): Promise<never> => {
  throw new Error(configError ?? '');
};

export const backend: Backend = convexUrl
  ? createConvexBackend(convexUrl)
  : {
      getSession: async () => null,
      signIn: unavailable,
      signOut: async () => {},
      loadSnapshot: unavailable,
      upsert: unavailable,
      remove: unavailable,
      applyReturnAct: unavailable,
      createOperation: unavailable,
      updateOperation: unavailable,
      cancelOperation: unavailable,
      saveCategory: unavailable,
      writeoffEventProducts: unavailable,
      addCatalogTerm: unavailable,
      renameCatalogTerm: unavailable,
      removeCatalogTerm: unavailable,
      createStockDoc: unavailable,
      cancelStockDoc: unavailable,
      listPeople: unavailable,
      createUser: unavailable,
      updateUser: unavailable,
      setPermissions: unavailable,
      deleteUser: unavailable,
    };

export * from './types';
