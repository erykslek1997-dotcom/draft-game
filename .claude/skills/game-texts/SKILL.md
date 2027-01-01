---
name: game-texts
description: How Primeball talks to the player. Use before writing or changing any English text the player reads - player descriptions, questions before a game and in a time-out, scouting report, Game plan, play-by-play, experts, mode descriptions, rewards, buttons, empty and error states.
---

# How Primeball talks

Somebody who has watched basketball all his life sits next to you on the bench and says one or two sentences. He tells you what he
saw, not what he counted. If a sentence could stand on the card of fifty other players, it isn't about this one: write it again.

## The pattern

> Steve Nash. Generational playmaker who defined fast-paced basketball during his run with the Phoenix Suns in the mid-2000s.

Who he was, what people remember, where and when. Every line in `src/data/playerLines.ts` is written like this, by hand.

## Rules

1. **The picture first, the number only if it surprises.** "81 points in one night" stays. "Takes 6 of 10 shots at the rim and makes 59%" goes.
   One number in a text at most; the tables have the rest.
2. **People by hand, situations by rule.** What is true of a man is written for him. Only what depends on tonight (who guards whom, who
   gets open) comes from a template, and then it names both men.
3. **No filler.** A second sentence that fits anybody ("He shoots right over people.") is left out. One good sentence is enough.
4. **Say what happens, in the words of a bench.** "Double him, and Gilmore gets the ball under the basket", not "Put two men on him, and
   Gilmore gets more room at the rim".
5. **No two cards on one screen with the same skeleton.** Same first word, same order, same ending: change one of them.
6. **Nothing that gives the answer away.** Both choices sound like they can work. What it costs is said as plainly as what it brings.
7. **Somebody who doesn't know the league gets it too.** No abbreviations, no "usage", "spacing", "ISO". A nickname only with what it means.

## Facts

- Past tense is his real career, present tense is tonight's game. Never mix them in one sentence.
- A claim about a real man has to be true for the years on the card, or for his whole career. Not sure: look it up, or leave it out.
- A claim about tonight comes from the engine. Never write that someone gets open threes if he doesn't shoot them.
- No jokes about injuries, private lives, looks or origins.

## Form

- Short words, plain sentences, most of them under 15 words. Two lines on a phone for a choice, three at most.
- No em dashes, middots, semicolons, arrows, exclamation marks, title case or rhetorical questions.
- No slogans in threes, no "not X but Y", no closing wisdom ("Depth wins titles.").
- Apostrophe ’, feet and inches 6′9″, thousands with a comma.
- A button says what it does, in one to three words.

## Before and after

| Before | After |
| --- | --- |
| Takes 13 threes a game and makes 4 of 10, most of them off the dribble. Leave him a step and he shoots. | Lefty with the step-back. You know it is coming, and it goes in anyway. |
| 27 points a game and 6.7 assists. Come close and he passes, stay away and he scores. | Shoots, passes, and tells you how he will do it before he does it. |
| 6′0″, and he has to guard SGA, who is 6′6″. | Steals anything you show him. But SGA has six inches on him and shoots right over the top. |
| Everybody clears out for Leonard. Love gets fewer shots. | Ball to Leonard, and get out of his way. Love shoots less. |

Rejected by the user outright: "Price, 23 points a game. Shoots from everywhere." It says nothing about him.

## How to do it

1. Print what the player really sees, for five to ten real games (`scripts/testPlanAsk.ts` shows how to set one up). Judge screens, not templates.
2. Mark every sentence that could be about somebody else. Rewrite those, by hand where they are about a man.
3. Read a whole screen aloud, top to bottom. If it sounds like a form being filled in, go back to 2.
4. Show the user a few screens before and after, then change the rest.
5. Run the tests of the place you changed (`testPlanAsk`, `testFirstFilm`, `testCollection` and so on) and look at it on a phone.
