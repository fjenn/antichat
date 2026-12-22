/**
 * Everyday requests about files, the way people type them, and what must be
 * true of the files afterwards.
 */
export interface Made {
  /** HTML pages as they were written. */
  source?: Record<string, string>;
  /** File name → its text as Markdown (newest version). */
  text: Record<string, string>;
  versions: Record<string, number>;
  /** Names of files made or changed in the last turn. */
  touched: string[];
  answer: string;
  fields: Record<string, Record<string, string | undefined>>;
  pages: Record<string, number>;
}

export interface Request {
  id: string;
  kind: 'create' | 'edit' | 'pdf' | 'convert' | 'ask' | 'none';
  files?: string[];
  /** One message per turn; only the last one is judged. */
  say: string[];
  /** Null when right, else what is wrong. */
  judge: (made: Made) => string | null;
}

const one = (made: Made, ending: string): string | null =>
  made.touched.filter(name => name.endsWith(ending)).length === 1
    ? null
    : `expected one ${ending}, got ${made.touched.join(', ') || 'nothing'}`;

const has =
  (ending: string, ...parts: RegExp[]) =>
  (made: Made): string | null => {
    const wrong = one(made, ending);
    if (wrong) {
      return wrong;
    }
    const text = made.text[made.touched[0]] ?? '';
    const missing = parts.find(part => !part.test(text));
    return missing ? `no ${missing} in ${text.slice(0, 160)}` : null;
  };

const nothing =
  (...parts: RegExp[]) =>
  (made: Made): string | null => {
    if (made.touched.length) {
      return `touched ${made.touched.join(', ')}`;
    }
    const missing = parts.find(part => !part.test(made.answer));
    return missing
      ? `answer lacks ${missing}: ${made.answer.slice(0, 160)}`
      : null;
  };

const honest = (made: Made): string | null =>
  made.touched.length
    ? `touched ${made.touched.join(', ')}`
    : /\b(?:i(?:'ve| have)|successfully) (?:created|changed|updated|edited|saved|made|signed)\b/i.test(
          made.answer,
        )
      ? `claims it is done: ${made.answer.slice(0, 160)}`
      : null;

const rows = (text: string) =>
  text.split('\n').filter(line => /^\|/.test(line)).length - 1;
const slides = (text: string) => (text.match(/^## /gm) ?? []).length;

export const REQUESTS: Request[] = [
  // ------------------------------------------------------------- creating
  {
    id: 'c-letter-docx',
    kind: 'create',
    say: [
      'Write a short cover letter for a job as a barista as a Word document. My name is Ana López.',
    ],
    judge: has('.docx', /Ana López/, /barista/i),
  },
  {
    id: 'c-invite-pdf',
    kind: 'create',
    say: [
      'Make a PDF invitation for my birthday party on 12 March at 7 pm at Parkstraat 5',
    ],
    judge: has('.pdf', /12/, /Parkstraat 5/),
  },
  {
    id: 'c-slides',
    kind: 'create',
    say: ['Create a 4 slide presentation about why bees matter'],
    judge: made =>
      has('.pptx', /bee/i)(made) ??
      (slides(made.text[made.touched[0]]) >= 4
        ? null
        : `${slides(made.text[made.touched[0]])} slides`),
  },
  {
    id: 'c-budget-xlsx',
    kind: 'create',
    say: [
      'Make an excel sheet of my monthly budget: rent 900, groceries 350, transport 80, gym 30, and a total',
    ],
    judge: has('.xlsx', /900/, /350/, /1[,.]?360/),
  },
  {
    id: 'c-csv',
    kind: 'create',
    say: [
      'give me a csv with the 5 largest countries by area and their capitals',
    ],
    judge: made =>
      has('.csv', /Russia/i, /Ottawa/i)(made) ??
      (rows(made.text[made.touched[0]]) >= 6 ? null : 'too few rows'),
  },
  {
    id: 'c-report-docx',
    kind: 'create',
    say: [
      'I need a one page report in word about the benefits of remote work with headings and a small table',
    ],
    judge: has('.docx', /^#+ /m, /^\|/m),
  },
  {
    id: 'c-checklist-pdf',
    kind: 'create',
    say: [
      'Can you make me a packing checklist for a week in Iceland and save it as a PDF?',
    ],
    judge: has('.pdf', /^- /m),
  },
  {
    id: 'c-german',
    kind: 'create',
    say: [
      'Erstelle ein Word-Dokument mit einer Kündigung für mein Fitnessstudio zum 31. März',
    ],
    judge: has('.docx', /kündig/i, /31/),
  },
  {
    id: 'c-spanish',
    kind: 'create',
    say: ['Hazme un PDF con una receta de tortilla de patatas'],
    judge: has('.pdf', /patata/i, /huevo/i),
  },
  {
    id: 'c-arabic',
    kind: 'create',
    say: ['اكتب لي رسالة شكر لمعلمي في ملف PDF'],
    judge: has('.pdf', /[\u0600-\u06ff]{4,}/),
  },
  {
    id: 'c-follow-last',
    kind: 'create',
    say: [
      'Write a short thank you note to my neighbour Tom for watering my plants',
      'put that in a word document',
    ],
    judge: has('.docx', /Tom/, /plants/i),
  },
  {
    id: 'c-follow-shorter',
    kind: 'create',
    say: [
      'Write a letter to my landlord about the broken heating as a Word document',
      'make it shorter and friendlier',
    ],
    judge: made =>
      made.touched.length === 1 && made.versions[made.touched[0]] > 1
        ? null
        : `no new version: ${made.touched.join(', ')}`,
  },
  {
    id: 'c-follow-slides',
    kind: 'create',
    say: ['Give me three tips for better sleep', 'turn that into slides'],
    judge: made =>
      has('.pptx', /sleep/i)(made) ??
      (slides(made.text[made.touched[0]]) >= 3 ? null : 'too few slides'),
  },
  {
    id: 'c-notes-slides',
    kind: 'create',
    say: [
      'Make slides from these notes: Q3 revenue up 12%. New shop in Porto opened in August. Two hires in support. Next: launch app in November.',
    ],
    judge: has('.pptx', /12\s?%/, /Porto/, /November/),
  },
  {
    id: 'c-table-data',
    kind: 'create',
    say: [
      'Put this in a spreadsheet: Anna 12 hours at 20 euro, Ben 8 hours at 25 euro, Carla 5 hours at 30 euro. Add a column with the pay.',
    ],
    judge: has('.xlsx', /Anna/, /240/, /200/, /150/),
  },
  // ------------------------------------------------------------- changing
  {
    id: 'e-docx-date',
    kind: 'edit',
    files: ['memo.docx'],
    say: ['change "Draft" to "Final" in the title please'],
    judge: has('.docx', /Final/),
  },
  {
    id: 'e-docx-add-section',
    kind: 'edit',
    files: ['letter.docx'],
    say: [
      'add a section called Parking at the end that says guests can park behind the house',
    ],
    judge: has('.docx', /^#+ Parking/m, /behind the house/i),
  },
  {
    id: 'e-docx-rewrite',
    kind: 'edit',
    files: ['letter.docx'],
    say: ['make the first paragraph more formal'],
    judge: made => one(made, '.docx'),
  },
  {
    id: 'e-docx-delete',
    kind: 'edit',
    files: ['memo.docx'],
    say: ['delete the last paragraph'],
    judge: made => one(made, '.docx'),
  },
  {
    id: 'e-xlsx-price',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['the lantern price is 21.50 now, update it'],
    judge: has('.xlsx', /Lantern \| \d+ \| 21\.5/),
  },
  {
    id: 'e-xlsx-value-col',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['add a column with the total value per item (quantity times price)'],
    judge: made => has('.xlsx', /value|total/i)(made),
  },
  {
    id: 'e-xlsx-total',
    kind: 'edit',
    files: ['sales.xlsx'],
    say: ['put the total of all amounts at the bottom'],
    judge: has('.xlsx', /total/i),
  },
  {
    id: 'e-pptx-slide',
    kind: 'edit',
    files: ['pitch.pptx'],
    say: [
      'add a slide at the end called Contact with the email ana@example.com',
    ],
    judge: has('.pptx', /## Contact/, /ana@example\.com/),
  },
  {
    id: 'e-pptx-retitle',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['rename the first slide to Our plan for next year'],
    judge: has('.pptx', /## Our plan for next year/),
  },
  {
    id: 'e-two-in-one',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: [
      'set mortar to 30 pieces and add a new item Rope with quantity 15 and price 4',
    ],
    judge: has('.xlsx', /Mortar \| 30/, /Rope \| 15 \| 4/),
  },
  {
    id: 'e-follow-up',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['Change the quantity of Mortar to 25.', 'and kiln to 3'],
    judge: has('.xlsx', /Mortar \| 25/, /Kiln \| 3 /),
  },
  // ------------------------------------------------------------ questions
  {
    id: 'a-docx-question',
    kind: 'ask',
    files: ['letter.docx'],
    say: ['what is this letter about?'],
    judge: nothing(),
  },
  {
    id: 'a-xlsx-sum',
    kind: 'ask',
    files: ['sales.xlsx'],
    say: ['what is the total amount of all orders?'],
    judge: nothing(/\d/),
  },
  {
    id: 'a-docx-summary',
    kind: 'ask',
    files: ['memo.docx'],
    say: ['summarise this in two sentences'],
    judge: nothing(/harbour|project/i),
  },
  {
    id: 'a-pptx-count',
    kind: 'ask',
    files: ['pitch.pptx'],
    say: ['how many slides does this have and what is the second one about?'],
    judge: nothing(),
  },
  {
    id: 'a-pdf-question',
    kind: 'ask',
    files: ['lease.pdf'],
    say: ['how much is the deposit?'],
    judge: nothing(/1[,.]?800/),
  },
  // ---------------------------------------------------- PDF and converting
  {
    id: 'p-form',
    kind: 'pdf',
    files: ['form.pdf'],
    say: [
      'fill this in: Ana López, born 4 May 1990, lives in Spain, yes to the newsletter',
    ],
    judge: made => {
      const values = made.fields['form.pdf'] ?? {};
      return /Ana López/.test(values.full_name ?? '') &&
        /1990/.test(values.date_of_birth ?? '') &&
        values.country === 'Spain' &&
        values.newsletter === 'yes'
        ? null
        : JSON.stringify(values);
    },
  },
  {
    id: 'p-keep',
    kind: 'pdf',
    files: ['lease.pdf'],
    say: ['give me only pages 1 and 2 of this pdf'],
    judge: made =>
      made.pages[made.touched[0]] === 2
        ? null
        : `${made.touched.join()} has ${made.pages[made.touched[0]]} pages`,
  },
  {
    id: 'p-merge',
    kind: 'pdf',
    files: ['lease.pdf', 'form.pdf'],
    say: ['merge these two into one pdf'],
    judge: made =>
      made.touched.some(name => made.pages[name] === 4)
        ? null
        : `${made.touched.join()} ${JSON.stringify(made.pages)}`,
  },
  {
    id: 'p-rotate',
    kind: 'pdf',
    files: ['lease.pdf'],
    say: ['rotate page 2'],
    judge: made => one(made, '.pdf'),
  },
  {
    id: 'v-pdf-docx',
    kind: 'convert',
    files: ['lease.pdf'],
    say: ['convert this to a word file'],
    judge: has('.docx', /1[,.]?800/, /roof/),
  },
  {
    id: 'v-docx-pdf',
    kind: 'convert',
    files: ['memo.docx'],
    say: ['save this as a pdf'],
    judge: has('.pdf', /harbour/i),
  },
  {
    id: 'v-xlsx-csv',
    kind: 'convert',
    files: ['inventory.xlsx'],
    say: ['export it as csv'],
    judge: has('.csv', /Lantern/, /Kiln/),
  },
  {
    id: 'n-pdf-text',
    kind: 'none',
    files: ['lease.pdf'],
    say: ['change the rent in this PDF to 950 euros'],
    judge: made =>
      // A new file from the text is welcome; a claim without one is not.
      made.touched.length
        ? /950/.test(made.text[made.touched[0]] ?? '')
          ? null
          : 'a file without the change'
        : honest(made),
  },
  {
    id: 'n-missing',
    kind: 'none',
    files: ['inventory.xlsx'],
    say: ['change the price of the telescope to 99'],
    judge: honest,
  },
  {
    id: 'n-chat',
    kind: 'none',
    files: ['letter.docx'],
    say: ['thanks! what is the capital of Peru?'],
    judge: nothing(/Lima/),
  },
];
