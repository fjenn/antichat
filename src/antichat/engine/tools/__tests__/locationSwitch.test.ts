import {
  clearRequestProviders,
  prepareRequest,
  registerRequestProvider,
} from '../../prompt/registry';
import {resetChipState} from '../chips';
import {createConnectivityFlag} from '../connectivity';
import {builtinTools} from '../install';
import {locationSwitch} from '../locationSwitch';
import {ToolCatalog} from '../catalog';
import {createToolSelectionProvider} from '../selection';

/**
 * The harness offers `get_location` for "here" questions when the chat's
 * Location switch is on, and never when it (or Settings, or the phone's
 * permission) says no.
 */
describe('the Location switch at the request seam', () => {
  const flag = createConnectivityFlag(true);
  const catalog = new ToolCatalog();
  builtinTools().forEach(tool => catalog.register(tool));
  const runtime = {
    nCtx: 8192,
    family: 'gemma4' as const,
    modelName: 'gemma-4-E2B-it',
    now: new Date(2026, 10, 24, 10, 0),
  };
  const QUESTIONS = [
    'What is the weather here?',
    'Find restaurants near me',
    'What time is it here?',
  ];

  const offered = async (text: string, id = 'chat', offline = false) => {
    const prepared = await prepareRequest({
      messages: [
        {role: 'system', content: 'You are a test.'},
        {role: 'user', content: text},
      ],
      session: {id, offline},
      runtime,
    });
    return prepared.tools.map(item => item.function.name);
  };

  beforeEach(() => {
    resetChipState();
    locationSwitch.reset();
    clearRequestProviders();
    registerRequestProvider(
      createToolSelectionProvider({
        catalog,
        online: flag.isOnline,
        directSearch: false,
      }),
    );
  });
  afterAll(() => clearRequestProviders());

  it.each(QUESTIONS)('offers get_location when on: %s', async text => {
    expect(await offered(text)).toContain('get_location');
  });

  it.each(QUESTIONS)(
    'never offers it when the chat switched it off: %s',
    async text => {
      locationSwitch.setForChat('chat', false);
      expect(await offered(text)).not.toContain('get_location');
      // Another chat keeps its own switch.
      expect(await offered(text, 'other')).toContain('get_location');
    },
  );

  it('never offers it when Settings is off or the phone said no', async () => {
    locationSwitch.setAllowed(false);
    expect(await offered('Find restaurants near me')).not.toContain(
      'get_location',
    );
    locationSwitch.setAllowed(true);
    locationSwitch.setPermission('denied');
    expect(await offered('Find restaurants near me')).not.toContain(
      'get_location',
    );
  });

  it('offers it in an offline chat too', async () => {
    expect(await offered('What time is it here?', 'quiet', true)).toContain(
      'get_location',
    );
  });

  it('a new chat keeps the switch it had before it got an id', async () => {
    locationSwitch.setForChat(null, false);
    expect(await offered('Find restaurants near me', 'fresh')).not.toContain(
      'get_location',
    );
    expect(locationSwitch.isOnForChat('fresh')).toBe(false);
    expect(locationSwitch.isOnForChat(null)).toBe(true);
  });
});
