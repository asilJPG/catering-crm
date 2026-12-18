import {createApiBackend} from './api';
import type {Backend} from './types';

/** Запросы идут на тот же домен (/api/rpc); локально Vite проксирует их на `npm run dev:api`. */
export const configError: string | null = null;

export const backend: Backend = createApiBackend((import.meta.env.VITE_API_BASE as string | undefined) ?? '');

export * from './types';
