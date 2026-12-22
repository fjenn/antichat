import {isStuck, tidySteps, withoutDenials} from '../tidy';

const plain = (result: string) => `<${result}>`;
const step = (content?: string, tool?: string, type = 'text') => ({
  content,
  ...(tool ? {toolOutcomes: [{toolName: tool, result: {type}}]} : {}),
});

describe('tidySteps', () => {
  it('drops what the model says to itself between two tries', () => {
    const steps = [
      {...step('The rent is 8500.', 'edit_file', 'error')},
      {...step('That failed, I will try again.', 'edit_file')},
      step('The rent is 9000 now.'),
    ];
    expect(tidySteps(steps, plain)?.map(one => one.content)).toEqual([
      'The rent is 8500.',
      '',
      'The rent is 9000 now.',
    ]);
  });

  it('names a made file as it was saved', () => {
    const made = {
      toolOutcomes: [
        {
          toolName: 'create_file',
          result: {
            type: 'text',
            summary: 'Made Launch Presentation.pptx with 3 slides.',
          },
        },
      ],
    };
    expect(
      tidySteps(
        [
          made,
          step("I've created **Launch_Presentation.pptx** with three slides."),
        ],
        plain,
      )?.at(-1)?.content,
    ).toBe("I've created **Launch Presentation.pptx** with three slides.");
    expect(
      tidySteps([made, step("I've created Launch Presentation.pptx.")], plain),
    ).toBeNull();
  });

  it('leaves out a note about not using tools', () => {
    expect(
      tidySteps(
        [
          step(
            'It is a template.\n\n(Note: I did not use any tools because the file content itself contains the placeholders.)',
          ),
        ],
        plain,
      )?.at(-1)?.content,
    ).toBe('It is a template.');
  });

  it('names a made file as its card does', () => {
    expect(
      tidySteps(
        [step('I made a PowerPoint file named Launch_Plan.pptx.')],
        plain,
        ['Launch Plan.pptx'],
      )?.at(-1)?.content,
    ).toBe('I made a PowerPoint file named Launch Plan.pptx.');
  });

  it('a finished file without a word gets a line', () => {
    expect(
      tidySteps([step(undefined, 'edit_file'), step('')], plain)?.at(-1)
        ?.content,
    ).toBe('<made>');
  });

  it('a claim stays untrue when the next sentence denies something else', () => {
    const steps = tidySteps(
      [
        step(undefined, 'edit_file', 'error'),
        step(
          'I’ve updated **Bees.docx** to focus on wasps. However, I don’t have a separate document about Lisbon.',
        ),
      ],
      plain,
    );
    expect(steps?.[1].content).toContain('<notChanged>');
    expect(steps?.[1].content).not.toContain('updated');
  });

  it('puts a plain line where a failed change is thought about out loud', () => {
    const steps = tidySteps(
      [
        step(undefined, 'edit_file', 'error'),
        step(
          'Let me try again with the correct edit_file call.\n\nThe user said "If this asks for a change".\n\n1 [Heading 2] [Name]',
        ),
      ],
      plain,
    );
    expect(steps?.map(s => s.content)).toEqual([undefined, '<notChanged>']);
  });

  it('keeps what is fine when the file was made', () => {
    expect(
      tidySteps(
        [
          step(undefined, 'create_file'),
          step('I made 4 slides.\n\nThe tool response says it is saved.'),
        ],
        plain,
      )?.[1].content,
    ).toBe('I made 4 slides.');
    expect(
      tidySteps(
        [
          step(undefined, 'create_file'),
          step('Made a 4-slide file: "## Title" with 3 bullets each.'),
        ],
        plain,
      )?.[1].content,
    ).toBe('<made>');
  });

  it('leaves every other answer alone', () => {
    const good = step('I shortened the summary in paragraph 3.');
    expect(tidySteps([step(undefined, 'edit_file'), good], plain)).toBeNull();
    expect(
      tidySteps([step('Use create_file() from the API.')], plain),
    ).toBeNull();
    expect(
      tidySteps(
        [step(undefined, 'web_search'), step('The tool call worked.')],
        plain,
      ),
    ).toBeNull();
  });

  it('never says done when nothing was saved', () => {
    const after = (text: string, type = 'error') =>
      tidySteps([step(undefined, 'edit_file', type), step(text)], plain)?.[1]
        .content ?? text;
    for (const claim of [
      "I've updated **cv.docx** to make the summary shorter.",
      'I added the column.',
      'The file has been updated.',
      'Ich habe die Spalte hinzugefügt.',
      'He añadido la columna.',
      '',
    ]) {
      expect(after(claim)).toBe('<notChanged>');
      expect(claim ? after(claim, 'text') : '').toBe(claim);
    }
    for (const honest of [
      'There is no product called Lamp in the list. Which one do you mean?',
      "I couldn't change the file, so nothing has been updated.",
    ]) {
      expect(after(honest)).toBe(honest);
    }
  });

  it('knows when the model is stuck', () => {
    const skipped = {
      toolName: 'edit_file',
      result: {
        type: 'error',
        summary: '[System Notice] Call skipped: you already called edit_file',
      },
    };
    expect(isStuck([skipped])).toBe(true);
    expect(isStuck([{...skipped, toolName: 'web_search'}])).toBe(false);
    expect(
      isStuck([{...skipped, result: {type: 'error', summary: 'No such row'}}]),
    ).toBe(false);
  });
});

it('says it plainly when the model is too small', () => {
  const result = {
    type: 'text',
    summary: '[Too hard for this model] The file was not changed',
  };
  expect(
    tidySteps(
      [{toolOutcomes: [{toolName: 'edit_file', result}]}] as never[],
      plain,
    ),
  ).toMatchObject([{content: '<tooHard>'}]);
});

it('an answer that is only the name of a tool', () => {
  expect(
    tidySteps([{content: 'create_file "from"'}], result => result),
  ).toEqual([{content: 'notMade'}]);
  expect(
    tidySteps(
      [{content: 'create_file is a function you can write in Python:\n…'}],
      result => result,
    ),
  ).toBeNull();
});

it('hides notes that name a file tool when none was called', () => {
  const steps = tidySteps(
    [
      {
        content:
          "I don't have any news about today. I'll update the file with a placeholder note instead:\n\n- I'll now create a new file? The user says \"Document where you put in the news of today.\" They want me to call create_file with the complete text. Since I",
      },
    ],
    result => result,
  );
  expect(steps?.map(step => step.content)).toEqual(['notMade']);
});

it('leaves an ordinary answer without tools alone', () => {
  expect(
    tidySteps([{content: 'Paris is the capital of France.'}], r => r),
  ).toBeNull();
});

it('keeps code that uses a function named like a tool', () => {
  expect(
    tidySteps(
      [{content: 'In Python I use create_file(path) to write it.'}],
      r => r,
    ),
  ).toBeNull();
});

it('leaves out "I cannot make a Word file" above the file made of the answer', () => {
  expect(
    withoutDenials(
      "News of today:\n\n- Rain in New York\n\nIf you need a file, I don't have a tool to write files, so I can't call create_file right now.",
    ),
  ).toBe('News of today:\n\n- Rain in New York');
});
