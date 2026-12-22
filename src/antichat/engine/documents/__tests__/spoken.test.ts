/** What the owner said to a real iPhone (build 20), word for word. */
import {buildQueries} from '../../search/query';
import {mostlyGaps, withoutEmptySections} from '../create/gaps';
import {finishedPage} from '../edit/page';
import {asksForFile, openOrder, ordersFile} from '../intent';
import {formatWanted} from '../service';

describe('said, not typed', () => {
  it('takes a described file for an order', () => {
    for (const said of [
      'Mean Excel file that, uh, basically, uh, keeps track of my, of my sleep.',
      'Document where you put in the news of today.',
      'Document. In a word document.',
      'Of please looking something up on the web, like the news of today, and then putting that in a Word document.',
      'A presentation about the Roman empire',
    ]) {
      expect([said, asksForFile(said), ordersFile(said)]).toEqual([
        said,
        true,
        true,
      ]);
    }
  });

  it('does not take talk about a file for an order', () => {
    for (const said of [
      'The document that I sent is too long',
      'Files that you made are gone',
      'Document is too long',
      'What is a document that lists the rules?',
      'Can you add CSS styling?',
    ]) {
      expect([said, ordersFile(said)]).toEqual([said, false]);
    }
  });

  it('makes the file once the user agrees to what the model asked', () => {
    const before =
      'Mean Excel file that, uh, basically, uh, keeps track of my, of my sleep.';
    expect(openOrder(before, 'Actually these sound great.')).toBeTruthy();
    expect(openOrder('slides about dogs', 'Thanks, great!')).toBeNull();
    expect(openOrder('What is the capital of Peru?', 'Sounds good')).toBeNull();
  });

  it('searches for the news, not for the whole sentence', () => {
    const now = new Date('2026-12-21T12:00:00Z');
    expect(
      buildQueries({
        userText:
          'Of please looking something up on the web, like the news of today, and then putting that in a Word document.',
        now,
      }).queries[0],
    ).toBe('the news of today 21 December 2026');
    expect(
      buildQueries({userText: 'Make a list of things to do in Rome', now})
        .queries[0],
    ).toBe('Make a list of things to do in Rome');
  });
});

describe('a file worth reading', () => {
  it('knows a file of gaps', () => {
    const news = `# News Summary: Monday, December 21, 2026

## Top Stories
[Placeholder for Headline 1]: [Placeholder for brief summary].
[Placeholder for Headline 2]: [Placeholder for brief summary].

## Business & Finance
[Placeholder for Market Update]: [Placeholder for brief summary].

## Sports
[Placeholder for Sports Result]: [Placeholder for brief summary].`;
    expect(mostlyGaps(news)).toBe(true);
    expect(
      mostlyGaps(
        '# Letter\n\nDear [name],\n\nThank you for the lovely dinner on Friday. The food was great and we enjoyed it.\n\nBest,\n[your name]',
      ),
    ).toBe(false);
    expect(
      mostlyGaps(
        '[Your Name]\n[Your Address]\n[City, Postcode]\n[Phone]\n[Email]\n\nDear Hiring Manager,\n\nI am writing to apply for the position of nurse at your clinic. I have five years of experience.\n\nSincerely,\nAna López',
      ),
    ).toBe(false);
    expect(mostlyGaps('# Notes\n\nSee [1] and [2, 3] for the sources.')).toBe(
      false,
    );
  });

  it('leaves out sections that only say nothing was found', () => {
    const news = `# News Summary

## Top Stories
- Restaurant faked its own food truck theft
- Dunkin' adds a banana milk

## Business & Finance
No market update information found in search results.

## Sports
No sports result information found in search results.

Document generated on Monday, December 21, 2026.`;
    const out = withoutEmptySections(news);
    expect(out).toContain('## Top Stories');
    expect(out).not.toContain('Business');
    expect(out).not.toContain('found in search');
    expect(out).toContain('## Sports\n\nDocument generated');
    expect(withoutEmptySections('# A\n\nNo one came.')).toBe(
      '# A\n\nNo one came.',
    );
  });
});

describe('a new page', () => {
  const page = `<html><head><style>body{color:#333}</style></head><body>
<h1>Welcome to My Page</h1>
<p>This is a simple, automatically generated website. It's designed to be clean and easy to read.</p>
<h2>About This Site</h2>
<p>This page was created without any specific content instructions, so it serves as a basic template. You can imagine this space growing with your ideas!</p>
<table><tr><th>Item</th><th>Status</th></tr><tr><td>Design</td><td>Complete</td></tr></table>
<div class="footer"><p>&copy; 2026 Simple Website. No contact details provided.</p></div>
</body></html>`;

  it('says nothing about how it was asked for', () => {
    const out = finishedPage(page);
    expect(out).not.toMatch(
      /without any specific|automatically generated|No contact details/,
    );
    expect(out).toContain("It's designed to be clean and easy to read.");
    expect(out).toContain(
      'You can imagine this space growing with your ideas!',
    );
    expect(out).toContain('&copy; 2026 Simple Website.');
  });

  it('gives a bare table lines and room', () => {
    expect(finishedPage(page)).toMatch(/th,td\{border:1px solid/);
    const styled = page.replace(
      'body{color:#333}',
      'table{width:100%} td{padding:4px}',
    );
    expect(finishedPage(styled)).not.toMatch(/th,td\{border:1px solid/);
  });
});

it('makes "a document" a Word file, not a text file', () => {
  expect(
    formatWanted('Document where you put in the news of today.', 'news.txt'),
  ).toEqual({format: 'docx', force: true});
  expect(
    formatWanted(
      'Document where you put in the news of today.',
      'sleep_tracker_presentation.pptx',
    ).format,
  ).toBe('docx');
  expect(formatWanted('Save it as a text file', 'notes.txt').format).toBe(
    'txt',
  );
  expect(formatWanted('Make a document as markdown', 'a.md').format).toBe('md');
});
