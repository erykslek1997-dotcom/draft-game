import type { TraitKey } from './playerTalk';

/**
 * The biggest names, written by hand: facts about the man, how he plays and how he defends. No slogans (2026-12-27). `from`, `to`: the
 * seasons (their end years) the text fits. What he means for a match comes from the engine (`components/planMan.ts`).
 */
export interface OwnPage {
  from: number;
  to: number;
  text: string;
  /** Where the numbers of those years miss what everybody saw. */
  traits?: TraitKey[];
}
export const OWN_PAGES: Record<string, OwnPage> = {
  'Stephen Curry': { from: 2013, to: 2025, text: 'He holds the record for threes in a season, 402 in 2015–16. He shoots off the dribble from well behind the line. After he passes he runs off screens to get the ball back, so his man has to chase him the whole time. On defense he is smaller than most guards he faces, and teams use screens to get him onto a bigger scorer.' },
  "Shaquille O'Neal": { from: 1994, to: 2005, text: 'He was Finals MVP three years in a row, from 2000 to 2002. He gets the ball close to the basket, and most centers are too light to keep him from the rim. Teams fouled him on purpose, because he made about half of his free throws. On defense he guards the rim but doesn’t like to come out to shooters.' },
  'Michael Jordan': { from: 1987, to: 1998, text: 'He won ten scoring titles and six championships. When he was young he scored mostly on drives. Later he used the post and a turnaround jumper that few defenders could reach. He was also named to the All-Defensive first team nine times and can guard the best guard or wing you face.' },
  'LeBron James': { from: 2009, to: 2021, text: 'He won four MVP awards and four championships. He brings the ball up himself, drives, and passes to the open shooter when a second man comes. He is hardest to stop on the break. On defense he is big enough for forwards and quick enough for most guards.' },
  'Allen Iverson': { from: 1997, to: 2008, text: 'He was MVP in 2001 and led the league in scoring four times at six feet tall. He has the ball most of the time and takes a lot of difficult shots, so he needs many of them to score a lot. He led the league in steals three times, but bigger guards can shoot over him.' },
  'Dennis Rodman': { from: 1988, to: 1998, traits: ['glass', 'switch', 'quiet'], text: 'He led the league in rebounding seven years in a row and was Defensive Player of the Year twice. He guarded everybody from guards to centers. He hardly ever looks for a shot, so his man is free to help on somebody else.' },
  'Draymond Green': { from: 2014, to: 2024, traits: ['help', 'switch', 'bigpass'], text: 'He was Defensive Player of the Year in 2017. At 6′6″ he guards centers and tells everybody else where to stand. On offense he brings the ball up and passes. Teams usually leave him open from three, because he makes about a third of them.' },
  'Victor Wembanyama': { from: 2024, to: 2030, text: 'He led the league in blocks as a rookie with 3.6 a game, and players often turn back when they see him at the rim. At 7′4″ he also dribbles and shoots threes over most defenders. He is thin for a center, so strong ones can push him away from the basket.' },
};
