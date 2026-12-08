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
import {diagEnabled, diagEvent, diagUrl} from './diagnostics';

const TEST_LOOP = 'com.google.intent.action.TEST_LOOP';
const QUESTIONS = [
  'What is the capital of France?',
  'Write a 200-word story about a lighthouse keeper.',
  'Now give that story a title and summarise it in one sentence.',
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
  await dictationCheck();
  diagEvent('selftest_done');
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
