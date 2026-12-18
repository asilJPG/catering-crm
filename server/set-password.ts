// Задать пароль сотруднику: NEW_PASSWORD='...' node --env-file=.env.local server/set-password.ts "Имя сотрудника"
// Пароль не попадает в историю команд, если задать его через `read -s NEW_PASSWORD; export NEW_PASSWORD`.
import {checkPassword, hashPassword, query} from './core.ts';

const name = process.argv[2];
const password = process.env.NEW_PASSWORD ?? '';
if (!name) throw new Error('Укажите имя сотрудника аргументом');
checkPassword(password);
const users = await query('select id, name from users where name = $1', [name]);
if (users.length !== 1) throw new Error(`Сотрудник «${name}» не найден или не уникален`);
const hash = hashPassword(password);
const taken = await query('select 1 from users where pass_hash = $1 and id <> $2', [hash, users[0].id]);
if (taken.length) throw new Error('Такой пароль уже у другого сотрудника');
await query('update users set pass_hash = $2 where id = $1', [users[0].id, hash]);
await query('delete from sessions where user_id = $1', [users[0].id]);
console.log(`Пароль для «${name}» обновлён, старые сессии закрыты`);
process.exit(0);
