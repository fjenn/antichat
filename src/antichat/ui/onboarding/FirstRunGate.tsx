import React, {useEffect, useState} from 'react';
import {View} from 'react-native';
import Animated, {FadeOut, useReducedMotion} from 'react-native-reanimated';
import {observer} from 'mobx-react';
import {StyleSheet} from 'react-native-unistyles';

import {getPorts, usePort} from '../../adapters';
import {
  dictationInstall,
  type DictationPlan,
} from '../../adapters/dictationSetup';
import {voicePort} from '../../adapters/voice';
import {loadPersonalization} from '../../engine/prompt/personalization';
import {useT} from '../../locales';
import {
  fitOf,
  formatBytes,
  isInstalled,
  lineup,
  modelCoordinator,
  onFirstModelReady,
  plainName,
} from '../models';
import {haptics} from '../primitives';
import {settingsStore} from '../settings/store';
import {ExtrasScreen} from './ExtrasScreen';
import {notifyAssistantReady} from './notifications';
import {PickScreen} from './PickScreen';
import {setupQueue} from './setupQueue';
import {WaitScreen} from './WaitScreen';
import {WelcomeScreen} from './WelcomeScreen';

/**
 * Wraps the app. A new install sees the welcome screen once; "Get started"
 * shows the model picked for this phone; Continue opens the setup screen,
 * where dictation's speech model and the same-size unrestricted model can
 * be added (each a switch with its size); its Download starts everything,
 * one after the other, and shows one waiting screen. "Start chatting"
 * appears there once the chat model is on the phone and verified; the
 * other downloads continue in the background. "Other options" opens the
 * model store over the uncovered app; leaving the store without
 * downloading brings the pick back. Every later launch goes straight to the
 * chat.
 *
 * It also starts what M6 owns at launch: the model coordinator and the
 * stored settings.
 */
export const FirstRunGate = observer(function Gate({
  children,
  onOpenStore,
}: {
  children: React.ReactNode;
  /**
   * Opens the model store (first run's "Other options"); calls `onClosed`
   * once the user is back on the chat.
   */
  onOpenStore?: (onClosed: () => void) => void;
}) {
  const t = useT();
  const [step, setStep] = useState<
    'welcome' | 'pick' | 'extras' | 'wait' | 'done'
  >('welcome');
  // "Other options": the store is open over the uncovered app.
  const [browsing, setBrowsing] = useState(false);
  const [dictationOn, setDictationOn] = useState(false);
  const [unrestrictedOn, setUnrestrictedOn] = useState(false);
  const [dictationPlan, setDictationPlan] = useState<DictationPlan>();
  const coordinator = modelCoordinator();
  const {prefs} = coordinator;
  const reduceMotion = useReducedMotion();
  const ports = getPorts();
  const online = usePort(ports.connectivity, port => port.online);
  const targetBytes = usePort(
    ports.model,
    () => coordinator.target()?.downloadBytes,
  );
  // Re-render on engine changes so the pick card fills in when known.
  const pick = usePort(ports.model, port => {
    const target = coordinator.target();
    return target
      ? {...target, name: plainName(t, target, lineup(port))}
      : undefined;
  });
  // The pick's unrestricted counterpart of the same size, when this phone
  // can run it.
  const counterpart = usePort(ports.model, port => {
    const target = coordinator.target();
    return target && !target.unrestricted
      ? port.models.find(
          model =>
            model.unrestricted &&
            model.baseModel === target.id &&
            model.supported &&
            (fitOf(model) !== 'too_large' || isInstalled(model)),
        )
      : undefined;
  });
  useEffect(() => {
    onFirstModelReady((_name, modelId) => {
      haptics.success();
      notifyAssistantReady(modelId).catch(() => {});
    });
    settingsStore.connect({
      applyVoice: voiceId => {
        getPorts()
          .voice.setVoice(voiceId)
          .catch(() => {});
      },
    });
    settingsStore.load().catch(() => {});
    loadPersonalization().catch(() => {});
    coordinator.boot().catch(() => {});
    setupQueue.load().catch(() => {});
    return () => onFirstModelReady(null);
  }, [coordinator]);
  // What dictation would fetch on this phone, read while the pick is shown.
  useEffect(() => {
    if (step !== 'pick' || dictationPlan) {
      return;
    }
    dictationInstall
      .readPlan(voicePort().settings.language)
      .then(plan => {
        setDictationPlan(plan);
        setDictationOn(plan.kind !== 'none');
      })
      .catch(() => setDictationPlan({kind: 'none'}));
  }, [step, dictationPlan]);

  if (!prefs.loaded) {
    return <View style={styles.blank} />;
  }
  const unrestricted = unrestrictedOn && counterpart ? counterpart : undefined;
  const begin = () => {
    setupQueue.begin({
      dictation: dictationOn && dictationPlan?.kind !== 'none',
      unrestrictedId: unrestricted ? unrestricted.id : null,
    });
    coordinator.getStarted();
    setStep('wait');
  };
  const covering =
    step === 'extras' || step === 'wait' || (!prefs.started && !browsing);
  return (
    <View style={styles.root}>
      <View
        style={styles.root}
        accessibilityElementsHidden={covering}
        importantForAccessibility={covering ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {covering ? (
        <Animated.View
          style={styles.cover}
          exiting={reduceMotion ? undefined : FadeOut.duration(260)}>
          {step === 'welcome' ? (
            <WelcomeScreen
              offline={!online}
              downloadSize={targetBytes ? formatBytes(targetBytes) : undefined}
              onStart={() => setStep('pick')}
            />
          ) : step === 'pick' ? (
            <PickScreen
              model={pick}
              name={pick?.name}
              offline={!online}
              onDownload={() => setStep('extras')}
              onOther={() => {
                // The store's first Download (or Use) picks the model and
                // ends first run; coming back without one shows this again.
                setBrowsing(true);
                if (onOpenStore) {
                  onOpenStore(() => setBrowsing(false));
                }
              }}
            />
          ) : step === 'extras' && pick ? (
            <ExtrasScreen
              model={pick}
              name={pick.name}
              dictation={dictationPlan}
              unrestricted={counterpart}
              dictationOn={dictationOn}
              unrestrictedOn={unrestrictedOn}
              consented={prefs.unrestrictedConsentAt !== null}
              onDictation={setDictationOn}
              onUnrestricted={setUnrestrictedOn}
              onConsent={() => {
                prefs.set({unrestrictedConsentAt: Date.now()});
                setUnrestrictedOn(true);
              }}
              onDownload={begin}
            />
          ) : (
            <WaitScreen
              name={pick?.name}
              dictation={
                dictationOn && dictationPlan?.kind !== 'none'
                  ? dictationPlan
                  : undefined
              }
              unrestrictedId={unrestricted ? unrestricted.id : null}
              onStart={() => setStep('done')}
            />
          )}
        </Animated.View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create(theme => ({
  root: {
    flex: 1,
  },
  blank: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  cover: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: theme.colors.background,
  },
}));
