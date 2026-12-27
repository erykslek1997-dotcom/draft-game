import type { Speaker } from './deskSeriesTalk';
import type { TraitKey } from './playerTalk';

/** Pages written by hand, for the men everybody knows. `from`, `to`: the seasons (their end years) they are true for. */
export interface OwnPage {
  from: number;
  to: number;
  head: string;
  body: string;
  by: Speaker;
  quote: string;
  /** In the scouting report: with the ball, and without it. */
  attack: string;
  defense: string;
  /** Where the numbers of those years miss what everybody saw. */
  traits?: TraitKey[];
}
export const OWN_PAGES: Record<string, OwnPage> = {
  'Stephen Curry': {
    from: 2013, to: 2025, by: 'sosini',
    head: 'He moved the three-point line without asking anybody',
    body: 'Before him a shot from thirty feet was a mistake. Now it’s a play. Give Curry one screen and half a second and it’s already in the air. Then he passes, runs to the corner and gets it back, so whoever guards him never rests. Don’t switch a big man onto him. Don’t go under. Mostly, make him work at the other end, because at this one there isn’t much you can do.',
    quote: 'I was going to analyze him. Then I just watched for an hour.',
    attack: 'Shoots before you’re ready, from anywhere past half court', defense: 'Hides on your weakest man. Go and find him',
  },
  "Shaquille O'Neal": {
    from: 1994, to: 2005, by: 'lex',
    head: 'Nobody found an answer. They only found fouls',
    body: 'Teams kept an extra center on the roster just to have six more fouls to give. Shaq catches it, takes one dribble, turns, and whoever was there isn’t there anymore. One man can’t hold him. Two men leave a shooter alone. The way to live with him is to put him on the free-throw line, where he makes about half, and to run pick-and-rolls at him, because he doesn’t like leaving the paint.',
    quote: 'He isn’t a center. He’s weather.',
    attack: 'Catch, turn, dunk. Bring two men, and some fouls', defense: 'Big at the rim, but he won’t come out to the arc',
  },
  'Michael Jordan': {
    from: 1987, to: 1998, by: 'jeremy',
    head: 'Say one word to him and it’ll cost you forty',
    body: 'Ten scoring titles, and he remembers every man who thought he could guard him. Jordan gets to his spot, goes up, and waits until you come down. He used to win at the rim. Later he won with the fadeaway. It didn’t change much for the man in front of him. He takes your best guard at the other end, too, and enjoys that more. If he shoots a three, be polite and let him.',
    quote: 'I’ve seen this tape four hundred times. The other guy still loses.',
    attack: 'Gets to his spot and rises over anybody', defense: 'Takes your best guard personally',
  },
  'LeBron James': {
    from: 2009, to: 2021, by: 'lex',
    head: 'He read your play before you drew it',
    body: 'Built like a power forward, passes like a point guard, runs the floor like nobody that size should. Step in front of LeBron and the ball is in the corner. Stay home in the corner and he’s at the rim. In the open floor there’s only one good idea, and that’s to be somewhere else. The long jumper is what you give him. Some nights he takes it, and thanks you.',
    quote: 'Everybody else on the floor is his staff. Some of them know it.',
    attack: 'Comes at the rim, and finds the corner if you help', defense: 'Appears from behind when you think you’re alone',
  },
  'Allen Iverson': {
    from: 1997, to: 2008, by: 'shyman',
    head: 'The smallest man on the floor takes all the shots',
    body: 'He led the league in scoring four times and got knocked down more than anybody. Iverson’s first step is gone before you see it, and if you bite on the crossover you’re in good company. He needs a lot of shots and has never apologized for one. So let him have the long ones and close the lane. On defense he hunts the ball, not his man. When he gambles, go around him.',
    quote: 'Smallest guy. Biggest heart. Ballplayer.',
    attack: 'Crosses you over and goes. Takes thirty shots, needs them', defense: 'Gambles for steals. Go around him',
  },
  'Dennis Rodman': {
    from: 1988, to: 1998, by: 'natalie', traits: ['glass', 'switch', 'quiet'],
    head: 'He doesn’t want your points. He wants the ball back',
    body: 'Seven rebounding titles in a row from a man who didn’t care if he scored. Rodman studied how every shooter misses and stood where the ball was going to land. He guards anybody you give him, gets under their skin, and they start thinking about him instead of the game. With the ball he does nothing, so leave him. Just don’t forget where he is when the shot goes up.',
    quote: 'Costs almost nothing, wins you the glass. Best deal in basketball.',
    attack: 'Won’t shoot. Will take every miss you allow', defense: 'Guards anybody, and gets under his skin',
  },
  'Draymond Green': {
    from: 2014, to: 2024, by: 'batt',
    head: 'He scores nothing and runs everything',
    body: 'Look at the points and you’ll wonder what he’s doing here. Then watch four other men play better defense because Draymond is shouting at them. He guards centers without being one, he guards guards without being one, and he’s usually where you wanted to pass. With the ball he’s the extra pass that makes the play. Leave him open at the line. Everybody does, and it nearly works.',
    quote: 'Both ends! One of them only with the mouth, but both ends!',
    attack: 'Makes the extra pass. You can leave him open', defense: 'Guards all five, and tells the other four where to stand',
  },
  'Victor Wembanyama': {
    from: 2024, to: 2030, by: 'zoran',
    head: 'He blocks shots you haven’t taken yet',
    body: 'You think you’ve got an open layup. Then a hand comes from somewhere it shouldn’t be, and next time you don’t try. That’s Wembanyama’s defense: half of it happens in your head. At the other end he brings the ball up, steps back and shoots a three over everybody, because nobody is tall enough to mind. Be strong with him. He doesn’t love a shoulder in the chest, and that’s about the only thing he doesn’t love.',
    quote: 'Listen to me. I’ve waited forty years for this one.',
    attack: 'Shoots over everybody, from everywhere', defense: 'Changes every shot near the rim. Even the ones you don’t take',
  },
};
