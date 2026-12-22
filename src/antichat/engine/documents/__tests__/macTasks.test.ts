/**
 * The Mac app's 29 edit tasks (AT-276 and its held-out sets), with the
 * operations a model should write. With ANTICHAT_EDIT_OUT set, the edited
 * files are also written there for tools/antichat/documents/test/check.sh,
 * which scores them with openpyxl / python-docx / python-pptx.
 */
import * as fs from 'fs';
import * as path from 'path';

import {editOffice, formatOf} from '../edit';

const ROOT = path.join(
  __dirname,
  '../../../../../tools/antichat/documents/test/fixtures/edit-inplace',
);
const OUT = process.env.ANTICHAT_EDIT_OUT;

const OPS: Record<string, unknown[]> = {
  'ei-1': [{op: 'add_total_row', sum_columns: ['Amount']}],
  'ei-2': [
    {
      op: 'set_cell',
      match: {column: 'order_id', equals: 1005},
      column: 'region',
      value: 'West',
    },
  ],
  'ei-3': [{op: 'add_column', header: 'Tax', formula: '={amount}*0.1'}],
  'ei-4': [{op: 'append_paragraph', text: 'Approved by the board on 3 March.'}],
  'ei-5': [{op: 'replace_text', find: 'Draft', replace: 'Final'}],
  'ei-6': [
    {op: 'append_heading', text: 'Next steps'},
    {op: 'append_bullets', items: ['Book the venue', 'Send the invites']},
  ],
  'ei-7': [{op: 'set_title', slide: 2, text: 'Market size'}],
  'ei-8': [{op: 'add_slide', title: 'Questions?'}],
  'ei-9': [{op: 'add_bullet', slide: 3, text: 'Launch in Q3'}],
  'ho-1': [
    {
      op: 'set_cell',
      match: {column: 'item', equals: 'Lantern'},
      column: 'quantity',
      value: 0,
    },
  ],
  'ho-2': [
    {op: 'append_row', values: {item: 'Compass', quantity: 12, price: '8.50'}},
  ],
  'ho-3': [{op: 'append_paragraph', text: 'Kind regards, Ana.'}],
  'ho-4': [{op: 'replace_text', find: 'Details', replace: 'Schedule'}],
  'ho-5': [{op: 'set_title', slide: 3, text: 'Next quarter'}],
  'h2-1': [
    {op: 'set_cell', match: {equals: 1003}, column: 'Amount', value: 500},
  ],
  'h2-2': [{op: 'replace_text', find: 'price', replace: 'unit price'}],
  'h2-3': [{op: 'append_heading', text: 'Risks'}],
  'h2-4': [{op: 'add_bullet', slide: 2, text: 'Budget review'}],
  'h2-5': [{op: 'set_text', slide: 1, text: 'A canal line pitch'}],
  'h3-1': [{op: 'set_cell', match: 'Kiln', column: 'price', value: 19.99}],
  'h3-2': [
    {op: 'append_row', values: {order_id: 1013, region: 'North', amount: 750}},
  ],
  'h3-3': [{op: 'append_paragraph', text: 'See you on Friday.'}],
  'h3-4': [{op: 'add_slide', title: 'Team', bullets: ['Ana', 'Ben']}],
  'h3-5': [{op: 'replace_text', find: 'harbour', replace: 'port'}],
  'h4-1': [
    {
      op: 'set_cell',
      match: {column: 'item', equals: 'Mortar'},
      column: 'quantity',
      value: 25,
    },
  ],
  'h4-2': [
    {
      op: 'set_cell',
      match: {column: 'order_id', equals: '1010'},
      column: 'region',
      value: 'South',
    },
  ],
  'h4-3': [
    {op: 'append_paragraph', text: 'Questions go to the harbour office.'},
  ],
  'h4-4': [{op: 'set_title', slide: 2, text: 'Completed'}],
  'h4-5': [
    {op: 'append_heading', text: 'Venue'},
    {op: 'append_bullets', items: ['Main hall', 'Garden']},
  ],
};

const SETS = [
  'edit-inplace.jsonl',
  'holdout/holdout.jsonl',
  'holdout2/holdout2.jsonl',
  'holdout3/holdout3.jsonl',
  'holdout4/holdout4.jsonl',
];

describe.each(SETS)('%s', set => {
  const dir = path.join(ROOT, path.dirname(set));
  const tasks = fs
    .readFileSync(path.join(ROOT, set), 'utf8')
    .trim()
    .split('\n')
    .map(line => JSON.parse(line));
  it.each(tasks.map(task => [task.id, task.instruction, task.file]))(
    '%s: %s',
    (id, _instruction, file) => {
      const original = new Uint8Array(fs.readFileSync(path.join(dir, file)));
      const copy = original.slice();
      const {bytes, changes} = editOffice(original, formatOf(file)!, OPS[id]);
      expect(changes.length).toBeGreaterThan(0);
      expect(original).toEqual(copy);
      if (OUT) {
        const target = path.join(OUT, path.basename(set, '.jsonl'), id);
        fs.mkdirSync(target, {recursive: true});
        fs.writeFileSync(path.join(target, file), bytes);
        fs.appendFileSync(
          path.join(OUT, 'changes.txt'),
          `${id}\t${changes.join(' ; ').slice(0, 300)}\n`,
        );
      }
    },
  );
});
