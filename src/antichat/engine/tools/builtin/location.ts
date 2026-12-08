/**
 * `get_location`: where the phone is, as a street address, and the local
 * time there. For "where am I", "near me", "weather here".
 *
 * The first call asks for the system location permission. The model runs on
 * the phone, so it gets the precise position (rounded to 4 decimals, about
 * 10 m). Online, the position is turned into an address (OpenStreetMap
 * Nominatim, keyless); offline, and always in an offline chat (nothing
 * leaves the phone there), the tool answers with coordinates and time. Once
 * the user says no, the tool stops asking and tells the model to ask for a
 * place name instead.
 *
 * Needs the native module `@react-native-community/geolocation` and the
 * coarse-location entries in the manifest / Info.plist (integration lane).
 * Without them the tool answers "not available" and nothing breaks.
 */
import {chatOfTurn, isOfflineChat} from '../../offline';
import {isOnline} from '../connectivity';
import {locationSwitch} from '../locationSwitch';
import type {AntichatTool} from '../types';

export type LocationFix =
  | {status: 'ok'; latitude: number; longitude: number; accuracy?: number}
  | {status: 'denied' | 'unavailable'};

export interface LocationProvider {
  /** Asks for permission when it has not been decided, then reads once. */
  locate(signal?: AbortSignal): Promise<LocationFix>;
}

export type LocationFetch = (
  url: string,
  init?: {signal?: AbortSignal; headers?: Record<string, string>},
) => Promise<{ok: boolean; status: number; json(): Promise<any>}>;

const REVERSE = 'https://nominatim.openstreetmap.org/reverse';

/** City-level rounding: one decimal of a degree. */
export const coarse = (value: number): number => Math.round(value * 10) / 10;

/** Street-level rounding: four decimals of a degree (about 10 m). */
export const precise = (value: number): number =>
  Math.round(value * 10_000) / 10_000;

export interface Place {
  /** House number and street, when the lookup found one. */
  street?: string;
  /** Neighbourhood or district. */
  area?: string;
  city?: string;
  region?: string;
  country?: string;
}

export async function reverseGeocode(
  latitude: number,
  longitude: number,
  options: {
    fetchImpl?: LocationFetch;
    signal?: AbortSignal;
    locale?: string;
  } = {},
): Promise<Place> {
  const fetchImpl = options.fetchImpl ?? (fetch as unknown as LocationFetch);
  const response = await fetchImpl(
    `${REVERSE}?format=jsonv2&zoom=18&addressdetails=1&lat=${latitude}&lon=${longitude}` +
      `&accept-language=${encodeURIComponent((options.locale ?? 'en').slice(0, 2))}`,
    {signal: options.signal, headers: {'User-Agent': 'AntiChat/0.1'}},
  );
  if (!response.ok) {
    throw new Error(`place lookup failed (${response.status})`);
  }
  const address = (await response.json())?.address ?? {};
  const street = [address.road ?? address.pedestrian, address.house_number]
    .filter(Boolean)
    .join(' ');
  return {
    street: street || undefined,
    area:
      address.suburb ??
      address.neighbourhood ??
      address.quarter ??
      address.city_district,
    city:
      address.city ??
      address.town ??
      address.village ??
      address.municipality ??
      address.county,
    region: address.state ?? address.region,
    country: address.country,
  };
}

function localTime(now: Date, timeZone?: string, locale?: string): string {
  try {
    return new Intl.DateTimeFormat(locale ?? 'en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(now);
  } catch {
    return now.toString();
  }
}

export const LOCATION_DENIED_TEXT =
  'The user has not allowed location access. Ask them which city or place they mean; do not call this tool again.';
export const LOCATION_UNAVAILABLE_TEXT =
  'Location is not available on this phone right now. Ask the user which city or place they mean.';

export const LOCATION_OFF_TEXT =
  'The user switched location off in Settings. Ask them which city or place they mean.';

export const LOCATION_CHAT_OFF_TEXT =
  'The user switched location off for this chat. Ask them which city or place they mean.';

/**
 * Settings > Privacy "Use my location". Off: the tool is never offered and
 * answers without asking the system for a position if called anyway. The
 * per-chat switch and the permission live in `../locationSwitch`.
 */
export function setLocationAllowed(allowed: boolean): void {
  locationSwitch.setAllowed(allowed);
}

export function isLocationAllowed(): boolean {
  return locationSwitch.allowed;
}

export interface LocationToolOptions {
  provider?: LocationProvider;
  fetchImpl?: LocationFetch;
  online?: () => boolean;
}

export function createLocationTool(
  options: LocationToolOptions = {},
): AntichatTool {
  /** A "no" lasts for the session: the tool does not ask again. */
  let denied = false;
  return {
    name: 'get_location',
    description:
      'The user\'s current street address, city and local time. Use for "where am I", "near me", "here" or local weather when no place is named.',
    parameters: {type: 'object', properties: {}, additionalProperties: false},
    kind: 'local',
    tier: 'deferred',
    keywords: [
      'location',
      'where',
      'near',
      'nearby',
      'here',
      'city',
      'local',
      'around',
      'closest',
      'weather',
    ],
    triggers: ['near me', 'nearby', 'where am i', 'my location', 'around here'],
    // The permission dialog waits for the user.
    timeoutMs: 60_000,
    example: {},
    normalize: () => ({}),
    async execute(_args, context) {
      if (!locationSwitch.allowed) {
        return {text: LOCATION_OFF_TEXT};
      }
      const chatId = chatOfTurn(context.turnId);
      if (!locationSwitch.isOnForChat(chatId)) {
        return {text: LOCATION_CHAT_OFF_TEXT};
      }
      if (denied || locationSwitch.permission === 'denied') {
        return {text: LOCATION_DENIED_TEXT};
      }
      const provider = options.provider ?? platformLocation();
      let fix: LocationFix;
      try {
        fix = await provider.locate(context.signal);
      } catch {
        fix = {status: 'unavailable'};
      }
      if (fix.status === 'denied') {
        denied = true;
        locationSwitch.setPermission('denied');
        return {text: LOCATION_DENIED_TEXT};
      }
      if (fix.status !== 'ok') {
        return {text: LOCATION_UNAVAILABLE_TEXT, isError: true};
      }
      locationSwitch.setPermission('granted');
      const latitude = precise(fix.latitude);
      const longitude = precise(fix.longitude);
      let place: Place = {};
      // An offline chat sends nothing anywhere: no place-name lookup.
      if ((options.online ?? isOnline)() && !isOfflineChat(chatId)) {
        try {
          place = await reverseGeocode(latitude, longitude, {
            fetchImpl: options.fetchImpl,
            signal: context.signal,
            locale: context.locale,
          });
        } catch {
          // No name: the coordinates still answer the question.
        }
      }
      const name = [
        place.street,
        place.area,
        place.city,
        place.region,
        place.country,
      ]
        .filter((part, index, all) => part && all.indexOf(part) === index)
        .join(', ');
      const time = localTime(context.now, context.timeZone, context.locale);
      return {
        text:
          `Location: ${name || 'address unknown'} ` +
          `(latitude ${latitude}, longitude ${longitude}${accuracyText(fix.accuracy)}). ` +
          `Local time: ${time}${context.timeZone ? ` (${context.timeZone})` : ''}.` +
          (place.city
            ? ` For weather, call the weather tool with place "${place.city}".`
            : ''),
      };
    },
  };
}

function accuracyText(meters?: number): string {
  if (!meters || !(meters > 0)) {
    return '';
  }
  return meters >= 1000
    ? `, accurate to about ${Math.round(meters / 1000)} km`
    : `, accurate to about ${Math.max(10, Math.round(meters / 10) * 10)} m`;
}

let platform: LocationProvider | null = null;

/** iOS: the system's answer so far (`AntiChatNative.locationAuthorization`). */
export async function iosAuthorization(
  RN: any,
): Promise<'granted' | 'denied' | 'unknown'> {
  try {
    const status =
      await RN?.NativeModules?.AntiChatNative?.locationAuthorization?.();
    return status === 'granted' || status === 'denied' ? status : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * The phone's location service. The native module is optional: when the
 * build does not have it, every call answers `unavailable`.
 */
export function platformLocation(): LocationProvider {
  platform ??= {
    async locate() {
      let Geolocation: any;
      let RN: any;
      try {
        RN = require('react-native');
        const loaded = require('@react-native-community/geolocation');
        Geolocation = loaded?.default ?? loaded;
      } catch {
        return {status: 'unavailable'};
      }
      if (!Geolocation?.getCurrentPosition) {
        return {status: 'unavailable'};
      }
      if (RN.Platform.OS === 'android') {
        const permission =
          RN.PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
        const answer = await RN.PermissionsAndroid.request(permission);
        // Android 12+ lets the user grant only the approximate position.
        const coarseOk =
          answer !== RN.PermissionsAndroid.RESULTS.GRANTED &&
          (await RN.PermissionsAndroid.check(
            RN.PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
          ));
        if (answer !== RN.PermissionsAndroid.RESULTS.GRANTED && !coarseOk) {
          return {status: 'denied'};
        }
      }
      return new Promise<LocationFix>(resolve => {
        const read = () =>
          Geolocation.getCurrentPosition(
            (position: any) =>
              resolve({
                status: 'ok',
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy: position.coords.accuracy,
              }),
            // code 1 = PERMISSION_DENIED
            (error: any) =>
              resolve({status: error?.code === 1 ? 'denied' : 'unavailable'}),
            {enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000},
          );
        if (RN.Platform.OS !== 'ios' || !Geolocation.requestAuthorization) {
          read();
          return;
        }
        // The module answers requestAuthorization only when the status
        // changes. Once the user has decided (here, in the + sheet or in
        // Settings) its callbacks never fire and the tool hung until its
        // 60 s timeout: read straight away unless the system has not asked.
        iosAuthorization(RN).then(status => {
          if (status === 'granted') {
            read();
          } else if (status === 'denied') {
            resolve({status: 'denied'});
          } else {
            Geolocation.requestAuthorization(read, () =>
              resolve({status: 'denied'}),
            );
          }
        });
      });
    },
  };
  return platform;
}
