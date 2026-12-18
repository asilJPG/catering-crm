// Выполнить SQL-файл на базе из SUPABASE_DB_URL: node --env-file=.env.local server/apply-sql.ts файл.sql
import {readFileSync} from 'node:fs';
import {query} from './core.ts';

await query(readFileSync(process.argv[2]!, 'utf8'));
console.log('Выполнено');
process.exit(0);
