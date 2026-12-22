/**
 * A file the assistant made or changed, under its answer: tap to open it,
 * share it with one tap, and the rest (save, earlier versions, undo) in the
 * menu.
 */
import React, {useState, useSyncExternalStore} from 'react';
import {Platform, Pressable, View} from 'react-native';
import {StyleSheet} from 'react-native-unistyles';

import {
  NoViewerError,
  fileText,
  earlierVersions,
  madeFile,
  openFile,
  saveFile,
  shareFile,
  undoChange,
  type LocalFile,
} from '../../adapters/madeFiles';
import {
  isNewestVersion,
  subscribeTurnExtras,
  type MadeFileView,
} from '../../adapters/turnExtras';
import {viewKindOf} from '../../engine/documents/view';
import {translate, useT} from '../../locales';
import {
  ContextMenu,
  Icon,
  PressableScale,
  haptics,
  toast,
  type MenuItem,
} from '../primitives';
import {chatUi} from '../chat/chatUi';
import {FileTile} from './FileTile';
import {familyOf} from './words';

const fail = (key: 'openFailed' | 'saveFailed' | 'gone') =>
  toast.show({message: translate(`files.${key}`), kind: 'error'});

/**
 * Opens a file. Pages and plain or Markdown texts are shown in the app,
 * and so are spreadsheets on the iPhone, whose own viewer shrinks them to a stamp, and Word files, whose
 * viewer there can lose its close button; the rest goes to the
 * system's viewer. Says why when that is not possible.
 */
export async function open(file: LocalFile): Promise<void> {
  const kind = viewKindOf(file.name);
  if (
    kind === 'page' ||
    kind === 'plain' ||
    /\.(?:md|markdown)$/i.test(file.name) ||
    (kind === 'sheet' && Platform.OS === 'ios') ||
    // The iPhone's own Word viewer can hide its close button on a tap.
    (/\.docx$/i.test(file.name) && Platform.OS === 'ios')
  ) {
    const text = await fileText(file).catch(() => '');
    if (text.trim()) {
      chatUi.showPreview({
        name: file.name,
        text,
        share: () => share(file),
        ...(/\.(?:xlsx|docx)$/i.test(file.name)
          ? {
              layout: () =>
                openFile(file).catch(error => {
                  console.warn('[antichat] file not opened', error);
                  fail('openFailed');
                }),
            }
          : {}),
      });
      return;
    }
  }
  try {
    await openFile(file);
  } catch (error) {
    if (error instanceof NoViewerError) {
      const text = await fileText(file).catch(() => '');
      if (text.trim()) {
        chatUi.showPreview({name: file.name, text, share: () => share(file)});
        return;
      }
      toast.show({
        message: translate('files.noViewer'),
        action: {
          label: translate('files.share'),
          onPress: () => share(file),
        },
      });
      return;
    }
    console.warn('[antichat] file not opened', error);
    fail('openFailed');
  }
}

const share = (file: LocalFile) =>
  shareFile(file).catch(error => {
    console.warn('[antichat] file not shared', error);
    fail('openFailed');
  });

export function FileCard({
  messageId,
  file,
}: {
  messageId: string;
  file: MadeFileView;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const newest = useSyncExternalStore(subscribeTurnExtras, () =>
    isNewestVersion(file),
  );
  const run = async (
    act: (stored: LocalFile) => Promise<unknown>,
    wrong: 'openFailed' | 'saveFailed',
  ) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      const stored = await madeFile(file.id);
      if (!stored) {
        fail('gone');
        return;
      }
      await act(stored);
    } catch (error) {
      console.warn('[antichat] file action failed', error);
      fail(wrong);
    } finally {
      setBusy(false);
    }
  };

  const older = Array.from({length: file.version - 1}, (_, index) => index + 1);
  const items: MenuItem[] = [
    {id: 'open', title: t('files.open'), icon: 'document'},
    {id: 'save', title: t('files.save'), icon: 'download'},
    {id: 'share', title: t('files.share'), icon: 'share'},
    ...(older.length
      ? ([
          ...(newest && file.undoTo > 0
            ? [{id: 'undo', title: t('files.undo'), icon: 'undo'}]
            : []),
          {
            id: 'older',
            title: t('files.openVersion'),
            icon: 'recent',
            children: older
              .reverse()
              .slice(0, 10)
              .map(count => ({
                id: `version-${count}`,
                title: t('files.version', {count}),
              })),
          },
        ] as MenuItem[])
      : []),
  ];

  const onSelect = (id: string) => {
    if (id === 'open') {
      run(open, 'openFailed');
    } else if (id === 'share') {
      run(share, 'openFailed');
    } else if (id === 'save') {
      run(async stored => {
        if (await saveFile(stored)) {
          toast.show({message: t('files.saved'), kind: 'success'});
        }
      }, 'saveFailed');
    } else if (id === 'undo') {
      run(async () => {
        await undoChange(messageId, file.id, file.undoTo);
        toast.show({message: t('files.undone'), kind: 'success'});
      }, 'saveFailed');
    } else if (id.startsWith('version-')) {
      const wanted = Number(id.slice('version-'.length));
      run(async () => {
        const version = (await earlierVersions(file.id)).find(
          other => other.version === wanted,
        );
        return version ? open(version) : fail('gone');
      }, 'openFailed');
    }
  };

  const kind = t(`files.kind.${familyOf(file.name)}`);
  // After an undo the answer above still tells of the change: say it is gone.
  const undone = file.undoTo < file.version - 1;
  const detail =
    file.version > 1
      ? // The number first: large text cuts the end off.
        `${
          undone
            ? t('files.backTo', {count: file.undoTo + 1})
            : t('files.version', {count: file.version})
        } · ${kind}`
      : kind;

  return (
    <View testID="made-file" style={styles.card}>
      <PressableScale
        testID="made-file-open"
        accessibilityRole="button"
        accessibilityLabel={`${file.name}, ${detail}`}
        accessibilityHint={t('files.opens')}
        onPress={() => onSelect('open')}
        style={styles.open}>
        <FileTile name={file.name} detail={detail} busy={busy} />
      </PressableScale>
      <Pressable
        testID="made-file-share"
        accessibilityRole="button"
        accessibilityLabel={`${t('files.share')}: ${file.name}`}
        hitSlop={4}
        onPress={() => {
          haptics.tap();
          onSelect('share');
        }}
        style={({pressed}) => [styles.button, pressed && styles.pressed]}>
        <Icon name="share" size={20} color="textSecondary" />
      </Pressable>
      <ContextMenu items={items} onSelect={onSelect}>
        <View
          testID="made-file-more"
          accessible
          accessibilityRole="button"
          accessibilityLabel={t('files.more', {name: file.name})}
          style={styles.button}>
          <Icon name="more" size={20} color="textSecondary" />
        </View>
      </ContextMenu>
    </View>
  );
}

const styles = StyleSheet.create(theme => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    maxWidth: 460,
    padding: theme.spacing.sm,
    borderRadius: theme.radii.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  open: {
    flex: 1,
  },
  button: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.5,
  },
}));
