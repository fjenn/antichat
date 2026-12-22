/**
 * Does this message ask for a file? Only then are the file tools offered in
 * a chat without files, so every other chat's request stays as it was.
 */

/** Names of a file format: enough on their own. */
// Latin letters only at the edges: "一份PDF报告" names a format as well.
const FORMAT =
  /(?<![A-Za-zÀ-ɏ\d])(?:pdfs?|docx|xlsx?|pptx?|csvs?|excel|power\s?points?|spread\s?sheets?|slide\s?(?:shows?|decks?)|pitch\s?decks?|hojas? de cálculo|feuilles? de calcul|planilhas?|fogli? di calcolo|word[- ](?:handouts?|letter|report|copy|sheet|table|cv|docs?|documents?|files?|format|version|datei(?:en)?|dokumente?|bestand|document(?:o|en)?)|(?:documento|document|fichier|archivo|arquivo|file) (?:de |di )?word|(?:as|in|to|into|als|en|em) (?:ms |microsoft )?word(?!\s+(?:of|or|order|for word|count|by|choice|problems?|forms?|games?|puzzles?|only|and deed)))(?![A-Za-zÀ-ɏ\d])/iu;

/** Things that may be a file, when somebody asks to have one made. */
const THING =
  /(?<![\p{L}\p{N}])(?:files?|documents?|docs?|slides?|presentations?|datei(?:en)?|dokumente?|präsentation(?:en)?|folien|archivos?|documentos?|presentaci(?:ón|ones)|diapositivas?|fichiers?|présentations?|diapos?(?:itives?)?|arquivos?|apresentaç(?:ão|ões)|presentazion[ei]|documento|bestand(?:en)?|presentaties?|dia's)(?![\p{L}\p{N}])/iu;

const MAKE =
  /(?<![\p{L}\p{N}])(?:make|making|create|creating|generate|build|write|writing|draft|prepare|produce|export|save|saving|convert|turn|turning|put|putting|give|send|download|need|want|get|do|design|erstell\w*|mach\w*|schreib\w*|generier\w*|exportier\w*|speicher\w*|konvertier\w*|wandle|brauche|haz(?:me)?|crea\w*|genera\w*|escrib\w*|exporta\w*|guarda\w*|convi[eé]rt\w*|necesito|quiero|crée\w*|fais|génère\w*|écris|exporte\w*|enregistre\w*|converti\w*|mets|transforme\w*|crie|faça|faz|gere|escreva|salv\w*|preciso|fai|fammi|scrivi\w*|esporta\w*|maak|schrijf|genereer|exporteer|bewaar|zet)(?![\p{L}\p{N}])/iu;

/** "How do I freeze rows in Excel?" is a question, not an order. */
const QUESTION =
  /^\s*(?:(?:hi|hey|hello|ok(?:ay)?|so)[,!\s]+)?(?:(?:until|till|since|from|for|by|at|on|in|with|about|to) (?=how|what|when|which|who))?(?:how|what|why|when|who|whose|which|where|is|are|does|did|do (?:i|we|they|you|the|\p{L}+s)|has|have (?:i|we|they|the)|can (?:i|we|they|he|she)|will|should|wie|was|warum|worum|wer|wo|wann|welche\w*|cómo|qué|por qué|de qué|quién|cuánt\w*|cuál\w*|comment|pourquoi|de quoi|combien|quel\w*|qu'|como|come|cosa|hoe|wat|waarom)(?![\p{L}\p{N}])/iu;

const MAKE_OTHER =
  /اكتب|أنشئ|انشئ|اصنع|اعمل|حول|写|寫|做|生成|制作|製作|创建|創建|转成|轉成|作って|作成|書いて|変換|만들|작성|변환|сдела|созда|напиш|подготов|преобраз|बना|लिख|کن|بساز|بنویس|oluştur|yap|yaz|hazırla|stwórz|zrób|napisz|buat|tạo|viết/iu;

/** The format comes with "a", "as a", "to"…: not "I want to learn Excel". */
const ONE =
  /(?<![\p{L}\p{N}])(?:an?|as|in|into|to|one|me|my|this|it|that|the|\d+[- ]\w+|eine?n?|als|mir|una?|en|une?|uma?|em|in un|in een|een|di|de|make|create|generate|export|erstelle?|crea|génère|maak)[- ]+(?:(?:small|short|simple|new|nice|one[- ]page|\d+[- ]slide|\w+)[- ]+)?$/iu;
const ABOUT_APP =
  /^\s*(?:readers?|editors?|viewers?|apps?|courses?|formulas?|skills?|help|converters?|tutorials?|tips?|tricks?|functions?|shortcuts?|templates?|experts?|macros?|lessons?|classes|class|for (?:beginners|mac|android))(?![\p{L}\p{N}])/iu;

const LEARNS =
  /(?<![\p{L}\p{N}])(?:learn\w*|how to|better|good|teach|explain|understand|lernen|aprend\w*|apprend\w*)(?![\p{L}\p{N}])/iu;
/** "I want", "I need", "get": may also be about the program itself. */
const ONLY_WANTS =
  /(?<![\p{L}\p{N}])(?:need|want|get|do|give|brauche|necesito|quiero|preciso|fais|fai|haz|faz)(?![\p{L}\p{N}])/giu;
const HOW =
  /(?<![\p{L}\p{N}])(?:(?:how|where|what|why) (?:do|can|should|does|is|are|did)|(?:teach|show|tell|explain)(?: to)?(?: me| us)? how|learn\w* (?:how )?to|wie (?:kann|mache|geht|lerne)|cómo (?:puedo|hago|se)|comment (?:puis|faire|on)|come (?:posso|faccio)|como (?:posso|faço)|hoe (?:kan|maak|moet))(?![\p{L}\p{N}])/iu;

/** "Can I have this as a PDF?", "Is there a way to get a PDF of it?" */
const HAVE_AS = new RegExp(
  [
    // May I, is there…
    /^\s*(?:\p{L}+[,!]\s+)?(?:(?:can|could|may|might) (?:i|we)|do you have|have you got|is there (?:a|any) way|is it possible|kann ich|könnte ich|können wir|gibt es|geht das|(?:me |nos )?(?:lo |la )?(?:puedo|puedes|podrías|podemos|tienes)|[¿\s]*(?:me |nos )?(?:lo |la )?(?:puedo|puedes|podrías|tienes)|je peux|puis-je|peux-tu|pouvez-vous|est-ce que je peux|tu peux|on peut|posso|podes?|você pode|potrei|puoi|si può|kan ik|kunnen we|mag ik|kun je)(?![\p{L}])(?!.*(?<![\p{L}])(?:help|hilfe|ayuda|aide|ajuda|aiuto|hulp)(?![\p{L}]))/iu,
    // …have it…
    /(?:(?=.*(?<![\p{L}])(?:as|als)\s)|.*(?<![\p{L}])(?:have|get|receive|print|download|save|export|haben|bekommen|kriegen|speichern|dar(?:me)?(?:lo|la)?|tener(?:lo|la)?|pasar(?:me)?(?:lo|la)?|avoir|recevoir|donner|obtenir|ter|receber|avere|ricevere|dar(?:e|mi)(?:lo|la)?|hebben|krijgen|opslaan|it|this)(?![\p{L}]))/iu,
    // …as a PDF, or a PDF of it.
    `(?:.*(?<![\\p{L}])(?:as|in|into|to|als|en|em|come|como|comme)\\s+(?:(?:an?|ein(?:e|en)?|una?|une?|uma?|een)\\s+)?(?:${FORMAT.source})|\\s+(?:an?|ein(?:e|en)?|una?|une?|uma?|een)\\s+(?:${FORMAT.source})\\s+(?:\\p{L}+\\s+)?(?:of|from|version|copy|von|davon|de|del|van|di|do|da)(?![\\p{L}]))`,
  ]
    .map(part => (typeof part === 'string' ? part : part.source))
    .join(''),
  'iu',
);

/** About the program or a file they have, not an order for a new one. */
function aboutTheApp(message: string): boolean {
  const format = FORMAT.exec(message);
  const after = format
    ? message.slice(format.index + format[0].length)
    : message;
  const asks =
    LEARNS.test(message) || HOW.test(message) || ABOUT_APP.test(after);
  return (
    asks && (HOW.test(message) || !MAKE.test(message.replace(ONLY_WANTS, '')))
  );
}

/**
 * A plain order for a file in a named format. Only then must the model call
 * a tool: small ones otherwise ask for details, or write it into the chat.
 */
export function ordersFile(text: string): boolean {
  const message = text.trim();
  const format = FORMAT.exec(message);
  if (HAVE_AS.test(message) || asksForPage(message)) {
    return true;
  }
  if (dictated(message)) {
    return true;
  }
  if (!format || !asksForFile(message) || asksQuestion(message)) {
    return false;
  }
  const before = message.slice(0, format.index);
  const after = message.slice(format.index + format[0].length);
  if (ABOUT_APP.test(after)) {
    return false;
  }
  return (
    (MAKE.test(message) && (ONE.test(before) || /^\w+ \w/.test(format[0]))) ||
    MAKE_OTHER.test(message)
  );
}

/**
 * Said, not typed: "Excel file that keeps track of my sleep", "Document where
 * you put in the news of today". The verb got lost; the thing is described.
 */
const DICTATED = new RegExp(
  `^\\s*(?:[\\p{L}']+[,.]?\\s+){0,2}(?:(?:an?|one|new)\\s+)?(?:(?:${FORMAT.source})|(?:word|excel|pdf|powerpoint)?\\s*(?:files?|documents?|docs?|spread\\s?sheets?|presentations?|slides?|slide\\s?decks?))(?:\\s+(?:files?|documents?|docs?|sheets?|spread\\s?sheets?|presentations?|slides?))?[,.]?\\s+(?:that|which|where|with|about|for|listing|tracking|to (?:track|keep|list|log|plan))[,\\s]+(?!(?:i|we|you)\\s+(?:sent|gave|uploaded|attached|made|had|have|shared|wrote)\\b)`,
  'iu',
);

/** "In a Word document.": the format alone, as the whole message. */
const ONLY_FORMAT = new RegExp(
  `^[\\s\\p{P}]*(?:\\p{L}+[.,!]\\s+)?(?:(?:as|in|into|to|als|en|em|como)\\s+)?(?:(?:an?|ein(?:e|en)?|una?|une?|uma?|een)\\s+)?(?:${FORMAT.source})(?:\\s+(?:files?|documents?|docs?|please|bitte|por favor))*[\\s.!]*$`,
  'iu',
);
const dictated = (message: string): boolean =>
  (DICTATED.test(message) || ONLY_FORMAT.test(message)) &&
  !asksQuestion(message) &&
  !/[?？؟]\s*$/.test(message) &&
  message.split(/\s+/).length <= 40;

const A_PAGE =
  '(?:web\\s?(?:page|site)|html5?(?:[- ](?:page|file|document|site))?|(?:landing|home)\\s?page|webseite|webpagina|página web|sitio web|page web|site web|pagina web|sito web|página da web)(?![\\p{L}\\p{N}])';
/** "Build a website for my bakery", but not "a review of my website". */
const MAKES_PAGE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:make|create|build|design|code|program|develop|write|generate|draft|prepare|erstell\\p{L}*|bau\\p{L}*|mach\\p{L}*|schreib\\p{L}*|gestalt\\p{L}*|crea\\p{L}*|haz(?:me)?|diseña\\p{L}*|crée\\p{L}*|fais|conçois|crie|faça|faz|fai|fammi|maak|bouw|ontwerp|need|want|brauche|necesito|quiero)\\s+(?:(?:me|us|mir|uns|mij)\\s+)?(?:(?:an?|one|eine?|einen|una?|une|uma?|een)\\s+)?(?!the |this |that |my |our )(?:(?!(?:of|from|about|for|with|to|on|in|the|this|that|my|our|your|von|über|de|sobre|sur|pour|para|per|van|over)(?![\\p{L}]))[\\p{L}\\p{N}'’-]+,?\\s+){0,5}${A_PAGE}(?!\\s+(?:owner|designer|name|copy|review|audit|plan|idea|title|traffic|url|link|address|where|that sells|to (?:buy|watch|learn|find)))`,
  'iu',
);
const AS_PAGE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:as|into|in|to|als|zu|en|em|come|como|comme|naar)\\s+(?:(?:an?|eine?r?|einen?|una?|une|uma?|een)\\s+)?(?:(?:simple|single|nice|modern|small|little)\\s+){0,2}${A_PAGE}`,
  'iu',
);
/** A page to look at in a browser is wanted, one that is not there yet. */
export function asksForPage(text: string): boolean {
  const message = text.trim();
  if (HOW.test(message) || LEARNS.test(message)) {
    return false;
  }
  return (
    (MAKES_PAGE.test(message) && !asksQuestion(message)) ||
    (AS_PAGE.test(message) &&
      (HAVE_AS_PAGE.test(message) ||
        (MAKE.test(message) && !asksQuestion(message))))
  );
}
const HAVE_AS_PAGE =
  /^\s*(?:\p{L}+[,!]\s+)?(?:can|could|may) (?:i|we) (?:have|get)(?![\p{L}])/iu;

/** "These sound great", after the model asked which columns. */
const AGREES =
  /(?<![\p{L}])(?:sounds? (?:good|great|fine|perfect|right)|(?:that|this|these|those|they|it)(?:'s| is| are)? (?:good|great|fine|perfect|ok(?:ay)?)|perfect|great|fine|go ahead|do it|make it|whatever you (?:think|want)|you (?:choose|decide)|up to you|as you (?:like|wish)|all of (?:them|those|these)|use (?:those|these|them)|me parece bien|perfecto|vale|d'accord|parfait|passt|perfekt|prima|ótimo|perfeito|va bene|perfetto|prima|goed)(?![\p{L}])/iu;

const ONCE_MORE =
  /(?<![\p{L}\p{N}])(?:again|retry|re-?do|once more|try|continue|go (?:on|ahead)|yes|yep|sure|ok(?:ay)?|please do|shorter|longer|instead|only|just|but|nochmal|noch einmal|weiter|ja|kürzer|länger|nur|otra vez|de nuevo|sí|continúa|más|solo|encore|oui|continue[rz]?|plus court|seulement|de novo|sim|continua|mais|só|ancora|di nuovo|sì|più|solo|opnieuw|nog een keer|verder|korter|langer|alleen)(?![\p{L}\p{N}])|再|重新|继续|もう一度|続け|다시|계속|مرة أخرى|ещё раз|снова/iu;

/**
 * "Put the items in an Excel file", "Turn this into slides": about something
 * the user believes to be there. Nothing else in the message says what it is.
 */
const POINTING =
  /^\s*(?:(?:please|can you|could you|can i|could i|may i|can we|now)[,\s]+)*(?:put|turn|convert|make|save|export|write|copy|get|change|have|give\s+me)\s+(?:(?:all|everything)\s+(?:of\s+)?)?(?:this|that|these|those|it|them|(?:(?:the|these|those|this|that|my|all)\s+)+(?:items?|list|tables?|data|numbers|figures|amounts|entries|rows|text|receipts?|photos?|pictures?|images?|scans?|invoices?|expenses|notes|documents?|files?|content|contents|prices|names|addresses))\s+(?:(?:in|into|to|as|onto)\s+)?(?:an?\s+|the\s+)?(?:new\s+)?(?:excel|word|pdf|powerpoint|csv|spreadsheet|slides?|presentation|docx|xlsx|pptx|document|file)(?:\s+(?:file|document|doc|sheet|spreadsheet|table|presentation|slides?))?(?:\s+(?:please|for me))*\s*[.!?]*\s*$/iu;
export const pointsAtSomething = (text: string): boolean => POINTING.test(text);

/**
 * "Please provide the text you want me to shorten.": an answer that only
 * asks for something has nothing in it to put in a file.
 */
export const onlyAsksBack = (answer: string | undefined): boolean => {
  const text = (answer ?? '').trim();
  return (
    !text ||
    (text.length < 300 &&
      (/[?？]\s*$/.test(text) ||
        /(?:(?<![\p{L}])(?:you|please)(?![\p{L}])[^.!?\n]{0,30}|^)(?:provide|share|send|paste|attach|upload|give me|type)(?![\p{L}])/iu.test(
          text,
        ))) ||
    // One short line is no text to keep as a file.
    (text.length < 120 && !text.includes('\n'))
  );
};

/** "An empty invoice template": placeholders are what is wanted. */
export const wantsBlank = (text: string): boolean =>
  /(?<![\p{L}])(?:templates?|blank|empty|forms?|placeholders?|example|sample|log|tracker|planner|vorlage|leere?n?|plantilla|vac[ií][oa]|modèle|vide|modelo|vazi[oa]|modello|vuot[oa]|sjabloon|lege?)(?![\p{L}])/iu.test(
    text,
  );

/** "... with a total row", "and the total at the bottom". */
export const asksForTotal = (text: string): boolean =>
  /(?<![\p{L}])totals?(?: \p{L}+)? (?:row|line|at the (?:bottom|end))|(?:with|and|plus) (?:a |the )?(?:grand )?totals?(?![\p{L}])|(?:mit|und) (?:gesamt)?summe|(?:con|y) (?:el |un )?total|(?:avec|et) (?:le |un )?total|(?:met|en) (?:een |het )?totaal/iu.test(
    text,
  );

/** "Make it about wasps instead": another document, not another wording. */
const OTHER_TOPIC =
  /(?<![\p{L}])(?:about|on)\s+\S.*\binstead\b|\binstead\b.*(?<![\p{L}])about\s|^\W*(?:please )?(?:now )?(?:make|do|write) (?:it|one|that|the same)\b.{0,20}\babout\s/iu;
export const otherTopic = (text: string): boolean =>
  OTHER_TOPIC.test(text) && !ONE_PART.test(text);

/**
 * The file that was ordered one message ago and never came (stopped, or the
 * model asked something back), when this message goes on about it.
 */
export function openOrder(before: string, now: string): string | null {
  return (ordersFile(before) || (asksForFile(before) && AGREES.test(now))) &&
    !/(?<![\p{L}])(?:thanks|thank you|thx|gracias|danke|merci|obrigad[oa]|grazie|bedankt)(?![\p{L}])/iu.test(
      now,
    ) &&
    !asksQuestion(now) &&
    now.trim().split(/\s+/).length <= 16 &&
    (ONCE_MORE.test(now) || AGREES.test(now))
    ? `${before.trim()}. ${now.trim()}`
    : null;
}

/** The words themselves have to change: a plain conversion is not enough. */
const REWORDS =
  /(?<![\p{L}\p{N}])(?:short(?:er|en\w*)|half (?:as long|the length|of it)|too long|longer|summar\w*|simpl\w*|translat\w*|re-?writ\w*|rephras\w*|reword\w*|improv\w*|formal\w*|condens\w*|expand\w*|extend\w*|polish|proofread|correct\w*|add|remov\w*|kürz\w*|länger|zusammenfass\w*|übersetz\w*|umschreib\w*|verbesser\w*|vereinfach\w*|más cort\w*|acort\w*|resum\w*|traduc\w*|reescrib\w*|mejor\w*|simplific\w*|résum\w*|raccourci\w*|plus court\w*|tradui\w*|réécri\w*|amélior\w*|simplifi\w*|mais curt\w*|encurt\w*|traduz\w*|reescrev\w*|melhor\w*|accorci\w*|riassum\w*|più cort\w*|riscriv\w*|migliora\w*|korter|inkort\w*|samenvat\w*|vertaal\w*|herschrijf\w*|verbeter\w*)(?![\p{L}\p{N}])|缩短|縮短|精简|总结|總結|摘要|翻译|翻譯|改写|改寫|要約|短く|翻訳|요약|번역|짧게|لخص|اختصر|ترجم|сократи|короче|перевед|перепиши/iu;
export const asksToReword = (text: string): boolean =>
  REWORDS.test(text) || intoLanguage(text);

/**
 * "Add a column with 10% commission": 0.1. Null when there is no single
 * percentage, or when it is added on top or taken off ("price incl. 21% VAT").
 */
export function percentOf(text: string, header: string): number | null {
  const found = [...text.matchAll(/(\d{1,2}(?:[.,]\d+)?)\s*(?:%|percent)/gi)];
  if (
    found.length !== 1 ||
    /(?<![\p{L}\p{N}])(?:incl\w*|plus|gross|net|after|before|new|higher|lower|increase\w*|decrease\w*|raise\w*|off|inkl\w*|zzgl\w*|incluid\w*|más|inclus\w*)(?![\p{L}\p{N}])/iu.test(
      `${text} ${header}`,
    )
  ) {
    return null;
  }
  return Number((Number(found[0][1].replace(',', '.')) / 100).toPrecision(6));
}

/** "Lower it by 500", "raise every price by 10%": what an old figure becomes. */
export function stepOf(text: string): ((was: number) => number) | null {
  const by = [
    ...text.matchAll(
      /(?<![\p{L}\p{N}])by (?:€|\$|£)?\s?(\d+(?:[.,]\d{1,2})?)(?![\d.,]\d)\s*(%|percent)?/giu,
    ),
  ];
  const down =
    /(?<![\p{L}])(?:lower|reduc\w*|decreas\w*|drop\w*|cut|less|cheaper|down)(?![\p{L}])/iu.test(
      text,
    );
  const up =
    /(?<![\p{L}])(?:rais\w*|increas\w*|higher|rise\w*|more|up|more expensive)(?![\p{L}])/iu.test(
      text,
    );
  if (by.length !== 1 || down === up) {
    return null;
  }
  const amount = Number(by[0][1].replace(',', '.')) * (down ? -1 : 1);
  return was =>
    Number((by[0][2] ? was * (1 + amount / 100) : was + amount).toFixed(2));
}

/** Something to be worked out: a new column for it cannot stay empty. */
const COMPUTES =
  /%|\d|(?<![\p{L}\p{N}])(?:vat|tax(?:es)?|total|sum|net|gross|margin|profit|average|percent\w*|share|difference|price|amount|cost|discount|earn\w*|wages?|salary|times|worth|value|revenue|calculat\w*|comput\w*|mwst|steuer|summe|netto|brutto|gewinn|durchschnitt|prozent|preis|betrag|berechn\w*|iva|impuestos?|suma|neto|bruto|margen|ganancia|promedio|porcentaje|precio|importe|diferencia|calcul\w*|tva|taxe|somme|marge|bénéfice|moyenne|pourcentage|prix|montant|différence|imposto|soma|lucro|média|preço|valor|imposta|somma|prezzo|importo|btw|belasting|totaal|som|winst|gemiddelde?|prijs|bedrag|bereken\w*)(?![\p{L}\p{N}])|税|合計|合计|总|價|价|합계|세금|ضريبة|مجموع|налог|сумма|итог/iu;
export const asksToCompute = (text: string): boolean => COMPUTES.test(text);

const COMMON: Record<string, string> = {
  English:
    'the a an of to and for with my me please make write create about is are in on from as this that it into put add',
  German:
    'der die das ein eine einen und für mit mein meine mir bitte mach mache schreib schreibe erstelle über ist sind von aus als dies ich im zum zur',
  Spanish:
    'el la los las un una de y para con mi me por favor haz crea escribe sobre es en como este esta que del al hazme',
  French:
    'le la les un une des de et pour avec mon ma moi plaît fais crée écris sur est dans comme ce cette que du au',
  Portuguese:
    'o a os as um uma de e para com meu minha por favor faz faça crie escreva sobre é em como este esta que do da no na',
  Italian:
    'il lo la gli le un una di e per con mio mia favore fai crea scrivi su è in come questo questa che del della nel fammi',
  Dutch:
    'de het een van en voor met mijn me mij graag maak schrijf over is zijn in op als dit deze dat naar ik',
};
const LANGUAGE =
  /(?<![\p{L}])(?:english|german|spanish|french|portuguese|italian|dutch|chinese|japanese|korean|arabic|hindi|russian|turkish|polish|swedish|translat\w*|englisch|deutsch|inglés|anglais|inglês|inglese|engels|übersetz\w*|traduc\w*|tradui\w*|traduz\w*|vertaal\w*)(?![\p{L}])/iu;

/** The language of a request, when its small words leave no doubt. */
export function languageOf(text: string): string | null {
  if (LANGUAGE.test(text)) {
    // Another language may be what is asked for.
    return null;
  }
  return writtenIn(text);
}

export const namesLanguage = (text: string): boolean => LANGUAGE.test(text);

/** The language a text is in, whatever languages it speaks of. */
export function writtenIn(text: string): string | null {
  const words = text.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  const [best, next] = Object.entries(COMMON)
    .map(([name, list]) => {
      const known = new Set(list.split(' '));
      return {name, hits: words.filter(word => known.has(word)).length};
    })
    .sort((a, b) => b.hits - a.hits);
  return best.hits >= 2 && best.hits >= next.hits + 2 ? best.name : null;
}

const NUMBERS =
  'one two three four five six seven eight nine ten eleven twelve'.split(' ');
/** "a 5 slide deck", "ten slides": how many, when a number was given. */
export function slidesWanted(text: string): number | null {
  const match =
    /(?<![\p{L}\p{N}])(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[- ]+(?:\p{L}+ )?(?:slides?|folien|diapositivas?|diapos?|dia's)(?![\p{L}\p{N}])/iu.exec(
      text,
    );
  if (!match) {
    return null;
  }
  const count = Number(match[1]) || NUMBERS.indexOf(match[1].toLowerCase()) + 1;
  return count >= 2 && count <= 20 ? count : null;
}

/** New text goes last: "at the end", not "at the end of the skills section". */
const AT_END =
  /(?<![\p{L}\p{N}])(?:at the (?:very )?(?:end|bottom)|am (?:ende|schluss)|al final|à la fin|no final|ao final|alla fine|in fondo|aan het einde?|onderaan)(?![\p{L}\p{N}])(?!\s+(?:of|von|de[rls]?|du|d[oa]|dell[ae']|van)\s+(?!(?:(?:the|this|my|our|it|des|der|das|el|la|le|het|mein\w*|mon|mi)\s+)?(?:whole\s+|entire\s+)?(?:it|files?|documents?|docs?|memo|letter|reports?|text|deck|slides?|presentation|cv|resume|contract|notes?|datei|dokument\w*|brief\w*|texte?s?|documento|archivo|carta|fichier|arquivo|lettre|bestand)(?![\p{L}\p{N}])))|在最后|最后加|末尾|最後に|末尾に|끝에|마지막에|في النهاية|в конце?/iu;
/** "Add a final paragraph": a new one, so not "to the last paragraph". */
const A_LAST =
  /(?<![\p{L}\p{N}])(?:an?|one|another|ein\w*|una?|une|uma?|een)\s+(?:new\s+)?(?:(?:final|last|closing|concluding|letzt\w*|abschließend\w*|últim\w*|ultim\w*|dernier|dernière|laatste)\s+\p{L}+|(?:párrafo|parágrafo|paragraphe|paragrafo) final\w*)(?![\p{L}\p{N}])/iu;
export const asksAtEnd = (text: string): boolean =>
  AT_END.test(text) || A_LAST.test(text);

const ADDS =
  /(?<![\p{L}\p{N}])(?:add|insert|new|include|(?:one|two|three) more|another \p{L}+:|füg\w*|neu\w*|añad\w*|agreg\w*|nuev\w*|ajout\w*|nouve\w*|adicion\w*|nov[oa]|aggiung\w*|nuov\w*|voeg|nieuw\w*)(?![\p{L}\p{N}])|添加|增加|追加|추가|أضف|добав/iu;
export const asksToAdd = (text: string): boolean => ADDS.test(text);

/** A request that only wants to know something. */
const ASKS =
  /(?<![\p{L}\p{N}])(?:summar\w*|explain\w*|tell me|tl;?dr|zusammenfass\w*|erklär\w*|resum\w*|résum\w*|explica\w*|explique\w*|riassum\w*|spiega\w*|samenvat\w*)(?![\p{L}\p{N}])/iu;

const CHANGE =
  /(?<![\p{L}\p{N}])(?:chang\w*|edit\w*|replac\w*|add|remov\w*|delet\w*|fix|correct|re-?writ\w*|renam\w*|updat\w*|translat\w*|make|shorten|insert|set|put|fill|turn|änder\w*|ersetz\w*|füg\w*|lösch\w*|korrigier\w*|übersetz\w*|cambia\w*|añad\w*|agreg\w*|corrig\w*|traduc\w*|quita\w*|elimina\w*|chang\w*|modifi\w*|ajout\w*|supprim\w*|tradui\w*|mud\w*|altera\w*|adicion\w*|aggiung\w*|wijzig\w*|verander\w*|voeg)(?![\p{L}\p{N}])/iu;

const EDITS =
  /(?<![\p{L}\p{N}])(?:call the|should be|get rid|scrap|ditch|leave out|take (?:out|away|off)|chang\w*|replac\w*|add|remov\w*|delet\w*|fix|correct|re-?writ\w*|renam\w*|updat\w*|insert|änder\w*|ersetz\w*|füg\w*|lösch\w*|korrigier\w*|cambia\w*|añad\w*|agreg\w*|corrig\w*|modifi\w*|ajout\w*|supprim\w*|altera\w*|adicion\w*|aggiung\w*|wijzig\w*|verwijder\w*|voeg)(?![\p{L}\p{N}])/iu;

/** "Make the first paragraph more formal", "make my summary shorter". */
const MAKES =
  /(?<![\p{L}\p{N}])(?:make\s+(?:it|this|that|the|my|our|its|all|every)(?![\p{L}\p{N}]).*(?:more|less|shorter|longer|simpler|clearer|better|friendlier|stronger|nicer|formal|bold|professional)|mach\w*\s+(?:es|das|die|den|mein\w*|diese\w*)(?![\p{L}\p{N}]).*(?:kürzer|länger|einfacher|besser|formeller|klarer)|haz\s+(?:lo|el|la|mi|este|esta)(?![\p{L}\p{N}]).*(?:más|mejor)|rends?\s+(?:le|la|mon|ma|ce|cette)(?![\p{L}\p{N}]).*(?:plus|moins|meilleur)|maak\s+(?:het|de|dit|deze|mijn)(?![\p{L}\p{N}]).*(?:korter|langer|beter|formeler|eenvoudiger|duidelijker))(?![\p{L}\p{N}])/iu;

/** "Make it sound a bit warmer": any "-er" for the whole text. */
const SOUNDS =
  /(?<![\p{L}\p{N}])make\s+(?:it|this|that|the \p{L}+|my \p{L}+)\s+(?:sound|read|feel|look|(?:a (?:bit|little)\s+|much\s+|even\s+)?(?!later|earlier|bigger|smaller|larger|higher|lower|cheaper)\p{L}{3,}er)(?![\p{L}\p{N}])/iu;

/** "Shorten the guests section", "translate the whole document". */
const REDOES =
  /^\s*(?:(?:please|can you|could you|bitte|por favor)[,\s]+)?(?:shorten|condense|simplify|rewrite|reword|translate|proofread|improve|kürze?|vereinfache?|übersetze?|verbessere?|acorta|resume|simplifica|traduce|mejora|raccourcis|simplifie|traduis|améliore|encurta|traduz|melhora|accorcia|traduci|migliora|verkort|vertaal|verbeter)\s.*(?:section|paragraph|part|chapter|document|file|letter|contract|memo|cv|resume|slides?|abschnitt|absatz|teil|dokument|datei|brief|vertrag|sección|párrafo|parte|documento|archivo|carta|contrato|partie|paragraphe|fichier|lettre|contrat|seção|parágrafo|arquivo|sezione|paragrafo|contratto|sectie|alinea|deel|bestand)(?![\p{L}\p{N}])/iu;
const TONE =
  /(?<![\p{L}\p{N}])(?:(?:mild|soft|kind|gentl|nic|firm|strict|friendli|warm|polit|clear|stern|sharp|bold)er|(?:more|less) (?:polite|friendly|formal|personal|direct|firm|casual|urgent|professional|confident|serious|neutral|aggressive)|milder|freundlicher|höflicher|netter|strenger|más (?:amable|suave|firme|educad[oa])|plus (?:poli|doux|ferme|aimable)e?|mais (?:educad[oa]|suave|firme)|più (?:gentile|morbid[oa]|ferm[oa])|vriendelijker|aardiger|beleefder|tone|style|wording|language|ton|stil|tono|estilo|stile|toon|stijl)(?![\p{L}\p{N}])/iu;
/** "Milder please", "make it sound friendlier": every sentence of it. */
export const asksForTone = (text: string): boolean =>
  SOUNDS.test(text) || TONE.test(text);
/** The wording is to change, not one name or figure in it. */
export const asksForNewWords = (text: string): boolean =>
  asksToReword(text) ||
  MAKES.test(text) ||
  SOUNDS.test(text) ||
  TONE.test(text);

const DELETES =
  /(?<![\p{L}\p{N}])(?:remov\w*|delet\w*|drop|cut|scrap|skip|(?:can|may|must|has to|should) go(?= (?:now|too|away|out)|\s*(?:[.,!]|$))|ditch|cross (?:\S+ ){0,4}(?:out|off)|cancel\w*|take (?:\S+ ){0,6}(?:out|away|off)|get rid|(?:do not|don['’]?t) (?:want|need)(?= (?!you|it to|to ))|leav\w* (?:\S+ ){0,4}out|no longer|any ?more|no more|discontinued|(?:is|are) gone|nicht mehr|ya no|niet meer|without|only|keep|merge|combine|throw|strike|erase|entfern\w*|lösch\w*|streich\w*|weg|raus|ohne|nur|elimina\w*|borra\w*|quita\w*|sin|solo|sólo|supprim\w*|enlev\w*|retir(?!ed|ement|ing|ee)\w*|sans|seulement|exclu\w*|apag\w*|tira\w*|sem|só|rimuov\w*|cancell\w*|togli\w*|senza|verwijder\w*|schrap\w*|haal|zonder|alleen)(?![\p{L}\p{N}])|删|刪|去掉|削除|삭제|احذف|удал|убер/iu;
export const asksToDelete = (text: string): boolean => DELETES.test(text);
/** The same without words that may mean something else: "only write to her". */
export const plainlyDeletes = (text: string): boolean =>
  DELETES.test(
    text.replace(
      /(?<![\p{L}])(?:only|keep|merge|combine|without|nur|ohne|solo|sólo|sin|seulement|sans|só|sem|senza|alleen|zonder)(?![\p{L}])/giu,
      ' ',
    ),
  );

/** "There are 28 bellows", "5 days not 4", "start an hour earlier". */
const CORRECTS =
  /(?<![\p{L}\p{N}])(?:there (?:are|is)(?: now| only)? \d|instead of|rather than|should (?:be|say|read)|must (?:be|say)|(?:is|are) now|not \d|an? (?:hour|day|week|month) (?:earlier|later)|\d+ \p{L}+ (?:earlier|later)|(?:is|was|are|were|been) (?:moved|changed|wrong|actually)|typo|mistake|any ?more|call the|sign it|(?:one|two|three) more|another \p{L}+:|also (?:need|have|get|want)|we (?:have )?sold|mention that|say that|statt|anstatt|sollte|stimmt nicht|en lugar de|en vez de|debería|au lieu de|devrait|em vez de|deveria|invece d\p{L}*|dovrebbe|in plaats van|zou moeten|klopt niet)(?![\p{L}])/iu;

/** "Translate the invitation", but not one sentence of it. */
const TRANSLATES =
  /^\s*(?:(?:please|can you|could you)[,\s]+)?translate (?:in)?to \p{L}+|^\s*(?:(?:please|can you|could you|bitte|por favor|kun je)[,\s]+)?(?:translate|übersetze?|traduce|traduis|traduisez|traduz|traduci|vertaal)\s+(?:the|this|it|my|our|die|das|den|diese\w*|mein\w*|el|la|le|los|esta|este|mi|ce|cette|mon|ma|o|a|il|de|het|dit|deze|mijn)(?![\p{L}])(?!.*(?:clause|sentence|word|phrase|line|satz|wort|frase|palabra|phrase|mot|parola|zin|woord))/iu;

/** "Put the recipe in French", "mets-la en français". */
const INTO_LANGUAGE =
  /(?<![\p{L}])(?:in|into|to|en|em|auf|ins|al?|naar(?: het)?|in het)\s+(?:english|german|spanish|french|portuguese|italian|dutch|chinese|japanese|korean|arabic|hindi|russian|turkish|polish|swedish|englisch(?:e)?|deutsch(?:e)?|spanisch(?:e)?|französisch(?:e)?|niederländisch(?:e)?|inglés|alemán|español|francés|neerlandés|anglais|allemand|espagnol|français|néerlandais|inglês|alemão|espanhol|francês|português|inglese|tedesco|spagnolo|francese|italiano|engels|duits|spaans|frans|nederlands)(?![\p{L}])/iu;
const PUT =
  /^\s*(?:(?:please|can you|could you|i (?:need|want)|bitte|por favor|kun je)[,\s]+)?(?:put|make|write|turn|set|have|this|it|mets|mettez|traduis|fais|mach|schreib|bring|pon|haz|pasa|põe|passa|metti|zet|maak|schrijf)(?![\p{L}])/iu;
const intoLanguage = (text: string): boolean =>
  INTO_LANGUAGE.test(text) && PUT.test(text);

/** The whole text, not one part of it, into another language. */
export const translatesAll = (text: string): boolean =>
  TRANSLATES.test(text) ||
  (intoLanguage(text) &&
    !/(?<![\p{L}])(?:clause|sentence|word|phrase|line|title|heading|part|section|paragraph|satz|frase|palabra|mot|zin|woord)(?![\p{L}])/iu.test(
      text,
    ));

const NEW_STYLE =
  /(?<![\p{L}])(?:shorter|shorten|too long|more concise|condense|simpler|simplify|clearer|better|friendlier|warmer|longer|(?:mild|soft|kind|gentl|nic|firm|strict|polit|stern)er|(?:more|less) (?:formal|professional|friendly|casual|personal|polite|concise|convincing|simple|direct|firm|urgent|confident|serious|aggressive)|milder|freundlicher|höflicher|más amable|plus polie?|più gentile|mais educad[oa]|vriendelijker|beleefder|rewrite|rephrase|reword|improve|polish|kürzer|kürze|einfacher|formeller|más cort[oa]|más formal|más simple|plus courte?|plus formelle?|plus simple|mais curt[oa]|mais formal|più cort[oa]|più formale|korter|formeler|eenvoudiger)(?![\p{L}])/iu;
const ONE_PART =
  /(?<![\p{L}])(?:part|section|paragraph|sentence|line|title|heading|clause|word|phrase|bullets?|first|last|second|third|add|remove|delete|replace|teil|abschnitt|absatz|satz|parte|párrafo|frase|partie|paragraphe|phrase|deel|alinea|zin)(?![\p{L}])/iu;
/** "Make it shorter", "rewrite my letter more formally": all of it. */
export const rewritesAll = (text: string): boolean =>
  NEW_STYLE.test(text) &&
  !ONE_PART.test(text) &&
  text.trim().split(/\s+/).length <= 14 &&
  !/[\d]/.test(text) &&
  !asksForOther(text);

/** A plain order to change the attached file, or the pages of a PDF. */
export const ordersChange = (text: string, pagesOnly: boolean): boolean =>
  !asksQuestion(text) &&
  !/[?？؟]\s*$/.test(text.trim()) &&
  (pagesOnly
    ? PAGES.test(text)
    : EDITS.test(text) ||
      MAKES.test(text) ||
      SOUNDS.test(text) ||
      REDOES.test(text) ||
      CORRECTS.test(text) ||
      intoLanguage(text) ||
      TRANSLATES.test(text));

/** The first letters of the words that carry meaning. */
const FILLER = new Set(
  'the and for from this that with have has had was were are not you your our their his her its they them there here now also too then than but all any one two can will would should just about into over when what who which how much many more file files please want need make made does did been being some very only still really said says'.split(
    ' ',
  ),
);
const keys = (text: string): string[] =>
  (text.toLowerCase().match(/\p{L}{3,}/gu) ?? [])
    .filter(word => !FILLER.has(word))
    .map(word => word.slice(0, 5));

/** The message uses words that are in the file: it is about what is in it. */
export function speaksOf(text: string, file: string): boolean {
  const there = new Set(keys(file));
  return keys(text).some(key => there.has(key));
}

/** How many of the words that matter two texts share. */
export const sharedWords = (one: string, other: string): number => {
  const there = new Set(keys(other).map(key => key.slice(0, 4)));
  return new Set(
    keys(one)
      .map(key => key.slice(0, 4))
      .filter(key => there.has(key)),
  ).size;
};

const OTHER_START =
  /^\s*(?:thanks?|thank you|ok(?:ay)?|great|perfect|hi|hello|hey|this is|these are|here(?:['’]s| is| are)|can i|should i|write|draft|make me|create|generate|turn|convert|prepare|give|list|tell|show|explain|compare|find|search|suggest|help|describe|check|review|read|look|remind|send|email|save|export|open|danke|gracias|merci|obrigad\w*|grazie|bedankt)(?![\p{L}])/iu;
const ABOUT_ME =
  /(?<![\p{L}])(?:can(?:['’]t|not)|worried|afraid|i think|i feel|wonder\w*|confus\w*|understand|advice|should i|is it|not sure|no idea|curious)(?![\p{L}])/iu;

/** A remark about the file or oneself: "this looks so good". */
const REMARK =
  /(?<![\p{L}])(?:i (?:was|am|feel|felt|got|slept) (?:so|very|really|too|quite)|hungry|tired|happy|sad|excited|nervous|scared|proud|bored|love|hate|like (?:it|this|that)|(?:looks?|sounds?|tastes?|smells?|reads?|seems?|(?:that|this|it)(?:['’]s| is| was)) (?:so |very |really |too |absolutely |quite |pretty )?(?:good|great|nice|bad|delicious|beautiful|boring|strange|yummy|tasty|lovely|perfect|amazing|awesome|wonderful|fantastic|cool|fun|funny|interesting|useful|weird|crazy|wild|expensive|cheap)|thank(?:s| you)|well done|wow|yum(?:my)?|(?:so|very|really|too) (?:good|nice|funny|boring|beautiful|delicious|difficult)|can['’]?t wait|good luck|lol|haha)(?![\p{L}])/iu;

const ENGLISH =
  /(?<![\p{L}])(?:the|this|that|these|can|could|please|change|replace|rename|convert|turn|save|export|make|remove|delete|keep|rotate|merge|combine|put|have|get|as a|to)(?![\p{L}])/iu;
const OTHER =
  /(?<![\p{L}])(?:ich|das|bitte|kann|puedo|puedes|por|je|peux|ça|ik|kan|dit|posso|puoi|isso|questo|en pdf|em pdf|als pdf)(?![\p{L}])/iu;
/** The app may answer itself: its own sentences are in English. */
export const inEnglish = (text: string): boolean =>
  languageOf(text) === 'English' || (ENGLISH.test(text) && !OTHER.test(text));

const PDF_STEPS =
  /(?<![\p{L}])(?:merg\w*|combin\w*|join\w*|remov\w*|delet\w*|rotat\w*|keep|fill|split|extract|convert|turn|translat\w*|then|also|summar\w*|tell me|explain)(?![\p{L}])/giu;
/** "Merge these" and not "merge these and remove page 2". */
export const onlyOneStep = (text: string): boolean =>
  (text.match(PDF_STEPS) ?? []).length <= 1 && !/[?？؟]/.test(text);

/** "That looks great!" and nothing else: there is nothing to do. */
export const onlyRemarks = (text: string): boolean =>
  REMARK.test(text) &&
  text.trim().split(/\s+/).length <= 8 &&
  !/[\d?？؟]|(?<![\p{L}])(?:but|except|only|aber|pero|mais|mas|ma|maar)(?![\p{L}])/iu.test(
    text,
  ) &&
  !ordersChange(text, false) &&
  !asksForFile(text);

/** Told, not asked: "we are closed on Sundays now". */
export const tells = (text: string): boolean =>
  (text.trim().split(/\s+/).length >= 3 ||
    // "Jasper paid"
    /^\s*(?:\d+ \p{L}{3,}|\p{L}{3,} (?:too|also|as well)|\p{L}+ (?:\p{L}{2,}ed|paid|left|came|quit|won|lost|sold|went))[.!]?\s*$/iu.test(
      text,
    )) &&
  text.trim().split(/\s+/).length <= 40 &&
  !onlyAsks(text) &&
  !/[?？؟]\s*$/.test(text.trim()) &&
  !OTHER_START.test(text) &&
  !ABOUT_ME.test(text) &&
  !REMARK.test(text);

const NEW_FILE =
  /(?<![\p{L}\p{N}])(?:new|another|separate|second|own|copy|neue\w*|nuev\w*|nouveau|novo|nuovo|nieuw\w*)(?:\s+\S+){0,2}\s+(?:files?|documents?|docs?|presentations?|sheets?|datei|dokument|archivo|documento|fichier|arquivo|bestand)(?![\p{L}\p{N}])|(?<![\p{L}])a copy(?![\p{L}])/iu;
/** "I don't need the questions slide" is about this file, not a new one. */
export const asksForOther = (text: string): boolean =>
  FORMAT.test(text) || NEW_FILE.test(text);

/** A figure that has to be worked out: "how much did we spend on food?" */
const FIGURE =
  /(?<![\p{L}\p{N}])(?:how much|how many|totals?|sum|average|highest|lowest|the most|the least|maximum|minimum|wie ?viel\w*|summe|insgesamt|durchschnitt\w*|worth|cuánt\w*|suma|promedio|combien|somme|moyenne|quant[oaie]s?|soma|média|somma|media|hoeveel|totaal|gemiddeld\w*)(?![\p{L}\p{N}])/iu;
export const asksForFigure = (text: string): boolean =>
  FIGURE.test(text) && !CHANGE.test(text);

/** A question a table can answer, though not "explain this". */
export const asksTable = (text: string): boolean =>
  (QUESTION.test(text) || /[?？؟]\s*$/.test(text)) &&
  !ASKS.test(text) &&
  !/(?<![\p{L}])how (?:do|can|to)(?! we)(?![\p{L}])/iu.test(text) &&
  !CHANGE.test(text);

/** Only a question: nothing in a file may change for it. */
export const onlyAsks = (text: string): boolean =>
  asksQuestion(text) || (/[?？؟]\s*$/.test(text) && !CHANGE.test(text));

/** Wants to know something, and nothing in the file changed. */
export const asksQuestion = (text: string): boolean =>
  (QUESTION.test(text) || ASKS.test(text)) &&
  !CHANGE.test(text) &&
  !HAVE_AS.test(text);

/** "As plain text", "a .txt file": a format only once there is a file. */
const AS_TEXT =
  /(?<![\p{L}\p{N}])(?:(?:as|in|into|to|als|como|en|em) (?:(?:an?|ein(?:e|en)?|una?|uma?|een) )?(?:plain[- ]?text|markdown|txt|reine[rn]? text|texto (?:plano|simples)|texte brut|platte tekst)|(?:txt|text|markdown|\.md)[- ]files?|textdatei|archivo de texto|arquivo de texto|fichier texte|tekstbestand)(?![\p{L}\p{N}])|\.(?:txt|md)(?![\p{L}\p{N}])/iu;
export const asksForText = (text: string): boolean => AS_TEXT.test(text);

export function asksForFile(text: string): boolean {
  const message = text.trim();
  if (HAVE_AS.test(message) || asksForPage(message) || dictated(message)) {
    return true;
  }
  if (!message || QUESTION.test(message) || aboutTheApp(message)) {
    return false;
  }
  const makes = MAKE.test(message);
  if (FORMAT.test(message)) {
    // "As a PDF please", "PDF bitte": short, or in a language not listed.
    return makes || !/[?？؟]\s*$/.test(message);
  }
  return makes && THING.test(message) && !/\bfile a\b/i.test(message);
}

/** Pages of a PDF: joined, taken out, turned; or a form to fill in. */
const PAGES =
  /(?<![\p{L}\p{N}])(?:only (?:need|want|keep) (?:the )?pages?|merg\w*|combin\w*|join|rotat\w*|turn|flip|split\w*|extract\w*|separat\w*|delete|remove|keep|only pages?|pages? \d|fill\w*|sign|zusammen\w*|verbind\w*|dreh\w*|teil\w*|trenn\w*|lösch\w*|entfern\w*|ausfüll\w*|füll\w*|un(?:e|ir|i)\w*|fusion\w*|gira\w*|rota\w*|divid\w*|separa\w*|elimina\w*|borra\w*|quita\w*|rellena\w*|complet\w*|tourn\w*|pivot\w*|divis\w*|supprim\w*|rempli\w*|junt\w*|exclu\w*|preench\w*|ruota\w*|compila\w*|samenvoeg\w*|draai\w*|splits\w*|verwijder\w*|vul)(?![\p{L}\p{N}])/iu;

export const asksForPages = (text: string): boolean => PAGES.test(text);
