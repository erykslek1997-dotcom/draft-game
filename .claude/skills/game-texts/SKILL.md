---
name: game-texts
description: How Primeball talks to the player. Use before writing or changing any English text the player reads - player descriptions, questions before a game and in a time-out, scouting report, Game plan, play-by-play, experts, mode descriptions, rewards, buttons, empty and error states.
---

# How Primeball talks

A fan who loves this game grabs your arm before the tip and tells you what is about to happen to you. Loud, funny, a bit over the top,
and he knows what he is talking about. If a sentence could stand on the card of fifty other players, or if nobody would say it out loud
with his voice going up, write it again.

## The pattern

The user's own example (2027-01-01), and the measure for everything else:

> James Harden. Many will call him the greatest isolation player of all time. Will murder your defender 1 on 1, take the step-back three and
> bury it in his hopeless face.

First who he is, as big as people say it. Then the scene: what he does to *your* man tonight, move by move, until the ball is in.
For a profile or a card outside a game, where nobody is being beaten, the calmer one: "Steve Nash. Generational playmaker who defined
fast-paced basketball during his run with the Phoenix Suns in the mid-2000s."

## Rules

1. **A scene with a victim.** Somebody gets embarrassed: your center, his defender, your bench. Verbs that hurt: murder, bury, drain, blow by,
   rip, swat, dunk on. Never "takes", "has", "gets more room".
2. **His move, his nickname, his habit.** The step-back, the skyhook, the torture chamber, the trash talk. That is what makes it his.
3. **Exaggerate how it feels, never the facts.** "Bury it in his hopeless face" is fine. A title he didn't win is not.
4. **Numbers only when they are a punch line.** "81 points in one night" stays. "Takes 6 of 10 shots at the rim and makes 59%" goes.
5. **Written by hand, man by man.** No template carries this tone. Only what depends on tonight (who guards him, who gets open) is put
   together by rule, and it talks the same way: "Send two at him, and pray nobody finds Gilmore under the basket."
6. **The price stays clear.** However loud it is, the player has to see what he does and who gets open for it. Both choices sound like they can work.
7. **A weak defender is funny, never pathetic.** "The smartest guy in the gym, with concrete in his shoes."
8. **Built differently, every time.** The user on a first batch: "to też potrzebuje różnorodności bo wszędzie będziesz używać Will". "Will" opens
   the line on Harden and hardly any other. Change the way in: a scene, his nickname, a stop in the middle ("Slow, slow, stop, gone."), a memory
   ("Ask Patrick Ewing."), a warning to the bench, one short joke. No two cards on a screen with the same skeleton, no joke twice in one game.

## Facts

- Past tense is his real career, present tense is tonight's game. Never mix them in one sentence.
- A claim about a real man has to be true for the years on the card, or for his whole career. Not sure: look it up, or leave it out.
- A claim about tonight comes from the engine. Never write that someone gets open threes if he doesn't shoot them.
- No jokes about injuries, private lives, looks or origins.

## Form

- Two sentences, about 30 words at most. Dropping "he" at the start is fine ("Will murder your defender"). The price is one or two short ones.
- No em dashes, middots, semicolons, arrows, exclamation marks, title case or rhetorical questions.
- No slogans in threes, no "not X but Y", no closing wisdom ("Depth wins titles.").
- Apostrophe ’, feet and inches 6′9″, thousands with a comma.
- A button says what it does, in one to three words.

## Turned down by the user

| Text | Why |
| --- | --- |
| Price, 23 points a game. Shoots from everywhere. | Says nothing about him. |
| Takes 13 threes a game and makes 4 of 10, most of them off the dribble. Leave him a step and he shoots. | Mechanical. |
| Lefty with the step-back. You know it is coming, and it goes in anyway. | Artificial, no emotion. |

## Where the words are

- `src/data/playerTalk.ts`: every player by hand, three pieces (what he does to you, why you go at him, what he does to a defender like that). A new man gets all three.
- `src/components/askWords.ts`: what depends on tonight, several lines for each case, chosen by `oneOf` so that no line stands twice on a screen.
- `src/components/planSays.ts`: everything the scouting report, the Game plan, How we play and the predictions say, as pools of lines by key. Put a new line in a pool, don't write one in a component.
- `src/components/playWords.ts`: the list of plays (the engine keeps its short words, other code reads those). `src/broadcast/calls.ts`: the big line over the live game. `playLine` in `planWords.ts`: a play with the plan behind it. Never "again" in a line that can be the first one.
- `src/engine/deskSeries.ts`: the experts after a playoff game and in a time-out. A punch line is used once in a series. `src/data/starLines.ts`: their lines about stars, by hand.
- `src/components/runWords.ts`, `src/engine/runState.ts`, `src/engine/runStaff.ts`: The Run. `src/night/modes.ts`: one line a mode. `src/engine/leagues.ts`: one line a league.
- `scripts/testPlayerTalk.ts` counts openings and "will", and fails when they pile up. Don't loosen it, write another line.

## How to do it

1. Print what the player really sees, for five to ten real games (`scripts/testPlanAsk.ts` shows how to set one up). Judge screens, not templates.
2. Mark every sentence that could be about somebody else. Rewrite those, by hand where they are about a man.
3. Read a whole screen aloud, top to bottom. If it sounds like a form being filled in, or if you don't grin once, go back to 2.
4. Show the user a few screens before and after, then change the rest.
5. Run the tests of the place you changed (`testPlanAsk`, `testFirstFilm`, `testCollection` and so on) and look at it on a phone.
