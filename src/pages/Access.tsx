import {useCallback, useEffect, useMemo, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {Heading} from '@astryxdesign/core/Heading';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Selector} from '@astryxdesign/core/Selector';
import {Text} from '@astryxdesign/core/Text';
import {PageFrame} from '../components/PageFrame';
import {useCurrentUser} from '../lib/auth';
import {backend} from '../lib/backend';
import {
  DEFAULT_PERMISSIONS,
  PERMISSION_GROUPS,
  ROLE_LABEL,
  effectivePermissions,
  type PermissionKey,
} from '../lib/permissions';
import type {AppUser} from '../lib/types';

const same = (a: Set<PermissionKey>, b: Set<PermissionKey>) =>
  a.size === b.size && [...a].every(key => b.has(key));

export default function Access() {
  const {user: me} = useCurrentUser();
  const [people, setPeople] = useState<AppUser[]>([]);
  const [targetId, setTargetId] = useState('');
  const [draft, setDraft] = useState<Set<PermissionKey>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const reload = useCallback(
    () =>
      backend
        .listPeople()
        .then(setPeople)
        .catch(e => setError(e instanceof Error ? e.message : 'Не удалось загрузить сотрудников')),
    [],
  );
  useEffect(() => {
    reload();
  }, [reload]);

  const target = people.find(person => person.id === targetId) ?? null;
  // Что у сотрудника сейчас: явно выданное, иначе набор его роли.
  const current = useMemo(
    () => new Set<PermissionKey>(target ? effectivePermissions(target) : []),
    [target],
  );

  // Выбор сотрудника сбрасывает черновик на его текущие права.
  const pick = (id: string) => {
    const person = people.find(p => p.id === id) ?? null;
    setTargetId(id);
    setSaved(false);
    setDraft(new Set<PermissionKey>(person ? effectivePermissions(person) : []));
  };

  const isAdmin = target?.role === 'admin';
  const isDirty = !!target && !same(draft, current);

  const toggle = (key: PermissionKey, on: boolean) => {
    setSaved(false);
    setDraft(prev => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const setGroup = (keys: PermissionKey[], on: boolean) => {
    setSaved(false);
    setDraft(prev => {
      const next = new Set(prev);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };

  const save = async () => {
    if (!target || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      await backend.setPermissions(target.id, [...draft]);
      await reload();
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить права');
    } finally {
      setIsBusy(false);
    }
  };

  const total = PERMISSION_GROUPS.reduce((sum, group) => sum + group.items.length, 0);

  return (
    <PageFrame
      title="Права доступа"
      subtitle="Выберите сотрудника и включите разделы, которые ему нужны. Остальное он не увидит"
      actions={
        target && !isAdmin ? (
          <HStack gap={2}>
            <Button
              label="Сбросить по роли"
              variant="secondary"
              isDisabled={isBusy}
              onClick={() => {
                setSaved(false);
                setDraft(new Set(DEFAULT_PERMISSIONS[target.role]));
              }}
            />
            <Button
              label={isBusy ? 'Сохраняю…' : 'Сохранить'}
              variant="primary"
              isDisabled={!isDirty || isBusy}
              onClick={save}
            />
          </HStack>
        ) : undefined
      }
    >
      {error ? <Banner status="error" title={error} /> : null}

      <Card>
        <VStack gap={3}>
          <Selector
            label="Сотрудник"
            description="Права сохраняются только после нажатия «Сохранить»"
            width={360}
            options={people
              .filter(person => person.id !== me.id)
              .map(person => ({
                value: person.id,
                label: `${person.name} · ${ROLE_LABEL[person.role]}`,
              }))}
            value={targetId}
            onChange={value => pick(String(value))}
          />
          {target ? (
            <HStack gap={2} vAlign="center">
              <Badge
                variant={isAdmin ? 'purple' : target.role === 'director' ? 'blue' : 'neutral'}
                label={ROLE_LABEL[target.role]}
              />
              <Badge
                variant={target.active ? 'success' : 'error'}
                label={target.active ? 'Доступ разрешён' : 'Доступ отключён'}
              />
              <Text type="body" color="secondary">
                Открыто разделов: {draft.size} из {total}
              </Text>
            </HStack>
          ) : null}
        </VStack>
      </Card>

      {saved ? <Banner status="success" title="Права сохранены" /> : null}
      {isAdmin ? (
        <Banner
          status="info"
          title="У администратора всегда полный доступ"
          description="Иначе может не остаться никого, кто сможет вернуть права."
        />
      ) : null}

      {target && !isAdmin
        ? PERMISSION_GROUPS.map(group => {
            const keys = group.items.map(groupItem => groupItem.key);
            const on = keys.filter(key => draft.has(key)).length;
            return (
              <Card key={group.title}>
                <VStack gap={3}>
                  <HStack hAlign="between" vAlign="center">
                    <HStack gap={2} vAlign="center">
                      <Heading level={3}>{group.title}</Heading>
                      <Badge
                        variant={on === keys.length ? 'success' : on === 0 ? 'neutral' : 'info'}
                        label={`${on} из ${keys.length}`}
                      />
                    </HStack>
                    <HStack gap={2}>
                      <Button
                        label="Включить все"
                        variant="ghost"
                        size="sm"
                        isDisabled={on === keys.length}
                        onClick={() => setGroup(keys, true)}
                      />
                      <Button
                        label="Отключить все"
                        variant="ghost"
                        size="sm"
                        isDisabled={on === 0}
                        onClick={() => setGroup(keys, false)}
                      />
                    </HStack>
                  </HStack>
                  <div className="perm-grid">
                    {group.items.map(permission => (
                      <div
                        key={permission.key}
                        className={`perm-card${draft.has(permission.key) ? ' perm-card--on' : ''}`}
                      >
                        <CheckboxInput
                          label={permission.label}
                          description={permission.hint}
                          value={draft.has(permission.key)}
                          onChange={checked => toggle(permission.key, checked)}
                        />
                      </div>
                    ))}
                  </div>
                </VStack>
              </Card>
            );
          })
        : null}

      {!target ? (
        <Card>
          <Text type="body" color="secondary">
            Выберите сотрудника, чтобы настроить его доступы.
          </Text>
        </Card>
      ) : null}
    </PageFrame>
  );
}
