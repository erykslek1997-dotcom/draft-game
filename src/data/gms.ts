/**
 * 2026-12-25 (the user: every AI team "powinny mieć swój styl i charakter draftowania"): the GM behind each franchise,
 * the same in every league draft. `leans` is what he drafts for (engine/leagueAi.ts turns it into picks), biggest first;
 * `alias` and `says` are the scouting report the player reads. Light on purpose: no engine import.
 */
export type Lean = 'defense' | 'shooting' | 'paint' | 'old' | 'modern' | 'stars' | 'depth' | 'passing' | 'scoring' | 'twoWay' | 'thrift';

export interface Gm {
  alias: string;
  says: string;
  leans: [Lean, number][];
}

/** What a lean means at the draft table. */
export const LEAN_TEXT: Record<Lean, { name: string; wants: string; skips: string }> = {
  defense: { name: 'Defense', wants: 'stoppers at every spot', skips: 'scorers who don’t guard' },
  shooting: { name: 'Shooting', wants: 'anyone who bends a defense from deep', skips: 'bigs who live in the paint' },
  paint: { name: 'The paint', wants: 'bigs and finishers at the rim', skips: 'jump shooters' },
  old: { name: 'Old school', wants: 'legends from before 1998', skips: 'today’s stars' },
  modern: { name: 'New school', wants: 'players of the last fifteen years', skips: 'black-and-white tape' },
  stars: { name: 'Stars', wants: 'two superstars, whatever they cost', skips: 'a proper bench' },
  depth: { name: 'Depth', wants: 'backups who could start', skips: 'the most expensive name' },
  passing: { name: 'Playmaking', wants: 'ball handlers and passers', skips: 'finishers who need a feed' },
  scoring: { name: 'Offense', wants: 'buckets, then more buckets', skips: 'defensive specialists' },
  twoWay: { name: 'Two-way', wants: 'players good on both ends', skips: 'one-way specialists' },
  thrift: { name: 'Bargains', wants: 'value under 16 caps', skips: 'anyone who eats the cap' },
};

const g = (alias: string, says: string, a: Lean, wa: number, b: Lean, wb: number): Gm => ({ alias, says, leans: [[a, wa], [b, wb]] });

/** By franchise code (data/franchises.ts). */
export const GMS: Record<string, Gm> = {
  BOI: g('The Antique Dealer', 'If I can find him in colour, he’s too young.', 'old', 0.8, 'paint', 0.2),
  KEN: g('The Rooster', 'Somebody has to shoot it. Might as well be all five.', 'scoring', 0.7, 'stars', 0.3),
  ANC: g('The Icebreaker', 'Big. Then bigger. Then we talk about guards.', 'paint', 0.8, 'defense', 0.2),
  SFE: g('The Trapper', 'Let them come to us. Then don’t let them leave.', 'defense', 0.7, 'thrift', 0.3),
  DUL: g('The Abominable', 'Nobody drives on us twice.', 'paint', 0.55, 'defense', 0.45),
  TUL: g('The Storm Chaser', 'Pass, pass, three. Repeat until the sirens stop.', 'shooting', 0.6, 'passing', 0.4),
  REN: g('The Gambler', 'Two aces and eight blanks still beats your ten sevens.', 'stars', 0.6, 'shooting', 0.4),
  DET: g('The Mechanic', 'Every part fits or it goes back in the box.', 'twoWay', 0.7, 'depth', 0.3),
  SCR: g('The Tunneler', 'We win 81–79 and we sleep like babies.', 'defense', 0.9, 'depth', 0.1),
  HON: g('The Fin', 'You smell a pull-up three. I smell blood.', 'shooting', 0.7, 'scoring', 0.3),
  TPA: g('The Gentle Giant', 'Size never has an off night.', 'paint', 0.7, 'passing', 0.3),
  LUB: g('The Shell', 'Roll up, protect the rim, bill them for the floor burns.', 'defense', 0.6, 'old', 0.4),
  BIS: g('The Unicorn Hunter', 'He does both ends or he does not do Bismarck.', 'twoWay', 0.8, 'modern', 0.2),
  ASP: g('The Purist', 'The game peaked. I have the tapes.', 'old', 0.7, 'passing', 0.3),
  ELP: g('The Sting', 'Our best scorer is your worst mistake.', 'defense', 0.65, 'modern', 0.35),
  FRE: g('The Coupon Clipper', 'Sixteen caps for one man? I can feed three.', 'thrift', 0.7, 'depth', 0.3),
  PIT: g('The Blacksmith', 'Finesse is what you call it when you can’t finish.', 'paint', 0.6, 'old', 0.4),
  BTR: g('The Bayou Boss', 'Feed the big man and get out of the way.', 'paint', 0.6, 'stars', 0.4),
  POR: g('The Lumberjack', 'They don’t make them like that any more. So I draft them.', 'old', 0.65, 'defense', 0.35),
  SPO: g('The Bigfoot', 'You have seen my centers. Nobody believes you.', 'paint', 0.75, 'modern', 0.25),
  LVN: g('The Headliner', 'Nobody ever bought a ticket to see a bench.', 'stars', 0.8, 'scoring', 0.2),
  ORL: g('The Showman', 'One leg, thirty feet, nothing but net.', 'shooting', 0.55, 'modern', 0.45),
  TUC: g('The Prickly One', 'Go on. Touch the paint. See what happens.', 'defense', 0.65, 'paint', 0.35),
  CHI: g('The Whiteout', 'We don’t beat you. We bury you.', 'scoring', 0.6, 'shooting', 0.4),
  MIA: g('The Stargazer', 'Find the brightest thing in the sky. Pay it.', 'stars', 0.65, 'modern', 0.35),
  DEN: g('The Altitude', 'By the fourth quarter you need air and I need my tenth man.', 'depth', 0.7, 'passing', 0.3),
  NOR: g('The Eight Arms', 'Everyone touches it. Everyone.', 'passing', 0.75, 'twoWay', 0.25),
  RAL: g('The Professor', 'I read your scouting report. You misspelled “switch”.', 'defense', 0.55, 'twoWay', 0.45),
  RIC: g('The Undertaker', 'Every scorer has a last bucket.', 'defense', 0.75, 'thrift', 0.25),
  SXF: g('The Stampede', 'First to the rim. Second to the rim. Rebound.', 'paint', 0.7, 'depth', 0.3),
  SYR: g('The Royalist', 'Crowns first. Everyone else carries the train.', 'old', 0.5, 'stars', 0.5),
  YON: g('The Commuter', 'Ten good players. The train runs on time.', 'depth', 0.8, 'thrift', 0.2),
  FLI: g('The Arsonist', 'Defense is what the other team is for.', 'scoring', 0.85, 'modern', 0.15),
  SAC: g('The Panhandler', 'There is gold in round eight. There always is.', 'thrift', 0.55, 'twoWay', 0.45),
  FTW: g('The Rattler', 'You will hear us before you score.', 'defense', 0.6, 'passing', 0.4),
  MAD: g('The Slick One', 'Two passes too many is the right number.', 'passing', 0.55, 'shooting', 0.45),
  LRK: g('The Bricklayer', 'Stack them deep enough and nobody gets through.', 'depth', 0.6, 'defense', 0.4),
  LBC: g('The Beach Bum', 'Why run inside? The sun is out here.', 'shooting', 0.85, 'passing', 0.15),
  CHY: g('The Tall Tale', 'He averaged forty. My grandfather saw it.', 'old', 0.55, 'scoring', 0.45),
  TOP: g('The Optimist', 'Tomorrow’s player, today’s price.', 'modern', 0.7, 'depth', 0.3),
  SHR: g('The Bottom Feeder', 'You throw him back. I fry him.', 'thrift', 0.6, 'paint', 0.4),
  MOB: g('The Death Roll', 'Get him near the basket. The rest is nature.', 'paint', 0.6, 'scoring', 0.4),
  KNX: g('The Night Shift', 'We take what you leave out.', 'thrift', 0.5, 'defense', 0.5),
  BUF: g('The Plow', 'Weather is a lifestyle. So is contact.', 'paint', 0.55, 'twoWay', 0.45),
  CIN: g('The Swarm', 'It is never the one you see.', 'modern', 0.5, 'defense', 0.5),
  SJC: g('The Glider', 'My favourite point guard retired before your first shoes.', 'old', 0.6, 'passing', 0.4),
};
