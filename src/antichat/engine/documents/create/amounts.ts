/** Amounts as people write them, and back. */

/** "1,234.50", "1.234,50", "1234.5" → a number, or null when it is none. */
export function readNumber(text: string): number | null {
  const t = text.trim();
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(t) && t.replace(/\D/g, '').length <= 15) {
    return Number(t);
  }
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) {
    return Number(t.replace(/,/g, ''));
  }
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t) || /^-?\d+,\d{2}$/.test(t)) {
    return Number(t.replace(/\./g, '').replace(',', '.'));
  }
  return null;
}

const PARTS =
  /^([-–]?\s*(?:[$€£¥₹]|[A-Z]{3}(?=\s?\d))?\s*)([-–]?\d[\d.,]*)(\s*(?:[$€£¥₹]|[A-Z]{3}|kr|zł)?)$/;

/** The number in "€1,200", "1.200,50 €", "USD 40"; null for other text. */
export function amountOf(text: string): number | null {
  const parts = PARTS.exec(text.trim());
  const value = parts && readNumber(parts[2].replace('–', '-'));
  return parts && value !== null
    ? /[-–]/.test(parts[1])
      ? -value!
      : value
    : null;
}

/** `value` written the way `sample` is. */
export function sameStyle(value: number, sample: string): string {
  const parts = PARTS.exec(sample.trim());
  const number = parts?.[2] ?? '';
  const comma = /,\d{1,2}$/.test(number) || /^\d{1,3}(\.\d{3})+$/.test(number);
  const typed = /[.,](\d{1,2})$/.exec(number)?.[1].length ?? 0;
  const decimals = Math.max(typed, Number.isInteger(value) ? 0 : 2);
  const [whole, rest] = Math.abs(value).toFixed(decimals).split('.');
  const groups =
    /\d[.,]\d{3}(?!\d)/.test(number) ||
    (!!parts?.[1].trim() && whole.length > 3)
      ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, comma ? '.' : ',')
      : whole;
  const sign = value < 0 ? '-' : '';
  return `${sign}${(parts?.[1] ?? '').replace(/[-–]/, '')}${groups}${rest ? (comma ? ',' : '.') + rest : ''}${parts?.[3] ?? ''}`;
}

export const columnLetters = (column: number): string => {
  let out = '';
  for (let left = column; left > 0; left = Math.floor((left - 1) / 26)) {
    out = String.fromCharCode(65 + ((left - 1) % 26)) + out;
  }
  return out;
};

/**
 * "23:00", "7:30 am", "11 PM", "23h15" → the part of a day Excel stores, and
 * whether it was written with am/pm; null for anything else.
 */
export function timeOf(text: string): {value: number; twelve: boolean} | null {
  const time =
    /^(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?(?::(\d{2}))?\s*([ap])\.?\s*m\.?$|^(\d{1,2})\s*[:h]\s*(\d{2})(?::(\d{2}))?$/i.exec(
      text.trim(),
    );
  if (!time) {
    return null;
  }
  const twelve = !!time[4];
  let hours = Number(twelve ? time[1] : time[5]);
  const minutes = Number((twelve ? time[2] : time[6]) ?? 0);
  const seconds = Number((twelve ? time[3] : time[7]) ?? 0);
  if (twelve) {
    if (hours < 1 || hours > 12) {
      return null;
    }
    hours = (hours % 12) + (/p/i.test(time[4]) ? 12 : 0);
  }
  if (hours > 24 || minutes > 59 || seconds > 59) {
    return null;
  }
  return {
    value: ((hours % 24) * 3600 + minutes * 60 + seconds) / 86_400,
    twelve,
  };
}
