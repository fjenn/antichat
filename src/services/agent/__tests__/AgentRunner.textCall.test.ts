import {runAgent} from '../AgentRunner';
import type {AgentEvent} from '../AgentRunner.types';
import type {CompletionEngine} from '../../../utils/completionTypes';

describe('runAgent text-printed tool call', () => {
  it('runs `call:get_weather{…}` printed as text and hides the markup', async () => {
    const results = [
      {
        text: 'call:get_weather{location:Buenos Aires}',
        content: 'call:get_weather{location:Buenos Aires}',
      },
      {text: 'Sunny, 24°C.', content: 'Sunny, 24°C.'},
    ];
    let i = 0;
    const engine: CompletionEngine = {
      completion: jest.fn(async () => results[i++] as any),
      stopCompletion: jest.fn(async () => {}),
    };
    const execute = jest.fn(
      async () => ({type: 'text', summary: 'sunny 24C'}) as any,
    );
    const events: AgentEvent[] = [];
    for await (const e of runAgent({
      engine,
      initialParams: {
        messages: [],
        tools: [
          {
            type: 'function',
            function: {name: 'get_weather', description: '', parameters: {}},
          },
        ],
      } as any,
      allowedTalentNames: ['get_weather'],
      talentLookup: () => ({
        name: 'get_weather',
        execute,
        toToolDefinition: () => ({}) as any,
      }),
      messageId: 'm',
      triggerMarkers: [],
    })) {
      events.push(e);
    }
    expect(execute).toHaveBeenCalledWith({location: 'Buenos Aires'});
    const cleared = events.find(
      e => e.type === 'token' && e.delta.content === '',
    );
    expect(cleared).toBeTruthy();
    expect(engine.completion).toHaveBeenCalledTimes(2);
  });
});
