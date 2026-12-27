// Which language a piece of page text is in, without a model or a dependency: function words and a few letters that
// only one of the supported languages uses. It answers only when the evidence is clear, because names, brands and
// loanwords ("Premium", "Checkout") are at home in every language. No answer is the normal answer for short text.

export type LanguageCode = 'en' | 'tr' | 'de' | 'es' | 'fr' | 'it' | 'pt' | 'nl';

/** Very common words. Words that several languages share are listed in each of them, so they decide nothing. */
const WORDS: Record<LanguageCode, string> = {
  en: 'the and of to in is are was were be been for with your you we our us this that these those it its on at by from as or not can will have has had what when where which who how why if all any more do does but they their there here about into than then an',
  tr: 've bir bu için ile da de mi ne en çok daha her gibi olarak olan sonra kadar veya ya ama değil var yok sen siz biz size sana bize nasıl neden hangi kaç tüm bütün şu şey ise hem göre üzere artık yeni',
  de: 'der die das und ist sind ein eine einen einem einer nicht mit für auf von zu im in den dem des sie wir ihr ihre ihren unser unsere wird werden kann können haben hat auch als oder aber bei nach aus wie was wenn mehr alle über bis zum zur',
  es: 'el la los las de y en un una es son que por para con su sus se del al más como pero no lo le nos nuestro nuestra tu tus está están ser tiene todo todos cuando donde qué cómo este esta sin sobre o a',
  fr: 'le la les de des du et en un une est sont que qui pour par avec sur dans ce cette ces vous votre vos nous notre nos au aux plus pas ne se sa son ses il elle ou mais comme être avoir tout tous à où',
  it: 'il lo la i gli le di e in un una è sono che per con su da del della dei delle al alla nel nella più come ma non si ci tuo tua vostro nostro nostra questo questa tutti tutto anche o a essere hai',
  pt: 'o a os as de e em um uma é são que por para com seu sua seus suas se do da dos das no na nos nas ao mais como mas não você nós nosso nossa este esta todos tudo quando onde ou ser tem está',
  nl: 'de het een en is zijn van in op te voor met niet dat die deze dit je jouw u uw wij we ons onze ook als of maar bij naar uit aan om er wordt worden kan kunnen heeft hebben wat wanneer waar hoe meer alle',
};

/** Words of controls: two of them make a label ("Read more"), which has no function words of its own. */
const CONTROLS: Partial<Record<LanguageCode, string>> = {
  en: 'read learn more sign skip content close open show view next previous click search submit loading add remove',
  tr: 'devam giriş yap kapat aç gönder göster oku fazla incele ara ekle sil kaydet yükleniyor sayfa',
  de: 'mehr erfahren weiter schließen öffnen anmelden suchen zurück senden anzeigen',
  es: 'leer más ver cerrar abrir buscar enviar siguiente iniciar sesión',
  fr: 'lire plus voir fermer ouvrir rechercher envoyer suivant connexion savoir',
};

const set = (words: string | undefined) => new Set((words ?? '').split(' ').filter(Boolean));
const LEXICON = Object.fromEntries(
  (Object.keys(WORDS) as LanguageCode[]).map((l) => [
    l,
    { words: set(WORDS[l]), controls: set(CONTROLS[l]) },
  ]),
) as Record<LanguageCode, { words: Set<string>; controls: Set<string> }>;

/** A lower-case word with such a letter is written in that language; a capitalised one may be a name (Beşiktaş). */
const LETTERS: Partial<Record<LanguageCode, RegExp>> = { tr: /[ğşı]/u, de: /ß/u, pt: /[ãõ]/u, es: /ñ/u };

export function languageOf(tag: string | null | undefined): LanguageCode | null {
  const base = (tag ?? '').trim().toLowerCase().split(/[-_]/)[0] ?? '';
  return base in LEXICON ? (base as LanguageCode) : null;
}

export interface Detected {
  language: LanguageCode;
  /** Enough text to be sure; without it a person should look. */
  sure: boolean;
}

/** The language of a text, or null when it is not clear. */
export function detectLanguage(text: string): Detected | null {
  const tokens = text.normalize('NFC').match(/\p{L}+(?:['’]\p{L}+)?/gu) ?? [];
  if (tokens.length < 2) return null;
  const lower = [...new Set(tokens.map((t) => t.toLocaleLowerCase('en')))];
  // "Of Monsters and Men", "The North Face": a name keeps its capitals. Labels made of control words only do not count.
  const nameLike = tokens.length < 6 && tokens.filter((t) => t.length > 3).every((t) => /^\p{Lu}/u.test(t));
  const scores = (Object.keys(LEXICON) as LanguageCode[]).map((language) => {
    const { words, controls } = LEXICON[language];
    const known = lower.filter((t) => words.has(t) || controls.has(t));
    const letters = tokens.filter((t) => LETTERS[language]?.test(t) && !/^\p{Lu}/u.test(t)).length;
    const label = known.length === lower.length && lower.some((t) => controls.has(t));
    return { language, score: nameLike && !label ? 0 : known.length + 2 * letters };
  });
  scores.sort((a, b) => b.score - a.score);
  const [best, second] = scores as [(typeof scores)[number], (typeof scores)[number]];
  // Two signs, and clearly more than the runner-up (Spanish and Portuguese share half of their small words).
  if (best.score < 2 || best.score < second.score * 1.5 || best.score - second.score < 2) return null;
  return {
    language: best.language,
    sure: (tokens.length >= 8 && best.score >= 4) || (tokens.length >= 5 && best.score >= 6),
  };
}

export interface PageText {
  text: string;
  selector: string;
  rect: { x: number; y: number; width: number; height: number };
  /** The nearest `lang` attribute. */
  lang: string | null;
  /** Where the text is: on the page, or only in a name for assistive technology. */
  source: 'text' | 'aria-label' | 'alt' | 'title' | 'placeholder';
}

export interface ForeignText extends PageText {
  language: LanguageCode;
  sure: boolean;
}

export interface LanguageCheck {
  /** Texts whose language could be told. */
  decided: number;
  foreign: ForeignText[];
}

/** The texts that are in another language than their `lang` says. */
export function checkLanguages(texts: readonly PageText[]): LanguageCheck {
  let decided = 0;
  const foreign: ForeignText[] = [];
  for (const item of texts) {
    const declared = languageOf(item.lang);
    const found = declared && detectLanguage(item.text);
    if (!found) continue;
    decided++;
    if (found.language !== declared) foreign.push({ ...item, ...found });
  }
  return { decided, foreign };
}
