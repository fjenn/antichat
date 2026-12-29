/**
 * What was typed and not sent, per chat. Survives switching chats and
 * restarting the app; a sent message clears its draft.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type {PastedText} from './composerState';

const STORAGE_KEY = 'antichat.composer.drafts.v1';
const NEW_CHAT = '\u0000new';
const SAVE_DELAY_MS = 400;
/** Drafts kept on disk; the oldest go first. */
const MAX_STORED = 50;

type Stored = [key: string, text: string, pastes?: PastedText[]];

const NO_PASTES: PastedText[] = [];

const isPaste = (value: any): value is PastedText =>
  typeof value?.id === 'string' && typeof value?.text === 'string';

const keyOf = (conversationId: string | null) => conversationId ?? NEW_CHAT;

export class DraftStore {
  /**
   * Off for the in-memory backend: its chat ids start over at every launch,
   * so a stored draft would turn up in some other chat.
   */
  persistent = true;
  private readonly drafts = new Map<string, string>();
  /** Long pastes stand beside the field, not in it. */
  private readonly pasted = new Map<string, PastedText[]>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private loading: Promise<void> | null = null;

  /** Reads the stored drafts once. Typing never waits for it. */
  load(): Promise<void> {
    if (!this.persistent) {
      return Promise.resolve();
    }
    this.loading ??= AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => {
        const stored: unknown = raw ? JSON.parse(raw) : null;
        if (Array.isArray(stored)) {
          for (const entry of stored) {
            if (
              Array.isArray(entry) &&
              typeof entry[0] === 'string' &&
              typeof entry[1] === 'string' &&
              !this.drafts.has(entry[0])
            ) {
              this.drafts.set(entry[0], entry[1]);
              const pastes = Array.isArray(entry[2])
                ? entry[2].filter(isPaste)
                : [];
              if (pastes.length > 0 && !this.pasted.has(entry[0])) {
                this.pasted.set(entry[0], pastes);
              }
            }
          }
        }
      })
      .catch(() => {
        // Unreadable drafts are dropped.
      });
    return this.loading;
  }

  get(conversationId: string | null): string {
    return this.drafts.get(keyOf(conversationId)) ?? '';
  }

  set(conversationId: string | null, text: string): void {
    const key = keyOf(conversationId);
    if (text.length === 0) {
      if (!this.drafts.delete(key)) {
        return;
      }
    } else {
      if (this.drafts.get(key) === text) {
        return;
      }
      // Re-insert, so the map stays ordered oldest-first.
      this.drafts.delete(key);
      this.drafts.set(key, text);
    }
    this.scheduleSave();
  }

  pastes(conversationId: string | null): PastedText[] {
    return this.pasted.get(keyOf(conversationId)) ?? NO_PASTES;
  }

  setPastes(conversationId: string | null, pastes: PastedText[]): void {
    const key = keyOf(conversationId);
    if (pastes.length > 0) {
      this.pasted.set(key, pastes);
    } else if (!this.pasted.delete(key)) {
      return;
    }
    this.scheduleSave();
  }

  clear(conversationId: string | null): void {
    this.set(conversationId, '');
    this.setPastes(conversationId, []);
  }

  /** A chat got its id on first send: its draft belonged to the new chat. */
  move(from: string | null, to: string | null): void {
    const text = this.get(from);
    const pastes = this.pastes(from);
    if (text) {
      this.set(to, text);
    }
    if (pastes.length > 0) {
      this.setPastes(to, pastes);
    }
    this.clear(from);
  }

  private scheduleSave(): void {
    if (!this.persistent) {
      return;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const keys = new Set([...this.pasted.keys(), ...this.drafts.keys()]);
      const entries = [...keys].slice(-MAX_STORED).map((key): Stored => {
        const text = this.drafts.get(key) ?? '';
        const pastes = this.pasted.get(key);
        return pastes ? [key, text, pastes] : [key, text];
      });
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(entries)).catch(() => {
        // Not saved: the draft still holds for this run.
      });
    }, SAVE_DELAY_MS);
  }
}

export const drafts = new DraftStore();
