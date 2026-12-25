import '../../../testing/setup';

import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';

import {getPorts} from '../../../adapters';
import {mountHarness, unmountHarness} from '../../../testing/uiHarness';
import {chatUi} from '../../chat/chatUi';
import {Composer} from '../Composer';
import {drafts} from '../drafts';

const LONG = 'A line of the pasted text.\n'.repeat(2000);
const height = {value: 0} as any;

const dock = (id: string | null, props = {}) => (
  <Composer
    conversationId={id}
    generating={false}
    onSend={jest.fn()}
    onEdit={jest.fn()}
    onStop={jest.fn()}
    height={height}
    {...props}
  />
);
const field = () => screen.getByTestId('composer-input').props.value;
const type = (text: string) =>
  fireEvent.changeText(screen.getByTestId('composer-input'), text);
const edit = (messageId: string, text: string) =>
  act(() => chatUi.startEdit({conversationId: 'a', messageId, text}));

describe('what stands in the composer', () => {
  beforeEach(async () => {
    await mountHarness();
    ['a', 'b', null].forEach(id => drafts.clear(id));
  });
  afterEach(() => {
    act(() => chatUi.cancelEdit());
    screen.unmount();
    unmountHarness();
  });

  it('gives the draft back after an edit was sent', () => {
    const onEdit = jest.fn();
    render(dock('a', {onEdit}));
    type('half a thought');
    edit('m1', 'old question');
    expect(field()).toBe('old question');
    type('new question');
    fireEvent.press(screen.getByTestId('composer-send'));
    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({messageId: 'm1'}),
      'new question',
    );
    expect(field()).toBe('half a thought');
  });

  it('keeps the draft when a second message is edited before the first is done', () => {
    render(dock('a'));
    type('half a thought');
    edit('m1', 'first');
    edit('m2', 'second');
    act(() => chatUi.cancelEdit());
    expect(field()).toBe('half a thought');
  });

  it('does not bring the draft of one chat into another', () => {
    render(dock('a'));
    type('for a');
    edit('m1', 'old question');
    drafts.set('b', 'for b');
    screen.rerender(dock('b'));
    act(() => chatUi.cancelEdit());
    expect(field()).toBe('for b');
    screen.rerender(dock('a'));
    expect(field()).toBe('for a');
  });

  it('keeps a long paste with its chat', () => {
    render(dock('a'));
    type(LONG);
    expect(screen.getAllByTestId('composer-paste')).toHaveLength(1);
    screen.rerender(dock('b'));
    expect(screen.queryByTestId('composer-paste')).toBeNull();
    screen.rerender(dock('a'));
    expect(screen.getAllByTestId('composer-paste')).toHaveLength(1);
    fireEvent.press(screen.getByTestId('composer-send'));
    screen.rerender(dock('b'));
    screen.rerender(dock('a'));
    expect(screen.queryByTestId('composer-paste')).toBeNull();
  });

  it('is not drawn again for every word of a dictation', () => {
    const {voice} = getPorts() as any;
    let commits = 0;
    render(
      <React.Profiler id="composer" onRender={() => (commits += 1)}>
        {dock('a')}
      </React.Profiler>,
    );
    commits = 0;
    for (let i = 0; i < 50; i++) {
      act(() => voice.emit());
    }
    console.info('BENCH dictation updates: composer commits', commits);
    expect(commits).toBe(0);
  });
});
