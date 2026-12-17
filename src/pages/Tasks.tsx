import {useMemo, useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Avatar} from '@astryxdesign/core/Avatar';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {DateInput} from '@astryxdesign/core/DateInput';
import type {DateInputProps} from '@astryxdesign/core/DateInput';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Icon} from '@astryxdesign/core/Icon';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Selector} from '@astryxdesign/core/Selector';
import {Switch} from '@astryxdesign/core/Switch';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {
  ArrowUturnLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  PlusIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {CheckCircleIcon as CheckCircleSolidIcon} from '@heroicons/react/24/solid';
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
type Filter = 'open' | 'done' | 'all';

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

/** Срок карточки: просрочен — красным бейджем, сегодня — акцентом, иначе серым. */
function DueLabel({task}: {task: TaskItem}) {
  if (!task.dueDate) return null;
  const today = todayISO();
  if (!task.done && task.dueDate < today) {
    return <Badge variant="error" label={`Просрочено · ${task.dueDate}`} />;
  }
  return (
    <Text type="supporting" color={!task.done && task.dueDate === today ? 'accent' : 'secondary'}>
      {task.dueDate === today ? 'Сегодня' : task.dueDate}
    </Text>
  );
}

export default function Tasks() {
  const {tasks, events, people, saveTask, removeTask} = useStore();
  const {user} = useCurrentUser();
  const [draft, setDraft] = useState<TaskItem | null>(null);
  const [toRemove, setToRemove] = useState<TaskItem | null>(null);
  const [filter, setFilter] = useState<Filter>('open');

  const personName = (id: string) => people.find(p => p.id === id)?.name ?? '';
  const eventTitle = (id: string | null) =>
    id ? (events.find(e => e.id === id)?.title ?? '') : '';

  const visible = useMemo(() => {
    const matched = tasks.filter(task =>
      filter === 'all' ? true : filter === 'done' ? task.done : !task.done,
    );
    // Невыполненные со сроком — вперёд и по сроку; выполненные — в конце.
    return [...matched].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return 0;
    });
  }, [tasks, filter]);

  const openCount = tasks.filter(task => !task.done).length;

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
      <SegmentedControl label="Фильтр задач" value={filter} onChange={v => setFilter(v as Filter)}>
        <SegmentedControlItem value="open" label={`Невыполненные (${openCount})`} />
        <SegmentedControlItem value="done" label="Выполненные" />
        <SegmentedControlItem value="all" label="Все" />
      </SegmentedControl>

      {visible.length > 0 ? (
        <div
          style={{
            display: 'grid',
            gap: 16,
            gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          }}
        >
          {visible.map(task => (
            <Card key={task.id} padding={4}>
              <VStack gap={3} height="fill">
                <HStack gap={2} vAlign="start" hAlign="between">
                  <span className={task.done ? 'task-icon task-icon--done' : 'task-icon'}>
                    <Icon icon={CheckCircleSolidIcon} size="md" />
                  </span>
                  <DueLabel task={task} />
                </HStack>

                <Text type="body" weight="semibold" color={task.done ? 'secondary' : 'primary'}>
                  {task.title}
                </Text>

                <HStack gap={2} vAlign="center" wrap="wrap">
                  <Avatar name={personName(task.assignee) || 'НН'} size="xsm" />
                  <Text type="supporting" color="secondary">
                    {personName(task.assignee) || NO_ASSIGNEE}
                  </Text>
                  {task.eventId ? (
                    <Badge variant="neutral" label={eventTitle(task.eventId) || 'Мероприятие'} />
                  ) : null}
                </HStack>

                <div style={{marginTop: 'auto'}}>
                  <HStack gap={2} wrap="wrap">
                    <Button
                      label={task.done ? 'Вернуть' : 'Выполнить'}
                      variant="secondary"
                      size="sm"
                      icon={<Icon icon={task.done ? ArrowUturnLeftIcon : CheckIcon} size="sm" />}
                      onClick={() => saveTask({...task, done: !task.done})}
                    />
                    <Button
                      label="Изменить"
                      variant="secondary"
                      size="sm"
                      icon={<Icon icon={ChevronRightIcon} size="sm" />}
                      onClick={() => setDraft(task)}
                    />
                    <Button
                      label="Удалить"
                      variant="secondary"
                      size="sm"
                      icon={<Icon icon={XMarkIcon} size="sm" />}
                      onClick={() => setToRemove(task)}
                    />
                  </HStack>
                </div>
              </VStack>
            </Card>
          ))}
        </div>
      ) : (
        <Card padding={0}>
          <EmptyState
            title={filter === 'open' ? 'Невыполненных задач нет' : 'Задач нет'}
            description="Добавьте задачу — её увидят все сотрудники."
          />
        </Card>
      )}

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
