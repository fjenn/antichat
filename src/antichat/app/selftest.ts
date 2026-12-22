// Unattended run on real phones in a device lab (Firebase Test Lab "game
// loop": the app is launched with com.google.intent.action.TEST_LOOP). Only
// test builds with crash reports on (ANTICHAT_DIAG_URL) run it. It does what
// a new user does: get started (download and load the model this phone gets),
// then three questions through the chat port, and reports each step through
// the crash-report events (diagnostics.ts).
import {getPorts} from '../adapters';
import {dictationInstall, phoneClass} from '../adapters/dictationSetup';
import {whisperTierFor} from '../engine/voice/stt/select';
import {wavToSpeechPcm} from '../engine/voice/audio/wav';
import {createWhisperRnBackend} from '../engine/voice/bindings/whisperRn';
import {antichatNative} from '../engine/downloads/native';
import {modelCoordinator} from '../ui/models/shared';
import {documentCheck} from './selftestDocuments';
import {diagEnabled, diagEvent, diagUrl} from './diagnostics';
import {fakeConnectorsAvailable} from 'antichat-fake-connectors';
import {installConnectors} from '../engine/mcp/install';
import {subscribeToolEvents} from '../engine/tools/events';

const TEST_LOOP = 'com.google.intent.action.TEST_LOOP';
const QUESTIONS = [
  'What is the capital of France?',
  'Write a 200-word story about a lighthouse keeper.',
  'Now give that story a title and summarise it in one sentence.',
];

const CONNECTOR_QUESTIONS = [
  'Check my email: is there anything new from Sam?',
  'Kijk in mijn mail of er iets nieuws is.',
];

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export async function runSelfTestIfAsked(): Promise<void> {
  if (!diagEnabled() || !antichatNative?.launchAction) {
    return;
  }
  if ((await antichatNative.launchAction()) !== TEST_LOOP) {
    return;
  }
  diagEvent('selftest_start');
  await updaterCheck();
  const coordinator = modelCoordinator();
  await coordinator.boot();
  coordinator.getStarted();

  const deadline = Date.now() + 25 * 60_000;
  let lastReport = 0;
  while (!coordinator.chatReady && Date.now() < deadline) {
    if (Date.now() - lastReport > 30_000) {
      lastReport = Date.now();
      diagEvent('selftest_setup', {status: coordinator.status()});
    }
    await sleep(1000);
  }
  if (!coordinator.chatReady) {
    diagEvent('selftest_fail', {status: coordinator.status()});
    return;
  }
  diagEvent('selftest_ready', {modelId: coordinator.targetId});

  const chat = getPorts().chat;
  let conversationId: string | null = null;
  for (const text of QUESTIONS) {
    const started = Date.now();
    const sent = await chat.send(conversationId, {text});
    conversationId = sent.conversationId;
    await sleep(300);
    while (
      chat.isGenerating(conversationId) &&
      Date.now() - started < 300_000
    ) {
      await sleep(500);
    }
    const answer =
      chat
        .messages(conversationId)
        .find(message => message.id === sent.assistantMessageId)?.text ?? '';
    diagEvent('selftest_answer', {
      question: text,
      seconds: (Date.now() - started) / 1000,
      characters: answer.length,
      start: answer.slice(0, 160),
    });
  }
  await documentCheck();
  await connectorCheck();
  await dictationCheck();
  diagEvent('selftest_done');
}

/**
 * The Android updater on a real phone, short of the final system tap: as if
 * an old version were installed, find the newest release on GitHub, download
 * the APK, check it arrived whole and that Android can read it, and reach the
 * hand-over to the installer.
 */
async function updaterCheck(): Promise<void> {
  const {UpdaterStore, platformDeps} =
    require('./updater/store') as typeof import('./updater/store');
  const real = platformDeps();
  if (!real.native) {
    return;
  }
  const handedOver: string[] = [];
  const store = new UpdaterStore({
    ...real,
    installedVersion: () => '1.0.0',
    // A native module's methods do not survive a spread: call them through.
    native: {
      updatesDir: () => real.native!.updatesDir(),
      apkInfo: path => real.native!.apkInfo?.(path) ?? Promise.resolve(null),
      installApk: async path => {
        handedOver.push(path);
        return 'installer';
      },
    },
  });
  const started = Date.now();
  try {
    await store.check();
    const found = store.available;
    await store.update();
    const info =
      store.apkPath && real.native.apkInfo
        ? await real.native.apkInfo(store.apkPath)
        : null;
    diagEvent('selftest_updater', {
      pass: !!found && !store.failed && handedOver.length === 1 && !!info,
      found: found?.version ?? null,
      bytes: found?.size ?? 0,
      apk: info,
      error: store.error,
      seconds: (Date.now() - started) / 1000,
    });
    if (store.apkPath) {
      await real.remove(store.apkPath).catch(() => {});
    }
  } catch (error) {
    diagEvent('selftest_updater', {pass: false, error: String(error)});
  }
}

/**
 * Test builds with the fake connectors: connect Gmail, then ask for mail in
 * English and in Dutch, each in a new chat. Passes when the Gmail action ran
 * (the "Using Gmail" call) and an answer followed.
 */
async function connectorCheck(): Promise<void> {
  if (!fakeConnectorsAvailable) {
    return;
  }
  try {
    const store = installConnectors();
    await store.refresh();
    const connected = await store.connect('gmail');
    diagEvent('selftest_connect', {app: 'gmail', connected});
    const chat = getPorts().chat;
    for (const text of CONNECTOR_QUESTIONS) {
      const calls: string[] = [];
      const stop = subscribeToolEvents(event => {
        if (event.type === 'started') {
          calls.push(
            `${event.name}${
              event.name === 'COMPOSIO_MULTI_EXECUTE_TOOL'
                ? `:${JSON.stringify(event.args).slice(0, 80)}`
                : ''
            }`,
          );
        }
      });
      const started = Date.now();
      const sent = await chat.send(null, {text});
      await sleep(300);
      while (
        chat.isGenerating(sent.conversationId) &&
        Date.now() - started < 300_000
      ) {
        await sleep(500);
      }
      stop();
      const answer =
        chat
          .messages(sent.conversationId)
          .find(message => message.id === sent.assistantMessageId)?.text ?? '';
      const usedGmail = calls.some(call => call.includes('GMAIL_'));
      diagEvent('selftest_connector', {
        question: text,
        pass: usedGmail && answer.trim().length > 0,
        usedGmail,
        calls,
        seconds: (Date.now() - started) / 1000,
        start: answer.slice(0, 200),
      });
    }
  } catch (error) {
    diagEvent('selftest_connector_error', {error: String(error)});
  }
}

/** Dictation: install this phone's Whisper model, then transcribe a recording. */
async function dictationCheck(): Promise<void> {
  try {
    const plan = await dictationInstall.readPlan('en');
    if (plan.kind === 'apple') {
      diagEvent('selftest_dictation', {plan: plan.kind});
      return;
    }
    if (plan.kind === 'whisper') {
      dictationInstall.expect(true);
      dictationInstall.start();
      await dictationInstall.settled();
    }
    const tier = whisperTierFor(phoneClass());
    diagEvent('selftest_dictation_installed', {
      tier,
      plan: plan.kind,
      status: dictationInstall.status,
    });
    const response = await fetch(`${diagUrl()}/fixture/en-us-capital.wav`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const pcm = wavToSpeechPcm(bytes);
    const started = Date.now();
    const result = await createWhisperRnBackend(() => tier).transcribe(pcm, {
      language: 'en',
    });
    diagEvent('selftest_dictation', {
      tier,
      seconds: (Date.now() - started) / 1000,
      expected:
        'What is the capital of France, and how many people live there?',
      text: result.text,
    });
  } catch (error) {
    diagEvent('selftest_dictation_error', {error: String(error)});
  }
}
