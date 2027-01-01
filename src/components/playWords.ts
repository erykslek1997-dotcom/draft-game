/**
 * The plays of a game as somebody tells them who jumps up at every one of them (2027-01-01, the user: the same tone everywhere). The engine
 * keeps its own short words ("Bird fadeaway jumper"), and everything that has to know what happened reads those; here is only how they are said.
 */
const SAID: Record<string, string[]> = {
  three: ['drills the three', 'drains the three', 'buries the three', 'hits the three', 'lets it fly, and it’s three'],
  'corner three': ['buries the three from the corner', 'drains the corner three', 'hits it from the corner, three'],
  'deep three': ['hits the three from way out there', 'lets it go from another zip code, good', 'drains the deep three'],
  'three on the move': ['catches it on the run and drills the three', 'hits the three on the move'],
  'pull-up three': ['pulls up and drills the three', 'stops, pops, three'],
  'step-back three': ['steps back and buries the three', 'steps back and drains the three'],
  'fadeaway three': ['falls away and still hits the three'],
  'mid-range jumper': ['drains the mid-range jumper', 'rises up and hits it', 'hits the jumper'],
  'long two': ['drains the long two', 'hits it with his toes on the line'],
  'short jumper': ['drops in the short jumper', 'hits the short one'],
  'running jumper': ['hits it on the run'],
  'turnaround jumper': ['turns and hits it', 'turns around and drops it in'],
  'fadeaway jumper': ['fades away and hits it', 'leans back and buries it'],
  'turnaround fadeaway': ['turns, fades, scores'],
  'pull-up jumper': ['pulls up and hits it', 'stops, pops, scores', 'pulls up and drains it'],
  'step-back jumper': ['steps back and buries it', 'steps back and drains it'],
  'step-in jumper': ['steps in and hits it'],
  'baseline jumper': ['drops it in from the baseline'],
  'jumper from the elbow': ['hits it from the elbow'],
  'turnaround jumper from the block': ['turns on the block and hits it'],
  'bank shot': ['banks it in', 'kisses it in off the glass'],
  'fadeaway bank shot': ['fades away and banks it in'],
  'hook shot': ['hooks it in', 'drops in the hook'],
  'running hook': ['hooks it in on the run'],
  'turnaround hook': ['turns and hooks it in'],
  'baby hook': ['drops in the baby hook'],
  skyhook: ['drops in the skyhook', 'with the skyhook, and nobody can do a thing'],
  floater: ['floats it in', 'floats it over everybody'],
  'finger roll': ['rolls it in off his fingertips', 'finger-rolls it in'],
  layup: ['lays it in', 'scores at the rim', 'gets inside and lays it in'],
  'driving layup': ['drives and lays it in', 'goes all the way to the rim', 'slips by everybody and lays it in'],
  'layup off the glass': ['lays it in off the glass'],
  'layup in traffic': ['lays it in through a crowd'],
  'reverse layup': ['lays it in on the other side of the rim'],
  'switch-hand layup': ['switches hands in the air and lays it in'],
  'drive to the rim': ['drives and scores', 'goes right at the rim and scores'],
  'baseline scoop': ['scoops it in along the baseline'],
  'up-and-under': ['goes up and under and scores'],
  'pump fake and the layup': ['pump-fakes and lays it in'],
  'pump fake and turnaround': ['pump-fakes, turns, scores'],
  'cut to the rim for the layup': ['cuts behind everybody and lays it in'],
  'cut and dunk': ['cuts behind everybody and dunks it'],
  dunk: ['throws it down', 'dunks it', 'slams it home', 'hammers it home'],
  'driving dunk': ['drives and dunks it', 'goes all the way and throws it down'],
  'reverse dunk': ['dunks it backwards'],
  'tomahawk dunk': ['brings down the tomahawk'],
  'alley-oop dunk': ['catches the lob and slams it', 'slams the alley-oop'],
  'alley-oop layup': ['catches the lob and lays it in'],
  'Dream Shake into the layup': ['does the Dream Shake and lays it in'],
  'Dream Shake, turnaround jumper': ['does the Dream Shake, turns and hits it'],
  'Dream Shake, up-and-under': ['does the Dream Shake and goes up and under'],
  putback: ['cleans up the mess', 'puts the miss back in', 'eats the leftovers'],
  'on the break — dunk': ['runs away from everybody and dunks it', 'finishes the break with a dunk'],
  'on the break — layup': ['runs away from everybody and lays it in', 'beats them all down the floor'],
  'misses a three': ['misses the three', 'throws up a brick from deep', 'gets nothing but iron from deep'],
  'misses at the rim': ['misses at the rim', 'can’t finish', 'gets there and misses'],
  'misses a jumper': ['misses the jumper', 'leaves it short', 'gets nothing but iron'],
  'misses a late-clock jumper': ['misses with the clock running out'],
  'from way downtown — beats the buzzer!': ['throws it from way downtown at the buzzer, and it goes in'],
  'heave at the buzzer — no good': ['throws it from the other end at the buzzer, no good'],
  'turnover — bad pass': ['throws it away', 'passes it to nobody'],
  'turnover — lost ball': ['loses the ball', 'dribbles it off his own foot'],
  'turnover — travel': ['travels'],
  'turnover — double dribble': ['dribbles twice, and that’s a whistle'],
  'turnover — out of bounds': ['loses it out of bounds'],
  'turnover — shot-clock violation': ['runs out of time'],
};
const one = (l: string[], at: number) => l[(at * 7 + 3) % l.length];
/** What a man did, without his name: "fadeaway jumper, and one" becomes "fades away and hits it, and one". What nobody has words for stays as it is. */
export function saidOf(rest: string, at: number): string {
  const line = /^(\d)\/(\d)( at the line| in the bonus)?(.*)$/.exec(rest);
  if (line) {
    const [, made, of, , more] = line;
    if (made !== '0' && made !== of) return `makes ${made} of ${of} at the line${more}`;
    const all = { 1: 'the free throw', 2: 'both free throws', 3: 'all three free throws' }[of] ?? 'them all at the line';
    return `${made === '0' ? (of === '1' ? 'misses' : 'bricks') : 'makes'} ${all}${more}`;
  }
  const late = /^beats the shot clock — /.exec(rest);
  if (late) return `beats the shot clock and ${saidOf(rest.slice(late[0].length), at)}`;
  const buzzer = /^(.+?)(?: —| at the buzzer —) beats the buzzer(.*)$/.exec(rest);
  if (buzzer) return `${saidOf(buzzer[1], at)} at the buzzer${buzzer[2]}`;
  const won = /^(.+?) at the buzzer — (.+)$/.exec(rest);
  if (won && SAID[won[1]]) return `${one(SAID[won[1]], at)} at the buzzer — ${won[2]}`;
  const over = /^(blocks|steals it from) (.+)$/.exec(rest);
  if (over) return one(over[1] === 'blocks' ? [`blocks ${over[2]}`, `swats ${over[2]}`, `says no to ${over[2]}`] : [`steals it from ${over[2]}`, `picks ${over[2]}’s pocket`, `robs ${over[2]}`], at);
  const key = Object.keys(SAID).filter((k) => rest === k || rest.startsWith(`${k} `) || rest.startsWith(`${k},`)).sort((a, b) => b.length - a.length)[0];
  return key ? one(SAID[key], at) + rest.slice(key.length) : rest;
}
