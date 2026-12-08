/**
 * TestFlight 1.0.0 (3): "Can you check my location?" with the permission
 * already granted answered "couldn't get your location". The geolocation
 * module calls requestAuthorization's callbacks only when the status
 * changes, so a second request (the + sheet had asked first) never came
 * back and the tool ran into its timeout. This fake behaves like the
 * module's iOS code.
 */
const mockStatus = {value: 'granted' as 'granted' | 'denied' | 'unknown'};
const mockGeo = {
  managerMade: false,
  requestAuthorization: jest.fn((ok: () => void) => {
    // Only the first call (manager creation) reports the status.
    if (!mockGeo.managerMade) {
      mockGeo.managerMade = true;
      if (mockStatus.value === 'granted') {
        ok();
      }
    }
  }),
  getCurrentPosition: jest.fn((ok: (p: unknown) => void) =>
    ok({coords: {latitude: 48.8566, longitude: 2.3522}}),
  ),
};

jest.mock('@react-native-community/geolocation', () => mockGeo, {
  virtual: true,
});
jest.mock('react-native', () => ({
  Platform: {OS: 'ios'},
  NativeModules: {
    AntiChatNative: {locationAuthorization: async () => mockStatus.value},
  },
}));

import {platformLocation} from '../builtin/location';
import {requestLocationPermission} from '../locationSwitch';

describe('the iOS location provider', () => {
  it('reads the position when the permission was granted earlier', async () => {
    // The + sheet asked first: the module has its manager.
    expect(await requestLocationPermission()).toBe('granted');
    mockGeo.managerMade = true;
    const fix = await Promise.race([
      platformLocation().locate(),
      new Promise(resolve => setTimeout(() => resolve('hung'), 500)),
    ]);
    expect(fix).toEqual({status: 'ok', latitude: 48.8566, longitude: 2.3522});
    expect(await requestLocationPermission()).toBe('granted');
  });

  it('answers denied without asking again', async () => {
    mockStatus.value = 'denied';
    expect(await platformLocation().locate()).toEqual({status: 'denied'});
  });

  it('asks the system when it never has', async () => {
    mockStatus.value = 'unknown';
    mockGeo.managerMade = false;
    mockGeo.requestAuthorization.mockClear();
    const located = platformLocation().locate();
    // The user taps Allow: the module reports the change.
    mockStatus.value = 'granted';
    await expect(located).resolves.toMatchObject({status: 'ok'});
    expect(mockGeo.requestAuthorization).toHaveBeenCalledTimes(1);
  });
});
