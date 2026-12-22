import {guessLatinLanguage, titleMatchesLanguage} from '../title';

it('knows short English orders', () => {
  for (const said of [
    'Please create an HTML website.',
    'Mean Excel file that, uh, basically, uh, keeps track of my, of my sleep.',
    'Document where you put in the news of today.',
  ]) {
    expect([said, guessLatinLanguage(said)]).toEqual([said, 'en']);
  }
  for (const [said, lang] of [
    ['Haz una hoja de cálculo para mi sueño', 'es'],
    ['Crie um site para a minha padaria', 'pt'],
    ['Mach mir bitte eine Tabelle', 'de'],
  ]) {
    expect([said, guessLatinLanguage(said)]).toEqual([said, lang]);
  }
  expect(
    titleMatchesLanguage(
      'Creación de sitio web HTML',
      'Please create an HTML website.',
      '',
    ),
  ).toBe(false);
});
