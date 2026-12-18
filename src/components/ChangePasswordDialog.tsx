import {useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {TextInput} from '@astryxdesign/core/TextInput';
import {FormDialog} from './FormDialog';
import {backend, validatePassword} from '../lib/backend';

/** Смена собственного пароля. Пароль — единственный ключ для входа, поэтому нужен текущий. */
export function ChangePasswordDialog({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const close = () => {
    setCurrent('');
    setNext('');
    setRepeat('');
    setError(null);
    setDone(false);
    onClose();
  };

  const submit = async () => {
    const problem =
      validatePassword(next) ?? (next !== repeat ? 'Новые пароли не совпадают' : null);
    if (problem) {
      setError(problem);
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      await backend.changePassword(current, next);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сменить пароль');
    } finally {
      setIsBusy(false);
    }
  };

  if (done) {
    return (
      <FormDialog
        isOpen={isOpen}
        title="Пароль изменён"
        subtitle="Со следующего входа используйте новый пароль"
        submitLabel="Готово"
        onClose={close}
        onSubmit={close}
      >
        <Banner
          status="success"
          title="Пароль обновлён. На других устройствах вход нужно повторить."
        />
      </FormDialog>
    );
  }

  return (
    <FormDialog
      isOpen={isOpen}
      title="Смена пароля"
      subtitle="Пароль не короче 6 символов, у каждого сотрудника свой"
      submitLabel="Сменить пароль"
      isSubmitDisabled={isBusy || !current || !next || !repeat}
      onClose={close}
      onSubmit={submit}
    >
      {error ? <Banner status="error" title={error} /> : null}
      <TextInput
        label="Текущий пароль"
        type="password"
        isRequired
        autoComplete="current-password"
        value={current}
        onChange={setCurrent}
      />
      <TextInput
        label="Новый пароль"
        type="password"
        isRequired
        autoComplete="new-password"
        value={next}
        onChange={setNext}
      />
      <TextInput
        label="Повторите новый пароль"
        type="password"
        isRequired
        autoComplete="new-password"
        value={repeat}
        onChange={setRepeat}
      />
    </FormDialog>
  );
}
