/** Web pages: who asks for one, how it is changed, and how it is shown. */
import {createFile} from '../create';
import {
  closed,
  editPage,
  looksLikePage,
  pageIn,
  textKept,
  withoutMadeUpContacts,
  withoutOutside,
} from '../edit/page';
import {asksForFile, asksForPage} from '../intent';
import {readingPage, safePage, viewKindOf} from '../view';
import {PAGES} from './support/pages';

const BAKERY = PAGES['bakery.html'];
const edit = (...edits: Array<[string, string]>) =>
  editPage(
    BAKERY,
    edits.map(([find, replace]) => ({find, replace})),
  );

describe('who asks for a page', () => {
  it.each([
    'Make a web page about bees',
    'Build a website for my bakery',
    'build me a simple landing page for my app',
    'Create a tip calculator as an HTML page',
    'Design an invitation as a web page',
    'Turn this into a web page',
    'Can I have this as a web page?',
    'code an html file with a timer',
    'Write an HTML file that shows a clock',
    'Hazme una página web sobre mi taller',
    'Erstelle eine Webseite über Bienen',
    'Crée une page web pour mon café',
    'I need a website for my wedding',
  ])('%s', text => {
    expect(asksForPage(text)).toBe(true);
    expect(asksForFile(text)).toBe(true);
  });
  it.each([
    'How do I make a website?',
    'What is a web page?',
    'Write a review of my website',
    'Make a list of websites about bees',
    'Write an email to my website designer',
    'Create a Word document about web pages',
    'Make a presentation about our new website',
    'Make a budget for the website',
    'Summarise this web page',
    'Make a PDF from this web page',
    'Is it hard to build a website?',
    'Create an Excel sheet with website traffic',
    'Turn this web page into a PDF',
    'Write a short text for my website',
  ])('not: %s', text => {
    expect(asksForPage(text)).toBe(false);
  });
});

describe('changing a page', () => {
  it('changes only what was named', () => {
    const {source} = edit(['<h1>Bakery Lima</h1>', '<h1>Padaria</h1>']);
    expect(source).toBe(BAKERY.replace('<h1>Bakery Lima', '<h1>Padaria'));
  });
  it('finds words as one reads them, and keeps the tags between', () => {
    const {source} = edit(['- Rye bread 4.20 €', '- Rye bread 4.50 €']);
    expect(source).toBe(BAKERY.replace('4.20', '4.50'));
  });
  it('puts a wrongly quoted style into the rule it is for', () => {
    const {source} = edit([
      '<style>\n#body { background-color: white; }',
      '<style>\n#body { background-color: #111; color: #eee; }',
    ]);
    expect(source).toMatch(
      /body \{ font-family: Georgia, serif; margin: 0; background-color: #111; color: #eee; \}/,
    );
    expect(source).toContain('header { background: #c9752d;');
  });
  it('renames the title on the page with the one of the tab', () => {
    const {source} = edit([
      '<title>Bakery Lima</title>',
      '<title>Padaria Lima</title>',
    ]);
    expect(source).toContain('<h1>Padaria Lima</h1>');
  });
  it.each<[string, string, string]>([
    ['half an element', '<li>Rye bread <span class=', '<li>Rye</span></li>'],
    ['a stray end', '<header>', '<header><h1>X</h1></header>'],
    ['what is not there', '<h1>Pizza</h1>', '<h1>Pasta</h1>'],
    ['nothing', '<header>', '<header>'],
  ])('refuses %s', (_name, find, replace) => {
    expect(() => edit([find, replace])).toThrow();
  });
  it('puts a look on the one body there is', () => {
    const {source} = edit([
      "<body style='background: white;'>",
      "<body style='background: #111; color: #eee;'>",
    ]);
    expect(source).toBe(
      BAKERY.replace('<body>', "<body style='background: #111; color: #eee'>"),
    );
  });
  it('does what it can find and tells what it could not', () => {
    const {source, missing} = edit(
      ['background: #fff8ee;', 'background: #111;'],
      ['color: #ff9900;', 'color: #fc0;'],
    );
    expect(source).toBe(BAKERY.replace('#fff8ee', '#111'));
    expect(missing).toEqual(['color: #ff9900;']);
  });
  it('adds after a line, which stays', () => {
    const line = '<li>Rye bread <span class="price">4.20 €</span></li>';
    const corn = '<li>Corn bread</li>';
    const want = BAKERY.replace(line, `${line}\n${corn}`);
    expect(editPage(BAKERY, [{find: line, add: corn}]).source).toBe(want);
    expect(
      editPage(BAKERY, [{find: line, add: `${line}\n${corn}`}]).source,
    ).toBe(want);
    for (const find of ['</li>', '<ul', '</ul']) {
      const {source, changes} = editPage(BAKERY, [{find, add: corn}]);
      expect(source.split(corn)).toHaveLength(2);
      expect(changes).toEqual(['added "Corn bread"']);
    }
    // Given as if it stood there already.
    expect(edit([line, line], [corn, corn]).source).toBe(want);
  });
  it('understands a copy, a list and an item given the other way round', () => {
    const open = '<p>Tuesday to Sunday, 7:00 to 18:00. Closed on Monday.</p>';
    const later = open.replace('7:00', '8:00');
    expect(editPage(BAKERY, [{find: open, add: later}]).source).toBe(
      BAKERY.replace(open, later),
    );
    const rye = '<li>Rye bread <span class="price">4.20 €</span></li>';
    const dearer = rye.replace('4.20', '4.50');
    expect(editPage(BAKERY, [{find: rye, add: dearer}]).source).toBe(
      BAKERY.replace(rye, dearer),
    );
    const corn = '<li>Corn bread</li>';
    const inside = editPage(BAKERY, [{find: '</ul>', add: corn}]).source;
    expect(inside).toContain(`${corn}\n</ul>`);
    expect(
      editPage(BAKERY, [{find: '</li>', add: 'Corn bread'}]).source,
    ).toContain(corn);
    const list = /<ul>[^]*<\/ul>/.exec(BAKERY)![0];
    const longer = list.replace('</ul>', `${corn}</ul>`);
    for (const find of ['<ul>', '</ul>']) {
      expect(edit([find, longer]).source).toBe(BAKERY.replace(list, longer));
    }
  });
  it('refuses a style for something the page does not have', () => {
    expect(() =>
      edit([
        'main { padding: 20px; }',
        'main { padding: 20px; }\n.big { font-size: 2em; }',
      ]),
    ).toThrow(/class "big"/);
    // A class that is there is fine.
    expect(
      edit(['.price { float: right; }', '.price { float: right; color: red; }'])
        .source,
    ).toContain('color: red');
  });
  it('takes out contact details a model made up for a new page', () => {
    const page = `<html><head><style>p { color: #555; }</style></head><body>
<h1>Bakery Lima</h1>
<p>Fresh bread every day.</p>
<ul><li><strong>Tuesday 2026-12-22 — 18:00</strong></li><li>Open 2019 - 2026</li><li>Since 01.03.2019</li></ul>
<footer><p>© 2026 Bakery Lima. Rua Nova 5, Porto.</p><p>12 Baker Street, London</p></footer>
<li>Tuesday - Sunday: 7:00 AM - [Insert Closing Time Here]</li>
<section><h2>Contact</h2>
<p><strong>Phone:</strong> +351 912 345 678</p>
<p>Near the station. 📍<strong>Dirección:</strong> <em>[Insertar Dirección Aquí]</em></p>
</section>
<div class="info"><strong>Email:</strong> hello@bakerylima.pt<br/>Open daily</div>
<form><p><label>Email</label><input type="email" placeholder="you@email.com"></p></form>
<p>Call <a href="tel:+351 220 111 222">us</a></p>
<p>We cannot provide contact details.</p>
</body></html>`;
    expect(
      withoutMadeUpContacts(
        '<html><body><h2>Our Location</h2><p>Brew & Co.</p><p>123 Main St, Springfield, IL 62704, USA</p></body></html>',
        'Please create an HTML website.',
      ),
    ).not.toMatch(/USA|Springfield|123/);
    const out = withoutMadeUpContacts(page, 'A page for Bakery Lima');
    expect(out).not.toMatch(
      /912|Insertar|hello@|tel:|cannot provide|Dirección/,
    );
    expect(out).toContain('Fresh bread every day.');
    expect(out).toContain('Open daily');
    expect(out).toContain('Tuesday 2026-12-22 — 18:00');
    expect(out).toContain('Open 2019 - 2026');
    expect(out).toContain('Since 01.03.2019');
    expect(out).toContain('<p>© 2026 Bakery Lima.</p>');
    expect(out).not.toMatch(/Rua Nova|Baker Street/);
    expect(
      withoutMadeUpContacts(page, 'We are at Rua Nova 5 in Porto'),
    ).toContain('Rua Nova 5, Porto.');
    expect(out).toContain('<li>Tuesday - Sunday: 7:00 AM</li>');
    expect(out).toMatch(/<p>Near the station\.\s*<\/p>/);
    expect(out).toContain('placeholder="you@email.com"');
    expect(out).toContain('color: #555');
    expect(
      withoutMadeUpContacts(
        '<body><p><strong><em>Email:</em></strong> hola@cafe.com <strong><em>Website:</em></strong> www.cafe.com</p></body>',
        'Please create an HTML website.',
      ),
    ).toBe(
      '<body><p><strong><em>Website:</em></strong> www.cafe.com</p></body>',
    );
    // What the user gave stays.
    expect(
      withoutMadeUpContacts(page, 'Our phone is +351 912 345 678'),
    ).toContain('+351 912 345 678');
  });
  it('sees text go', () => {
    expect(textKept(BAKERY, BAKERY)).toBe(1);
    expect(textKept(BAKERY, '<h1>Bakery</h1>')).toBeLessThan(0.1);
  });
});

describe('making a page', () => {
  const make = async (content: string) =>
    new TextDecoder().decode(
      await createFile(content, {
        format: 'html',
        title: 'Bees',
        paper: 'A4',
        printPdf: async () => new Uint8Array(),
      }),
    );
  it('keeps a written page, without the fences around it', async () => {
    expect(
      await make(`Here it is:\n\`\`\`html\n${BAKERY}\n\`\`\`\nEnjoy!`),
    ).toBe(`${BAKERY}\n`);
  });
  it('makes a page of a plain text', async () => {
    const page = await make('# Bees\n\nThey <3 flowers & sun.\n\n- honey');
    expect(page).toContain('<h1>Bees</h1>');
    expect(page).toContain('They &lt;3 flowers &amp; sun.');
    expect(page).toContain('name="viewport"');
  });
  it('closes what was left open, but not half a script', () => {
    expect(closed('<html><body><p>Hi</p>')).toMatch(/<\/body>\n<\/html>$/);
    expect(() => closed('<html><script>let a = ')).toThrow(/script/);
  });
  it('leaves out pictures from made-up addresses, not those named', () => {
    const page =
      '<p>A</p><img src="https://a.example/b.png"><img src="data:image/png;base64,AA"><script src="https://c.example/x.js"></script>';
    expect(withoutOutside(page, 'a page about bees')).toBe(
      '<p>A</p><img src="data:image/png;base64,AA">',
    );
    expect(withoutOutside(page, 'use https://a.example/b.png')).toContain(
      'b.png',
    );
  });
  it('knows a page from a text', () => {
    expect(looksLikePage('a < b and c > d')).toBe(false);
    expect(looksLikePage(pageIn(BAKERY))).toBe(true);
  });
});

describe('showing a page', () => {
  it.each([
    BAKERY,
    '<script>fetch("https://evil.example")</script><html><head></head></html>',
    '<!-- <head> --><img src="https://evil.example/x.png">',
  ])('puts its rules before anything of the page', html => {
    const shown = safePage(html);
    const policy = shown.indexOf('Content-Security-Policy');
    expect(policy).toBeGreaterThan(0);
    for (const own of ['<script', '<img', '<style', '<title']) {
      const at = shown.indexOf(own);
      expect(at < 0 || at > policy).toBe(true);
    }
    expect(shown).toContain("default-src 'none'");
    expect(shown).not.toMatch(/connect-src[^;]*(?:\*|http)/);
  });
  it('shows .html as a page', () => {
    expect(viewKindOf('a.html')).toBe('page');
    expect(viewKindOf('a.HTM')).toBe('page');
  });
  it('lines numbers up and marks the total', () => {
    const page = readingPage(
      '| Item | Price |\n|---|---|\n| <b>Tea</b> & milk | 7.8 |\n| Cake | 12.45 |\n| Total | 20.25 |',
      'sheet',
      false,
    );
    expect(page).toContain('class="n">7.80</td>');
    expect(page).toMatch(/<tr class="sum"><td[^>]*>Total/);
    expect(page).not.toContain('<b>Tea');
  });
  it('shows every slide by itself', () => {
    const page = readingPage('## One\n\n- a\n\n## Two\n\n- b', 'slides', true);
    expect(page.match(/class="slide"/g)).toHaveLength(2);
  });
});
