// Anonymous active-use count: how many phones open AntiChat per day, week and
// month, and how many are new. One small ping when the app comes to the front
// (at most once per 30 minutes), to the owner's antichat-usage worker
// (tools/antichat/usage-worker). Sent: a random id made on this phone (not
// tied to any account, contact or content), iOS or Android, the app version
// and the edition. Never chats, files, prompts, location or device ids. The
// worker keeps no IP address. Offline or failed pings are simply dropped.
// Debug builds, test builds (crash reports on), simulators, emulators and
// Firebase Test Lab phones are sent with test: true and left out of the counts.
import AsyncStorage from '@react-native-async-storage/async-storage';
import {AppState, Platform} from 'react-native';
import DeviceInfo from 'react-native-device-info';
import {v4 as uuidv4} from 'uuid';

import {antichatNative} from '../engine/downloads/native';
import {diagEnabled} from './diagnostics';

export const USAGE_URL = 'https://antichat-usage.finn-jennen.workers.dev/ping';
const ID_KEY = 'antichat.usage.id';
const EVERY_MS = 30 * 60 * 1000;

let started = false;
let lastSent = 0;
let id: Promise<string> | undefined;
let test: Promise<boolean> | undefined;

function installId(): Promise<string> {
  id ??= AsyncStorage.getItem(ID_KEY)
    .then(async saved => {
      if (saved && /^[0-9a-f-]{36}$/.test(saved)) {
        return saved;
      }
      const fresh = uuidv4();
      await AsyncStorage.setItem(ID_KEY, fresh);
      return fresh;
    })
    .catch(() => uuidv4());
  return id;
}

export function edition(bundleId = DeviceInfo.getBundleId()): string {
  return /\.publik(\.|$)/.test(bundleId) ? 'publik' : 'plain';
}

function isTest(): Promise<boolean> {
  test ??= (async () => {
    if (__DEV__ || diagEnabled() || /\.dev$/.test(DeviceInfo.getBundleId())) {
      return true;
    }
    const emulator = await DeviceInfo.isEmulator().catch(() => false);
    const lab =
      Platform.OS === 'android'
        ? await (antichatNative?.isTestLab?.() ?? Promise.resolve(false)).catch(
            () => false,
          )
        : false;
    return emulator || lab;
  })();
  return test;
}

export async function ping(): Promise<void> {
  const now = Date.now();
  if (now - lastSent < EVERY_MS) {
    return;
  }
  lastSent = now;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(USAGE_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        v: 1,
        id: await installId(),
        platform: Platform.OS,
        version: DeviceInfo.getVersion(),
        edition: edition(),
        test: await isTest(),
      }),
    });
  } catch {
    // Offline or the worker is down: drop it.
  } finally {
    clearTimeout(timer);
  }
}

/** Called once at launch. Never throws. */
export function startUsageCount(): void {
  if (started) {
    return;
  }
  started = true;
  ping().catch(() => {});
  AppState.addEventListener('change', state => {
    if (state === 'active') {
      ping().catch(() => {});
    }
  });
}
