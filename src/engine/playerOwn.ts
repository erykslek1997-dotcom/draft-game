import type { TraitKey } from './playerTalk';

/**
 * The biggest names, written by hand: one thing you may not know, and what it means on the floor (2026-12-27, the user: "dalej brzmi sztywno
 * i pisze oczywiste rzeczy"). Nothing the page already shows in numbers. `from`, `to`: the seasons (their end years) the text fits. What he
 * means for a match comes from the engine (`components/planAhead.ts`).
 */
export interface OwnPage {
  from: number;
  to: number;
  text: string;
  /** Where the numbers of those years miss what everybody saw. */
  traits?: TraitKey[];
}
export const OWN_PAGES: Record<string, OwnPage> = {
  'Stephen Curry': { from: 2013, to: 2025, text: 'In the 2019 Finals Toronto played a box-and-one against him, a defense you mostly see in school gyms. The shot is half of the reason. The other half starts when he passes: he runs into the next screen, two men go with him, and somebody else gets a layup. The way to get back at him is size, so expect a big guard to post him up.' },
  "Shaquille O'Neal": { from: 1994, to: 2005, text: 'He made one three in nineteen seasons and pulled down two baskets as a rookie, so you know where he wants to be. Once he has the ball under the rim, a foul is the best idea left, and coaches kept extra big men on the bench only for that. At the other end he hates to leave the paint. A center who can shoot makes him choose.' },
  'Michael Jordan': { from: 1987, to: 1998, text: 'In 1988 he led the league in scoring and was Defensive Player of the Year in the same season. Detroit had its own set of rules for him, and most of them came down to a body in his way on every drive. So he built a game that needs no lane: back to the basket, a look over his shoulder, and a jumper he takes while falling away.' },
  'LeBron James': { from: 2009, to: 2021, text: 'San Antonio left the paint full and gave him jumpers in the 2013 Finals. It worked for a while, and in Game 7 he made five threes and scored 37. If you bring a second man instead, he finds the shooter in the far corner before your help gets there. You have the best chance when he has to play against five men who are already back.' },
  'Allen Iverson': { from: 1997, to: 2008, text: 'Larry Brown moved him off the point so that Eric Snow could bring the ball up and he could just score. It took Philadelphia to the Finals in 2001. He played more than 40 minutes a night and never stopped shooting, so a bad first half tells you nothing. He gambles for steals, and when he misses one, his man is already gone.' },
  'Dennis Rodman': { from: 1988, to: 1998, traits: ['glass', 'switch', 'quiet'], text: 'He used to stand under the rim while his teammates warmed up and count how many times the ball turned, to know where each man’s misses go. He guarded small forwards in Detroit and the biggest men in the league in Chicago. The price is at the other end: his man never has to look at him, and that is one more body in front of your best scorer.' },
  'Draymond Green': { from: 2014, to: 2024, traits: ['help', 'switch', 'bigpass'], text: 'Golden State won the 2015 title after it sat its center down and let him play there at 6′6″. He talks all game, and the other four move where he tells them to. Teams leave him open on purpose. That suits him, because with nobody near he has all the time he needs to find Curry or a cutter.' },
  'Victor Wembanyama': { from: 2024, to: 2030, text: 'The box score has his blocks, but it misses the players who get to the paint, see him and dribble back out. He can stand a step inside the arc and still reach the shot of a man behind it. The best way to slow him down is a strong center who gets into his body early, before he has the ball.' },
};
