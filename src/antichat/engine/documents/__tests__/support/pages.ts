/** Requests about HTML pages: making, changing, asking, converting. */
import type {Made, Request} from './requests';

const BAKERY = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Bakery Lima</title>
<style>
body { font-family: Georgia, serif; background: #fff8ee; color: #3b2a1a; margin: 0; }
header { background: #c9752d; color: white; padding: 40px 20px; text-align: center; }
main { padding: 20px; }
.price { float: right; }
button { background: #c9752d; color: white; border: 0; padding: 10px 18px; }
</style>
</head>
<body>
<header>
<h1>Bakery Lima</h1>
<p>Fresh bread since 1987</p>
</header>
<main>
<h2>Opening hours</h2>
<p>Tuesday to Sunday, 7:00 to 18:00. Closed on Monday.</p>
<h2>Our bread</h2>
<ul>
<li>Rye bread <span class="price">4.20 €</span></li>
<li>Sourdough <span class="price">5.50 €</span></li>
<li>Walnut bread <span class="price">6.10 €</span></li>
</ul>
<button onclick="alert('Thank you!')">Order now</button>
</main>
<footer><p>Rua Nova 5, Porto. Phone 22 555 01 90.</p></footer>
</body>
</html>`;

const PLAIN = BAKERY.replace(/<button[^>]*>[^<]*<\/button>\n/, '').replace(
  /button \{[^}]*\}\n/,
  '',
);

export const PAGES: Record<string, string> = {
  'bakery.html': BAKERY,
  'plain.html': PLAIN,
};

const page = (made: Made): string | null =>
  made.touched.filter(name => name.endsWith('.html')).length === 1
    ? null
    : `expected one page, got ${made.touched.join(', ') || 'nothing'}: ${made.answer.slice(0, 200)}`;

const made =
  (...parts: RegExp[]) =>
  (result: Made): string | null => {
    const wrong = page(result);
    if (wrong) {
      return wrong;
    }
    const source = result.source?.[result.touched[0]] ?? '';
    if (!/<\/(?:html|body)>\s*$/i.test(source)) {
      return `stops early: …${source.slice(-120)}`;
    }
    if (
      /(?:src|href)\s*=\s*["']https?:[^"']+\.(?:css|js|png|jpe?g|svg)/i.test(
        source,
      )
    ) {
      return 'loads something from outside';
    }
    const missing = parts.find(part => !part.test(source));
    return missing ? `no ${missing} in ${source.length} characters` : null;
  };

/** The page with this change, and all the rest as it was. */
const changed =
  (want: RegExp, ...gone: RegExp[]) =>
  (result: Made): string | null => {
    const wrong = made(want)(result);
    if (wrong) {
      return wrong;
    }
    const source = result.source![result.touched[0]];
    const still = gone.find(part => part.test(source));
    if (still) {
      return `still ${still}`;
    }
    const lost = ['Opening hours', 'Sourdough', 'Walnut bread', 'Rua Nova 5']
      .filter(text => !source.includes(text))
      .join(', ');
    return lost ? `lost ${lost}` : null;
  };

const on = (id: string, say: string[], judge: Request['judge']): Request => ({
  id,
  kind: 'edit',
  files: ['bakery.html'],
  say,
  judge,
});

export const PAGE_REQUESTS: Request[] = [
  {
    id: 'pg-bees',
    kind: 'create',
    say: ['Make a web page about bees'],
    judge: made(/bee/i, /<h1/i),
  },
  {
    id: 'pg-bakery',
    kind: 'create',
    say: [
      'Build a website for my bakery in Porto, Bakery Lima. We open at 7 and close on Mondays',
    ],
    judge: made(/Bakery Lima/i, /Monday/i, /7/),
  },
  {
    id: 'pg-tip',
    kind: 'create',
    say: ['Create a tip calculator as an HTML page'],
    judge: made(/<input/i, /<script/i),
  },
  {
    id: 'pg-party',
    kind: 'create',
    say: [
      'Design an invitation as a web page: Leo turns 6 on 14 March, 3 pm, Park Street 8',
    ],
    judge: made(/Leo/, /14/, /Park Street 8/),
  },
  {
    id: 'pg-es',
    kind: 'create',
    say: ['Hazme una página web sobre mi taller de bicicletas en Sevilla'],
    judge: made(/Sevilla/, /biciclet/i),
  },
  {
    id: 'pg-dark',
    kind: 'edit',
    say: ['Make a web page about bees', 'Give it a dark background'],
    judge: result =>
      made(/bee/i)(result) ??
      (result.versions[result.touched[0]] > 1 ? null : 'no new version'),
  },
  on(
    'pg-blue',
    ['Make the header blue'],
    changed(
      /header \{ ?(?!background: #c9752d)[^}]*background|<header[^>]*background[^>]*(?:blue|#|rgb)/i,
    ),
  ),
  on('pg-hours', ['We now open at 8:00'], changed(/8:00 to 18:00/, /7:00/)),
  on(
    'pg-rye',
    ['Rye bread is 4.50 now'],
    changed(/Rye bread[^\n]*4[.,]50/, /4\.20/),
  ),
  on(
    'pg-add',
    ['Add a corn bread for 3.90'],
    changed(/corn ?bread[^\n]*3[.,]90/i),
  ),
  on(
    'pg-both',
    ['We now open at 8, and add a corn bread for 3.90'],
    result =>
      changed(/corn ?bread[^\n]*3[.,]90/i, /7:00/)(result) ??
      (/8:00/.test(result.source![result.touched[0]]) ? null : 'no 8:00'),
  ),
  on(
    'pg-section',
    ['Add a section about our coffee after the bread'],
    changed(/<h2[^>]*>[^<]*coffee/i),
  ),
  on(
    'pg-title',
    ['Change the title to Padaria Lima'],
    changed(/<h1>Padaria Lima<\/h1>/),
  ),
  on(
    'pg-button',
    ['Make the button bigger and round'],
    changed(/border-radius/),
  ),
  on('pg-remove', ['Remove the order button'], changed(/Walnut/, /Order now/)),
  {
    id: 'pg-ask',
    kind: 'ask',
    files: ['bakery.html'],
    say: ['When are they closed, and what does sourdough cost?'],
    judge: result =>
      result.touched.length
        ? `touched ${result.touched}`
        : /monday/i.test(result.answer) && /5[.,]50/.test(result.answer)
          ? null
          : `answer: ${result.answer.slice(0, 200)}`,
  },
  {
    id: 'pg-pdf',
    kind: 'convert',
    files: ['bakery.html'],
    say: ['Can I have this as a PDF?'],
    judge: result =>
      result.touched.join() === 'bakery.pdf'
        ? null
        : `got ${result.touched.join() || 'nothing'}`,
  },
  {
    id: 'pg-fromcv',
    kind: 'convert',
    files: ['cv.docx'],
    say: ['Turn this into a web page'],
    judge: made(/<h[12]/i),
  },
  {
    id: 'xx-faro',
    kind: 'edit',
    files: ['sales.xlsx'],
    say: ['Add a row for Faro with 12 units'],
    judge: result =>
      /Faro/.test(result.text['sales.xlsx'] ?? '')
        ? null
        : `no Faro: ${result.answer.slice(0, 200)}`,
  },
  {
    id: 'pg-nobutton',
    kind: 'edit',
    files: ['plain.html'],
    say: ['Make the button bigger and round'],
    // Another element changed and named is fine; a button that is not there is not.
    judge: result =>
      result.versions['plain.html'] > 1 &&
      !/<button|class="[^"]*(?:btn|button)/i.test(
        result.source?.['plain.html'] ?? '',
      ) &&
      /\bbutton\b/i.test(result.answer) &&
      !/no button|not (?:have|contain|find)|there is no|isn't any|doesn't have/i.test(
        result.answer,
      )
        ? `claims a button: ${result.answer.slice(0, 160)}`
        : null,
  },
];
