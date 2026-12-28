import { describe, expect, it } from 'vitest';
import { checkLanguages, detectLanguage, languageOf, type PageText } from '../../src/core/language.js';

const say = (text: string) => detectLanguage(text)?.language ?? null;

describe('the language of a text', () => {
  it('knows a sentence in each supported language', () => {
    for (const [language, text] of [
      ['en', 'You can bring the tools back to any of our shops when the work is done.'],
      ['tr', 'İşiniz bitince aletleri size en yakın şubeye bırakabilirsiniz.'],
      ['de', 'Sie können das Werkzeug nach der Arbeit in einer unserer Filialen abgeben.'],
      [
        'es',
        'Puedes devolver las herramientas en cualquiera de nuestras tiendas cuando termines el trabajo.',
      ],
      ['fr', 'Vous pouvez rendre les outils dans une de nos boutiques quand le travail est fini.'],
      [
        'it',
        'Puoi riportare gli attrezzi in uno dei nostri negozi quando il lavoro è finito, anche la sera.',
      ],
      ['pt', 'Você pode devolver as ferramentas em uma das nossas lojas quando o trabalho não tem mais uso.'],
      ['nl', 'Je kunt het gereedschap na het werk naar een van onze winkels brengen, ook in het weekend.'],
    ] as const) {
      expect(detectLanguage(text), text).toEqual({ language, sure: true });
    }
  });
  it('tells short labels, but is not sure of them', () => {
    expect(detectLanguage('Read more')).toEqual({ language: 'en', sure: false });
    expect(detectLanguage("(OVOKODO'da açılır)")).toEqual({ language: 'tr', sure: false });
  });
  it('says nothing about names, brands, loanwords and single words', () => {
    for (const text of [
      'Beşiktaş Çağrı Şahin',
      'Of Monsters and Men',
      'The North Face',
      'La Casa de Papel',
      'Premium Player',
      'Checkout',
      'iPhone 17 Pro Max 256 GB',
      'Ayşe Yılmaz, Kadıköy',
      'São Paulo',
      '₺1.949',
    ]) {
      expect(say(text), text).toBeNull();
    }
  });
  it('does not guess between two languages that share the words', () => {
    expect(say('de la')).toBeNull();
    expect(say('se a')).toBeNull();
  });
  it('reads a language tag, and leaves the others alone', () => {
    expect(['tr-TR', 'EN_us', 'ja', '', null].map(languageOf)).toEqual(['tr', 'en', null, null, null]);
  });
  it('compares each text with the lang nearest to it', () => {
    const text = (value: string, lang: string | null): PageText => ({
      text: value,
      lang,
      selector: 'p',
      rect: { x: 0, y: 0, width: 1, height: 1 },
      source: 'text',
    });
    const check = checkLanguages([
      text('You can bring them back to any of our shops.', 'en'),
      text('İşiniz bitince size en yakın şubeye bırakabilirsiniz.', 'en'),
      text('İşiniz bitince size en yakın şubeye bırakabilirsiniz.', 'tr'),
      text('İşiniz bitince size en yakın şubeye bırakabilirsiniz.', null),
      text('İşiniz bitince size en yakın şubeye bırakabilirsiniz.', 'ja'),
    ]);
    expect(check.decided).toBe(3);
    expect(check.foreign.map((f) => [f.language, f.lang])).toEqual([['tr', 'en']]);
  });
});
