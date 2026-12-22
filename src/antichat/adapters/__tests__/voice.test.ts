import '../../testing/setup';

import AsyncStorage from '@react-native-async-storage/async-storage';

import {asVoicePort} from '../../ui/voice/port';
import {createLazyVoicePort} from '../voice';

const mockCreated: {options: any; text: string} = {options: null, text: ''};
jest.mock('../../engine/voice/native', () => ({
  createVoicePort: async (options: any) => {
    mockCreated.options = options;
    return {
      port: {
        subscribe: () => () => {},
        startDictation: async () => {},
        finishDictation: async () => mockCreated.text,
        dictation: {status: 'idle'},
      },
      stt: {adapter: 'whisper', whisperTier: 'small', reason: 'test'},
    };
  },
}));
jest.mock('../../../services/asr', () => ({
  whisperAsrEngine: {isInstalled: async () => true},
}));

describe('lazy voice port', () => {
  it('is an engine port, so Settings > Voice reaches it before the first tap', async () => {
    const port = createLazyVoicePort();
    expect(asVoicePort(port)).toBe(port);
    let changes = 0;
    port.subscribe(() => changes++);
    expect(port.settings.language).toBe('auto');
    port.updateSettings({language: 'de'});
    expect(port.settings.language).toBe('de');
    expect(changes).toBeGreaterThan(0);
    await new Promise(resolve => setTimeout(resolve, 0));
    const saved = JSON.parse(
      (await AsyncStorage.getItem('antichat.voice.v1')) ?? '{}',
    );
    expect(saved.settings.language).toBe('de');

    // A new launch starts with the saved choice.
    const next = createLazyVoicePort();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(next.settings.language).toBe('de');
  });
});

describe('dictation language on auto', () => {
  beforeEach(() => AsyncStorage.clear());

  it("follows the user's own words, then what they last said", async () => {
    let texts: string[] = ['Can you find the news of today'];
    const port = createLazyVoicePort(() => texts);
    await port.startDictation();
    const hint = mockCreated.options.languageHint as () => string | undefined;
    expect(hint()).toBe('en');

    // A new chat with nothing typed yet keeps the last language.
    texts = [];
    expect(hint()).toBe('en');

    // What was just dictated decides the next dictation.
    mockCreated.text = 'Quiero una hoja de cálculo para mi sueño';
    await port.finishDictation();
    expect(hint()).toBe('es');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(await AsyncStorage.getItem('antichat.voice.lastLanguage')).toBe(
      'es',
    );

    // A new launch starts from it.
    const next = createLazyVoicePort(() => []);
    await next.startDictation();
    expect(mockCreated.options.languageHint()).toBe('es');
  });
});
