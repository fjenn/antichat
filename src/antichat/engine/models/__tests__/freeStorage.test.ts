import {Platform} from 'react-native';
import DeviceInfo from 'react-native-device-info';

import {readFreeStorageBytes} from '../device/freeStorage';

const free = DeviceInfo.getFreeDiskStorage as jest.Mock;
const os = Platform.OS;

/** What the phone answers: empty right now, and with what iOS would clear. */
const phone = (total: number, important: number) =>
  free.mockImplementation(async (kind?: string) =>
    kind === 'important' ? important : total,
  );

describe('free storage', () => {
  afterEach(() => {
    Platform.OS = os;
    free.mockReset();
  });

  it('is what Settings shows on an iPhone, not only what is empty now', async () => {
    Platform.OS = 'ios';
    phone(2e9, 25e9);
    expect(await readFreeStorageBytes()).toBe(25e9);
  });

  it('is what is empty when iOS answers 0 for the rest', async () => {
    Platform.OS = 'ios';
    phone(9e9, 0);
    expect(await readFreeStorageBytes()).toBe(9e9);
  });

  it('is unknown, never "full", when the phone does not say', async () => {
    Platform.OS = 'android';
    phone(-1, -1);
    expect(await readFreeStorageBytes()).toBeNull();
    free.mockRejectedValue(new Error('x'));
    expect(await readFreeStorageBytes()).toBeNull();
  });
});
