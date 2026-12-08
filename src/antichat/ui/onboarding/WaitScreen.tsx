import React from 'react';
import {ScrollView, View} from 'react-native';
import {observer} from 'mobx-react';
import Animated, {FadeIn, useReducedMotion} from 'react-native-reanimated';
import {StyleSheet} from 'react-native-unistyles';

import {getPorts, usePort} from '../../adapters';
import {
  dictationInstall,
  type DictationPlan,
} from '../../adapters/dictationSetup';
import type {ModelView} from '../../contracts';
import {useT, type Translate} from '../../locales';
import {
  formatBytes,
  formatPercent,
  formatProgressBytes,
  isInstalled,
  modelCoordinator,
  useSetupStatus,
} from '../models';
import {Button, Icon, Text, type IconName} from '../primitives';
import {CardButton} from './CardButton';
import {ProgressBar} from './ProgressBar';
import {RoundAction} from './RoundAction';
import {Actions, HeadAction} from './SetupCard';
import {setupQueue} from './setupQueue';
import {setupWording, timeLeft} from './wording';

export interface WaitScreenProps {
  /** Plain name of the chat model ("Smart"). */
  name?: string;
  /** Dictation's model was chosen. */
  dictation?: DictationPlan;
  /** The unrestricted model chosen, if any. */
  unrestrictedId: string | null;
  onStart: () => void;
}

/**
 * First run's one waiting screen: every chosen download with its size,
 * progress and time left, one after the other. "Start chatting" appears
 * once the chat model is on the phone and verified; the rest keeps going.
 */
export const WaitScreen = observer(function Wait({
  name,
  dictation,
  unrestrictedId,
  onStart,
}: WaitScreenProps) {
  const t = useT();
  const reduceMotion = useReducedMotion();
  const coordinator = modelCoordinator();
  const status = useSetupStatus();
  const target = usePort(getPorts().model, () => coordinator.target());
  const unrestricted = usePort(getPorts().model, port =>
    unrestrictedId
      ? port.models.find(model => model.id === unrestrictedId)
      : undefined,
  );
  const notices = usePort(getPorts().model, port => port.notices);
  const chatReady = !!target && isInstalled(target);
  const words = setupWording(t, status);

  return (
    <View testID="setup-wait" style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}>
        <Text
          variant="largeTitle"
          align="center"
          accessibilityRole="header"
          style={styles.title}>
          {t('wait.title')}
        </Text>
        <Text color="textSecondary" align="center" style={styles.subtitle}>
          {t('wait.subtitle')}
        </Text>
        <View style={styles.list}>
          <Row
            testID="wait-assistant"
            icon="sparkles"
            title={
              name ? `${t('wait.assistant')} · ${name}` : t('wait.assistant')
            }
            size={target ? formatBytes(target.downloadBytes) : ''}
            done={chatReady}
            doneLine={t('wait.ready')}
            line={words.line}
            fraction={words.fraction}
            idle={words.idle}
            action={chatReady ? null : <HeadAction status={status} />}
            below={chatReady ? null : <Actions status={status} />}
          />
          {dictation && dictation.kind !== 'none' ? (
            <DictationRow plan={dictation} />
          ) : null}
          {unrestricted ? (
            <UnrestrictedRow
              model={unrestricted}
              meteredNotice={
                notices.find(
                  notice =>
                    notice.kind === 'confirm_metered' &&
                    notice.modelId === unrestricted.id,
                )?.id
              }
            />
          ) : null}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {chatReady ? (
          <Animated.View entering={reduceMotion ? undefined : FadeIn}>
            <Button
              testID="wait-start"
              label={t('wait.start')}
              accessibilityHint={t('wait.startHint')}
              size="lg"
              fullWidth
              onPress={onStart}
            />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
});

const DictationRow = observer(function Dictation({
  plan,
}: {
  plan: DictationPlan;
}) {
  const t = useT();
  const {status, fraction, etaSeconds} = dictationInstall;
  const bytes = plan.kind === 'whisper' ? plan.bytes : 0;
  const size = bytes ? formatBytes(bytes) : '';
  const wait = setupQueue.dictationWait;
  let line = '';
  let action: React.ReactNode = null;
  let below: React.ReactNode = null;
  let shownFraction: number | null | undefined;
  let idle = false;
  switch (status) {
    case 'downloading':
      shownFraction = fraction;
      line =
        plan.kind === 'whisper'
          ? join(
              formatProgressBytes((fraction ?? 0) * bytes, bytes),
              timeLeft(t, etaSeconds),
            )
          : t('wait.system');
      if (plan.kind === 'whisper') {
        action = (
          <RoundAction
            testID="wait-dictation-pause"
            icon="pause"
            accessibilityLabel={t('setup.pause')}
            onPress={() => dictationInstall.pause()}
          />
        );
      }
      break;
    case 'paused':
      shownFraction = fraction;
      idle = true;
      line = t('wait.paused', {
        progress: formatProgressBytes((fraction ?? 0) * bytes, bytes),
      });
      action = (
        <RoundAction
          testID="wait-dictation-resume"
          icon="play"
          accessibilityLabel={t('setup.resume')}
          onPress={() => dictationInstall.resume()}
        />
      );
      break;
    case 'failed':
      line = t('wait.failed');
      below = (
        <Retry
          testID="wait-dictation-retry"
          onPress={() => dictationInstall.resume()}
        />
      );
      break;
    default:
      line =
        wait === 'offline'
          ? t('wait.offline')
          : wait === 'wifi'
            ? t('wait.wifi')
            : t('wait.queued');
      if (wait === 'wifi') {
        below = (
          <UseData
            testID="wait-dictation-data"
            onPress={() => setupQueue.useMobileDataForDictation()}
          />
        );
      }
  }
  return (
    <Row
      testID="wait-dictation"
      icon="mic"
      title={t('wait.dictation')}
      size={size}
      done={status === 'done'}
      doneLine={t('wait.readyDictation')}
      line={line}
      fraction={shownFraction}
      idle={idle}
      action={action}
      below={below}
    />
  );
});

function UnrestrictedRow({
  model,
  meteredNotice,
}: {
  model: ModelView;
  meteredNotice?: string;
}) {
  const t = useT();
  const port = getPorts().model;
  const {state} = model;
  const size = formatBytes(model.downloadBytes);
  let line = t('wait.queued');
  let action: React.ReactNode = null;
  let below: React.ReactNode = null;
  let fraction: number | null | undefined;
  let idle = false;
  if (state.status === 'downloading') {
    const {progress} = state;
    fraction = progress.fraction;
    if (state.paused) {
      idle = true;
      line =
        state.pauseReason === 'offline'
          ? t('wait.offline')
          : t('wait.paused', {
              progress: formatProgressBytes(
                progress.receivedBytes,
                progress.totalBytes,
              ),
            });
      if (state.pauseReason === 'metered') {
        below = (
          <UseData
            testID="wait-unrestricted-data"
            onPress={() => {
              port.download(model.id, {allowMetered: true}).catch(() => {});
            }}
          />
        );
      } else {
        action = (
          <RoundAction
            testID="wait-unrestricted-resume"
            icon="play"
            accessibilityLabel={t('setup.resume')}
            onPress={() => {
              port.resume(model.id).catch(() => {});
            }}
          />
        );
      }
    } else {
      line = join(
        formatProgressBytes(progress.receivedBytes, progress.totalBytes),
        timeLeft(t, progress.etaSeconds),
      );
      action = (
        <RoundAction
          testID="wait-unrestricted-pause"
          icon="pause"
          accessibilityLabel={t('setup.pause')}
          onPress={() => port.pause(model.id)}
        />
      );
    }
  } else if (state.status === 'verifying') {
    fraction = state.fraction;
    line = t('wait.verifying');
  } else if (state.status === 'failed' && !isInstalled(model)) {
    line = t('wait.failed');
    below = (
      <Retry
        testID="wait-unrestricted-retry"
        onPress={() => {
          port.retry(model.id).catch(() => {});
        }}
      />
    );
  } else if (meteredNotice) {
    line = t('wait.wifi');
    below = (
      <UseData
        testID="wait-unrestricted-data"
        onPress={() => {
          port.answerNotice(meteredNotice, true).catch(() => {});
        }}
      />
    );
  }
  return (
    <Row
      testID="wait-unrestricted"
      icon="unlock"
      title={t('wait.unrestricted')}
      size={size}
      done={isInstalled(model)}
      doneLine={t('wait.readyUnrestricted')}
      line={line}
      fraction={fraction}
      idle={idle}
      action={action}
      below={below}
    />
  );
}

const join = (...parts: string[]): string => parts.filter(Boolean).join(' · ');

function UseData({testID, onPress}: {testID: string; onPress: () => void}) {
  const t = useT();
  return (
    <View style={styles.buttons}>
      <CardButton
        testID={testID}
        label={t('wait.useData')}
        style={styles.button}
        onPress={onPress}
      />
    </View>
  );
}

function Retry({testID, onPress}: {testID: string; onPress: () => void}) {
  const t = useT();
  return (
    <View style={styles.buttons}>
      <Button
        testID={testID}
        label={t('common.retry')}
        icon="retry"
        style={styles.button}
        onPress={onPress}
      />
    </View>
  );
}

function Row({
  icon,
  title,
  size,
  done,
  doneLine,
  line,
  fraction,
  idle,
  action,
  below,
  testID,
}: {
  icon: IconName;
  title: string;
  size: string;
  done: boolean;
  doneLine: string;
  line: string;
  /** Undefined: no bar; null: a bar without a known amount. */
  fraction?: number | null;
  idle?: boolean;
  action?: React.ReactNode;
  below?: React.ReactNode;
  testID?: string;
}) {
  const t = useT();
  return (
    <View testID={`${testID}-${done ? 'done' : 'pending'}`} style={styles.row}>
      <View style={styles.head}>
        <View style={styles.badge}>
          <Icon name={icon} size={18} color="onAccentSoft" />
        </View>
        <View style={styles.texts}>
          <View style={styles.titleLine}>
            <Text variant="bodyStrong" style={styles.grow} numberOfLines={1}>
              {title}
            </Text>
            {size ? (
              <Text variant="footnote" color="textTertiary">
                {size}
              </Text>
            ) : null}
          </View>
          <Text
            testID={`${testID}-line`}
            variant="footnote"
            color="textSecondary"
            accessibilityLiveRegion="polite">
            {done ? doneLine : line}
          </Text>
        </View>
        {done ? <Icon name="success" size={22} color="success" /> : action}
      </View>
      {!done && fraction !== undefined ? (
        <ProgressBar
          testID={`${testID}-progress`}
          fraction={fraction}
          idle={idle}
          accessibilityLabel={progressLabel(t, fraction)}
        />
      ) : null}
      {done ? null : below}
    </View>
  );
}

const progressLabel = (t: Translate, fraction: number | null): string =>
  t('setup.progressLabel', {percent: formatPercent(fraction ?? 0)});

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
  list: {
    marginTop: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  row: {
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.lg,
    borderRadius: theme.radii.xl,
    borderCurve: 'continuous',
    backgroundColor: theme.colors.surface,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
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
  titleLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: theme.spacing.sm,
  },
  grow: {
    flexShrink: 1,
  },
  buttons: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  button: {
    flexGrow: 1,
    alignSelf: 'auto',
  },
  footer: {
    minHeight: 52,
    justifyContent: 'flex-end',
  },
}));
