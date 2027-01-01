import { normalizePlayerName } from './schema';

/**
 * 2026-11-11 (the user: "zamiast Antetoko.. zmień na Giannis", "Wemban.. na Wemby, Kareema na
 * Kareem"): the short name a card, a table row or the live feed shows, where the surname is cut off
 * or ambiguous and the league has a name everyone uses. The full name stays everywhere it fits.
 */
const NICKNAMES: ReadonlyMap<string, string> = new Map(
  (
    [
      ['Giannis Antetokounmpo', 'Giannis'],
      ['Victor Wembanyama', 'Wemby'],
      ['Kareem Abdul-Jabbar', 'Kareem'],
      ['Wilt Chamberlain', 'Wilt'],
      ['Magic Johnson', 'Magic'], // "M. Johnson" is also Marques and Mickey in the pool
      ["Shaquille O'Neal", 'Shaq'],
      ['Shai Gilgeous-Alexander', 'SGA'],
      ['Karl-Anthony Towns', 'KAT'],
      ['Kentavious Caldwell-Pope', 'KCP'],
      ['Michael Kidd-Gilchrist', 'MKG'],
      ['Matthew Dellavedova', 'Delly'],
    ] as [string, string][]
  ).map(([name, nick]) => [normalizePlayerName(name), nick]),
);

export function nicknameFor(name: string): string | undefined {
  return NICKNAMES.get(normalizePlayerName(name));
}

/** The family name comes first in his language: "Y. Ming" would cut the wrong one. */
export const FAMILY_FIRST = 'Yao Ming';
/** "Shaquille O'Neal" -> "S. O'Neal". */
export function initialAndSurname(name: string): string {
  if (name === FAMILY_FIRST) return name;
  const w = name.split(' ');
  return w.length < 2 ? name : `${w[0][0]}. ${w.slice(1).join(' ')}`;
}

/**
 * 2026-11-12 (the user: "jak jest miejsce to może być S. O'Neal"): on a card or a table row the
 * nickname stands in only where the regular short name will not do — longer than `SHORT_NAME_MAX`
 * (a card cuts "Wemban…", "K. Abdul-Jab…") or shared with another pool player ("M. Johnson").
 * `regular` is the form the caller would show; the live feed keeps its broadcast names.
 */
const SHORT_NAME_MAX = 12;
const SHARED_SHORT_NAME = new Set(['Magic Johnson'].map(normalizePlayerName));
export function nicknameIfNeeded(name: string, regular: string): string {
  const nick = nicknameFor(name);
  if (!nick) return regular;
  return regular.length > SHORT_NAME_MAX || SHARED_SHORT_NAME.has(normalizePlayerName(name)) ? nick : regular;
}

/**
 * 2026-11-12 (the user: "na desktopie się nie mieści?" — "W. Chamberlain" fits a wide card, "Wilt"
 * was there only because of a character count): the forms a name can take where the room is
 * measured, longest first, the nickname last. The screen shows the first one that fits
 * (`FitName`). A short name shared with another pool player ("M. Johnson") never shows: it is the
 * full name, or the nickname.
 */
export function nameForms(name: string, forms: string[]): string[] {
  const nick = nicknameFor(name);
  if (!nick) return forms;
  if (SHARED_SHORT_NAME.has(normalizePlayerName(name))) return [...forms.filter((f) => f === name), nick];
  return [...forms.filter((f) => f !== nick), nick];
}

/** A phone's slot has room for about seven letters: a longer surname gives way to the first name
 * ("Klay" for Thompson; 2026-10-29, the user: "Może być po prostu 'Klay'"). */
export function surnameOf(shown: string): string {
  if (shown === FAMILY_FIRST) return 'Yao';
  const w = shown.replace(/ \(.*\)$/, '').split(' '); // "Reggie Williams (VMI)" is a Williams
  return w.length > 2 && /^(Jr\.?|Sr\.?|II|III|IV)$/i.test(w[w.length - 1]) ? w.slice(-2).join(' ') : w[w.length - 1];
}
