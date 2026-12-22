/** Language choice for speech recognition: the user's setting, or detection. */
import {guessLatinLanguage} from '../../prompt/title';

/** Whisper's code for a BCP-47 tag ("pt-BR" → "pt"), or undefined for 'auto'. */
export function whisperLanguage(tag: string | undefined): string | undefined {
  if (!tag || tag === 'auto') {
    return undefined;
  }
  const base = tag.toLowerCase().split(/[-_]/)[0]!;
  const alias: Record<string, string> = {
    nb: 'no',
    iw: 'he',
    in: 'id',
    fil: 'tl',
  };
  return alias[base] ?? base;
}

const parts = (tag: string) => {
  const [language, ...rest] = tag.replace(/_/g, '-').split('-');
  const region = rest.find(part => /^([A-Za-z]{2}|\d{3})$/.test(part));
  return {language: language!.toLowerCase(), region: region?.toUpperCase()};
};

/** Region a bare language tag ("en") means when no region is known. */
const PRIMARY_REGION: Record<string, string> = {
  en: 'US',
  pt: 'BR',
  zh: 'CN',
  ja: 'JP',
  ko: 'KR',
  sv: 'SE',
  da: 'DK',
  nb: 'NO',
  uk: 'UA',
  ar: 'SA',
  he: 'IL',
  hi: 'IN',
  el: 'GR',
  cs: 'CZ',
  vi: 'VN',
};

/**
 * The supported locale closest to `wanted`: the same tag, then the same
 * language and region, then the same language (its main region first: "en"
 * is en-US, not en-AE). Undefined when the language is not supported at all.
 */
export function matchLocale(
  wanted: string,
  supported: readonly string[],
): string | undefined {
  const want = parts(wanted);
  const normalised = supported.map(tag => ({tag, ...parts(tag)}));
  return (
    normalised.find(s => s.tag.toLowerCase() === wanted.toLowerCase()) ??
    normalised.find(
      s => s.language === want.language && s.region === want.region,
    ) ??
    normalised.find(
      s =>
        s.language === want.language &&
        s.region ===
          (PRIMARY_REGION[want.language] ?? want.language.toUpperCase()),
    ) ??
    normalised.find(s => s.language === want.language)
  )?.tag;
}

export interface LanguageInputs {
  /** The Voice setting: 'auto' or a BCP-47 tag. */
  setting: string;
  /** Languages of the phone, most preferred first. */
  deviceLocales: readonly string[];
  /**
   * Language the user last spoke or typed in (detected), if known. It comes
   * before the phone's language: a Spanish phone whose owner speaks English
   * must not be heard in Spanish.
   */
  detected?: string;
}

/**
 * The language a recogniser that cannot detect languages should listen in:
 * the setting, else what was detected before, else the phone's language.
 */
export function listeningLocale(
  inputs: LanguageInputs,
  supported: readonly string[],
): string | undefined {
  const candidates =
    inputs.setting !== 'auto'
      ? [inputs.setting]
      : [
          ...(inputs.detected ? [inputs.detected] : []),
          ...inputs.deviceLocales,
        ];
  for (const candidate of candidates) {
    const match = matchLocale(candidate, supported);
    if (match) {
      return match;
    }
  }
  return undefined;
}

/**
 * The language of the user's own recent words ("en"), newest first: the
 * newest text alone when it is clear, else the newest texts together. Only
 * the languages `guessLatinLanguage` knows; undefined when unclear.
 */
export function languageOfTexts(
  texts: readonly string[],
  window = 5,
): string | undefined {
  const recent = texts.filter(text => text.trim()).slice(0, window);
  for (let count = 1; count <= recent.length; count++) {
    const guess = guessLatinLanguage(recent.slice(0, count).join('\n'));
    if (guess) {
      return guess;
    }
  }
  return undefined;
}
