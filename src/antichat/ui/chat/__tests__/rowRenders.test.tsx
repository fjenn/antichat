import '../../../testing/setup';

import React from 'react';
import {act, render, screen} from '@testing-library/react-native';

import type {ChatMessageView} from '../../../contracts';
import {setWriting} from '../../../engine/documents/writing';
import {mountHarness, unmountHarness} from '../../../testing/uiHarness';
import {AssistantMessage} from '../thread/AssistantMessage';
import {noteScroll, resetScrollPace} from '../thread/scrollPace';
import type {ThreadRow} from '../thread/ThreadController';

const row = (id: string, live: boolean): ThreadRow =>
  ({
    key: id,
    message: {
      id,
      role: 'assistant',
      status: live ? 'pending' : 'complete',
      text: live ? '' : 'A finished answer.',
    } as ChatMessageView,
    live,
    phase: live ? 'working' : null,
    busy: false,
    followUps: [],
  }) as unknown as ThreadRow;

jest.mock('@react-native-community/netinfo', () => ({
  configure: jest.fn(),
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(async () => ({isConnected: true})),
}));

describe('rows that are finished', () => {
  const commits = {finished: 0, live: 0};
  beforeEach(async () => {
    await mountHarness();
    resetScrollPace();
    render(
      <>
        <React.Profiler id="done" onRender={() => (commits.finished += 1)}>
          {Array.from({length: 10}, (_, i) => (
            <AssistantMessage key={i} row={row(`m${i}`, false)} />
          ))}
        </React.Profiler>
        <React.Profiler id="live" onRender={() => (commits.live += 1)}>
          <AssistantMessage row={row('live', true)} />
        </React.Profiler>
      </>,
    );
    await act(async () => {});
    commits.finished = commits.live = 0;
  });
  afterEach(() => {
    act(() => {
      setWriting(null);
      resetScrollPace();
    });
    screen.unmount();
    unmountHarness();
  });

  it('are left alone while a file is written, and the live one counts', () => {
    for (let words = 20; words < 30; words++) {
      act(() => setWriting({name: 'plan.docx', words} as any));
    }
    console.info('BENCH file being written: finished rows', commits.finished);
    expect(screen.getByText(/29/)).toBeTruthy();
    expect(commits.live).toBeGreaterThan(5);
    expect(commits.finished).toBe(0);
  });

  it('are left alone by a fling', () => {
    act(() => {
      noteScroll(0, 1000);
      noteScroll(400, 1016);
    });
    act(() => resetScrollPace());
    console.info('BENCH fling: finished rows', commits.finished);
    expect(commits.finished).toBe(0);
  });
});
