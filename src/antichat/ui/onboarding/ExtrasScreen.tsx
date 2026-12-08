import React, {useRef} from 'react';
import {ScrollView, View} from 'react-native';
import {StyleSheet} from 'react-native-unistyles';

import type {DictationPlan} from '../../adapters/dictationSetup';
import type {ModelView} from '../../contracts';
import {useT} from '../../locales';
import {formatBytes, isInstalled} from '../models';
import {Button, Icon, Text, Toggle, type SheetHandle} from '../primitives';
import type {IconName} from '../primitives';
import {ConfirmSheet} from '../settings/components';

export interface ExtrasScreenProps {
  /** The chat model (always downloaded first). */
  model: ModelView;
  name: string;
  /** What dictation would fetch; `none`/undefined hides the option. */
  dictation?: DictationPlan;
  /** The same-size unrestricted model, when this phone can run it. */
  unrestricted?: ModelView;
  dictationOn: boolean;
  unrestrictedOn: boolean;
  /** The 18+ confirmation was given before. */
  consented: boolean;
  onDictation: (on: boolean) => void;
  onUnrestricted: (on: boolean) => void;
  /** The 18+ confirmation was given just now (switches Unrestricted on). */
  onConsent: () => void;
  onDownload: () => void;
}

/**
 * First run, after the recommended model: the one place to add dictation's
 * speech model and the unrestricted model. Each is a switch with its size;
 * the button says what the whole download is.
 */
export function ExtrasScreen({
  model,
  name,
  dictation,
  unrestricted,
  dictationOn,
  unrestrictedOn,
  consented,
  onDictation,
  onUnrestricted,
  onConsent,
  onDownload,
}: ExtrasScreenProps) {
  const t = useT();
  const consentSheet = useRef<SheetHandle>(null);
  const chatBytes = isInstalled(model) ? 0 : model.downloadBytes;
  const dictationBytes =
    dictationOn && dictation?.kind === 'whisper' ? dictation.bytes : 0;
  const unrestrictedBytes =
    unrestrictedOn && unrestricted && !isInstalled(unrestricted)
      ? unrestricted.downloadBytes
      : 0;
  const total = chatBytes + dictationBytes + unrestrictedBytes;
  const showDictation = dictation && dictation.kind !== 'none';

  return (
    <View testID="extras" style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}>
        <Text
          variant="largeTitle"
          align="center"
          accessibilityRole="header"
          style={styles.title}>
          {t('extras.title')}
        </Text>
        <Text color="textSecondary" align="center" style={styles.subtitle}>
          {t('extras.subtitle')}
        </Text>
        <View style={styles.card}>
          <Item
            testID="extras-assistant"
            icon="sparkles"
            title={t('extras.assistant')}
            line={t('extras.assistantLine', {
              name,
              size: formatBytes(model.downloadBytes),
            })}
            trailing={
              <Text variant="footnote" color="textSecondary">
                {t('extras.included')}
              </Text>
            }
          />
          {showDictation ? (
            <Item
              testID="extras-dictation"
              icon="mic"
              title={t('extras.dictation')}
              line={
                dictation.kind === 'whisper'
                  ? t('extras.dictationLine', {
                      size: formatBytes(dictation.bytes),
                    })
                  : t('extras.dictationApple')
              }
              trailing={
                <Toggle
                  testID="extras-dictation-toggle"
                  value={dictationOn}
                  onValueChange={onDictation}
                  accessibilityLabel={t('extras.dictation')}
                />
              }
            />
          ) : null}
          {unrestricted ? (
            <Item
              testID="extras-unrestricted"
              icon="unlock"
              title={t('extras.unrestricted')}
              line={t('extras.unrestrictedLine', {
                size: formatBytes(unrestricted.downloadBytes),
              })}
              trailing={
                <Toggle
                  testID="extras-unrestricted-toggle"
                  value={unrestrictedOn}
                  onValueChange={on => {
                    if (on && !consented) {
                      consentSheet.current?.present().catch(() => {});
                      return;
                    }
                    onUnrestricted(on);
                  }}
                  accessibilityLabel={t('extras.unrestricted')}
                />
              }
            />
          ) : null}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button
          testID="extras-download"
          label={
            total > 0
              ? t('extras.download', {size: formatBytes(total)})
              : t('pick.start')
          }
          icon={total > 0 ? 'download' : undefined}
          accessibilityHint={t('extras.downloadHint')}
          size="lg"
          fullWidth
          onPress={onDownload}
        />
      </View>
      <ConfirmSheet
        ref={consentSheet}
        testID="extras-consent"
        title={t('models.unrestricted.consentTitle')}
        message={t('models.unrestricted.consentMessage')}
        confirmLabel={t('pick.adultConfirm')}
        cancelLabel={t('models.unrestricted.consentCancel')}
        onConfirm={onConsent}
      />
    </View>
  );
}

function Item({
  icon,
  title,
  line,
  trailing,
  testID,
}: {
  icon: IconName;
  title: string;
  line: string;
  trailing: React.ReactNode;
  testID?: string;
}) {
  return (
    <View testID={testID} style={styles.item}>
      <View style={styles.badge}>
        <Icon name={icon} size={18} color="onAccentSoft" />
      </View>
      <View style={styles.texts}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="footnote" color="textSecondary">
          {line}
        </Text>
      </View>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingTop: rt.insets.top,
    paddingBottom:
      Math.max(rt.insets.bottom, theme.spacing.lg) + theme.spacing.sm,
    paddingHorizontal: theme.spacing.xxl,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.xl,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.6,
  },
  subtitle: {
    alignSelf: 'center',
    maxWidth: 310,
  },
  card: {
    marginTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.radii.xl,
    borderCurve: 'continuous',
    backgroundColor: theme.colors.surface,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.md,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.accentSoft,
  },
  texts: {
    flex: 1,
    gap: theme.spacing.xxs,
  },
  footer: {
    gap: theme.spacing.md,
  },
}));
