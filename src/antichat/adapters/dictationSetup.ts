/**
 * Dictation's speech model, fetched ahead of the first mic tap when the user
 * opted in at first run (`ui/onboarding/setupQueue.ts`).
 *
 * What "the dictation model" is depends on the phone, as in `voice.ts`:
 *  - iOS 26+ with Apple's on-device recogniser for the language: Apple's
 *    language assets (a system download of unknown size); nothing when they
 *    are installed already.
 *  - everywhere else: the Whisper tier this phone class runs (82 MB base on
 *    4-6 GB phones, 264 MB small from 8 GB).
 *
 * The mic waits for an install that was asked for (`expected`) instead of
 * starting a second download of the same file.
 */
import {makeAutoObservable, runInAction, when} from 'mobx';

import type {AsrTier} from '../../services/asr';
import {
  loadAppleTranscription,
  type AppleTranscriptionModule,
} from '../engine/voice/bindings/appleSpeech';
import {listeningLocale} from '../engine/voice/stt/language';
import {whisperTierFor} from '../engine/voice/stt/select';

export type DictationPlan =
  | {kind: 'whisper'; tier: AsrTier; bytes: number}
  /** Apple's language assets; their size is not known in advance. */
  | {kind: 'apple'; locale: string}
  /** Nothing to download. */
  | {kind: 'none'};

export type DictationInstallStatus =
  | 'idle'
  | 'downloading'
  | 'paused'
  | 'done'
  | 'failed';

export function deviceLocales(): string[] {
  try {
    const {getLocales} = require('react-native-localize');
    return getLocales().map((l: {languageTag: string}) => l.languageTag);
  } catch {
    return ['en'];
  }
}

export function phoneClass(): 'A' | 'B' | 'C' | 'D' | 'E' {
  try {
    const {getPorts} = require('./index') as typeof import('./index');
    return getPorts().model.deviceClass ?? 'B';
  } catch {
    return 'B';
  }
}

function whisperEngine() {
  return (require('../../services/asr') as typeof import('../../services/asr'))
    .whisperAsrEngine;
}

/** Apple's locale for this setting when the phone has the recogniser. */
async function appleLocale(
  apple: AppleTranscriptionModule,
  setting: string,
): Promise<{locale: string; installed: boolean} | null> {
  try {
    const supported = (await apple.getModelInfo('en')).supportedLocales ?? [];
    const locale = listeningLocale(
      {setting, deviceLocales: deviceLocales()},
      supported,
    );
    if (!locale) {
      return null;
    }
    const info = await apple.getModelInfo(locale);
    if (!info.isAvailable || !info.supportsLocale) {
      return null;
    }
    return {locale, installed: info.assets === 'installed'};
  } catch {
    return null;
  }
}

export class DictationInstall {
  status: DictationInstallStatus = 'idle';
  /** The user opted in: the mic waits for this install. */
  expected = false;
  /** 0..1; null while the size is unknown (Apple's assets). */
  fraction: number | null = 0;
  etaSeconds: number | undefined = undefined;
  plan: DictationPlan | null = null;

  /** Debug builds: the local model server in place of Hugging Face. */
  baseUrl: string | undefined;

  private jobId: number | null = null;
  private pausing = false;
  private startedAt = 0;

  constructor() {
    makeAutoObservable<DictationInstall, 'jobId' | 'pausing' | 'startedAt'>(
      this,
      {jobId: false, pausing: false, startedAt: false, baseUrl: false},
    );
  }

  /** Debug builds: Whisper files from the local model server. */
  setBaseUrl(url: string | undefined): void {
    this.baseUrl = url;
  }

  /** What this phone would download for dictation (read once). */
  async readPlan(language = 'auto'): Promise<DictationPlan> {
    if (this.plan) {
      return this.plan;
    }
    let plan: DictationPlan;
    const apple = loadAppleTranscription();
    const fromApple = apple ? await appleLocale(apple, language) : null;
    if (fromApple) {
      plan = fromApple.installed
        ? {kind: 'none'}
        : {kind: 'apple', locale: fromApple.locale};
    } else {
      const tier = whisperTierFor(phoneClass());
      const installed = await whisperEngine()
        .isInstalled(tier)
        .catch(() => false);
      const {ASR_TIERS} =
        require('../../services/asr') as typeof import('../../services/asr');
      plan = installed
        ? {kind: 'none'}
        : {kind: 'whisper', tier, bytes: ASR_TIERS[tier].estimatedBytes};
    }
    runInAction(() => {
      this.plan = plan;
    });
    return plan;
  }

  get busy(): boolean {
    return this.status === 'downloading';
  }

  /** The mic should wait: asked for and not settled yet. */
  get awaited(): boolean {
    return this.expected && this.status !== 'done' && this.status !== 'failed';
  }

  expect(on: boolean): void {
    this.expected = on;
  }

  start(): void {
    if (this.status === 'downloading' || this.status === 'done') {
      return;
    }
    // Synchronously, so a second call before the plan is read is a no-op.
    this.status = 'downloading';
    this.fraction = 0;
    this.etaSeconds = undefined;
    this.run().catch(() => undefined);
  }

  pause(): void {
    if (this.status !== 'downloading' || this.jobId === null) {
      return;
    }
    this.pausing = true;
    try {
      require('@dr.pogodin/react-native-fs').stopDownload(this.jobId);
    } catch {
      // Already finished.
    }
  }

  resume(): void {
    if (this.status === 'paused' || this.status === 'failed') {
      this.start();
    }
  }

  /** Resolves once the install is done or failed (or no longer expected). */
  settled(): Promise<void> {
    return when(() => !this.awaited);
  }

  private async run(): Promise<void> {
    const plan = await this.readPlan();
    if (plan.kind === 'apple') {
      runInAction(() => {
        this.fraction = null;
      });
    }
    this.startedAt = Date.now();
    this.pausing = false;
    try {
      if (plan.kind === 'apple') {
        await loadAppleTranscription()?.prepare(plan.locale);
      } else if (plan.kind === 'whisper') {
        const engine = whisperEngine();
        if (!(await engine.isInstalled(plan.tier))) {
          await engine.downloadModel(
            plan.tier,
            fraction => this.progress(fraction, plan.bytes),
            {
              baseUrl: this.baseUrl,
              onJob: jobId => {
                this.jobId = jobId;
              },
            },
          );
        }
      }
      runInAction(() => {
        this.status = 'done';
        this.fraction = 1;
        this.etaSeconds = undefined;
      });
    } catch (error) {
      const paused = this.pausing;
      runInAction(() => {
        this.status = paused ? 'paused' : 'failed';
        this.etaSeconds = undefined;
      });
      if (!paused) {
        console.log(`[voice] dictation model download failed: ${error}`);
      }
    } finally {
      this.jobId = null;
      this.pausing = false;
    }
  }

  private progress(fraction: number, bytes: number): void {
    const seconds = (Date.now() - this.startedAt) / 1000;
    const rate = seconds > 1 ? (fraction * bytes) / seconds : 0;
    runInAction(() => {
      this.fraction = fraction;
      this.etaSeconds =
        rate > 0 ? Math.round(((1 - fraction) * bytes) / rate) : undefined;
    });
  }
}

export const dictationInstall = new DictationInstall();
