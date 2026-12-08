/**
 * First run's extras: the dictation model and the unrestricted model the
 * user opted into on the setup screen. They download one after the other,
 * after the chat model: chat model first, then dictation, then unrestricted.
 * The queue survives a restart (stored) and keeps running in the background
 * once the user is in the chat.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {makeAutoObservable, reaction, runInAction} from 'mobx';

import {getPorts} from '../../adapters';
import {dictationInstall} from '../../adapters/dictationSetup';
import {isInstalled, modelCoordinator} from '../models';

const STORAGE_KEY = 'antichat.setup.extras.v1';

interface Stored {
  /** Dictation's model is still to come. */
  dictation: boolean;
  /** The unrestricted model still to come. */
  unrestrictedId: string | null;
}

/** Why the dictation download is not running although it is next. */
export type DictationWait = 'offline' | 'wifi' | null;

export class SetupQueue implements Stored {
  dictation = false;
  unrestrictedId: string | null = null;
  /** Dictation may use mobile data (answered on its row). */
  dictationMetered = false;
  /** Set while the dictation download waits for the network. */
  dictationWait: DictationWait = null;
  loaded = false;

  private kicked = new Set<string>();
  private started = false;

  constructor() {
    makeAutoObservable<SetupQueue, 'kicked' | 'started'>(this, {
      kicked: false,
      started: false,
    });
  }

  async load(): Promise<void> {
    let stored: Partial<Stored> = {};
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      stored = raw ? JSON.parse(raw) : {};
    } catch {
      // Nothing queued.
    }
    runInAction(() => {
      this.dictation = stored.dictation === true;
      this.unrestrictedId =
        typeof stored.unrestrictedId === 'string'
          ? stored.unrestrictedId
          : null;
      this.loaded = true;
    });
    dictationInstall.expect(this.dictation);
    this.watch();
  }

  /** The setup screen's answer. */
  begin(choice: {dictation: boolean; unrestrictedId: string | null}): void {
    this.dictation = choice.dictation;
    this.unrestrictedId = choice.unrestrictedId;
    dictationInstall.expect(choice.dictation);
    this.save();
    this.watch();
    this.tick();
  }

  useMobileDataForDictation(): void {
    this.dictationMetered = true;
    this.tick();
  }

  /** Move the queue on; called whenever the engine or network changes. */
  tick(): void {
    const coordinator = modelCoordinator();
    const {model, connectivity} = getPorts();
    const target = coordinator.target();
    // The chat model comes first.
    if (!target || !isInstalled(target)) {
      return;
    }
    if (this.dictation) {
      const status = dictationInstall.status;
      if (status === 'done') {
        this.dictation = false;
        dictationInstall.expect(false);
        this.save();
      } else if (status === 'idle') {
        const wait: DictationWait = !connectivity.online
          ? 'offline'
          : connectivity.metered && !this.dictationMetered
            ? 'wifi'
            : null;
        this.dictationWait = wait;
        if (!wait) {
          dictationInstall.start();
        }
        return;
      } else if (status !== 'failed') {
        // Downloading or paused: the next one waits.
        return;
      }
    }
    const id = this.unrestrictedId;
    if (!id) {
      return;
    }
    const view = model.models.find(item => item.id === id);
    if (!view) {
      return;
    }
    if (isInstalled(view)) {
      this.unrestrictedId = null;
      this.save();
      return;
    }
    if (view.state.status === 'not_installed' && !this.kicked.has(id)) {
      this.kicked.add(id);
      // Downloaded only; the top-bar switch turns it on once it is here.
      model.download(id).catch(() => undefined);
    }
  }

  private watch(): void {
    if (this.started || (!this.dictation && !this.unrestrictedId)) {
      return;
    }
    this.started = true;
    const {model, connectivity} = getPorts();
    model.subscribe(() => this.tick());
    connectivity.subscribe(() => {
      // Back online or on Wi-Fi: a waiting dictation download may start.
      if (dictationInstall.status === 'idle') {
        this.tick();
      }
    });
    reaction(
      () => dictationInstall.status,
      () => this.tick(),
    );
    this.tick();
  }

  private save(): void {
    const stored: Stored = {
      dictation: this.dictation,
      unrestrictedId: this.unrestrictedId,
    };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored)).catch(() => {});
  }
}

export const setupQueue = new SetupQueue();
