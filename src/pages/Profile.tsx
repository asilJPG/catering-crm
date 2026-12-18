import {useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Heading} from '@astryxdesign/core/Heading';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {CheckCircleIcon, MinusCircleIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {useAuth, useCurrentUser} from '../lib/auth';
import {backend, validatePassword} from '../lib/backend';
import {PERMISSION_GROUPS, ROLE_LABEL} from '../lib/permissions';

function generatePassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  return [...bytes].map(n => alphabet[n % alphabet.length]).join('');
}

const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]!.toUpperCase())
    .join('');

const fail = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export default function Profile() {
  const {user, can} = useCurrentUser();
  const {setUser, signOut} = useAuth();

  // Данные
  const [name, setName] = useState(user.name);
  const [nameMessage, setNameMessage] = useState<{ok: boolean; text: string} | null>(null);
  const [isSavingName, setIsSavingName] = useState(false);

  // Пароль
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ok: boolean; text: string} | null>(null);
  const [isSavingPw, setIsSavingPw] = useState(false);

  // Устройства
  const [deviceMessage, setDeviceMessage] = useState<string | null>(null);
  const [isClosing, setIsClosing] = useState(false);

  const nameChanged = name.trim() !== user.name && name.trim().length > 0;

  const saveName = async () => {
    setIsSavingName(true);
    setNameMessage(null);
    try {
      setUser(await backend.updateProfile(name));
      setNameMessage({ok: true, text: 'Имя сохранено'});
    } catch (e) {
      setNameMessage({ok: false, text: fail(e, 'Не удалось сохранить имя')});
    } finally {
      setIsSavingName(false);
    }
  };

  const savePassword = async () => {
    const problem =
      validatePassword(next) ?? (next !== repeat ? 'Новые пароли не совпадают' : null);
    if (problem) {
      setPwMessage({ok: false, text: problem});
      return;
    }
    setIsSavingPw(true);
    setPwMessage(null);
    try {
      await backend.changePassword(current, next);
      setCurrent('');
      setNext('');
      setRepeat('');
      setShowNew(false);
      setPwMessage({ok: true, text: 'Пароль изменён. На других устройствах войдите заново.'});
    } catch (e) {
      setPwMessage({ok: false, text: fail(e, 'Не удалось сменить пароль')});
    } finally {
      setIsSavingPw(false);
    }
  };

  const closeOthers = async () => {
    setIsClosing(true);
    setDeviceMessage(null);
    try {
      const closed = await backend.signOutOthers();
      setDeviceMessage(
        closed > 0
          ? `Закрыто сессий на других устройствах: ${closed}`
          : 'Других открытых сессий нет',
      );
    } catch (e) {
      setDeviceMessage(fail(e, 'Не удалось выйти на других устройствах'));
    } finally {
      setIsClosing(false);
    }
  };

  const total = PERMISSION_GROUPS.reduce((sum, group) => sum + group.items.length, 0);
  const granted = PERMISSION_GROUPS.reduce(
    (sum, group) => sum + group.items.filter(item => can.has(item.key)).length,
    0,
  );

  return (
    <PageFrame
      title="Профиль"
      subtitle="Ваши данные, доступы и безопасность аккаунта"
      actions={<Button label="Выйти" variant="secondary" onClick={() => signOut()} />}
    >
      <Card>
        <VStack gap={4}>
          <HStack gap={4} vAlign="center">
            <span className="ayyom-logo" style={{width: 56, height: 56, fontSize: 20}}>
              {initials(user.name)}
            </span>
            <VStack gap={1}>
              <Heading level={3}>{user.name}</Heading>
              <HStack gap={2} vAlign="center">
                <Badge
                  variant={
                    user.role === 'admin' ? 'purple' : user.role === 'director' ? 'blue' : 'neutral'
                  }
                  label={ROLE_LABEL[user.role]}
                />
                <Text type="supporting" color="secondary">
                  Открыто разделов: {granted} из {total}
                </Text>
              </HStack>
            </VStack>
          </HStack>
          {nameMessage ? (
            <Banner status={nameMessage.ok ? 'success' : 'error'} title={nameMessage.text} />
          ) : null}
          <HStack gap={2} vAlign="end">
            <TextInput
              label="Имя"
              description="Так вас видят коллеги в мероприятиях и задачах"
              width={360}
              value={name}
              onChange={value => {
                setName(value);
                setNameMessage(null);
              }}
            />
            <Button
              label={isSavingName ? 'Сохраняю…' : 'Сохранить имя'}
              variant="primary"
              isDisabled={!nameChanged || isSavingName}
              onClick={saveName}
            />
          </HStack>
          <Text type="supporting" color="secondary">
            Роль и доступы меняет администратор в разделе «Сотрудники».
          </Text>
        </VStack>
      </Card>

      <Card>
        <VStack gap={4}>
          <Heading level={3}>Смена пароля</Heading>
          <Text type="body" color="secondary">
            Пароль — единственный ключ для входа: не короче 6 символов и не совпадает с паролем
            другого сотрудника.
          </Text>
          {pwMessage ? (
            <Banner status={pwMessage.ok ? 'success' : 'error'} title={pwMessage.text} />
          ) : null}
          <VStack gap={3}>
            <TextInput
              label="Текущий пароль"
              type="password"
              width={360}
              autoComplete="current-password"
              value={current}
              onChange={setCurrent}
            />
            <HStack gap={2} vAlign="end">
              <TextInput
                label="Новый пароль"
                type={showNew ? 'text' : 'password'}
                width={360}
                autoComplete="new-password"
                value={next}
                onChange={setNext}
              />
              <Button
                label="Сгенерировать"
                variant="secondary"
                onClick={() => {
                  const password = generatePassword();
                  setNext(password);
                  setRepeat(password);
                  setShowNew(true);
                }}
              />
            </HStack>
            <TextInput
              label="Повторите новый пароль"
              type={showNew ? 'text' : 'password'}
              width={360}
              autoComplete="new-password"
              value={repeat}
              onChange={setRepeat}
            />
          </VStack>
          <HStack>
            <Button
              label={isSavingPw ? 'Меняю…' : 'Сменить пароль'}
              variant="primary"
              isDisabled={isSavingPw || !current || !next || !repeat}
              onClick={savePassword}
            />
          </HStack>
        </VStack>
      </Card>

      <Card>
        <VStack gap={3}>
          <Heading level={3}>Устройства</Heading>
          <Text type="body" color="secondary">
            Если вы входили с чужого компьютера или потеряли телефон, закройте все остальные сессии.
            Текущая останется открытой.
          </Text>
          {deviceMessage ? <Banner status="info" title={deviceMessage} /> : null}
          <HStack>
            <Button
              label={isClosing ? 'Закрываю…' : 'Выйти на других устройствах'}
              variant="secondary"
              isDisabled={isClosing}
              onClick={closeOthers}
            />
          </HStack>
        </VStack>
      </Card>

      <VStack gap={3}>
        <Heading level={3}>Мои возможности</Heading>
        {PERMISSION_GROUPS.map(group => (
          <Card key={group.title}>
            <VStack gap={3}>
              <Heading level={4}>{group.title}</Heading>
              <div className="perm-grid">
                {group.items.map(item => {
                  const on = can.has(item.key);
                  return (
                    <div key={item.key} className={`perm-card${on ? ' perm-card--on' : ''}`}>
                      <HStack gap={2} vAlign="start">
                        <Icon icon={on ? CheckCircleIcon : MinusCircleIcon} size="sm" />
                        <VStack gap={1}>
                          <Text type="body">{item.label}</Text>
                          <Text type="supporting" color="secondary">
                            {item.hint}
                          </Text>
                        </VStack>
                      </HStack>
                    </div>
                  );
                })}
              </div>
            </VStack>
          </Card>
        ))}
      </VStack>
    </PageFrame>
  );
}
