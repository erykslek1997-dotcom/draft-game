import type { Speaker } from './deskSeriesTalk';

/**
 * What there is to say about a player (2026-12-27, the user: "suche statystyki można użyć tutaj, bardziej opisać każdego gracza").
 * Every trait has its badge, its headlines, its sentences for his page, and short lines for the scouting report. `playerFile.ts` decides
 * which of them are true. Blanks: {p} his name, {ppg} {rpg} {apg} {spg} {bpg} {tp} {ft} {fta} his real numbers in those years.
 */
export type TraitKey =
  | 'deep' | 'catch' | 'move' | 'create' | 'mid' | 'post' | 'rim' | 'finish' | 'line' | 'pass' | 'bigpass' | 'board' | 'score' | 'stretch' | 'steady'
  | 'block' | 'poa' | 'wing' | 'help' | 'hands' | 'switch' | 'glass'
  | 'nothree' | 'badthree' | 'bricks' | 'weakd' | 'needs' | 'quiet' | 'hole' | 'fouls' | 'cold';
export interface TraitTalk {
  badge: string;
  bad?: true;
  head: string[];
  say: string[];
  /** One line in the report: what to expect of him. */
  line: string[];
}
export const TRAIT_TALK: Record<TraitKey, TraitTalk> = {
  deep: {
    badge: 'Range from anywhere',
    head: ['Guard him where the logo ends', 'There is no bad spot on the floor for him', 'He shoots first and looks at his feet later'],
    say: ['{p} makes {tp}% of his threes, and he doesn’t need anybody to set them up.', 'Go under a screen against {p} and it’s three points. He made {tp}% of them in these years.', 'He pulls up from three off the dribble, and {tp}% of them go in.'],
    line: ['Pulls up from three any time he likes', 'Go under the screen and he shoots', 'Has range from anywhere, and no conscience'],
  },
  catch: {
    badge: 'Knockdown shooter',
    head: ['Don’t help off him. Don’t even look away', 'One free second is all he asks for', 'The most dangerous man who isn’t doing anything'],
    say: ['{p} made {tp}% of his threes in these years, and most of them were ready before the ball came.', 'Leave {p} for one second and it’s three points. {tp}% of them went in.', 'He stands, he waits, he makes {tp}% of his threes. You lose him once a quarter and that’s the game.'],
    line: ['Catches and shoots, and it goes in', 'Leave him alone once and it’s three points', 'Waits for the pass and doesn’t miss much'],
  },
  move: {
    badge: 'Never stands still',
    head: ['Bring somebody who likes running', 'Your man will need a glass of water', 'He runs until you make a mistake'],
    say: ['He never stands still: around one screen, around the next one, and his man has to follow all night.', 'He does his damage without the ball. By the time it arrives, his man is one screen behind.', 'Chasing him is a full-time job, and it isn’t a nice one.'],
    line: ['Runs off screens until you lose him', 'Never stands still. Somebody has to chase him', 'Loses his man first, then gets the ball'],
  },
  create: {
    badge: 'Gets his own shot',
    head: ['Good defense, better shot', 'He doesn’t need a play. He is the play', 'You can’t stop him. You can make him work'],
    say: ['{p} needs no play and no screen. Give him the ball and some room and he finds {ppg} a night.', 'When everything breaks down, {p} makes something out of nothing. That’s where the {ppg} a game come from.', 'He makes his own shots, and he makes them over good defenders.', 'You can play {p} perfectly for twenty seconds. He needs the other four.', 'Late in the clock they all look at {p}, and he likes that.', 'He dribbles, he waits, he shoots over you. {ppg} a night, most of it with a hand in his face.'],
    line: ['Makes his own shot over anybody', 'Give him the ball and get out of the way', 'Needs no play and no screen'],
  },
  mid: {
    badge: 'Mid-range killer',
    head: ['The spot nobody guards is where he lives', 'Two dribbles, one pump fake, two points', 'He still believes in the long two. It believes in him'],
    say: ['He does his work between the line and the paint, where today’s defenses don’t send anybody.', 'Two dribbles, up, two points. {p} gets to his spot in the mid-range and doesn’t care who stands there.', 'Close the rim, close the arc, and {p} still has the part in between.'],
    line: ['Two dribbles into the mid-range and up', 'Scores from the part of the floor nobody guards', 'Finds his spot at the elbow and shoots over you'],
  },
  post: {
    badge: 'Back to the basket',
    head: ['Once he has the ball down low, it’s late', 'Bring a big body. Bring two', 'He asks for the ball with his back to you, and that’s bad news'],
    say: ['{p} works with his back to the basket: catch, bump, turn, {ppg} a night.', 'Let him catch it deep and one man isn’t enough. Two men, and somebody else is open.', 'His footwork down low beats bigger men, and smaller ones have no chance.'],
    line: ['Backs you down and turns over your shoulder', 'Catch it deep and it’s over', 'Works in the post until you send help'],
  },
  rim: {
    badge: 'Attacks the rim',
    head: ['The paint isn’t safe while he’s on the floor', 'He sees a gap where you see a wall', 'One step and he’s behind you'],
    say: ['{p} goes to the rim, and then he goes again. He doesn’t need an invitation.', 'Give him one lane and he’s at the rim before the help is.', 'He plays downhill. Whoever wants to stop him has to stand in the paint and like it.'],
    line: ['Goes to the rim again and again', 'One gap and he’s at the rim', 'Plays downhill until somebody stops him'],
  },
  finish: {
    badge: 'Finishes at the rim',
    head: ['If he catches it near the rim, turn around and run back', 'He has one shot, and it’s the best one there is', 'Nothing fancy. Just two points'],
    say: ['{p} doesn’t shoot jumpers. He rolls, he catches, he finishes above everybody.', 'Almost everything he scores comes at the rim, so everybody knows what’s next, and it still works.', 'He lives on lobs, rolls and other people’s misses.'],
    line: ['Rolls, catches, finishes', 'Scores at the rim and nowhere else', 'Lives on lobs and dump-offs'],
  },
  line: {
    badge: 'Lives at the line',
    head: ['Keep your hands to yourself', 'He finds the contact, the referee finds him', 'Your big men will be on the bench by halftime'],
    say: ['He goes to the line {fta} times a night. Reach in once and you’ll see how.', '{fta} free throws a game: he looks for contact, and he finds it.', 'He gets your men in foul trouble: {fta} free throws a night.', '{p} leans in, you touch him, the whistle blows. {fta} free throws a night.', 'Your big men won’t finish the game. He shoots {fta} free throws a night, and somebody has to commit those fouls.'],
    line: ['Gets fouled more than he gets guarded', 'Looks for contact, and finds it', 'Reach in and he’s at the line'],
  },
  pass: {
    badge: 'Sees every pass',
    head: ['He knows where you’ll be late', 'He makes four other men look good', 'The ball leaves his hands before you turn your head'],
    say: ['{p} hands out {apg} assists a night. Send a second man at him and somebody gets a layup.', 'He sees the open man before the man knows he’s open. {apg} assists a night.', 'Everything they run starts with {p}: {apg} assists, and shots that look easy because of him.'],
    line: ['Finds the open man every time you help', 'Runs the show. Everybody else gets easy shots', 'Sees the pass before you see the cut'],
  },
  bigpass: {
    badge: 'Big man who passes',
    head: ['The best passer on the floor wears big shoes', 'He’s a center until he has the ball', 'Double him and he says thank you'],
    say: ['He’s a big man with a guard’s eyes: {apg} assists a night, most of them to somebody who cut behind your back.', 'Double him in the post and he finds the open man. {apg} assists a night for a man of his size.', 'They play through him up high, and everybody cuts.'],
    line: ['Passes like a guard. Don’t turn your back', 'Double him and he finds the open man', 'Everything runs through his hands up high'],
  },
  board: {
    badge: 'Second chances',
    head: ['A miss is just a pass to him', 'The play isn’t over. It’s never over', 'Box him out. Then do it again'],
    say: ['On their misses he’s already in the air. Box him out or defend twice.', 'He goes after every miss at the offensive end, and gets more than his share.', 'You do everything right for a whole possession, they miss, and {p} puts it back.'],
    line: ['Goes after every miss. Box him out', 'Their misses are his points', 'You’ll have to defend twice'],
  },
  score: {
    badge: 'Scores in bunches',
    head: ['{ppg} a night, whatever you do', 'He gets his. The question is how many', 'Hold him under twenty and frame the box score'],
    say: ['{ppg} points a night, against everybody, in every building.', 'You don’t stop a man who scores {ppg} a game. You make him take harder ones.', 'He scores in bunches: quiet for five minutes, then ten in a row.'],
    line: ['Scores on everybody, every night', 'Gets his points whatever you do', 'Quiet for five minutes, then ten in a row'],
  },
  stretch: {
    badge: 'Big man with range',
    head: ['Your center has to come out, and he hates it out there', 'He’s too big for guards and too far for centers', 'The paint is empty, and it’s because of him'],
    say: ['He takes your big man out of the paint: {tp}% from three at his size.', 'Leave him at the line and he makes {tp}%. Follow him and the rim is open.', 'He’s a big man who’d rather be outside, and at {tp}% he’s right.'],
    line: ['Pulls your center out to the three-point line', 'A big man who shoots like a guard', 'Picks, pops, and makes it'],
  },
  steady: {
    badge: 'A bit of everything',
    head: ['Nobody plans for him. Maybe somebody should', 'Every good team has one of these', 'You’ll only notice him in the box score', 'He does the job. He just doesn’t talk about it', 'He won’t beat you alone. He’ll be there when somebody does', 'Solid, quiet, and still on the floor at the end'],
    say: ['{p} does a bit of everything and nothing too loudly: {ppg} points, {rpg} rebounds, {apg} assists.', '{ppg} points, {rpg} rebounds, {apg} assists. You won’t see him on a poster. Coaches love him.', 'There’s no one thing to take away from {p}. That’s also his problem.'],
    line: ['Does a bit of everything', 'Takes what you give him', 'Nothing loud. Don’t forget him, though', 'Moves the ball, takes the easy one', 'Fits in, wherever you put him', 'Scores when you look somewhere else'],
  },
  block: {
    badge: 'Rim protector',
    head: ['The rim is closed', 'Go around. There is no through', 'He’s waiting for you up there'],
    say: ['He guards the rim: {bpg} blocks a night, and many more shots that never left somebody’s hand.', 'Drive at {p} and you’ll see it come back. {bpg} blocks a night.', 'With {p} behind them, the other four can gamble all they want.', 'Nobody has an easy layup while {p} is standing there.', 'He doesn’t jump at everything. He waits, and then there’s a hand between you and the rim.'],
    line: ['Waits for you at the rim', 'Sends layups back', 'Closes the lane by himself'],
  },
  poa: {
    badge: 'Picks up full court',
    head: ['Your guard won’t enjoy this', 'He’s in your guard’s shirt from the first second', 'Bringing the ball up is suddenly work'],
    say: ['He gets into the ball handler and stays there. Bringing the ball up against him is work.', 'Put him on your best guard and the offense starts five seconds later.', 'He fights over every screen and he’s still there on the other side.'],
    line: ['Gets into the ball handler and stays there', 'Makes your guard’s night long', 'Fights over every screen'],
  },
  wing: {
    badge: 'Takes the best man',
    head: ['Your best scorer has met his evening', 'He asks for the hardest job, and does it', 'Wherever your star goes, he’s already there'],
    say: ['He takes the other team’s best man every night, and most nights that man goes home unhappy.', 'On defense he gets the hardest job and never complains about it.', 'He stays in front, he keeps his hands up, he makes good scorers take bad shots.'],
    line: ['Takes your best man, and enjoys it', 'Makes good scorers take bad shots', 'Stays in front of everybody'],
  },
  help: {
    badge: 'Always in the right place',
    head: ['You’ll beat your man, and there he is', 'The best defender you’ll forget to mention', 'He makes four other men look like defenders'],
    say: ['{p} is never out of place: he helps, he gets back, and his own man still doesn’t get the shot.', 'Watch him away from the ball. That’s where he ruins your play.', 'He sees the drive before it starts and stands in the way.'],
    line: ['Always in the way when you drive', 'Helps, and still gets back to his man', 'Sees your play before you run it'],
  },
  hands: {
    badge: 'Quick hands',
    head: ['Don’t show him the ball', 'That lazy pass? It’s his now', 'He reads your passes like the morning paper'],
    say: ['{spg} steals a night. A lazy pass near {p} is a layup at the other end.', 'He plays the passing lanes and gets {spg} steals a night out of it.', 'Dribble in front of him too long and it’s gone. {spg} steals a night.'],
    line: ['Steals every lazy pass', 'Lives in the passing lanes', 'Don’t dribble in front of him'],
  },
  switch: {
    badge: 'Guards everybody',
    head: ['Big, small, he doesn’t mind', 'There’s no good man to put on him, and no bad one', 'Your pick-and-roll just stopped working'],
    say: ['He switches onto anybody: a center now, a guard five seconds later.', 'Your screens don’t get you anything against him. He just takes the next man.', 'He’s big enough for the post and quick enough for the arc.'],
    line: ['Switches onto anybody', 'Guards big men and small ones', 'Screens don’t help you against him'],
  },
  glass: {
    badge: 'Owns the boards',
    head: ['One shot. That’s all you get', 'Every miss has his name on it', 'He counts rebounds the way others count points'],
    say: ['{rpg} rebounds a night. You get one shot, and then it’s his ball.', '{p} takes {rpg} rebounds a night and doesn’t apologize to his own teammates.', 'When a shot goes up, he already knows where it lands: {rpg} boards a night.', 'Shoot well the first time. {p} takes {rpg} rebounds a night, and there won’t be a second.', '{p} ends possessions: {rpg} rebounds a night, a lot of them over somebody’s back.', 'He gets {rpg} rebounds a night. The rest of them hardly bother to jump.'],
    line: ['Takes every rebound. One shot is all you get', 'Ends your possessions', 'Every miss is his'],
  },
  nothree: {
    badge: 'No three-point shot', bad: true,
    head: ['He won’t shoot it. Everybody knows'],
    say: ['He doesn’t shoot threes. Stand two steps off him and help everybody else.', 'Outside he’s no threat at all, so his man can stay in the paint.', 'He has no three, and defenses know it: they wait for him at the rim.'],
    line: ['Won’t take a three. Stand off him', 'No threat from outside', 'Wants no part of the three-point line'],
  },
  badthree: {
    badge: 'Leave him open', bad: true,
    head: ['Let him shoot. Please, let him shoot'],
    say: ['He takes threes. They don’t go in. Let him.', 'The three is the shot you want from him, and he’ll take it.', 'Give him the long one. It’s the best defense you’ll play all night.'],
    line: ['Takes threes and misses them. Let him', 'The long shot is the one you want from him', 'Give him the three'],
  },
  bricks: {
    badge: 'Foul him', bad: true,
    head: ['When in doubt, foul'],
    say: ['He makes {ft}% of his free throws. If he’s about to dunk it, foul him.', 'At the line he’s a different man: {ft}%. It’s cheaper to foul him than to jump with him.', 'Send him to the line. {ft}% is your friend.'],
    line: ['Foul him: free throws don’t like him', 'The line is his weak spot', 'Bad free throws. Use it'],
  },
  weakd: {
    badge: 'Can’t guard', bad: true,
    head: ['Find him on defense and go'],
    say: ['On defense he’s the man you’re looking for. Run everything at him.', 'He can’t stay in front of anybody. Make him defend, again and again.', 'He rests on defense. Wake him up.', 'At the other end he’s an open door. Whoever he guards should ask for the ball.', 'Defense isn’t his thing. Make it his thing for one evening.'],
    line: ['Rests on defense', 'Can’t stay in front of anybody', 'The man to attack', 'Late to every play on this end', 'Hopes you go at somebody else', 'An open door. Go through it'],
  },
  needs: {
    badge: 'Can’t create', bad: true,
    head: ['Without a pass he’s a spectator'],
    say: ['Put the ball in his hands and nothing happens: he needs somebody else to make the play.', 'He lives off other people’s passes. Cut those off and he disappears.', 'He won’t make a play by himself. Stay close and he’ll give it back.'],
    line: ['Needs somebody to find him', 'Won’t make a play by himself', 'Take away the pass and he’s gone'],
  },
  quiet: {
    badge: 'Barely shoots', bad: true,
    head: ['He’s here for the other end'],
    say: ['He hardly shoots. His man can help all night.', '{ppg} points a night. Nobody plans a defense for that.', 'He won’t hurt you with the ball, so use his man somewhere else.'],
    line: ['Hardly shoots. Help off him', 'He isn’t here to score', 'His man can help everybody else'],
  },
  hole: {
    badge: 'Doesn’t pass', bad: true,
    head: ['The ball goes in and doesn’t come out'],
    say: ['Once he has it, it’s going up. {apg} assists a night. Send everybody.', 'He doesn’t give it back: {apg} assists a night. Double him early.', 'The other four can stop running when he gets the ball. It isn’t coming back.'],
    line: ['Once he has it, it’s going up', 'Doesn’t give it back. Send a second man', 'The ball stops with him'],
  },
  fouls: {
    badge: 'Fouls a lot', bad: true,
    head: ['Go at him early and he’ll sit'],
    say: ['He fouls. Go at him early and he watches the rest from the bench.', 'Two quick drives and he’s in foul trouble. He always is.', 'He can’t keep his hands down. Two early fouls and they’re playing somebody else.'],
    line: ['Fouls a lot. Go at him early', 'Two drives and he’s in foul trouble', 'Can’t keep his hands down'],
  },
  cold: {
    badge: 'Needs many shots', bad: true,
    head: ['He’ll shoot them back into the game. Or you'],
    say: ['He needs a lot of shots for his points. Contest them and let him have the volume.', 'He misses plenty and keeps shooting. Some nights that’s a gift.', 'He never saw a bad shot he didn’t like.'],
    line: ['Needs a lot of shots for his points', 'Takes bad shots. Let him', 'Shoots himself in, or out'],
  },
};

/** What the man who signs it thinks of him: liked, and not. */
export const VERDICT: Record<Speaker, { yes: string[]; no: string[] }> = {
  sosini: { yes: ['Correct player. Anybody who disagrees can log off.', 'I’d pay to watch him warm up.'], no: ['Cool story. Today he comes off the bench.', 'Where are the threes? I’ll wait.'] },
  shyman: { yes: ['He guards. I like him. Done.', 'Ballplayer.'], no: ['No defense. No thank you.', 'Next.'] },
  solin: { yes: ['Grown man. You can’t teach that, and you can’t put it in a spreadsheet.', 'Watch him for five minutes. Then talk to me.'], no: ['Pretty numbers. I watched him. Soft.', 'The chart loves him. I’m not a chart.'] },
  binash: { yes: ['He belongs in the ’80s. That’s the best thing I can say about a man.', 'I have him on tape. On actual tape.'], no: ['One night against the Showtime Lakers and he’d ask for a trade.', 'Nice kid. In 1986 he’d carry the bags.'] },
  jert: { yes: ['Underrated. I’ve been saying it since 2011.', 'You all missed him. I have a document.'], no: ['Overrated. I know what I just wrote. Still.', 'Everybody loves him. That should worry you.'] },
  rotation: { yes: ['This is the man who wins you Game 5 and nobody notices. I notice.', 'Give me nine of him.'], no: ['Great for thirty minutes. Somebody should ask about the other eighteen.', 'Lovely. How are his knees in May?'] },
  rightwing: { yes: ['Sensible player. I’d have him over for dinner.', 'No nonsense. I approve.'], no: ['Too much noise. Pass the ball, son.', 'Talented. Tiring.'] },
  batt: { yes: ['Both ends, amici. Finally one who plays both ends!', 'Bellissimo. He guards, he scores, he goes home.'], no: ['Half a player. The nicer half, but half.', 'Somebody show him where the other basket is.'] },
  prab: { yes: ['He wants the last shot, my friend. Most men only say they do.', 'Four-in-the-morning player, my friend.'], no: ['Nice player, my friend. Nice doesn’t close games.', 'Talent, yes. Killer? Ask me again in June.'] },
  onoffsky: { yes: ['His team is better with him out there. I checked it four ways. 🤓', 'Efficient. That’s my love language.'], no: ['The points are loud. The numbers underneath are quiet. 🤓', 'I ran it twice. I wanted to be wrong.'] },
  bannerman: { yes: ['He’d hang in the rafters. 🍀', 'Boston would sing his name.'], no: ['Good. Not parquet good.', 'Never wore green. It shows. 🍀'] },
  natalie: { yes: ['Worth every cap.', 'I’d sign him today and brag about it tomorrow.'], no: ['At that price? I’ll keep looking.', 'You’re paying for the name.'] },
  jeremy: { yes: ['He’d survive the ’90s. I don’t hand that out.', 'Rewind that. Again. That’s a player.'], no: ['One hard foul from Oakley and he’s a jump shooter.', 'I put on the tape. I turned off the tape.'] },
  lex: { yes: ['A star. The rest of them are staff.', 'Start on the statue.'], no: ['Staff.', 'Useful. I don’t do useful.'] },
  zoran: { yes: ['He thinks before he dribbles. Listen to me: buy the ticket.', 'Beautiful. I’d watch him in an empty gym.'], no: ['Too much dribbling, not enough thinking.', 'He plays loud. I prefer quiet.'] },
  moonbat: { yes: ['top 5 alltime. dont ask who the other 4 are', 'met him once. it wasnt him. still great'], no: ['ive seen better at my gym', 'mid. his number is an odd number'] },
};
