import * as fs from 'fs';
import * as path from 'path';
import {strFromU8, unzipSync} from 'fflate';

import {createFile, type CreateFormat} from '../create';
import {timeOf} from '../create/amounts';
import {asTracker, isoDate, wantsTracker} from '../create/tracker';
import {sheetsOf} from '../create/xlsx';
import {outlineOffice} from '../edit';

// The phone has no Node: PptxGenJS must take its browser path here too.
const node = process.versions.node;
beforeAll(() => {
  Object.defineProperty(process.versions, 'node', {value: undefined});
});
afterAll(() => {
  Object.defineProperty(process.versions, 'node', {value: node});
});

const OUT = process.env.ANTICHAT_CREATE_OUT;
const make = async (
  name: string,
  content: string,
  extra: {tracker?: boolean; total?: boolean} = {},
) => {
  const bytes = await createFile(content, {
    format: name.split('.').pop() as CreateFormat,
    title: name.replace(/\.\w+$/, ''),
    paper: 'A4',
    printPdf: async html => new TextEncoder().encode(html),
    ...extra,
  });
  if (OUT) {
    fs.mkdirSync(OUT, {recursive: true});
    fs.writeFileSync(path.join(OUT, name), bytes);
  }
  return bytes;
};
const part = (bytes: Uint8Array, name: string) =>
  strFromU8(unzipSync(bytes)[name]);
const cell = (xml: string, ref: string) =>
  new RegExp(`<c r="${ref}"[^>]*?(?:/>|>.*?</c>)`).exec(xml)?.[0] ?? '';

const SLEEP = `| Date | Bedtime | Wake-up Time | Total Hours Slept | Sleep Quality |
|---|---|---|---|---|
| 2026-12-21 | 23:00 | 07:00 | 8 | Good |`;

it('knows a tracker when it is asked for one', () => {
  for (const asked of [
    'Make an Excel file that keeps track of my sleep',
    'an excel sleep tracker',
    'a reading log as a spreadsheet',
    'Erstelle ein Schlaftagebuch in Excel',
    'una hoja para el seguimiento de mis gastos',
    'a habit journal in excel',
  ]) {
    expect([asked, wantsTracker(asked)]).toEqual([asked, true]);
  }
  for (const asked of [
    'Put the prices of these 5 laptops in Excel',
    'Make a budget for my trip',
    'a blog post about cats',
  ]) {
    expect([asked, wantsTracker(asked)]).toEqual([asked, false]);
  }
});

it('reads times and dates the way people write them', () => {
  expect(timeOf('23:00')).toEqual({value: 23 / 24, twelve: false});
  expect(timeOf('07:00')?.value).toBeCloseTo(7 / 24, 12);
  expect(timeOf('7:30 am')?.value).toBeCloseTo(7.5 / 24);
  expect(timeOf('11 PM')).toEqual({value: 23 / 24, twelve: true});
  expect(timeOf('12:15am')?.value).toBeCloseTo(0.25 / 24);
  expect(timeOf('8')).toBeNull();
  expect(timeOf('25:00')).toBeNull();
  expect(isoDate('21.12.2026')).toBe('2026-12-21');
  expect(isoDate('12/21/2026')).toBe('2026-12-21');
  expect(isoDate('03/04/2026')).toBeNull();
  expect(isoDate('Dec 21, 2026')).toBe('2026-12-21');
  expect(isoDate('Monday, 21 December 2026')).toBe('2026-12-21');
  expect(isoDate('Monday')).toBeNull();
});

it('makes a sleep log to fill in, with the hours as a formula', async () => {
  const [sheet] = sheetsOf(SLEEP);
  const log = asTracker(sheet);
  expect(log.rows).toHaveLength(31);
  expect(log.columns).toEqual(['date', 'time', 'time', 'decimal', undefined]);
  expect(log.rows[1]).toEqual([
    '2026-12-21',
    '23:00',
    '07:00',
    '=IF(COUNT(B2,C2)<2,"",ROUND(MOD(C2-B2,1)*24,2))',
    'Good',
  ]);
  expect(log.rows[30]).toEqual([
    '',
    '',
    '',
    '=IF(COUNT(B31,C31)<2,"",ROUND(MOD(C31-B31,1)*24,2))',
    '',
  ]);

  const bytes = await make('Sleep Tracker.xlsx', SLEEP, {tracker: true});
  const xml = part(bytes, 'xl/worksheets/sheet1.xml');
  const styles = part(bytes, 'xl/styles.xml');
  expect(xml).toContain('state="frozen"');
  expect(cell(xml, 'A1')).toContain('s="1"');
  expect(cell(xml, 'B2')).toMatch(/<v>0\.958333333333333\d?<\/v>/);
  expect(cell(xml, 'C2')).toMatch(/<v>0\.291666666666666\d?<\/v>/);
  expect(cell(xml, 'D2')).toContain('<v>8</v>');
  expect(cell(xml, 'D2')).toContain('MOD(C2-B2,1)*24');
  expect(cell(xml, 'D31')).toContain('MOD(C31-B31,1)*24');
  expect(cell(xml, 'D31')).not.toContain('<v>0</v>');
  // Empty rows already carry the formats: a time typed in B5 is a time.
  expect(cell(xml, 'B31')).toMatch(/^<c r="B31" s="\d+"\/>$/);
  expect(cell(xml, 'A31')).toMatch(/^<c r="A31" s="\d+"\/>$/);
  expect(styles).toContain('formatCode="hh:mm"');
  expect(styles).toContain('formatCode="yyyy\\-mm\\-dd"');
  expect(cell(xml, 'E2')).toContain('Good');
});

it('works across midnight and in minutes', () => {
  const log = asTracker(
    sheetsOf(`| Day | Start | End | Minutes |
|---|---|---|---|
| Dec 20, 2026 | 10:30 pm | 1:15 am | |`)[0],
  );
  expect(log.columns).toEqual(['date', 'time12', 'time12', 'number']);
  expect(log.rows[1]).toEqual([
    '2026-12-20',
    '10:30 pm',
    '1:15 am',
    '=IF(COUNT(B2,C2)<2,"",ROUND(MOD(C2-B2,1)*1440,0))',
  ]);
});

it('fills the model’s own formulas down and keeps the total at the end', async () => {
  const content = `| Date | Item | Qty | Price | Amount |
|---|---|---|---|---|
| 2026-12-20 | Coffee | 2 | $3.50 | $7.00 |
| 2026-12-21 | Bread | 1 | $4.00 | $4.00 |
| Total | | | | $11.00 |`;
  const [sheet] = sheetsOf(content);
  const log = asTracker(sheet);
  expect(log.rows).toHaveLength(32);
  expect(log.rows[2][4]).toBe('=C3*D3');
  expect(log.rows[30][4]).toBe('=IF(COUNTA(C31,D31)=0,"",C31*D31)');
  expect(log.rows[31][0]).toBe('Total');
  expect(log.rows[31][4]).toBe('=SUM(E2:E31)');
  const xml = part(
    await make('Expenses log.xlsx', content, {tracker: true}),
    'xl/worksheets/sheet1.xml',
  );
  expect(cell(xml, 'E32')).toContain('<v>11</v>');
});

it('leaves a planner of named days as it is, but for the formats', () => {
  const rows = [
    ['Day', 'Task', 'Done'],
    ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => [d, 'x', '']),
  ];
  const log = asTracker({name: 'Week', rows});
  expect(log.rows).toEqual(rows);
});

it('does nothing to a sheet unless asked to', async () => {
  const xml = part(await make('Sleep.xlsx', SLEEP), 'xl/worksheets/sheet1.xml');
  expect(xml).not.toContain('<f>');
  expect(xml).not.toContain('r="A3"');
});

const TWO = `## What solar power is
- Sunlight turned into electricity
- Panels on roofs and in fields

## Why it matters
- No fuel to buy
- Less carbon`;

it('opens a deck with a title slide when the model left it out', async () => {
  const bytes = await make('Solar Power.pptx', TWO);
  expect(
    outlineOffice(bytes, 'pptx').filter(line => line.startsWith('slide')),
  ).toEqual([
    'slide 1: Solar Power',
    'slide 2: What solar power is',
    'slide 3: Why it matters',
  ]);
});

it('adds no second title slide, nor one called "Presentation"', async () => {
  const titles = async (name: string, text: string) =>
    outlineOffice(await make(name, text), 'pptx').filter(line =>
      line.startsWith('slide'),
    );
  expect(await titles('Solar.pptx', `# Solar power\n\n${TWO}`)).toEqual([
    'slide 1: Solar power',
    'slide 2: What solar power is',
    'slide 3: Why it matters',
  ]);
  expect(await titles('Presentation.pptx', TWO)).toHaveLength(2);
});

it('takes gaps in a sample row for empty cells', () => {
  const [sheet] = sheetsOf(
    '| Date | Bedtime | Wake-up Time | Hours Slept | Quality |\n|---|---|---|---|---|\n| [date] | [time] | [time] | [hours] | [rating] |',
  );
  const log = asTracker(sheet);
  expect(log.rows[1].join('').replace(/=.*/, '')).not.toContain('[');
  expect(log.rows.length).toBeGreaterThan(20);
  expect(log.rows[1][3]).toMatch(/^=.*MOD\(C2-B2,1\)/);
});
it('hears a tracker in a dictated order', () => {
  expect(
    wantsTracker(
      'Mean Excel file that, uh, basically, uh, keeps track of my, of my sleep.',
    ),
  ).toBe(true);
});

it('reads the headers under a title row', () => {
  const [sheet] = sheetsOf(
    '| Sleep Tracker | | | |\n|---|---|---|---|\n| Date | Time in Bed | Time Awake | Total Sleep (hours) |\n| [Date 1] | [Time in Bed 1] | [Time Awake 1] | [Total 1] |\n| [Date 2] | [Time in Bed 2] | [Time Awake 2] | [Total 2] |',
  );
  const log = asTracker(sheet);
  expect(log.rows[0][0]).toBe('Date');
  expect(log.rows.flat().join(' ')).not.toContain('[');
  expect(log.rows[1][3]).toMatch(/MOD\(C2-B2,1\)/);
});

it('shows empty rows of a new log as empty, not as formulas', async () => {
  const {officeMarkdown} = require('../markdown');
  const text = officeMarkdown(
    await make('Sleep.xlsx', SLEEP, {tracker: true}),
    'xlsx',
  );
  expect(text).toContain('Bedtime');
  expect(text).not.toContain('=IF');
});
