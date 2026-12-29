import {Platform} from 'react-native';
import DeviceInfo from 'react-native-device-info';

/**
 * Bytes a model may use, or null when the phone doesn't say.
 *
 * iOS counts free space in two ways: what is empty right now, and that plus
 * what it clears by itself when an app needs room (caches, photos that are also
 * in iCloud). Settings shows the second, and a download gets it. Asking for the
 * first told people with 25 GB free that there was no room for a 3 GB model
 * (fjenn/antichat#5). The second is 0 on some phones, so the larger one counts.
 */
export async function readFreeStorageBytes(): Promise<number | null> {
  const read = (kind?: 'important') =>
    DeviceInfo.getFreeDiskStorage(kind).catch(() => -1);
  const sizes =
    Platform.OS === 'ios'
      ? await Promise.all([read('important'), read()])
      : [await read()];
  const free = Math.max(...sizes);
  return free > 0 ? free : null;
}
