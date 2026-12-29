/**
 * Word lists checked against a message (tool selection, search decision,
 * read-aloud pronunciation, checking web answers). On Hermes `new RegExp`
 * is the cost. On Node, `<bundle> 3000` prints a hash of 3000 random results
 * to compare two versions.
 */
import {
  decideSearch,
  hasFreshTerm,
  hasStableGuard,
} from '../../../src/antichat/engine/search/decision';
import {
  FRESH_TERMS,
  EXTRA_TERMS,
  STABLE_GUARDS,
} from '../../../src/antichat/engine/search/freshTerms';
import {
  matchingTools,
  namesOtherTool,
} from '../../../src/antichat/engine/tools/selection';
import * as G from '../../../src/antichat/engine/search/citations/grounding';
import * as P from '../../../src/antichat/engine/voice/tts/pronunciation';
declare const print: any;
const out = (s: string) =>
  typeof print === 'function' ? print(s) : console.log(s);
let seed = Number((globalThis as any).process?.argv?.[3] ?? 7);
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const frags = [
  ...Object.values(FRESH_TERMS).flat(),
  ...EXTRA_TERMS,
  ...STABLE_GUARDS,
];
const lit = frags
  .flatMap(f => {
    const m = f.match(/^\(?\??:?([^()|\\[\]]+)[|)]/);
    const plain = f
      .replace(/\\[bsdw]\+?|\(\?[:!=<][^)]*\)|[?+*^$]/g, ' ')
      .replace(/[()]/g, '');
    return [...plain.split('|'), plain.replace(/\|.*/, ''), m ? m[1] : 'x'];
  })
  .map(s => s.trim())
  .filter(Boolean);
const names = [
  'calendar',
  'email',
  'timer',
  'weather',
  'unit_converter',
  'calculator',
  'notes.create',
  'gmail_send',
  'spotify',
  'maps',
  'reminder',
  'photo_edit',
  'run-code',
  'translate',
  'files_list',
  'contacts',
  'home_lights',
  'news_feed',
  'stocks',
  'music',
];
const tools: any = names.map((n, i) => ({
  name: n,
  kind: 'local',
  triggers: [n.split(/[_.-]/)[0], 'set ' + n.split('_')[0], 'größe' + i, 'c++'],
  keywords: Array.from({length: 8}, (_, k) =>
    lit[(i * 8 + k) % lit.length].toLowerCase(),
  ).concat(['search', 'time']),
}));
const words = [
  'the',
  'is',
  'What',
  'how',
  'tides',
  'work',
  'ſet',
  's',
  'K',
  'in',
  '2027',
  '3,400',
  'Berlin',
  'Müller',
  'élan',
  'e-email',
  'emails',
  'reactor',
  'İstanbul',
  'ß',
  '$5.2',
  'million',
  'headquarters',
  'Reactor',
  'Nasdaq',
  'API',
  'APIs',
  'SQL',
  'iOS',
  'Dr.',
  'vs',
  'GIF',
  'nginx',
  'x86',
  ...names,
];
const say = (n: number) =>
  Array.from({length: n}, () => {
    let w = rnd() < 0.35 ? pick(lit) : pick(words);
    const r = rnd();
    if (r < 0.1) w = w.toUpperCase();
    else if (r < 0.2) w = w[0].toUpperCase() + w.slice(1);
    else if (r < 0.25) w += 's';
    else if (r < 0.28) w = 'x' + w;
    return w + pick(['', ' ', ' ', '', '. ', ', ', '? ', '!']);
  }).join(pick([' ', ' ', '']));
let h = 0;
const add = (v: any) => {
  const s = JSON.stringify(v) ?? 'u';
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
};
const clock = (globalThis as any).__bench;
const now: () => number = clock.hostNow;
const loaded = now() - clock.startedAt;
const q =
  'Can you explain how the tides work and why there are two high tides a day in most places?';
out('BENCH loading the modules ' + loaded.toFixed(1) + ' ms');
const t0 = now();
hasFreshTerm(q);
decideSearch({userText: q} as any);
out('BENCH first search decision ' + (now() - t0).toFixed(1) + ' ms');
const time = (name: string, f: () => void) => {
  f();
  const a = now();
  for (let i = 0; i < 10; i++) f();
  out('BENCH ' + name + ' ' + ((now() - a) / 10).toFixed(2) + ' ms');
};
time('tool match, 20 tools', () => {
  matchingTools(q, tools);
  namesOtherTool(q, tools);
});
const D = Object.values(P).find(
  (v: any) =>
    typeof v === 'function' &&
    v.prototype &&
    v.prototype.apply &&
    v !== Function,
) as any;
time('pronunciation list made + one sentence', () => {
  new D().apply(q, 'en');
});
const evidence: Record<number, string> = {};
['Siemens', 'Bosch', 'Allianz', 'Airbus', 'Bayer'].forEach((firm, i) => {
  evidence[i + 1] =
    `${firm}, headquartered in Munich, said on ${i + 3} March 2024 that revenue rose to ${61 + i}.8 billion euros. ` +
    'The group expects moderate growth in the following years across its divisions. '.repeat(
      25,
    );
});
const sentences = [
  'Siemens reported revenue of 61.8 billion euros on 3 March 2024',
  'Bosch reported revenue of 62.8 billion euros, the largest increase ever',
  'Allianz expects moderate growth across its divisions in the following years',
  'Airbus may have grown in Toulouse and Hamburg since January 2024',
  'Bayer is headquartered in Munich and expects growth',
  'The latest results of Siemens were better than planned for 2024',
];
const bare = sentences.join('. ') + '.';
const cited = sentences.map((line, i) => `${line} [${(i % 5) + 1}].`).join(' ');
const once = (name: string, run: () => void) => {
  const start = now();
  run();
  out(`BENCH ${name} ${(now() - start).toFixed(0)} ms`);
};
once('checking the 6 citations of a web answer', () =>
  G.applyGrounding(cited, evidence),
);
once('finding sources for 6 uncited sentences', () =>
  G.attachCitations(bare, evidence),
);
const N = Number((globalThis as any).process?.argv?.[2] ?? 0);
for (let i = 0; i < N; i++) {
  const s = say(1 + Math.floor(rnd() * 12)),
    s2 = say(20);
  add([
    hasFreshTerm(s),
    hasStableGuard(s),
    decideSearch({userText: s, knowledgeCutoff: '2025-01'} as any),
    matchingTools(s, tools).map((t: any) => t.name),
    namesOtherTool(s, tools),
  ]);
  const o = new D();
  add([o.apply(s, 'en'), o.apply(s2, 'de')]);
  add(G.unsupported(s, G.normalizeText(s2)));
  const two = {1: s2, 2: `${s} ${say(8)}`};
  add([
    G.applyGrounding(`${s} [2]. ${s2} [1]`, two),
    G.attachCitations(`${s}. ${s2}`, two),
  ]);
}
if (N) {
  out(`N ${N} hash ${h}`);
}
