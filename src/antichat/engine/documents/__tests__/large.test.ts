import * as fs from 'fs';
import * as path from 'path';

import {editOffice, outlineOffice} from '../edit';

const DIR = path.join(
  __dirname,
  '../../../../../tools/antichat/documents/test/fixtures',
);
const load = (name: string) =>
  new Uint8Array(fs.readFileSync(path.join(DIR, name)));

it('edits one cell of a 20,000-row sheet', () => {
  const started = Date.now();
  const {changes} = editOffice(load('budget-20k.xlsx'), 'xlsx', {
    op: 'set_cell',
    cell: 'A5',
    value: 'Changed',
  });
  expect(changes).toHaveLength(1);
  if (process.env.ANTICHAT_TIMES) {
    console.log('20k rows', Date.now() - started, 'ms', changes);
  }
});

it.each(['report.docx', 'budget.xlsx', 'deck.pptx'] as const)(
  'outlines %s',
  name => {
    const lines = outlineOffice(load(name), name.split('.').pop() as 'docx');
    expect(lines.length).toBeGreaterThan(2);
    if (process.env.ANTICHAT_TIMES) {
      console.log(name, lines.slice(0, 25).join('\n').slice(0, 1500));
    }
  },
);
