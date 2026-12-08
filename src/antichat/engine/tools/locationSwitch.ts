/**
 * Location as a first-class tool: whether `get_location` may be offered to
 * the model in a chat.
 *
 * Three things decide it:
 *  - Settings > Privacy "Use my location" (`setLocationAllowed`);
 *  - the system permission (`permission`: never asked, granted, denied);
 *  - the chat's own Location switch in the composer's + sheet. It is on by
 *    default; a chat where the user switched it off keeps it off (stored).
 *
 * Offline chats may use location too: the tool reads the phone's own
 * position and, in an offline chat, sends nothing anywhere.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {makeAutoObservable, runInAction} from 'mobx';

export type LocationPermission = 'unknown' | 'granted' | 'denied';

const STORAGE_KEY = 'antichat.location.v1';
/** The chat being started has no id yet. */
const NEW_CHAT = '';

export class LocationSwitch {
  /** Settings > Privacy "Use my location". */
  allowed = true;
  permission: LocationPermission = 'unknown';
  /** Chats whose Location switch is off ('' = the chat being started). */
  offChats = new Set<string>();
  loaded = false;

  constructor() {
    makeAutoObservable(this);
  }

  /** The chat's switch (default on). */
  isOnForChat(chatId?: string | null): boolean {
    return !this.offChats.has(chatId ?? NEW_CHAT);
  }

  /** The tool may be offered in this chat. */
  offered(chatId?: string | null): boolean {
    return (
      this.allowed && this.permission !== 'denied' && this.isOnForChat(chatId)
    );
  }

  setForChat(chatId: string | null | undefined, on: boolean): void {
    const key = chatId ?? NEW_CHAT;
    if (on === !this.offChats.has(key)) {
      return;
    }
    if (on) {
      this.offChats.delete(key);
    } else {
      this.offChats.add(key);
    }
    this.save();
  }

  /**
   * The chat being started got its id (first request): it keeps what its
   * switch said, and the slot of the next new chat is on again.
   */
  claimNewChat(chatId?: string | null): void {
    if (!chatId || !this.offChats.has(NEW_CHAT)) {
      return;
    }
    this.offChats.delete(NEW_CHAT);
    this.offChats.add(chatId);
    this.save();
  }

  /** A new chat starts with the switch on. */
  resetNewChat(): void {
    if (this.offChats.delete(NEW_CHAT)) {
      this.save();
    }
  }

  setAllowed(allowed: boolean): void {
    this.allowed = allowed;
  }

  setPermission(permission: LocationPermission): void {
    if (permission === this.permission) {
      return;
    }
    this.permission = permission;
    this.save();
  }

  async load(): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      const stored = raw ? JSON.parse(raw) : null;
      runInAction(() => {
        if (Array.isArray(stored?.off)) {
          stored.off
            .filter((id: unknown) => typeof id === 'string' && id)
            .forEach((id: string) => this.offChats.add(id));
        }
        if (
          stored?.permission === 'granted' ||
          stored?.permission === 'denied'
        ) {
          // Only a stored answer; a fresh check replaces it (`refreshPermission`).
          if (this.permission === 'unknown') {
            this.permission = stored.permission;
          }
        }
      });
    } catch {
      // Defaults stand.
    } finally {
      runInAction(() => {
        this.loaded = true;
      });
    }
  }

  private save(): void {
    const off = [...this.offChats].filter(id => id !== NEW_CHAT);
    try {
      AsyncStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({off, permission: this.permission}),
      ).catch(() => {});
    } catch {
      // No storage (tests): the state lives for this run.
    }
  }

  /** Test helper. */
  reset(): void {
    this.allowed = true;
    this.permission = 'unknown';
    this.offChats.clear();
    this.loaded = false;
  }
}

export const locationSwitch = new LocationSwitch();

let loading: Promise<void> | null = null;

export function loadLocationSwitch(): Promise<void> {
  loading ??= locationSwitch
    .load()
    .then(() => {
      // The answer can change in the phone's settings while AntiChat is away.
      native()?.AppState?.addEventListener?.('change', (next: string) => {
        if (next === 'active') {
          refreshLocationPermission().catch(() => {});
        }
      });
      return refreshLocationPermission();
    })
    .then(() => undefined)
    .catch(() => {});
  return loading;
}

/** True when `get_location` may be offered in this chat. */
export function locationOffered(chatId?: string | null): boolean {
  return locationSwitch.offered(chatId);
}

// ---- the system permission --------------------------------------------------

function native(): any {
  try {
    return require('react-native');
  } catch {
    return null;
  }
}

/**
 * Reads the system permission without asking (iOS: our native module;
 * Android: a granted check, a stored "no" stays).
 */
export async function refreshLocationPermission(): Promise<LocationPermission> {
  const RN = native();
  let next: LocationPermission | null = null;
  try {
    if (RN?.Platform?.OS === 'ios') {
      const status =
        await RN.NativeModules?.AntiChatNative?.locationAuthorization?.();
      if (status === 'granted' || status === 'denied' || status === 'unknown') {
        next = status;
      }
    } else if (RN?.Platform?.OS === 'android') {
      const granted = await RN.PermissionsAndroid?.check?.(
        RN.PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      );
      if (granted) {
        next = 'granted';
      }
    }
  } catch {
    // Unknown stays.
  }
  if (next) {
    locationSwitch.setPermission(next);
  }
  return locationSwitch.permission;
}

/** Shows the system prompt (when it was never answered) and records it. */
export async function requestLocationPermission(): Promise<LocationPermission> {
  const RN = native();
  try {
    if (RN?.Platform?.OS === 'android') {
      const answer = await RN.PermissionsAndroid.request(
        RN.PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      );
      locationSwitch.setPermission(
        answer === RN.PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied',
      );
      return locationSwitch.permission;
    }
    const loaded = require('@react-native-community/geolocation');
    const Geolocation = loaded?.default ?? loaded;
    if (!Geolocation?.requestAuthorization) {
      return locationSwitch.permission;
    }
    // Already decided: the module would never call back (it answers only a
    // change), so the + sheet's switch waited forever.
    const decided =
      await RN?.NativeModules?.AntiChatNative?.locationAuthorization?.();
    if (decided === 'granted' || decided === 'denied') {
      locationSwitch.setPermission(decided);
      return locationSwitch.permission;
    }
    const granted = await new Promise<boolean>(resolve =>
      Geolocation.requestAuthorization(
        () => resolve(true),
        () => resolve(false),
      ),
    );
    locationSwitch.setPermission(granted ? 'granted' : 'denied');
  } catch {
    // Not available in this build.
  }
  return locationSwitch.permission;
}
