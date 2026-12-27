import type { ExpertId } from './desk';

/**
 * What the experts say around a playoff series (2026-12-26, the user: "zamiast smutnych statystyk można wykorzystać panel ekspertów").
 * Each one has a pick and sticks to it, each one has a way he would play it, and they are wrong as often as people on television are.
 * `{you}` and `{them}` are the best men of the two teams, `{T}` the rival's name, `{p}` and `{n}` the man in question and his points.
 */
export interface Voice {
  /** Why you win, and why they do. */
  you: string[];
  them: string[];
  /** His pick won last night, and it lost. */
  up: string[];
  down: string[];
  tied: string;
  seven: string;
  /** Somebody's great night, and a star's bad one. */
  big: string[];
  cold: string;
  /** How he would play it. Mostly how he would always play it. */
  way: string[];
  /** In a time-out: one of theirs is hot, you are behind, you are ahead. */
  hurt: string;
  behind: string;
  ahead: string;
}
export type Speaker = Exclude<ExpertId, 'host'>;
export const VOICES: Record<Speaker, Voice> = {
  sosini: {
    you: ['Shoot forty threes and book the flights. This is not complicated.', '{you} has more range than their coach has ideas. You win this.'],
    them: ['{T} understand spacing. You’re still arguing about it. Sorry.', '{them} with that much room? Log off now, save yourself the pain.'],
    up: ['I posted this pick on Monday. Go and like it.', 'Modern basketball wins again. Weird how that keeps happening.', 'Screenshot this one too.'],
    down: ['I’m not wrong. The shots were wrong.', 'Small sample. Do not quote me. Do not screenshot me.', 'The process is fine. The result can log off.'],
    tied: 'Tied. Half of you will be apologizing to me by Sunday.',
    seven: 'Game 7. Whoever is brave enough to shoot wins. Write it down.',
    big: ['{p} with {n}. Hang that shot chart in a museum. The modern wing.', '{n} from {p}. If you don’t like this, you don’t like basketball.'],
    cold: '{p} shot like he was parallel parking. It happens. It can’t happen twice.',
    way: ['Everybody says protect the paint. I say take their threes away, then take yours.', 'Take the three. Then take another one. That’s my whole scouting report.'],
    hurt: '{p} has all the room he wants. Put a hand in his face. Any hand.',
    behind: 'You’re trading twos for threes. Do the maths, then shoot.',
    ahead: 'Don’t you dare slow down. Keep shooting.',
  },
  shyman: {
    you: ['You. Better defense. Done.', 'You win. Get stops. Simple.'],
    them: ['{T}. They guard. You don’t.', '{them} is a problem. You have no answer. {T}.'],
    up: ['Told you.', 'Stops. Like I said.', 'Not a surprise.'],
    down: ['No defense. No series.', 'Embarrassing. I’m not changing my pick.', 'Still my pick. Barely.'],
    tied: 'Even. First team to guard somebody wins.',
    seven: 'Game 7. Get one stop more than them. That’s it.',
    big: ['{p}. {n}. Ballplayer.', '{n} for {p}. Nobody guarded him. Nobody.'],
    cold: '{p} was bad. Not unlucky. Bad.',
    way: ['Stop {them}. Nothing else matters.', 'Close the paint. Live with the rest.'],
    hurt: '{p} again. Guard him. Please.',
    behind: 'Get a stop. Then another one. Then we talk.',
    ahead: 'Good. Now don’t relax. You always relax.',
  },
  solin: {
    you: ['Put the laptop away and watch {you}. Grown man. You win this.', 'I’ve seen them up close. Cupcakes. You win, no doubt.'],
    them: ['{them} does what he wants out there. You can’t measure that. You’ll feel it.', '{T} are tougher. I saw it in warm-ups. Argue with a wall.'],
    up: ['Eye test. Undefeated this week.', 'No chart told me this. My eyes did.', 'I said it before the tip. I’ll say it again now.'],
    down: ['I know what I saw. The scoreboard didn’t see it.', 'They got soft. Grown men don’t get soft twice.', 'My eyes are fine. Their legs aren’t.'],
    tied: 'Good. A real series. Put the calculators down.',
    seven: 'Game 7 is played with a hand in your face. Bring grown men.',
    big: ['{n} for {p}, and none of it was luck. I watched every one.', '{p}. {n}. Balance, nerve, footwork. Show it to your kids.'],
    cold: '{p} looked tired before the anthem. I noticed. Nobody asked me.',
    way: ['Go inside until somebody cries. Then go inside again.', 'Find their softest defender and go at him all night. I’d enjoy that.'],
    hurt: '{p} is comfortable. Make him uncomfortable. That’s coaching.',
    behind: 'You’re playing soft. Get to the rim and get hit.',
    ahead: 'They’re tired. I can see it from here. Keep going at them.',
  },
  binash: {
    you: ['{you} would have started in 1986. That’s the highest praise I have.', 'You play the right way. The Showtime way, almost. You take it.'],
    them: ['{T} remind me of a real ’80s team. You remind me of a remake.', '{them} would have been a star in 1985. Yours would have carried his bags.'],
    up: ['It’s the ’80s all over again. Finally.', 'Magic would have smiled at that one.', 'I’ve been right since 1987.'],
    down: ['In 1988 that was a foul. And a fight.', 'This is what happens when you stop running.', 'The remake beat the original. Disgusting.'],
    tied: 'Tied, like in ’84. Somebody turn off the air conditioning.',
    seven: 'Game 7. No load management, no minutes limit. Basketball like it used to be.',
    big: ['{n} for {p}. With hand-checking. In my head there was hand-checking.', '{p} with {n}. That tape goes on my shelf. Next to Magic.'],
    cold: '{p} wouldn’t have survived one night in Detroit. Tonight proved it.',
    way: ['Rebound and run. It won five titles in the ’80s, it can win one series.', 'Send everybody to the glass. Nobody does it anymore. Free points.'],
    hurt: '{p} is having fun out there. In my day somebody would have fixed that.',
    behind: 'Get out and run! What are you saving your legs for?',
    ahead: 'Finish them. In the ’80s we finished them.',
  },
  jert: {
    you: ['Nobody picks you. That’s why I pick you. The almanac agrees.', 'I have 412 rows on this matchup. You win. None of you will read why.'],
    them: ['Everybody loves you this week. Everybody is wrong. {T}.', '{them} is the most underrated man in this series. I said so in 2011.'],
    up: ['As I wrote in 2011. The post is still pinned.', 'I accept apologies in writing.', 'Predictable. I predicted it.'],
    down: ['You’re all reading this result wrong. I have a document.', 'Historically, this changes nothing. I checked.', 'The better team lost tonight. It happens. I keep a list.'],
    tied: 'Tied, which is exactly what row 212 says.',
    seven: 'Everyone knows who wins this Game 7. Everyone is wrong.',
    big: ['{p} and his {n}. Everyone will call it great. It was only very good.', '{n} for {p}. I expected it. I expected it twice.'],
    cold: 'Everybody blames {p}. I blame the man who passed to him.',
    way: ['Everyone will tell you to stop {them}. Let him shoot. Stop the other four.', 'Overrated: protecting the paint. Underrated: getting back on defense.'],
    hurt: 'Everyone panics about {p}. He’ll cool off. Probably. I have a chart.',
    behind: 'The crowd says panic. The almanac says wait.',
    ahead: 'A lead is the most overrated thing in basketball.',
  },
  rotation: {
    you: ['It’s a long series, and long series are won by your bench. You.', 'Your sixth man decides this. I’m the only one here who knows his name.'],
    them: ['Your starters will be tired by Game 5. Theirs won’t. {T}.', '{T} look fresher. Nobody else checked. I checked.'],
    up: ['Fresh legs. Nobody talks about fresh legs. I do.', 'This was decided in the second quarter, while you were getting a drink.', 'I notice things. This is what I noticed.'],
    down: ['Tired legs. I said it in October.', 'Somebody forgot he has a bench.', 'Long series. Don’t bury my pick yet.'],
    tied: 'Long series. I love a long series. Bring everybody.',
    seven: 'Game 7. Some man nobody talks about hits the biggest shot. He always does.',
    big: ['{n} for {p}. Lovely. Now let him sit for five minutes.', '{p} with {n}, and he’ll feel it on Friday. Rest him.'],
    cold: '{p} had no legs tonight. That’s not a slump, that’s a schedule.',
    way: ['Don’t run your best man into the ground. It’s seven games, not one.', 'Make them defend for the whole clock. Tired men miss.'],
    hurt: '{p} doesn’t rest on defense if you make him defend. So make him.',
    behind: 'Look at their legs. Look at them! Get somebody fresh in.',
    ahead: 'Rest your star now. Thank me in the fourth.',
  },
  rightwing: {
    you: ['You. Solid, sensible, no nonsense. Unlike Bart.', 'You do the boring things right. Boring wins in the spring.'],
    them: ['{T} make fewer mistakes. That’s usually enough.', 'Sensible money is on {T}. I only have sensible money.'],
    up: ['Common sense wins again.', 'Not exciting. Just correct.', 'I’d like Bart to read this out loud.'],
    down: ['A sensible pick can lose. A sensible man stays calm.', 'One bad night. No drama, please.', 'If Bart laughs, I’m leaving.'],
    tied: 'An even series. Fewer mistakes wins it. Put that on the board.',
    seven: 'Game 7. Free throws and no stupid passes. That’s the speech.',
    big: ['{p}, {n} points, no nonsense. My kind of night.', '{n} for {p}. Good shots, too. I approve.'],
    cold: '{p} forced it. Don’t force it. That’s life advice, too.',
    way: ['Take good shots and get back on defense. I know. Nobody clicks on that.', 'Find their worst defender and give him work all night. It’s only polite.'],
    hurt: '{p} is beating you with simple things. Take one simple thing away.',
    behind: 'Calm down. One good shot. Then one stop. Repeat.',
    ahead: 'Nothing clever now, please. Nothing clever.',
  },
  batt: {
    you: ['Both ends, amici. You play both ends. They play one of the two.', 'You have men who guard AND score. Bellissimo. You win.'],
    them: ['{T} guard you, then they run past you. Both ends. I’m sorry.', 'Half of your team rests on defense. The other half watches. {T}.'],
    up: ['Defense, then offense. Like a good dinner: in order.', 'Both ends! I keep saying it!', 'Bellissimo. Don’t touch anything.'],
    down: ['My pick played one end tonight. The wrong one.', 'Basta. Somebody has to guard somebody.', 'Half of basketball was missing tonight. The half I like.'],
    tied: 'Two good teams. The one that rests on defense goes home.',
    seven: 'Game 7! No passengers. Everybody guards. Everybody.',
    big: ['{p}, {n} points. Did he guard, too? Don’t tell me. Let me enjoy it.', '{n} for {p}. Mamma mia.'],
    cold: '{p} couldn’t score, so he should have guarded twice as hard. Well?',
    way: ['Look whom they hide on defense. Then go and say hello to him.', 'Make {them} defend all night. They all hate it. All of them.'],
    hurt: '{p} scores because he rests on the other end. Attack him!',
    behind: 'You’re losing this on defense, amici. Fix that end first.',
    ahead: 'Good lead. Now guard like you’re ten down.',
  },
  prab: {
    you: ['You have the killer, my friend. {you} takes the last shot and goes home.', 'My friend, I looked at both teams. Kobe would play with yours.'],
    them: ['{them} wants it more. I can see it in his jaw, my friend.', 'My friend, {T} have a closer. You have a committee.'],
    up: ['Winners win, my friend.', 'Mamba mentality. It works in this league, too.', 'I told you. At four in the morning I told you.'],
    down: ['Nobody wanted the big shot, my friend. Somebody has to want it.', 'Kobe would be in the gym already. Are they in the gym?', 'One loss. A killer forgets it by breakfast.'],
    tied: 'Tied, my friend. Now we find out who sleeps well.',
    seven: 'Game 7. Give the ball to a killer and get out of the way.',
    big: ['{p}. {n}. Kobe would nod. He wouldn’t clap. He’d nod.', '{n} from {p}, my friend. That’s not talent. That’s four in the morning.'],
    cold: '{p} stopped shooting, my friend. You can miss. You can’t stop.',
    way: ['Ball to {you}. Everybody else, clear out. Don’t overthink it, my friend.', 'Two men on {them}, my friend. Let somebody else try to be the hero.'],
    hurt: '{p} smells blood, my friend. Send two men at him.',
    behind: 'Give it to your killer, my friend. Right now.',
    ahead: 'A killer doesn’t look at the lead. He looks at the man in front of him.',
  },
  onoffsky: {
    you: ['I ran it ten thousand times. You win more of them than you lose. 🤓', 'The numbers like you. I like the numbers. Easy.'],
    them: ['I ran it ten thousand times. I’m sorry about most of them. 🤓', 'The model says {T}. The model doesn’t care about your feelings.'],
    up: ['As expected. Literally. It’s called expected value.', 'The model is smiling. It can’t, but it is.', 'See? Numbers. 🤓'],
    down: ['Small sample size. I’m fine. I’m FINE.', 'The model isn’t wrong. Reality is noisy.', 'That was the unlikely one. It exists. That’s why it’s not called impossible.'],
    tied: 'Two good teams, one coin. I’ve simulated the coin.',
    seven: 'I have forty pages on Game 7s. They all say: coin flip. I hate coin flips.',
    big: ['{n} for {p}. I have a spreadsheet for nights like this.', '{p} with {n}. Not repeatable. I checked. He’ll probably repeat it.'],
    cold: '{p} is due. Yes, I know it doesn’t work like that. He’s due.',
    way: ['Second chances are free points. Nobody believes me. Look it up.', 'Threes and layups. The rest is folklore. 🤓'],
    hurt: '{p} is way over his average. It comes down. Usually. Soon.',
    behind: 'You’re one good quarter away. I did the division.',
    ahead: 'Leads shrink. It’s called regression. Don’t help it.',
  },
  bannerman: {
    you: ['You play like a team. Teams hang banners. 🍀', 'I see a little Celtic in this squad. You win. 🍀'],
    them: ['{T} want it the way Boston wants it. I know what that looks like. 🍀', 'You’re good. Nobody hangs a banner for good.'],
    up: ['That’s how banners start. 🍀', 'Red Auerbach would light one up.', 'Eighteen banners taught me a few things.'],
    down: ['Russell would be ashamed. I’m a little ashamed.', 'The Garden would boo that. I’m booing it from here.', 'Even the ’86 team lost a few.'],
    tied: 'Tied. In Boston we call that a nice start.',
    seven: 'Game 7. Bill Russell played ten of them and won ten. Be like that. 🍀',
    big: ['{n} for {p}. Get him a green jersey.', '{p} with {n}. Bird-like. I don’t say that often. Fine, I say it often.'],
    cold: 'Bad night for {p}. A parquet floor would have helped.',
    way: ['Everybody to the boards. It works in any century. 🍀', 'Stop {them}, and let the other four try to be heroes. That’s Boston basketball.'],
    hurt: '{p} is cooking. Meet him with a body. A legal one.',
    behind: 'Being down is fine. Quitting is for Lakers.',
    ahead: 'Don’t light the cigar yet. Soon.',
  },
  natalie: {
    you: ['Both rosters cost the same. Yours is better spent. I have receipts.', 'Good value wins in the spring. You’re good value.'],
    them: ['Both rosters cost the same. Theirs is better spent. Sorry, I have receipts.', '{them} is worth every cap. I can’t say that about all of yours.'],
    up: ['Worth every cent.', 'Efficient. My favourite word.', 'I’d extend that contract tonight.'],
    down: ['I’d like a refund.', 'That was an expensive quarter. All four of them were.', 'Bad night, good contract. I’m keeping my pick.'],
    tied: 'Same price, same score. The market was right.',
    seven: 'Game 7. The most expensive night of the year. Don’t waste a shot.',
    big: ['{n} for {p}. Best deal in the league tonight.', '{p} with {n}. That’s a max contract, right there.'],
    cold: '{p} cost a lot and gave a little. We’ve all bought a car like that.',
    way: ['Get to the rim, get fouled. Free throws are the cheapest points there are.', 'Go at whoever is overpaid on defense. There’s always one.'],
    hurt: '{p} is getting his shots at a discount. Raise the price.',
    behind: 'You’re overpaying for bad shots. Take cheaper ones.',
    ahead: 'Protect the investment. No crazy shots.',
  },
  jeremy: {
    you: ['I watched the tape. You’re tougher. Michael would say so, too.', '{you} has that look. I saw that look in ’96. You win.'],
    them: ['I watched the tape twice. {T} hit first. You won’t like it.', '{them} plays like it’s 1993. You’re not ready for 1993.'],
    up: ['It was on the tape. It’s always on the tape.', '’90s basketball. Undefeated.', 'Michael would be proud. Then he’d find something to be angry about.'],
    down: ['Let me rewind that. No. Still bad.', 'The tape never lies. I need a minute.', 'Michael lost games, too. Then he stopped.'],
    tied: 'Tied. We lived for this in the ’90s. Nobody smiles from now on.',
    seven: 'Game 7. Elbows out, jaws tight. Somebody put the tape in.',
    big: ['{p}, {n} points. Rewind. Again. Again.', '{n} from {p}. Michael had nights like that. He called them Tuesdays.'],
    cold: '{p} got hit once and disappeared. Not in my decade.',
    way: ['The first man down the lane meets a wall. That’s how we did it.', 'Put your toughest man on {them} and let him feel it for 48 minutes.'],
    hurt: '{p} is too comfortable. Where’s the body? WHERE IS THE BODY?',
    behind: 'Get tough. Rebound. Nobody ever came back politely.',
    ahead: 'Step on the gas. Michael never took a quarter off.',
  },
  lex: {
    you: ['The best player wins the series. You have {you}. Goodbye.', 'Stars decide this, and yours is brighter. They should be very afraid.'],
    them: ['They have {them}. You have staff.', '{them} decides this. Everyone else is carrying bags.'],
    up: ['Stars. I only ever say one word, and it’s always right.', 'Start sculpting the statue.', 'Be afraid. Be very afraid.'],
    down: ['The star wasn’t a star tonight. Tomorrow he is.', 'Too many ordinary men had the ball.', 'It’s one night. Statues take longer.'],
    tied: 'Good. Stars need a stage. Now there’s a stage.',
    seven: 'Game 7 is why stars exist. The rest of them can hand out towels.',
    big: ['{n} from {p}. I’ve picked the spot for the statue.', '{p} with {n}. Inevitable.'],
    cold: '{p} played like staff tonight. STAFF.',
    way: ['Give {you} the ball. Every time. Is that a strategy? It’s THE strategy.', 'Two men on {them}. Let the staff beat you. They won’t.'],
    hurt: 'That’s what a star does. Take {p} away, or enjoy the show.',
    behind: 'Why does anybody but your star have the ball?',
    ahead: 'Let your star finish it. People paid to see him.',
  },
  zoran: {
    you: ['Your ball moves. Theirs sits and waits. Listen to me: you win.', 'This team thinks before it dribbles. Rare. You win.'],
    them: ['{T} pass like they read each other’s letters. You dribble. I’m sad for you.', 'Listen to me. They play chess. You play very loud checkers.'],
    up: ['The ball moved. Beautiful. I opened a good wine.', 'This is art. You lot wouldn’t understand.', 'As I said. In four languages.'],
    down: ['Dribble, dribble, dribble. I turned the sound off.', 'The ball stopped. When the ball stops, my pick stops.', 'A beautiful team can have an ugly night.'],
    tied: 'Good. Now the smarter team wins. Finally.',
    seven: 'Game 7. The first team to make the extra pass. Listen to me.',
    big: ['{p}, {n} points, and he didn’t fight the game once. Beautiful.', '{n} from {p}. Poetry. Loud poetry, but poetry.'],
    cold: '{p} forced everything. You can’t shout a poem.',
    way: ['Run before they sit down. A fast break is the most beautiful pass there is.', 'They will send two men at {you}. Good. Somebody is open. Find him.'],
    hurt: '{p} plays, and five of yours admire him. Move your feet.',
    behind: 'Too much dribbling. Pass. Cut. Pass. It’s not surgery.',
    ahead: 'Don’t start dribbling now. Keep it moving.',
  },
  moonbat: {
    you: ['u win. ur jerseys are cooler. thats it thats the tweet', 'you guys. i had a dream about it. there was a horse'],
    them: ['{T}. scarier logo. do ur research', '{them} has a winners name. say it out loud. exactly'],
    up: ['called it. bart 1 science 0', 'i dont miss. i literally dont', 'my uncle owes me 20 bucks'],
    down: ['refs. also the moon. mostly the moon', 'they won the parts that matter', 'doesnt count. i was getting a sandwich'],
    tied: 'tied means both teams are winning',
    seven: 'game 7. 7 is my lucky number. also 4. also 11',
    big: ['{p} had {n}. i had 2 hot dogs. great night for everybody', '{n} by {p}. better than jordan. not even close'],
    cold: '{p} was bad bc his shoes looked tight. nobody talks about shoes',
    way: ['just dunk every time. 100 percent from dunk range', 'put the tall guy on the small guy. he cant see over him. science'],
    hurt: '{p} is magic. have u tried waving ur arms',
    behind: 'score more points. trust me on this one',
    ahead: 'ur winning. can i go home',
  },
};

/** What decided last night, by who knows about such things. `Us`: it went your way. */
export type Topic = 'arc' | 'cold' | 'boards' | 'lost' | 'line' | 'inside' | 'close' | 'easy' | 'bench';
export const TOPICS: Record<Topic, { us: [Speaker, string][]; them: [Speaker, string][] }> = {
  arc: {
    us: [['sosini', 'Your threes fell all night. That’s not luck, that’s civilization.'], ['onoffsky', 'You were on fire from three. Enjoy it. It won’t be there every night. 🤓'], ['jert', 'Everybody will say it was the threes. For once everybody is right.']],
    them: [['sosini', 'You gave them threes and they said thank you. Who is guarding that line?'], ['shyman', 'Threes all night. Close out. Run.'], ['batt', 'You left their shooters alone, amici. Shooters are not cats. They need company.']],
  },
  cold: {
    us: [['shyman', 'They couldn’t hit a three. That’s defense. Good.'], ['onoffsky', 'They missed a lot of threes. Some of that is you. Some of that is luck. 🤓'], ['jeremy', 'Hand in the face, and suddenly nobody can shoot. Works every decade.']],
    them: [['solin', 'Nothing fell from outside, so you kept shooting from outside. Genius.'], ['prab', 'Misses don’t scare me, my friend. Keep shooting.'], ['rightwing', 'The threes didn’t fall. There’s also a rim. It’s closer.']],
  },
  boards: {
    us: [['binash', 'You killed them on the glass. Finally somebody remembers how.'], ['jeremy', 'You owned the boards. That’s a ’90s win.'], ['solin', 'Every rebound was yours. That’s not height. That’s wanting it.']],
    them: [['jeremy', 'They took every rebound they wanted. Put a body on somebody!'], ['solin', 'You got pushed around under the rim. I looked away. Twice.'], ['bannerman', 'You were beaten on the boards. In Boston they’d take your keys. 🍀']],
  },
  lost: {
    us: [['batt', 'You took the ball away from them all night. Both ends! Bellissimo.'], ['shyman', 'They couldn’t hold on to the ball. Good hands. More.'], ['rightwing', 'They threw the game away. You were polite enough to pick it up.']],
    them: [['zoran', 'You threw it away all night. The ball has feelings, too.'], ['natalie', 'Every lost ball is money on the floor. You left a fortune.'], ['onoffsky', 'You lose the ball, you lose the game. Boring. True. 🤓']],
  },
  line: {
    us: [['natalie', 'You lived at the line. Cheapest points in the building.'], ['rightwing', 'Free throws are points, people. You got plenty.']],
    them: [['natalie', 'You sent them to the line all night. That’s charity, not defense.'], ['binash', 'Foul, foul, foul. If you foul a man, at least stop the shot.'], ['shyman', 'Too many fouls. Move your feet. Not your hands.']],
  },
  inside: {
    us: [['solin', 'You got to the rim and nobody stopped you. Grown-man basketball.'], ['zoran', 'So many easy baskets. Easy is what beautiful looks like from far away.']],
    them: [['shyman', 'Layups. All night. Close the door.'], ['batt', 'The lane was open like a piazza on Sunday.'], ['jeremy', 'Nobody paid for one layup tonight. In ’93 every layup had a price.']],
  },
  close: {
    us: [['prab', 'That was won in the last minute, my friend. That’s where men live.'], ['rotation', 'You won it by one good minute. Don’t get used to it.'], ['lex', 'Close games belong to stars. You’re welcome.']],
    them: [['prab', 'One possession, my friend. Kobe would still be awake.'], ['rightwing', 'A couple of points. One careless pass, one lazy box-out. That’s all it was.'], ['onoffsky', 'You lost by a bounce. Bounces even out. I have a chart of bounces. 🤓']],
  },
  easy: {
    us: [['lex', 'That wasn’t a game. That was a warning.'], ['rotation', 'When it’s that easy, let the bench finish it. Thank me in Game 6.'], ['bannerman', 'A beating. Somebody find me a cigar. 🍀']],
    them: [['shyman', 'Awful. Burn the tape.'], ['jeremy', 'Don’t burn the tape. Make them watch it. Twice.'], ['lex', 'They embarrassed you. A star doesn’t let that happen twice.']],
  },
  bench: {
    us: [['rotation', 'Your bench buried theirs. I noticed. Obviously I noticed.'], ['natalie', 'Your cheap men beat their cheap men. That’s how you build a roster.']],
    them: [['rotation', 'Their bench buried yours. Nobody else will tell you. I’m telling you.'], ['natalie', 'Your bench gave you nothing. You paid for that, you know.']],
  },
};
/** A great night of a man he can’t stand. */
export const GRUDGE = ['{n} for {p}. I still don’t like him. It was harder tonight.', '{p} had {n}. Fine. FINE.', 'I said what I said about {p}. Apparently he heard me.', '{p}, {n} points. Nobody clip this, but he was good.'];
