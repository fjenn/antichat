/**
 * Changes to an HTML page. The model sees the source as numbered lines and
 * names what changes; everything it does not name stays to the letter.
 */
import {htmlToText} from '../../files/extract/text';
import {EditError} from './package';

export const isPage = (name: string): boolean => /\.html?$/i.test(name);

const BLOCK =
  'html|head|body|title|meta|link|style|script|div|section|article|header|footer|main|nav|aside|h[1-6]|p|ul|ol|li|table|thead|tbody|tr|td|th|form|button|img|svg|figure';

/** The source in lines one can point at; a page squeezed into one line too. */
export function pageLines(source: string): string[] {
  return source
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap(line =>
      line.length < 300
        ? [line]
        : line
            .replace(new RegExp(`(?<=>)\\s*(?=</?(?:${BLOCK})\\b)`, 'gi'), '\n')
            .replace(/(?<=\})(?=\s*[.#@a-z*:][^{};]*\{)/gi, '\n')
            .split('\n'),
    );
}

/** ``` fences around it and a sentence before it are not part of a page. */
export function pageIn(text: string): string {
  const fenced = /```(?:html|xml)?[ \t]*\n([\s\S]*?)(?:\n```|$)/i.exec(text);
  const body = fenced && /<\w/.test(fenced[1]) ? fenced[1] : text;
  const start = body.search(/<!doctype|<html\b|<head\b/i);
  const end = body.toLowerCase().lastIndexOf('</html>');
  return body
    .slice(Math.max(0, start), end > start ? end + '</html>'.length : undefined)
    .trim();
}

export const looksLikePage = (text: string): boolean =>
  /<(?:!doctype|html|head|body|style|script|div|section|main|header|article|h[1-6]|p|ul|table|svg)\b[^>]*>/i.test(
    text,
  );

const opens = (page: string, tag: string) =>
  (page.match(new RegExp(`<${tag}(?![\\w-])`, 'gi'))?.length ?? 0) -
  (page.match(new RegExp(`</${tag}\\s*>`, 'gi'))?.length ?? 0);

/** Ends that were forgotten are put there; half a script does nothing. */
export function closed(source: string): string {
  if (opens(source, 'script') > 0) {
    throw new EditError(
      'the page stops in the middle of its script and would not work. Call create_file again with a much simpler page: little CSS and a short script',
    );
  }
  let out = source;
  for (const tag of ['style', 'body', 'html']) {
    if (opens(out, tag) > 0) {
      out += `\n</${tag}>`;
    }
  }
  return out;
}

const squeezed = (value: string) =>
  new RegExp(
    value
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+'),
    'gi',
  );
const short = (value: string) => {
  const one = (htmlToText(value) || value)
    .replace(/^\s*(?:#{1,6}|[-*•])\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  return one.length > 80 ? `${one.slice(0, 80)}…` : one;
};

const RULE = /([^{}<>;]+)\{([^{}]*)\}/g;
const declarations = (body: string) =>
  body
    .split(';')
    .map(part => /^\s*([\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(part))
    .filter(part => !!part)
    .map(part => [part[1].toLowerCase(), part[2]] as const);
/** "#body" and ".header" are written for body and header. */
const tagOf = (selector: string) =>
  /^[.#]+(?:body|html|header|footer|main|nav|button|h[1-6]|p|a|ul|li|table)$/i.test(
    selector,
  )
    ? selector.replace(/^[.#]+/, '')
    : selector;

/**
 * A style rule quoted wrongly still names what it is for: its new values go
 * into the rule of that name.
 */
function styled(source: string, find: string, replace: string): string | null {
  if (!/\{[^{}]*\}/.test(find) || /<\/?(?!style)\w[^{]*>/i.test(replace)) {
    return null;
  }
  const bare = (text: string) =>
    text.replace(/<\/?style[^>]*>/gi, '').replace(/^\s*</, '');
  const old = new Map(
    [...bare(find).matchAll(RULE)].map(rule => [
      rule[1].trim(),
      new Map(declarations(rule[2])),
    ]),
  );
  let out = source;
  let done = 0;
  for (const rule of bare(replace).matchAll(RULE)) {
    const named = rule[1].trim();
    const fresh = declarations(rule[2]).filter(
      ([key, value]) => old.get(named)?.get(key) !== value,
    );
    const at = [...out.matchAll(RULE)].find(
      one =>
        one[1].trim() === named ||
        one[1].trim().toLowerCase() === tagOf(named).toLowerCase(),
    );
    if (!at || !fresh.length) {
      continue;
    }
    const kept = declarations(at[2]).filter(
      ([key]) =>
        !fresh.some(
          ([name]) =>
            name === key ||
            (name === 'background-color' && key === 'background') ||
            (name === 'background' && key === 'background-color'),
        ),
    );
    const body = [...kept, ...fresh]
      .map(([key, value]) => `${key}: ${value};`)
      .join(' ');
    const start = at.index + at[0].indexOf('{');
    out = `${out.slice(0, start)}{ ${body} }${out.slice(at.index + at[0].length)}`;
    done++;
  }
  return done ? out : null;
}

/** What one can read of the page, and where each letter stands in it. */
function visible(source: string): {text: string; at: number[]} {
  let text = '';
  const at: number[] = [];
  const from = Math.max(0, source.search(/<body\b/i));
  const tags = /<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]+>/gi;
  tags.lastIndex = from;
  let i = from;
  const take = (end: number) => {
    for (; i < end; i++) {
      const space = /\s/.test(source[i]);
      if (!space || (text && !text.endsWith(' '))) {
        text += space ? ' ' : source[i];
        at.push(i);
      }
    }
  };
  for (let tag = tags.exec(source); tag; tag = tags.exec(source)) {
    take(tag.index);
    i = tag.index + tag[0].length;
  }
  take(source.length);
  return {text, at};
}

/**
 * "Rye bread 4.20 €" although the price has a <span> of its own: only the
 * part that differs is put in, so the tags around it stay.
 */
function asRead(source: string, find: string, replace: string): string | null {
  const plain = (text: string) =>
    (/<\w/.test(text) ? htmlToText(text) : text)
      .replace(/^\s*[-*•]\s+/, '')
      .replace(/\s+/g, ' ')
      .trim();
  const tags = (text: string) => text.match(/<\/?\w+/g)?.join() ?? '';
  if (/<\w/.test(replace) && tags(find) !== tags(replace)) {
    return null;
  }
  const [was, now] = [plain(find), plain(replace)];
  const {text, at} = visible(source);
  const start = was ? text.indexOf(was) : -1;
  if (start < 0 || text.indexOf(was, start + 1) >= 0) {
    return null;
  }
  let head = 0;
  while (head < was.length && head < now.length && was[head] === now[head]) {
    head++;
  }
  let tail = 0;
  while (
    tail < was.length - head &&
    tail < now.length - head &&
    was[was.length - 1 - tail] === now[now.length - 1 - tail]
  ) {
    tail++;
  }
  const first = start + head;
  const last = start + was.length - tail;
  const from = first < last ? at[first] : at[first - 1] + 1;
  const to = first < last ? at[last - 1] + 1 : from;
  return /[<>]/.test(source.slice(from, to))
    ? null
    : source.slice(0, from) +
        now.slice(head, now.length - tail) +
        source.slice(to);
}

/**
 * "<body style='background: white'>" for a page whose body has no such
 * style: there is one body, so the new look is put on it.
 */
function tagged(source: string, find: string, replace: string): string | null {
  const open = /^<([a-z][\w-]*)\b[^>]*>/i;
  const [was, now] = [open.exec(find.trim()), open.exec(replace.trim())];
  const look = now && /\sstyle\s*=\s*("[^"]*"|'[^']*')/i.exec(now[0])?.[1];
  if (
    !was ||
    !now ||
    !look ||
    was[1].toLowerCase() !== now[1].toLowerCase() ||
    find.trim().slice(was[0].length).trim() !==
      replace.trim().slice(now[0].length).trim()
  ) {
    return null;
  }
  const all = [
    ...source.matchAll(new RegExp(`<${now[1]}(?![\\w-])[^>]*>`, 'gi')),
  ];
  if (all.length !== 1) {
    return null;
  }
  const [tag] = all[0];
  const old = /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  const styles = new Map([
    ...declarations(old?.[1] ?? old?.[2] ?? ''),
    ...declarations(look.slice(1, -1)),
  ]);
  const quote = look[0];
  const next = `${tag
    .replace(old?.[0] ?? '', '')
    .replace(/\s*\/?>$/, '')} style=${quote}${[...styles]
    .map(([key, value]) => `${key}: ${value}`)
    .join('; ')}${quote}>`;
  return `${source.slice(0, all[0].index)}${next}${source.slice(all[0].index + tag.length)}`;
}

/**
 * Pictures and scripts from elsewhere do not show without a connection, and
 * a model makes their addresses up. Those the user named stay.
 */
export function withoutOutside(page: string, asked: string): string {
  const named = (tag: string) => {
    const url = /(?:src|href)\s*=\s*["']?((?:https?:)?\/\/[^"'\s>]+)/i.exec(
      tag,
    );
    return !url || asked.includes(url[1]);
  };
  return page
    .replace(/<script\b[^>]*\bsrc\s*=[^>]*>\s*<\/script>/gi, tag =>
      named(tag) ? tag : '',
    )
    .replace(/<(?:img|link)\b[^>]*>/gi, tag => (named(tag) ? tag : ''));
}

/** "This page was created without any specific content instructions." */
const ABOUT_ITSELF =
  /(?<=>|[.!?]\s)[^<>.!?]*(?:\b(?:created|made|generated|written|built|designed)\b[^<>.!?]{0,40}\bwithout\b[^<>.!?]{0,30}\b(?:instructions?|content|details|information|topic|input)\b|\bno (?:specific |contact |further |real )?(?:details|information|content|instructions?|topic|input)(?: (?:was|were|have been|has been))? (?:provided|given|specified|supplied)\b|\b(?:automatically generated|as an ai\b|placeholder (?:information|text|content))\b)[^<>.!?]*[.!?:]?\s*/giu;

const TABLE_LOOK =
  'table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #ddd;padding:8px 10px;text-align:left}th{background:#f2f2f2;font-weight:600}';

/**
 * What the app adds to a new page: no words about how it was asked for, and
 * a table that looks like one when the model gave it no style.
 */
export function finishedPage(page: string): string {
  let out = page
    .replace(
      /(<(?:p|li|span|small|footer|div)\b[^>]*>)([^<]*)/gi,
      (_, tag, text) => tag + `>${text}`.replace(ABOUT_ITSELF, '').slice(1),
    )
    .replace(/<(p|li|span|small)\b[^>]*>\s*<\/\1>\s*/gi, '');
  const style = (/<style\b[^>]*>([\s\S]*?)<\/style>/i.exec(out) ?? [])[1] ?? '';
  if (
    /<table\b/i.test(out) &&
    !/(?:^|[}\s,>])(?:table|td|th)\b[^{}]*\{/i.test(style)
  ) {
    out = /<\/style>/i.test(out)
      ? out.replace(/<\/style>/i, `${TABLE_LOOK}</style>`)
      : /<\/head>/i.test(out)
        ? out.replace(/<\/head>/i, `<style>${TABLE_LOOK}</style></head>`)
        : `<style>${TABLE_LOOK}</style>${out}`;
  }
  return out;
}

const CONTACT =
  /[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d ().-]{7,}\d|\[(?:insert\w*|inser\w*|ins[ée]rer|introduc\w*|your|tu|su|seu|sua|votre|ihre|add|enter|phone|e-?mail|address|contact)\b[^\]<]*\]|\b(?:can(?:not|'t)|unable to) (?:provide|share|give)\b[^<]*\bcontact/gi;
const STREET =
  /[ \t]*[-–|·,]?[ \t]*\b(?:Rua|Rue|Calle|Carrer|Via|Viale|Avenida|Avenue|Av\.|Praça|Plaza|Plaça|Largo|Travessa|Straße|Strasse|Weg|Laan|Straat)\s+(?:[\p{L}'.-]+\s+){0,4}\d{1,4}\w?(?:,[ \t]*[\p{L}\d -]{2,30}){0,3}\.?|[ \t]*[-–|·,]?[ \t]*\b\d{1,5}\s+(?:[\p{Lu}][\p{L}'.-]*\s+){1,3}(?:Street|St\.?|Road|Rd\.?|Avenue|Ave\.?|Lane|Ln\.?|Drive|Dr\.?|Boulevard|Blvd\.?|Way|Place)(?![\p{L}])(?:,[ \t]*[\p{L}\d -]{2,30}){0,3}\.?/gu;
/** 2026-12-22, 22.12.2026, 2020 - 2024: dates and years, not phone numbers. */
const DATE_LIKE =
  /^(?:\d{4}[-.]\d{1,2}[-.]\d{1,2}|\d{1,2}[-.]\d{1,2}[-.]\d{2,4}|\d{4}\s*[-.]\s*\d{4})(?:\s+\d{1,2})?$/;
const BLOCKS = 'li|p|a|span|address|dd|dt|tr';
const INNERMOST = new RegExp(
  `<(${BLOCKS})\\b[^>]*>(?:(?!<(?:${BLOCKS}|ul|ol|div|section|table)\\b)[\\s\\S])*?<\\/\\1>`,
  'gi',
);

/**
 * Phone numbers, e-mail addresses and "[Insert phone]" a small model made up
 * for a new page: the line that holds them goes. What the user wrote, or what
 * is in the chat, stays.
 */
export function withoutMadeUpContacts(page: string, known: string): string {
  const digits = (text: string) => text.replace(/\D/g, '');
  const knownDigits = digits(known);
  const lowerKnown = known.toLowerCase();
  // What is shown and where a link goes; not a form field's example.
  const shown = (element: string) =>
    element
      .replace(
        /<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*))[^>]*>/gi,
        (_tag, double = '', single = '', bare = '') =>
          ` ${double || single || bare} `,
      )
      .replace(/<[^>]*>/g, ' ');
  const madeUp = (element: string) =>
    (shown(element).match(CONTACT) ?? []).some(found =>
      /\d/.test(found) && !found.includes('@') && !found.startsWith('[')
        ? digits(found).length >= 8 &&
          !DATE_LIKE.test(found.trim()) &&
          !knownDigits.includes(digits(found))
        : !lowerKnown.includes(found.toLowerCase()),
    );
  const [head, body] = splitAtBody(page);
  let out = body;
  // "© Bakery Lima. Rua Nova 5, Porto.": a street the user never named.
  out = out.replace(STREET, found =>
    lowerKnown.includes(
      found
        .trim()
        .replace(/^[-–|·,.\s]+/, '')
        .split(',')[0]
        .toLowerCase(),
    )
      ? found
      : '',
  );
  // "7:00 - [Insert closing time]": only the gap goes, the line stays.
  out = out.replace(
    /\s*[-–—:,]?\s*\[(?:insert|inser|ins[ée]rer|introduc|your|tu|su|seu|sua|add|enter)\w*\b([^\]<]*)\]/gi,
    (all, rest: string) =>
      /phone|mail|address|contact|tel[ée]f|correo|direcci|n[úu]mero|number|morada|endere/i.test(
        rest,
      )
        ? all
        : '',
  );
  // "<strong>Phone:</strong> +351 123 456 789<br>" written straight in a box.
  out = out.replace(
    />(\s*(?:<(strong|b|span|em)\b[^>]*>[^<]{0,40}<\/\2>\s*)?[^<>]*(?:<a\b[^>]*>[^<]*<\/a>)?[^<>]*(?:<br\s*\/?>)?)/gi,
    (all, line: string) => (line.trim() && madeUp(line) ? '>' : all),
  );
  // The "Phone:" that is left with nothing after it.
  // "<strong><em>Email:</em></strong> <strong>Website:</strong> …": also
  // when the next label follows it.
  const LABEL =
    '<(strong|b|em|i)>(?:<(?:strong|b|em|i)>)?[^<]{1,30}:\\s*(?:<\\/(?:strong|b|em|i)>)?<\\/\\1>';
  out = out.replace(
    new RegExp(
      `(?:[^\\s<>\\w]{1,3}\\s*)?${LABEL}\\s*(?=<\\/(?:p|li|div|dd|em|span)>|<(?:strong|b|em|i)>(?:<(?:strong|b|em|i)>)?[^<]{1,30}:)`,
      'gi',
    ),
    '',
  );
  out = out.replace(/<(p|li|span|dd|dt|a|address)\b[^>]*>\s*<\/\1>/gi, '');
  for (let round = 0; round < 3; round++) {
    out = out.replace(INNERMOST, element => (madeUp(element) ? '' : element));
  }
  out = out.replace(/<div\b[^>]*>\s*<\/div>/gi, '');
  out = out
    .replace(
      /<(ul|ol|tbody|table)\b[^>]*>\s*(?:<tbody>\s*<\/tbody>\s*)?<\/\1>/gi,
      '',
    )
    .replace(
      /<(section|div|footer)\b[^>]*>\s*<h[1-6]\b[^>]*>[^<]*<\/h[1-6]>\s*<\/\1>/gi,
      '',
    );
  return head + out;
}

const splitAtBody = (page: string): [string, string] => {
  const at = page.search(/<body\b/i);
  return at < 0 ? ['', page] : [page.slice(0, at), page.slice(at)];
};

const VOID =
  /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|path|circle|rect|line|ellipse|polygon|polyline|stop|use)$/;

const said = (edit: Record<string, unknown>, keys: string[]) =>
  keys.map(key => edit[key]).find(value => typeof value === 'string') as
    | string
    | undefined;

/** "8:00 to 18:00" to add after "7:00 to 18:00" is the same line, changed. */
function isCopy(find: string, add: string): boolean {
  const named = (text: string) =>
    words(text)
      .filter(word => /\p{L}/u.test(word))
      .join(' ')
      .toLowerCase();
  // "Rye bread 4.50" after "Rye bread 4.20": the price has changed.
  if (named(find) && named(find) === named(add)) {
    return true;
  }
  const count = words(find).length;
  return (
    count >= 5 &&
    wordsLost(find, add).length / count <= 0.2 &&
    words(add).length <= count + 2
  );
}

/** The whole new list given for "<ul>" or "</ul>" takes the old one's place. */
function wholeFor(
  source: string,
  find: string,
  replace: string,
): string | null {
  const tag = /^\s*<\/?([a-z][\w-]*)[^>]*>\s*$/i.exec(find)?.[1];
  if (!tag || !new RegExp(`^\\s*<${tag}(?![\\w-])`, 'i').test(replace)) {
    return null;
  }
  const found = [
    ...source.matchAll(
      new RegExp(`<${tag}(?![\\w-])[^>]*>[\\s\\S]*?</${tag}>`, 'gi'),
    ),
  ];
  if (
    found.length !== 1 ||
    !words(found[0][0]).length ||
    wordsLost(found[0][0], replace).length
  ) {
    return null;
  }
  const full = opens(replace, tag) > 0 ? `${replace}</${tag}>` : replace;
  const at = found[0].index;
  return source.slice(0, at) + full + source.slice(at + found[0][0].length);
}

const styles = (page: string) =>
  [...page.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map(found => found[1])
    .join('\n');
const markup = (page: string) =>
  page.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/\s+/g, ' ');
const classesIn = (css: string) =>
  new Set(
    [...css.matchAll(/\.(-?[_a-z][\w-]*)(?=[^{}]*\{)/gi)].map(
      found => found[1],
    ),
  );

/** Styles that were added for classes nothing on the page has. */
function unusedClasses(before: string, after: string): string[] {
  if (markup(before) !== markup(after)) {
    return [];
  }
  const old = classesIn(styles(before));
  const used = new Set(
    [...after.matchAll(/\bclass\s*=\s*["']([^"']*)["']/gi)].flatMap(found =>
      found[1].split(/\s+/),
    ),
  );
  const fresh = [...classesIn(styles(after))].filter(name => !old.has(name));
  return fresh.length && fresh.every(name => !used.has(name)) ? fresh : [];
}

export function editPage(
  original: string,
  given: unknown,
): {source: string; changes: string[]; missing: string[]} {
  const source = pageLines(original).join('\n');
  const edits = (Array.isArray(given) ? given : [given]).filter(
    (edit): edit is Record<string, unknown> =>
      !!edit && typeof edit === 'object',
  );
  if (!edits.length) {
    throw new EditError('"edits" is empty');
  }
  const changes: string[] = [];
  const missing: string[] = [];
  let out = source;
  /** The last piece that was found: what is new may belong after it. */
  let last = '';
  for (const edit of edits) {
    const raw = said(edit, ['find', 'old', 'search']) ?? '';
    const clean = (text?: string) =>
      (raw && source.includes(raw)
        ? text
        : // Escaped twice.
          text?.replace(/\\n(?=\s*<)/g, '\n').replace(/\\(?=[<>/"'])/g, '')
      )?.replace(/\}?\s*,\s*\{\s*"?find"?\s*:?\s*"?$/, '');
    // "<ul" means the whole tag.
    const find = (clean(raw) ?? '').replace(
      /^\s*<\/?[a-z][\w-]*$/i,
      tag =>
        new RegExp(`${tag.trim()}(?![\\w-])[^>]*>`, 'i').exec(out)?.[0] ?? tag,
    );
    let replace = clean(said(edit, ['replace', 'new', 'html', 'text']));
    let add = clean(said(edit, ['add', 'insert', 'after']))?.trim();
    if (add && add !== find.trim() && !replace?.trim()) {
      if (isCopy(find, add)) {
        replace = add;
      } else {
        const at = find.trim() ? out.lastIndexOf(find) : -1;
        add = add.startsWith(find.trim())
          ? add.slice(find.trim().length).trim()
          : add;
        if (at >= 0 && add) {
          if (/<\/li>\s*$/i.test(find) && !/<li\b/i.test(add)) {
            add = `<li>${add}</li>`;
          }
          // A list item goes into its list, not after it.
          const before =
            /^\s*<\/(?:ul|ol|table|tbody|body|html|main)>\s*$/i.test(find) &&
            !/^<(?:script|style)/i.test(add);
          const end = before ? at : at + find.length;
          out = before
            ? `${out.slice(0, end)}${add}\n${out.slice(end)}`
            : `${out.slice(0, end)}\n${add}${out.slice(end)}`;
          changes.push(`added "${short(add)}"`);
          last = add;
          continue;
        }
        replace = `${find}\n${add}`;
      }
    } else if (add && replace?.trim() && add !== find.trim()) {
      replace = `${replace}\n${add}`;
    }
    const all = replace ? wholeFor(out, find, replace) : null;
    if (all) {
      changes.push(`"${short(find)}" → "${short(replace!)}"`);
      out = all;
      continue;
    }
    if (replace && opens(replace, 'style') > 0 && !/<style/i.test(find)) {
      replace += '\n</style>';
    }
    if (!find.trim() || replace === undefined) {
      throw new EditError(
        'every edit needs "find" (what stands in the page now) and "replace" (what stands there instead)',
      );
    }
    if (find.trim() === replace.trim()) {
      // A new element given as if it stood there: it goes after the one
      // named before it.
      if (out.includes(find)) {
        last = find;
      } else if (last && /^\s*<(\w+)[\s\S]*<\/\1>\s*$/.test(find)) {
        out = out.replace(last, () => `${last}\n${find.trim()}`);
        changes.push(`added "${short(find)}"`);
        last = find.trim();
      }
      continue;
    }
    const before = out;
    out = out.includes(find)
      ? out.split(find).join(replace)
      : out.replace(squeezed(find), () => replace);
    if (out === before) {
      out =
        styled(out, find, replace) ??
        tagged(out, find, replace) ??
        asRead(out, find, replace) ??
        out;
    }
    if (out === before) {
      missing.push(short(find));
      continue;
    }
    last = out.includes(replace) ? replace : last;
    changes.push(
      short(replace) === short(find)
        ? `changed how "${short(find)}" looks`
        : short(replace)
          ? `"${short(find)}" → "${short(replace)}"`
          : `removed "${short(find)}"`,
    );
    // The name of the tab and the title on the page are one to the reader.
    const title = /^\s*<title>([^<]+)<\/title>\s*$/i.exec(find)?.[1].trim();
    const next = /<title>([^<]+)<\/title>/i.exec(replace)?.[1].trim();
    if (title && next) {
      out = out.replace(
        /(<h1\b[^>]*>)([^<]+)(<\/h1>)/gi,
        (whole, open, text, close) =>
          text.trim() === title ? `${open}${next}${close}` : whole,
      );
    }
  }
  if (missing.length && !changes.length) {
    throw new EditError(
      `"${missing[0]}" is not in the page. Copy a short piece exactly as it stands there, with its tags`,
    );
  }
  if (out.trim() === source.trim()) {
    throw new EditError(
      'the page already is like that: nothing would change. "find" and "replace" have to differ',
    );
  }
  const named = new Set(
    (`${source}${out}`.match(/<\/?[a-z][\w-]*/gi) ?? []).map(tag =>
      tag.replace(/^<\/?/, '').toLowerCase(),
    ),
  );
  for (const tag of named) {
    if (!VOID.test(tag) && opens(out, tag) !== 0 && opens(source, tag) === 0) {
      throw new EditError(
        `that would leave a <${tag}> without its other end. "find" and "replace" need whole elements, from <${tag}> to </${tag}>`,
      );
    }
  }
  const unseen = unusedClasses(source, out);
  if (unseen.length) {
    throw new EditError(
      `nothing on the page has the class "${unseen[0]}", so nothing would look different. If the page has no such thing, tell the user so`,
    );
  }
  return {source: out, changes, missing};
}

const words = (page: string) => htmlToText(page).match(/[\p{L}\p{N}]+/gu) ?? [];

/** The words one could read on the page before and cannot any more. */
export function wordsLost(before: string, after: string): string[] {
  const left = new Map<string, number>();
  for (const word of words(after)) {
    left.set(word, (left.get(word) ?? 0) + 1);
  }
  return words(before).filter(word => {
    const count = left.get(word) ?? 0;
    left.set(word, count - 1);
    return count <= 0;
  });
}

/** How much of what one can read on the page is still there: 1 is all. */
export function textKept(before: string, after: string): number {
  const was = words(before).length;
  return was ? 1 - wordsLost(before, after).length / was : 1;
}
