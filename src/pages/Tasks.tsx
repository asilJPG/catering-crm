import {useMemo, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {DateInput} from '@astryxdesign/core/DateInput';
import type {DateInputProps} from '@astryxdesign/core/DateInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Selector} from '@astryxdesign/core/Selector';
import {Switch} from '@astryxdesign/core/Switch';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {PencilSquareIcon, PlusIcon, TrashIcon} from '@heroicons/react/24/outline';
import {FormDialog} from '../components/FormDialog';
import {PageFrame} from '../components/PageFrame';
import {newId, todayISO} from '../lib/format';
import {ROLE_LABEL} from '../lib/permissions';
import {useCurrentUser} from '../lib/auth';
import {useStore} from '../lib/store';
import type {TaskItem} from '../lib/types';

const NO_ASSIGNEE = 'Не назначен';
const NO_EVENT = 'Без мероприятия';

type ISODate = NonNullable<DateInputProps['value']>;

const emptyTask = (): TaskItem => ({
  id: '',
  title: '',
  done: false,
  dueDate: '',
  assignee: '',
  eventId: null,
  createdBy: '',
  createdAt: todayISO(),
});

export default function Tasks() {
  const {tasks, events, people, saveTask, removeTask} = useStore();
  const {user} = useCurrentUser();
  const [draft, setDraft] = useState<TaskItem | null>(null);
  const [toRemove, setToRemove] = useState<TaskItem | null>(null);
  const [filter, setFilter] = useState<'open' | 'done' | 'all'>('open');

  const personName = (id: string) => people.find(p => p.id === id)?.name ?? '';
  const eventTitle = (id: string | null) =>
    id ? (events.find(e => e.id === id)?.title ?? '') : '';

  const rows = useMemo(() => {
    const visible = tasks.filter(task =>
      filter === 'all' ? true : filter === 'done' ? task.done : !task.done,
    );
    // Невыполненные со сроком — вперёд и по сроку; выполненные — в конце.
    return [...visible].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return 0;
    });
  }, [tasks, filter]);

  const columns: TableColumn<TaskItem>[] = [
    {
      key: 'done',
      header: '',
      width: pixel(56),
      renderCell: task => (
        <Switch
          label="Выполнено"
          isLabelHidden
          value={task.done}
          onChange={done => saveTask({...task, done})}
        />
      ),
    },
    {
      key: 'title',
      header: 'Задача',
      width: proportional(3, {minWidth: 220}),
      renderCell: task => (
        <Text type="body" weight="medium" color={task.done ? 'secondary' : 'primary'}>
          {task.title}
        </Text>
      ),
    },
    {
      key: 'dueDate',
      header: 'Срок',
      width: pixel(130),
      renderCell: task => {
        if (!task.dueDate) return '—';
        const today = todayISO();
        if (!task.done && task.dueDate < today) {
          return <Badge variant="error" label={task.dueDate} />;
        }
        return (
          <Text type="body" color={!task.done && task.dueDate === today ? 'accent' : 'secondary'}>
            {task.dueDate}
          </Text>
        );
      },
    },
    {
      key: 'assignee',
      header: 'Исполнитель',
      width: proportional(2, {minWidth: 150}),
      renderCell: task =>
        task.assignee ? (
          <Badge variant="neutral" label={personName(task.assignee) || 'Сотрудник'} />
        ) : (
          <Text type="body" color="secondary">
            Не назначен
          </Text>
        ),
    },
    {
      key: 'event',
      header: 'Мероприятие',
      width: proportional(2, {minWidth: 160}),
      renderCell: task => eventTitle(task.eventId) || '—',
    },
    {
      key: 'actions',
      header: '',
      width: pixel(96),
      align: 'end',
      renderCell: task => (
        <>
          <IconButton
            label="Изменить задачу"
            variant="ghost"
            size="sm"
            icon={<Icon icon={PencilSquareIcon} size="sm" />}
            onClick={() => setDraft(task)}
          />
          <IconButton
            label="Удалить задачу"
            variant="ghost"
            size="sm"
            icon={<Icon icon={TrashIcon} size="sm" />}
            onClick={() => setToRemove(task)}
          />
        </>
      ),
    },
  ];

  const submit = () => {
    if (!draft || !draft.title.trim()) return;
    saveTask({
      ...draft,
      title: draft.title.trim(),
      id: draft.id || newId('task'),
      createdBy: draft.createdBy || user.id,
    });
    setDraft(null);
  };

  const openCount = tasks.filter(task => !task.done).length;

  return (
    <PageFrame
      title="Задачи"
      subtitle="Что сделать по мероприятиям и по работе"
      actions={
        <Button
          label="Новая задача"
          variant="primary"
          icon={<Icon icon={PlusIcon} size="sm" />}
          onClick={() => setDraft(emptyTask())}
        />
      }
    >
      <Selector
        label="Показывать"
        isLabelHidden
        width={220}
        options={[
          {value: 'open', label: `Невыполненные (${openCount})`},
          {value: 'done', label: 'Выполненные'},
          {value: 'all', label: 'Все'},
        ]}
        value={filter}
        onChange={value => setFilter(value as 'open' | 'done' | 'all')}
      />

      <Card padding={0}>
        {rows.length > 0 ? (
          <Table data={rows} columns={columns} idKey="id" hasHover />
        ) : (
          <EmptyState
            title={filter === 'open' ? 'Невыполненных задач нет' : 'Задач нет'}
            description="Добавьте задачу — её увидят все сотрудники."
          />
        )}
      </Card>

      <FormDialog
        isOpen={draft !== null}
        title={draft?.id ? 'Задача' : 'Новая задача'}
        isSubmitDisabled={!draft || !draft.title.trim()}
        onClose={() => setDraft(null)}
        onSubmit={submit}
      >
        {draft ? (
          <>
            <TextInput
              label="Что сделать"
              isRequired
              value={draft.title}
              onChange={title => setDraft({...draft, title})}
            />
            <DateInput
              label="Срок"
              isOptional
              value={(draft.dueDate || undefined) as ISODate | undefined}
              onChange={value => setDraft({...draft, dueDate: value ?? ''})}
            />
            <Selector
              label="Кому поручить"
              description="Сотрудник, который должен выполнить задачу"
              options={[
                {value: '', label: NO_ASSIGNEE},
                ...people.map(person => ({
                  value: person.id,
                  label: `${person.name} · ${ROLE_LABEL[person.role]}`,
                })),
              ]}
              value={draft.assignee}
              onChange={assignee => setDraft({...draft, assignee})}
            />
            <Selector
              label="Мероприятие"
              options={[
                {value: '', label: NO_EVENT},
                ...events.map(event => ({value: event.id, label: event.title})),
              ]}
              value={draft.eventId ?? ''}
              onChange={value => setDraft({...draft, eventId: value || null})}
            />
            <Switch
              label="Выполнена"
              value={draft.done}
              onChange={done => setDraft({...draft, done})}
            />
          </>
        ) : null}
      </FormDialog>

      <AlertDialog
        isOpen={toRemove !== null}
        onOpenChange={open => {
          if (!open) setToRemove(null);
        }}
        title="Удалить задачу?"
        description={toRemove ? `«${toRemove.title}» будет удалена без возможности вернуть.` : ''}
        cancelLabel="Отмена"
        actionLabel="Удалить"
        actionVariant="destructive"
        onAction={() => {
          if (toRemove) removeTask(toRemove.id);
          setToRemove(null);
        }}
      />
    </PageFrame>
  );
}
