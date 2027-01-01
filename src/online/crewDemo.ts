import type { Crew, CrewMode, CrewRow } from '../components/crewTable';

/** The preview only: a stand-in for the league's server in this browser, with four friends who play every day. The site never loads it. */
const KEY = 'primeball.crews.preview', FRIENDS = ['Kuba', 'Ola', 'Maks', 'Zuza'], MODES: CrewMode[] = ['five', 'mini', 'alltime'];
interface Kept {
  crews: { code: string; name: string; nick: string; gone: string[] }[];
  mine: Record<string, number>;
}
const read = (): Kept => {
  try {
    return { crews: [], mine: {}, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kept>) };
  } catch {
    return { crews: [], mine: {} };
  }
};
const write = (k: Kept) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(k));
  } catch {
    // this visit only
  }
};
const dice = (text: string): number => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Kuba is the best of them, and nobody plays everything. */
const friend = (name: string, day: string, mode: CrewMode, sofar = 1): number | null => (dice(`${name}${day}${mode}played`) > 0.82 * sofar ? null : Math.round(30 + 9 * (3 - FRIENDS.indexOf(name)) * 0.6 + 45 * dice(`${name}${day}${mode}`)));

export async function crewDemo(fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }> {
  await new Promise((r) => setTimeout(r, 250));
  const k = read(), ok = (data: unknown = null) => ({ data, error: null }), no = (message: string) => ({ data: null, error: { message } });
  const nick = String(args.p_nick ?? '').trim(), name = String(args.p_name ?? '').trim(), code = String(args.p_code ?? '');
  if (fn === 'crew_look') return ok(code ? { code, name: k.crews.find((c) => c.code === code)?.name ?? 'Friday Hoops', players: 4, host: 'Kuba', mine: false } : null);
  if (fn === 'crew_make' || fn === 'crew_join') {
    if (fn === 'crew_make' && name.length < 2) return no('bad_league');
    if (nick.length < 2) return no('bad_name');
    if (FRIENDS.some((f) => f.toLowerCase() === nick.toLowerCase())) return no('taken');
    if (k.crews.length >= 5) return no('too_many');
    const made = fn === 'crew_make' ? Array.from({ length: 6 }, (_, i) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(dice(`${name}${Date.now()}${i}`) * 32)]).join('') : code;
    write({ ...k, crews: [...k.crews.filter((c) => c.code !== made), { code: made, name: name || (k.crews.find((c) => c.code === made)?.name ?? 'Friday Hoops'), nick, gone: [] }] });
    return ok({ code: made, key: 'preview' });
  }
  if (fn === 'crew_post') {
    const rows = args.p_rows as CrewRow[];
    write({ ...k, mine: { ...k.mine, ...Object.fromEntries(rows.map((r) => [`${r.day}|${r.mode}`, r.draft + r.later])) } });
    return ok(rows.length);
  }
  if (fn === 'crew_leave') {
    const who = typeof args.p_member === 'number' ? FRIENDS[args.p_member - 2] : null;
    write({ ...k, crews: who ? k.crews.map((c) => (c.code === code ? { ...c, gone: [...c.gone, who] } : c)) : k.crews.filter((c) => c.code !== code) });
    return ok();
  }
  if (fn !== 'crew_mine') return ok(0);
  const today = String(args.p_day), monday = shift(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7)), hour = new Date().getHours();
  const sum = (who: string | null, from: string, days: number) => {
    let n = 0;
    for (let i = 0; i < days; i++) for (const m of MODES) n += (who ? friend(who, shift(from, i), m, shift(from, i) === today ? (hour + 4) / 28 : 1) : k.mine[`${shift(from, i)}|${m}`]) ?? 0;
    return n;
  };
  const past = Math.round((Date.parse(today) - Date.parse(monday)) / 864e5) + 1;
  return ok(
    k.crews.map((c): Crew => {
      const men = FRIENDS.filter((f) => !c.gone.includes(f)), last = Object.fromEntries(men.map((f) => [f, sum(f, shift(monday, -7), 7)])), best = Math.max(...Object.values(last));
      return {
        code: c.code,
        name: c.name,
        host: true,
        last: men.length ? { points: best, names: men.filter((f) => last[f] === best) } : null,
        men: [
          { id: 1, name: c.nick, me: true, day: Object.fromEntries(MODES.flatMap((m) => (k.mine[`${today}|${m}`] === undefined ? [] : [[m, k.mine[`${today}|${m}`]]]))), week: sum(null, monday, past), crown: false, titles: 0 },
          ...men.map((f) => ({ id: FRIENDS.indexOf(f) + 2, name: f, me: false, day: Object.fromEntries(MODES.flatMap((m) => [friend(f, today, m, (hour + 4) / 28)].flatMap((x) => (x === null ? [] : [[m, x]])))), week: sum(f, monday, past), crown: last[f] === best, titles: last[f] === best ? 1 : 0 })),
        ],
      };
    }),
  );
}
