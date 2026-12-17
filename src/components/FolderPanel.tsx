import {useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {TreeList} from '@astryxdesign/core/TreeList';
import {FolderIcon, FolderOpenIcon, PlusIcon} from '@heroicons/react/24/outline';
import {useStore} from '../lib/store';
import type {ItemKind} from '../lib/types';

export const ALL_FOLDERS = '__all__';

/**
 * Папки каталога слева, как в iiko: «Все» и список папок с числом позиций. Новую папку можно
 * создать прямо здесь (переименование и удаление — на странице «Папки каталога»).
 */
export function FolderPanel({
  kind,
  folders,
  total,
  active,
  onSelect,
  canEdit,
}: {
  kind: ItemKind;
  folders: {name: string; count: number}[];
  total: number;
  active: string;
  onSelect: (name: string) => void;
  canEdit: boolean;
}) {
  const {addCatalogTerm} = useStore();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const count = (value: number) => (
    <Text type="supporting" color="secondary">
      {value}
    </Text>
  );

  const submit = async () => {
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (!trimmed) return;
    setError(null);
    try {
      if (!folders.some(folder => folder.name === trimmed)) {
        await addCatalogTerm('category', kind, trimmed);
      }
      onSelect(trimmed);
      setCreating(false);
      setName('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось создать папку');
    }
  };

  return (
    <Card padding={2}>
      <VStack gap={2}>
        <TreeList
          aria-label="Папки"
          density="spacious"
          items={[
            {
              id: ALL_FOLDERS,
              label: 'Все',
              startContent: <Icon icon={FolderOpenIcon} size="sm" />,
              endContent: count(total),
              isSelected: active === ALL_FOLDERS,
              onClick: () => onSelect(ALL_FOLDERS),
            },
            ...folders.map(folder => ({
              id: folder.name,
              label: folder.name,
              startContent: <Icon icon={FolderIcon} size="sm" />,
              endContent: count(folder.count),
              isSelected: active === folder.name,
              onClick: () => onSelect(folder.name),
            })),
          ]}
        />
        {canEdit ? (
          creating ? (
            <VStack gap={2}>
              <TextInput
                label="Название папки"
                isLabelHidden
                hasAutoFocus
                placeholder="Название папки"
                value={name}
                onChange={setName}
              />
              {error ? <Banner status="error" title={error} /> : null}
              <HStack gap={2}>
                <Button label="Создать" size="sm" isDisabled={!name.trim()} onClick={submit} />
                <Button
                  label="Отмена"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setCreating(false);
                    setName('');
                    setError(null);
                  }}
                />
              </HStack>
            </VStack>
          ) : (
            <Button
              label="Новая папка"
              variant="ghost"
              size="sm"
              icon={<Icon icon={PlusIcon} size="sm" />}
              onClick={() => setCreating(true)}
            />
          )
        ) : null}
      </VStack>
    </Card>
  );
}
