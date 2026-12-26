import '../../../testing/setup';

import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';

import {shellSession} from '../../../app/session';
import type {FakePorts} from '../../../contracts/fakes';
import {mountHarness, unmountHarness} from '../../../testing/uiHarness';
import {drafts} from '../../composer/drafts';
import {ChatScreen} from '../ChatScreen';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: jest.fn(), dispatch: jest.fn()}),
  DrawerActions: {openDrawer: jest.fn()},
}));
jest.mock('../thread/ThreadList', () => ({ThreadList: () => null}));

describe('a message that could not be sent', () => {
  let ports: FakePorts;
  const names = (chat: string | null) =>
    ports.files.drafts(chat).map(draft => draft.attachment.name);

  beforeEach(async () => {
    jest.useFakeTimers();
    ({ports} = await mountHarness());
    shellSession.newChat();
    drafts.clear(null);
  });
  afterEach(() => {
    screen.unmount();
    unmountHarness();
    jest.useRealTimers();
  });

  const typeWithFile = async () => {
    render(<ChatScreen />);
    await act(async () => {
      await ports.files.pick(null, 'files');
      jest.advanceTimersByTime(1000);
    });
    fireEvent.changeText(
      screen.getByTestId('composer-input'),
      'When does it end?',
    );
  };
  const pressSend = () =>
    act(async () => {
      fireEvent.press(screen.getByTestId('composer-send'));
    });

  it('gives back the words and the files', async () => {
    jest.spyOn(ports.chat, 'send').mockRejectedValue(new Error('no'));
    await typeWithFile();
    expect(names(null)).toEqual(['Rental agreement.pdf']);
    await pressSend();
    expect(ports.chat.send).toHaveBeenCalledWith(
      null,
      expect.objectContaining({
        attachments: [expect.objectContaining({name: 'Rental agreement.pdf'})],
      }),
    );
    expect(screen.getByTestId('composer-input').props.value).toBe(
      'When does it end?',
    );
    expect(screen.getAllByTestId('composer-attachment')).toHaveLength(1);
  });

  it('gives them back to the chat they came from, not to the open one', async () => {
    let fail: (error: Error) => void = () => {};
    jest.spyOn(ports.chat, 'send').mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    await typeWithFile();
    await pressSend();
    expect(names(null)).toEqual([]);
    const {id} = await ports.conversations.create();
    act(() => shellSession.open(id));
    await act(async () => fail(new Error('no')));
    expect(names(id)).toEqual([]);
    expect(screen.queryByTestId('composer-attachment')).toBeNull();
    expect(names(null)).toEqual(['Rental agreement.pdf']);
    expect(drafts.get(null)).toBe('When does it end?');
  });

  it('leaves the composer empty when the message did go out', async () => {
    await typeWithFile();
    await pressSend();
    expect(names(null)).toEqual([]);
    expect(screen.queryByTestId('composer-attachment')).toBeNull();
  });
});
