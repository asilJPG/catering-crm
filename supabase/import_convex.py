#!/usr/bin/env python3
"""Импорт снапшота Convex (`npx convex export`) в Postgres Supabase.

  python3 -I supabase/import_convex.py <export.zip>            # сухой прогон: только разбор и счёт
  python3 -I supabase/import_convex.py <export.zip> --apply    # запись (таблицы должны быть пустыми)
  python3 -I supabase/import_convex.py <export.zip> --apply --reset   # сначала очистить таблицы

Ключи берутся из .env.local (SUPABASE_URL, SUPABASE_SECRET_KEY), в вывод не попадают.
Каталог: data URL с фото уходит в Storage (бакет `catalog`), в таблице остаётся путь.
Сессии переносятся (кроме истёкших), попытки входа — нет.
"""
import base64, json, os, re, sys, time, urllib.request, urllib.error, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_env():
    env = {}
    with open(os.path.join(ROOT, '.env.local')) as f:
        for line in f:
            m = re.match(r'^([A-Z_]+)=(.*)$', line.strip())
            if m:
                env[m.group(1)] = m.group(2)
    return env


def snake(s):
    return re.sub(r'(?<!^)(?=[A-Z])', '_', s).lower()


# convex-таблица -> (pg-таблица, поля Convex, которые переносим как есть, по имени в snake_case)
SIMPLE = {
    'catalogTerms': ('catalog_terms', ['type', 'kind', 'name']),
    'kits': ('kits', ['id', 'name', 'description', 'image', 'items']),
    'clients': ('clients', ['id', 'name', 'company', 'phone', 'email']),
    'events': ('events', ['id', 'title', 'clientId', 'format', 'date', 'endDate', 'startTime', 'endTime',
                          'venue', 'guests', 'status', 'lines', 'discount', 'serviceFee', 'prepaid', 'notes',
                          'responsible', 'returnAct', 'createdBy', 'kits', 'orderId', 'createdAt']),
    'orders': ('orders', ['id', 'contactName', 'phone', 'source', 'format', 'date', 'guests', 'budget',
                          'comment', 'status', 'eventId', 'createdAt']),
    'tasks': ('tasks', ['id', 'title', 'done', 'dueDate', 'assignee', 'eventId', 'createdBy', 'createdAt']),
    'notes': ('notes', ['id', 'title', 'body', 'pinned', 'eventId', 'createdBy', 'createdAt', 'updatedAt']),
    'financeCategories': ('finance_categories', ['id', 'kind', 'name', 'system', 'archived']),
    'finance': ('finance', ['id', 'number', 'kind', 'date', 'amount', 'categoryId', 'eventId', 'counterparty',
                            'method', 'comment', 'source', 'stockDocId', 'status', 'createdBy', 'createdAt']),
    'stockDocs': ('stock_docs', ['id', 'number', 'kind', 'date', 'lines', 'counterparty', 'reason', 'comment',
                                 'eventId', 'financeId', 'status', 'createdBy', 'createdAt']),
    'counters': ('counters', ['name', 'value']),
}
CATALOG_FIELDS = ['id', 'kind', 'category', 'name', 'description', 'image', 'formats', 'hidden', 'unit',
                  'price', 'stock', 'weight', 'techCard', 'costPrice']
USER_FIELDS = ['name', 'role', 'active', 'passHash', 'permissions']
SESSION_FIELDS = ['userId', 'token', 'expiresAt']
SKIP = {'loginAttempts'}
# Порядок вставки: users раньше sessions (внешний ключ).
ORDER = ['users', 'sessions', 'catalog', 'catalogTerms', 'kits', 'clients', 'events', 'orders', 'tasks',
         'notes', 'financeCategories', 'finance', 'stockDocs', 'counters']
PG = {'users': 'users', 'sessions': 'sessions', 'catalog': 'catalog',
      **{k: v[0] for k, v in SIMPLE.items()}}


def read_table(z, name):
    path = f'{name}/documents.jsonl'
    if path not in z.namelist():
        return []
    docs = [json.loads(l) for l in z.read(path).decode().splitlines() if l.strip()]
    docs.sort(key=lambda d: d.get('_creationTime', 0))
    return docs


def check_keys(table, doc, allowed):
    extra = set(doc) - set(allowed) - {'_id', '_creationTime'}
    if extra:
        raise SystemExit(f'{table}: неожиданные поля {sorted(extra)} в {doc.get("_id")} — схема разошлась')


def plain(v):
    """Convex в экспорте кодирует часть значений объектами ($integer, $float...). Разворачиваем."""
    if isinstance(v, dict):
        if set(v) == {'$integer'}:
            return int.from_bytes(base64.b64decode(v['$integer']), 'little', signed=True)
        if set(v) == {'$float'}:
            return int.from_bytes(base64.b64decode(v['$float']), 'little') and __import__('struct').unpack('<d', base64.b64decode(v['$float']))[0]
        return {k: plain(x) for k, x in v.items()}
    if isinstance(v, list):
        return [plain(x) for x in v]
    if isinstance(v, float) and v.is_integer() and abs(v) < 2 ** 53:
        return int(v)  # JSON из Convex хранит целые как 1797746040931.0; bigint такое не принимает
    return v


def map_row(table, doc, fields):
    check_keys(table, doc, fields)
    return {snake(k): plain(doc[k]) for k in fields if k in doc}


EXT = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif'}


def split_data_url(s):
    m = re.match(r'^data:([\w/+.-]+);base64,(.*)$', s, re.S)
    if not m:
        raise ValueError('не data URL')
    return m.group(1), base64.b64decode(m.group(2))


def build(z):
    out, stats = {}, {}
    for name in ORDER:
        docs = read_table(z, name)
        rows, images = [], {}
        for d in docs:
            if name == 'users':
                r = map_row(name, d, USER_FIELDS); r['id'] = d['_id']
                r.setdefault('permissions', None)
            elif name == 'sessions':
                if d['expiresAt'] < time.time() * 1000:
                    continue
                r = map_row(name, d, SESSION_FIELDS)
            elif name == 'catalog':
                r = map_row(name, d, CATALOG_FIELDS)
                r['hidden'] = bool(r.get('hidden', False))
                img = r.pop('image', None)
                for k in ('description', 'formats', 'weight', 'tech_card', 'cost_price'):
                    r.setdefault(k, None)
                r['image_path'] = None
                if img:
                    mime, data = split_data_url(img)
                    path = f"{r['id']}.{EXT.get(mime, 'bin')}"
                    r['image_path'] = path
                    images[path] = (mime, data)
            else:
                pgname, fields = SIMPLE[name]
                r = map_row(name, d, fields)
                if name == 'kits':
                    img = r.pop('image', None)
                    r['image_path'] = None
                    if img:
                        mime, data = split_data_url(img)
                        path = f"kits/{r['id']}.{EXT.get(mime, 'bin')}"
                        r['image_path'] = path
                        images[path] = (mime, data)
            rows.append(r)
        out[name] = (rows, images)
        stats[name] = (len(docs), len(rows), len(images), sum(len(v[1]) for v in images.values()))
    return out, stats


def http(env, method, path, body=None, headers=None, raw=False):
    h = {'apikey': env['SUPABASE_SECRET_KEY']}  # новые sb_secret_ ключи — не JWT, только в apikey
    h.update(headers or {})
    data = body if raw else (json.dumps(body).encode() if body is not None else None)
    if not raw and body is not None:
        h['Content-Type'] = 'application/json'
    req = urllib.request.Request(env['SUPABASE_URL'] + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def count(env, table):
    key = env['SUPABASE_SECRET_KEY']
    req = urllib.request.Request(
        env['SUPABASE_URL'] + f'/rest/v1/{table}?select=*&limit=1', method='GET',
        headers={'apikey': key, 'Prefer': 'count=exact', 'Range': '0-0'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            cr = r.headers['Content-Range']
    except urllib.error.HTTPError as e:
        if e.code != 416:  # пустая таблица на Range 0-0
            raise
        cr = e.headers['Content-Range']
    return int(cr.split('/')[-1])


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    apply_, reset = '--apply' in sys.argv, '--reset' in sys.argv
    if not args:
        raise SystemExit(__doc__)
    z = zipfile.ZipFile(args[0])
    out, stats = build(z)
    print(f'{"таблица":20}{"в бэкапе":>10}{"к записи":>10}{"фото":>7}{"МБ фото":>10}')
    for name in ORDER:
        d, r, i, b = stats[name]
        print(f'{name:20}{d:>10}{r:>10}{i:>7}{b/1e6:>10.1f}')
    if not apply_:
        print('\nСухой прогон: в Supabase ничего не записано. Для записи добавь --apply.')
        return
    env = load_env()
    if reset:
        for name in reversed(ORDER):
            st, b = http(env, 'DELETE', f'/rest/v1/{PG[name]}?{"token" if name == "sessions" else "id" if name not in ("catalogTerms",) else "seq"}=not.is.null' if name not in ('counters',) else f'/rest/v1/counters?name=not.is.null')
            print('очистка', PG[name], st)
    for name in ORDER:
        n = count(env, PG[name])
        if n:
            raise SystemExit(f'{PG[name]}: уже {n} строк. Запусти с --reset или очисти таблицу.')
    # Фото в Storage
    for name in ('catalog', 'kits'):
        rows, images = out[name]
        for i, (path, (mime, data)) in enumerate(images.items(), 1):
            st, b = http(env, 'POST', f'/storage/v1/object/catalog/{path}', data, {'Content-Type': mime, 'x-upsert': 'true'}, raw=True)
            if st not in (200, 201):
                raise SystemExit(f'Storage {path}: {st} {b[:200]}')
        print(f'Storage: {name} — загружено {len(images)} файлов')
    for name in ORDER:
        rows = out[name][0]
        keys = {k for r in rows for k in r}  # PostgREST: в пакете у всех строк одинаковые ключи
        rows = [{k: r.get(k) for k in keys} for r in rows]
        for i in range(0, len(rows), 50):
            st, b = http(env, 'POST', f'/rest/v1/{PG[name]}', rows[i:i + 50], {'Prefer': 'return=minimal'})
            if st not in (200, 201, 204):
                raise SystemExit(f'{PG[name]}: {st} {b[:400]}')
        print(f'{PG[name]}: записано {len(rows)}')
    print('\nСверка (Supabase / бэкап):')
    ok = True
    for name in ORDER:
        n, expect = count(env, PG[name]), stats[name][1]
        ok &= n == expect
        print(f'  {PG[name]:20}{n:>6} / {expect:<6}{"" if n == expect else "  ← РАСХОЖДЕНИЕ"}')
    print('ГОТОВО' if ok else 'ЕСТЬ РАСХОЖДЕНИЯ')


main()
