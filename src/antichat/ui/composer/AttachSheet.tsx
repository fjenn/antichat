import React, {forwardRef, memo, useImperativeHandle, useRef} from 'react';
import {View} from 'react-native';
import {observer} from 'mobx-react';
import {StyleSheet} from 'react-native-unistyles';

import {getPorts, usePort} from '../../adapters';
import type {PickSource} from '../../contracts';
import {useT} from '../../locales';
import {
  Icon,
  ListRow,
  PressableScale,
  Sheet,
  Text,
  toast,
  type IconName,
  type SheetHandle,
} from '../primitives';
import {openConnectorsScreen} from '../../app/navigate';
import {V1} from '../../app/scope';
import type {ToolView} from '../../contracts';
import {s as connectorStrings} from '../connectors/strings';
import {reasonFor} from '../files/words';
import {TOOL_ICONS, toolName} from './toolKinds';
import {
  locationSwitch,
  requestLocationPermission,
} from '../../engine/tools/locationSwitch';

/** Tool kinds the first version leaves out of the sheet. */
const OUT_OF_SCOPE: Partial<Record<ToolView['kind'], boolean>> = {
  image: !V1.images,
  research: !V1.research,
  study: !V1.study,
  think: !V1.thinkTool,
};

const SOURCES: Array<{
  source: PickSource;
  icon: IconName;
  label: 'composer.camera' | 'composer.photos' | 'composer.files';
}> = [
  {source: 'camera', icon: 'camera', label: 'composer.camera'},
  {source: 'photos', icon: 'image', label: 'composer.photos'},
  {source: 'files', icon: 'attach', label: 'composer.files'},
];

export interface AttachSheetProps {
  conversationId: string | null;
  /** Offline chat: tools and apps that need the network are greyed. */
  offline?: boolean;
}

/**
 * What the + button opens: where an attachment can come from (when in
 * scope), the tools that can be switched on for the next message, and the
 * way to the apps (connectors).
 */
export const AttachSheet = memo(
  forwardRef<SheetHandle, AttachSheetProps>(function Attach(
    {conversationId, offline = false},
    ref,
  ) {
    const t = useT();
    const sheet = useRef<SheetHandle>(null);
    const {files, tools} = getPorts();
    const list = usePort(tools, port =>
      port.tools.filter(tool => tool.selectable && !OUT_OF_SCOPE[tool.kind]),
    );
    const active = usePort(tools, port => port.activeToolIds(conversationId));

    useImperativeHandle(ref, () => ({
      present: async () => sheet.current?.present(),
      dismiss: async () => sheet.current?.dismiss(),
    }));

    const pick = (source: PickSource) => {
      sheet.current?.dismiss().catch(() => {});
      files
        .pick(conversationId, source)
        .then(added => {
          // A file that stands in the composer shows its own reason.
          const shown = files.drafts(conversationId);
          const refused = added
            .filter(draft => !shown.includes(draft))
            .map(draft => reasonFor(draft, files.maxPerMessage))
            .find(Boolean);
          if (refused) {
            toast.show({message: refused.why});
          }
        })
        .catch(error =>
          toast.show({
            message: t(
              error?.message === 'permission'
                ? 'files.noAccess'
                : 'errors.generic',
            ),
            kind: 'error',
          }),
        );
    };

    return (
      <Sheet ref={sheet} testID="attach-sheet">
        {V1.attachments ? (
          <View style={styles.sources}>
            {SOURCES.map(({source, icon, label}) => (
              <PressableScale
                key={source}
                testID={`attach-${source}`}
                accessibilityRole="button"
                accessibilityLabel={t(label)}
                haptic
                onPress={() => pick(source)}
                style={styles.source}>
                <Icon name={icon} size={24} />
                <Text variant="footnote" numberOfLines={1}>
                  {t(label)}
                </Text>
              </PressableScale>
            ))}
          </View>
        ) : null}
        {list.length > 0 ? (
          <View accessibilityLabel={t('composer.tools')} style={styles.tools}>
            {list.map(tool => {
              const blocked = offline && tool.online;
              const on = active.includes(tool.id) && !blocked;
              return (
                <ListRow
                  key={tool.id}
                  testID={`tool-${tool.id}`}
                  icon={TOOL_ICONS[tool.kind]}
                  title={tool.displayName ?? t(toolName(tool.kind))}
                  subtitle={
                    blocked
                      ? t('composer.toolOfflineChat')
                      : tool.unavailableReason === 'offline'
                        ? t('composer.toolOffline')
                        : undefined
                  }
                  titleLines={1}
                  disabled={blocked || !tool.available}
                  selected={on}
                  trailing={
                    on ? <Icon name="check" size={20} color="accent" /> : null
                  }
                  onPress={() => {
                    tools.setActive(conversationId, tool.id, !on);
                    sheet.current?.dismiss().catch(() => {});
                  }}
                />
              );
            })}
          </View>
        ) : null}
        <View style={styles.tools}>
          <LocationRow conversationId={conversationId} />
          <ListRow
            testID="attach-apps"
            icon="apps"
            title={connectorStrings.apps}
            subtitle={
              offline
                ? t('composer.toolOfflineChat')
                : connectorStrings.settingsSubtitle
            }
            titleLines={1}
            disabled={offline}
            chevron={!offline}
            onPress={() => {
              sheet.current?.dismiss().catch(() => {});
              openConnectorsScreen();
            }}
          />
        </View>
      </Sheet>
    );
  }),
);

/**
 * The chat's Location switch: on by default while Settings allows location
 * (hidden when Settings says no); greyed with a hint when the phone says no. The first tap of a
 * never-asked phone shows the system prompt.
 */
const LocationRow = observer(function Location({
  conversationId,
}: {
  conversationId: string | null;
}) {
  const t = useT();
  const {allowed, permission} = locationSwitch;
  if (!allowed) {
    // Settings (Advanced or Privacy) turned location off app-wide.
    return null;
  }
  const blocked = permission === 'denied';
  const on = !blocked && locationSwitch.isOnForChat(conversationId);
  const subtitle =
    permission === 'denied'
      ? t('composer.locationDenied')
      : permission === 'unknown'
        ? t('composer.locationAsk')
        : on
          ? t('composer.locationOnHint')
          : t('composer.locationOffHint');
  return (
    <ListRow
      testID={`tool-location-${on ? 'on' : 'off'}`}
      icon="location"
      title={t('composer.location')}
      subtitle={subtitle}
      titleLines={1}
      disabled={blocked}
      selected={on}
      trailing={on ? <Icon name="check" size={20} color="accent" /> : null}
      onPress={() => {
        if (permission === 'unknown') {
          requestLocationPermission()
            .then(answer => {
              if (answer === 'granted') {
                locationSwitch.setForChat(conversationId, true);
              }
            })
            .catch(() => {});
          return;
        }
        locationSwitch.setForChat(conversationId, !on);
      }}
    />
  );
});

const styles = StyleSheet.create(theme => ({
  sources: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  source: {
    flex: 1,
    minHeight: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.radii.lg,
    borderCurve: 'continuous',
    backgroundColor: theme.colors.surface,
  },
  tools: {
    marginHorizontal: -theme.spacing.sm,
  },
}));
