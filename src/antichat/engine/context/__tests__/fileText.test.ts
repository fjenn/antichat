import {seenWhole, setWholeFiles} from '../../files/visible';
import {budgetFor} from '../budget';
import {fitContext} from '../fit';
import {createEstimatingCounter} from '../tokenCounter';
import {truncateUserText} from '../truncation';

const counter = createEstimatingCounter();
const line = 'The tenant pays the rent on the first day of every month. ';

describe('attached files in a small window', () => {
  it('shortens the file, never the words the user typed', async () => {
    setWholeFiles(['Lease.docx', 'Note.docx']);
    const typed = 'Make it shorter and put it in a PDF';
    const reminder = `\n\n[${'Call create_file now. '.repeat(12)}]`;
    const budget = budgetFor(2048);
    const fit = await fitContext({
      messages: [
        {
          role: 'system',
          content: `You are helpful.\n\n<file name="Lease.docx">\n${line.repeat(200)}\n</file>\n\n<file name="Note.docx">\nKeys are with Ana.\n</file>\n\nName the page.`,
        },
        {role: 'user', content: typed + reminder},
      ],
      budget,
      counter,
    });
    expect(fit.promptTokens).toBeLessThanOrEqual(budget.promptLimit);
    expect(fit.messages[1].content).toBe(typed + reminder);
    const system = String(fit.messages[0].content);
    expect(system).toContain('middle omitted');
    expect(system).toContain('Keys are with Ana.');
    expect(system).toContain('Name the page.');
    expect(seenWhole('Lease.docx')).toBe(false);
    expect(seenWhole('Note.docx')).toBe(true);
  });

  it('cuts what the app added before what the user wrote', async () => {
    const typed = 'What does the lease say about pets?';
    const text = `${typed}\n\n[Excerpts: ${line.repeat(60)}]`;
    const short = await truncateUserText(text, 200, counter);
    expect(short.startsWith(`${typed}\n\n[Excerpts`)).toBe(true);
    expect(await counter.countText(short)).toBeLessThanOrEqual(200);
    expect(await truncateUserText(typed, 200, counter)).toBe(typed);
  });
});
