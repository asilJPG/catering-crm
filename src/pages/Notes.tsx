import {useMemo, useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Selector} from '@astryxdesign/core/Selector';
import {Switch} from '@astryxdesign/core/Switch';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {
  ChevronRightIcon,
  DocumentTextIcon,
  PlusIcon,
  StarIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {StarIcon as StarSolidIcon} from '@heroicons/react/24/solid';
import {FormDialog} from '../components/FormDialog';
import {PageFrame} from '../components/PageFrame';
import {newId, todayISO} from '../lib/format';
import {useCurrentUser} from '../lib/auth';
import {useStore} from '../lib/store';
import type {NoteItem} from '../lib/types';

const NONE = '—';

const emptyNote = (): NoteItem => ({
  id: '',
  title: '',
  body: '',
  pinned: false,
  eventId: null,
  createdBy: '',
  createdAt: todayISO(),
  updatedAt: todayISO(),
});

export default function Notes() {
  const {notes, events, saveNote, removeNote} = useStore();
  const {user} = useCurrentUser();
  const [draft, setDraft] = useState<NoteItem | null>(null);
  const [toRemove, setToRemove] = useState<NoteItem | null>(null);

  const eventTitle = (id: string | null) =>
    id ? (events.find(e => e.id === id)?.title ?? '') : '';

  // Закреплённые — вперёд, затем по дате изменения.
  const ordered = useMemo(
    () =>
      [...notes].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      }),
    [notes],
  );

  const submit = () => {
    if (!draft || !draft.title.trim()) return;
    saveNote({
      ...draft,
      title: draft.title.trim(),
      id: draft.id || newId('note'),
      createdBy: draft.createdBy || user.id,
      updatedAt: todayISO(),
    });
    setDraft(null);
  };

  return (
    <PageFrame
      title="Заметки"
      subtitle="Общие заметки команды: договорённости, идеи, напоминания"
      actions={
        <Button
          label="Новая заметка"
          variant="primary"
          icon={<Icon icon={PlusIcon} size="sm" />}
          onClick={() => setDraft(emptyNote())}
        />
      }
    >
      {ordered.length > 0 ? (
        <div
          style={{
            display: 'grid',
            gap: 16,
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
          }}
        >
          {ordered.map(note => (
            <Card key={note.id} padding={4}>
              <VStack gap={3} height="fill">
                <HStack gap={2} vAlign="start" hAlign="between">
                  <span className="task-icon">
                    <Icon icon={DocumentTextIcon} size="md" />
                  </span>
                  <IconButton
                    label={note.pinned ? 'Открепить' : 'Закрепить'}
                    variant="ghost"
                    size="sm"
                    icon={<Icon icon={note.pinned ? StarSolidIcon : StarIcon} size="sm" />}
                    onClick={() => saveNote({...note, pinned: !note.pinned})}
                  />
                </HStack>

                <Text type="body" weight="semibold">
                  {note.title}
                </Text>

                {note.body ? (
                  <Text type="supporting" color="secondary">
                    <span style={{whiteSpace: 'pre-wrap'}}>{note.body}</span>
                  </Text>
                ) : null}

                {note.eventId ? (
                  <Badge variant="neutral" label={eventTitle(note.eventId) || 'Мероприятие'} />
                ) : null}

                <div style={{marginTop: 'auto'}}>
                  <HStack gap={2} wrap="wrap">
                    <Button
                      label="Изменить"
                      variant="secondary"
                      size="sm"
                      icon={<Icon icon={ChevronRightIcon} size="sm" />}
                      onClick={() => setDraft(note)}
                    />
                    <Button
                      label="Удалить"
                      variant="secondary"
                      size="sm"
                      icon={<Icon icon={XMarkIcon} size="sm" />}
                      onClick={() => setToRemove(note)}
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
            title="Заметок пока нет"
            description="Добавьте заметку — её увидят все сотрудники."
          />
        </Card>
      )}

      <FormDialog
        isOpen={draft !== null}
        title={draft?.id ? 'Заметка' : 'Новая заметка'}
        isSubmitDisabled={!draft || !draft.title.trim()}
        onClose={() => setDraft(null)}
        onSubmit={submit}
      >
        {draft ? (
          <>
            <TextInput
              label="Заголовок"
              isRequired
              value={draft.title}
              onChange={title => setDraft({...draft, title})}
            />
            <TextArea
              label="Текст"
              rows={6}
              isOptional
              value={draft.body}
              onChange={body => setDraft({...draft, body})}
            />
            <Selector
              label="Мероприятие"
              options={[
                {value: '', label: NONE},
                ...events.map(event => ({value: event.id, label: event.title})),
              ]}
              value={draft.eventId ?? ''}
              onChange={value => setDraft({...draft, eventId: value || null})}
            />
            <Switch
              label="Закрепить вверху"
              value={draft.pinned}
              onChange={pinned => setDraft({...draft, pinned})}
            />
          </>
        ) : null}
      </FormDialog>

      <AlertDialog
        isOpen={toRemove !== null}
        onOpenChange={open => {
          if (!open) setToRemove(null);
        }}
        title="Удалить заметку?"
        description={toRemove ? `«${toRemove.title}» будет удалена без возможности вернуть.` : ''}
        cancelLabel="Отмена"
        actionLabel="Удалить"
        actionVariant="destructive"
        onAction={() => {
          if (toRemove) removeNote(toRemove.id);
          setToRemove(null);
        }}
      />
    </PageFrame>
  );
}
