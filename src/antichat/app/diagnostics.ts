// Crash reports for test builds. Only a build made with ANTICHAT_DIAG_URL set
// (tools/antichat/build-android-release.sh) sends anything; store builds don't.
// Sent: the phone, why earlier runs ended (Android 11+, with the native trace),
// this app's own log lines and model load/answer events. Never chat text.
// Reports land in the antichat-diag worker (tools/antichat/diag-worker).
import AsyncStorage from '@react-native-async-storage/async-storage';
import {Platform} from 'react-native';
import DeviceInfo from 'react-native-device-info';

import {antichatNative} from '../engine/downloads/native';

const URL_ =
  typeof __ANTICHAT_DIAG_URL__ === 'string' ? __ANTICHAT_DIAG_URL__ : '';
const LAST_EXIT = 'antichat.diag.lastExit';
const INSTALL = 'antichat.diag.install';

let install: Promise<string> | undefined;

function installId(): Promise<string> {
  install ??= AsyncStorage.getItem(INSTALL).then(async id => {
    if (id) {
      return id;
    }
    const fresh = Math.random().toString(36).slice(2, 10);
    await AsyncStorage.setItem(INSTALL, fresh);
    return fresh;
  });
  return install;
}

async function send(kind: string, data: Record<string, unknown>) {
  await fetch(`${URL_}/report`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-antichat-diag': 'antichat-test-diag-1',
    },
    body: JSON.stringify({
      kind,
      install: await installId(),
      app: `${DeviceInfo.getVersion()} (${DeviceInfo.getBuildNumber()})`,
      at: new Date().toISOString(),
      ...data,
    }),
  });
}

/** The report server of this test build ('' in store builds). */
export function diagUrl(): string {
  return URL_;
}

/** Whether this build sends reports (test builds only). */
export function diagEnabled(): boolean {
  return URL_ !== '';
}

/** Model load and answer steps, sent as they happen. Never throws. */
export function diagEvent(name: string, data: Record<string, unknown> = {}) {
  console.log(`[antichat-diag] ${name} ${JSON.stringify(data)}`);
  if (!URL_) {
    return;
  }
  send('event', {name, data}).catch(() => {});
}

/** At launch: the phone, and how every run since the last report ended. */
export async function sendLaunchReport(): Promise<void> {
  if (!URL_ || Platform.OS !== 'android' || !antichatNative?.diagnostics) {
    return;
  }
  try {
    const report = await antichatNative.diagnostics();
    const exits = (report.exits ?? []) as {timestamp: number}[];
    const last = Number((await AsyncStorage.getItem(LAST_EXIT)) ?? 0);
    const fresh = exits.filter(exit => exit.timestamp > last);
    await send('launch', {
      device: report.device,
      exits: fresh,
      log: fresh.length > 0 || last === 0 ? report.log : undefined,
    });
    const newest = Math.max(last, ...exits.map(exit => exit.timestamp));
    await AsyncStorage.setItem(LAST_EXIT, String(newest));
  } catch {
    // Best effort: a report must never get in the way of the app.
  }
}
