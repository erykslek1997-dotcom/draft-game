import type { OverallTier } from '../engine/grades';

/**
 * 2026-09-27, the user's own tier call for the 200 best players by raw (uncapped) TAL, made on
 * two review pages (top 100, then 101-200). This table is the tier authority for these players:
 * `tierCalibration.ts` reads it to place each one's reviewed window in its tier and to derive the
 * player's other windows from it. The reasons the user gave for the calls the data does not make
 * on its own: Magic Johnson and Curry at Legend ("status"); Oscar, Russell, Baylor held
 * down ("surowe podejście do graczy starej ery"); Luka at MVP (weak defense, exposed in the
 * playoffs); Howard, Ewing, Walton, Iverson, Erving at All-NBA; Marion, Jrue Holiday, Porziņģis,
 * Jalen Williams, Gobert at All-NBA (two-way and defensive value); Kyrie at All-NBA (engine
 * undervalues him); Dantley, English, Archibald, Alvin Robertson, Sabonis at All-star (weak two-way
 * play, shooting, no team success); Tim Hardaway at All-star (inefficient shooting).
 *
 * Columns: player, the window reviewed, its raw TAL at review time (the reference the player's
 * other windows are measured from), tier.
 */
export const USER_TIER_CALIBRATION: ReadonlyArray<readonly [name: string, spanLabel: string, rawAtReview: number, tier: OverallTier]> = [
  // GOAT
  ['Michael Jordan', '1988-90', 163, 'GOAT'],
  ['LeBron James', '2008-10', 162, 'GOAT'],
  // Legend
  ['Stephen Curry', '2014-16', 147, 'Legend'],
  ['Nikola Jokic', '2023-25', 147, 'Legend'],
  ['Kareem Abdul-Jabbar', '1975-77', 140, 'Legend'],
  ['Hakeem Olajuwon', '1992-94', 138, 'Legend'],
  ['Giannis Antetokounmpo', '2020-22', 134, 'Legend'],
  ['David Robinson', '1993-95', 133, 'Legend'],
  ['Tim Duncan', '2001-03', 132, 'Legend'],
  ['Kawhi Leonard', '2015-17', 132, 'Legend'],
  ['Larry Bird', '1986-88', 131, 'Legend'],
  ['Shaquille O\'Neal', '1999-01', 130, 'Legend'],
  ['Kevin Durant', '2012-14', 130, 'Legend'],
  ['James Harden', '2017-19', 122, 'Legend'],
  ['Kevin Garnett', '2002-04', 120, 'Legend'],
  ['Dwyane Wade', '2008-10', 117, 'Legend'],
  ['Magic Johnson', '1989-91', 109, 'Legend'],
  ['Kobe Bryant', '2008-10', 106, 'Legend'],
  // MVP
  ['Luka Doncic', '2022-24', 123, 'MVP'],
  ['Oscar Robertson', '1961-63', 119, 'MVP'],
  ['Scottie Pippen', '1993-95', 116, 'MVP'],
  ['Shai Gilgeous-Alexander', '2024-26', 116, 'Legend'], // 2026-12-17 the user: "ściągnij kaganiec SGA" (MVP band capped him at 91)
  ['Chris Paul', '2013-15', 113, 'MVP'],
  ['Anthony Davis', '2017-19', 111, 'MVP'],
  // 2026-10-29, the user after a live draft (McAdoo 1975-77 at TAL 95, 19th in the pool, in round 2):
  // "McAdoo TAL 87 na ten moment" — All-NBA, a volume scorer without range.
  ['Bob McAdoo', '1973-75', 111, 'All-NBA'],
  ['Damian Lillard', '2019-21', 109, 'MVP'],
  ['Victor Wembanyama', '2024-26', 109, 'MVP'],
  ['John Stockton', '1990-92', 105, 'MVP'],
  ['Tracy McGrady', '2002-04', 105, 'MVP'],
  ['Joel Embiid', '2021-23', 104, 'MVP'],
  ['Wilt Chamberlain', '1966-68', 103, 'MVP'],
  ['Karl Malone', '1992-94', 102, 'MVP'],
  ['Russell Westbrook', '2015-17', 100, 'MVP'],
  // 2026-12-11 (CAL_OFF measured, the user: deploy): Dirk's tier left out — his real teams beat the calibrated number; series +0.0009.
  // 2026-12-11 (CAL_OFF measured, the user: deploy): Nash's tier left out — his teams beat Overall by +1.2 SRS over 12 seasons; series 0.5996 -> 0.6000.
  ['Jerry West', '1964-66', 96, 'MVP'],
  ['Charles Barkley', '1989-91', 96, 'MVP'],
  // All-NBA
  ['Jayson Tatum', '2022-24', 103, 'All-NBA'],
  ['Grant Hill', '1998-00', 102, 'All-NBA'],
  ['Jason Kidd', '2001-03', 102, 'All-NBA'],
  ['Draymond Green', '2015-17', 101, 'All-NBA'],
  ['Alonzo Mourning', '1998-00', 100, 'All-NBA'],
  ['Clyde Drexler', '1987-89', 99, 'All-NBA'],
  ['Ray Allen', '2000-02', 99, 'All-NBA'],
  ['Gilbert Arenas', '2005-07', 99, 'All-NBA'],
  ['Patrick Ewing', '1988-90', 98, 'All-NBA'],
  ['Dwight Howard', '2010-12', 98, 'All-NBA'],
  ['Andrei Kirilenko', '2004-06', 98, 'All-NBA'],
  ['Bill Walton', '1976-78', 97, 'All-NBA'],
  ['Bill Russell', '1961-63', 97, 'All-NBA'],
  ['George Gervin', '1978-80', 97, 'All-NBA'],
  ['Kevin Johnson', '1989-91', 97, 'All-NBA'],
  ['Paul Pierce', '2001-03', 97, 'All-NBA'],
  ['Allen Iverson', '2004-06', 96, 'All-NBA'],
  ['Gary Payton', '1995-97', 96, 'All-NBA'],
  ['Vince Carter', '2000-02', 96, 'All-NBA'],
  ['Rick Barry', '1973-75', 96, 'All-NBA'],
  ['Julius Erving', '1981-83', 95, 'All-NBA'],
  ['Isiah Thomas', '1983-85', 95, 'All-NBA'],
  ['Anthony Edwards', '2023-25', 95, 'All-NBA'],
  ['Bernard King', '1983-85', 95, 'All-NBA'],
  ['Donovan Mitchell', '2022-24', 95, 'All-NBA'],
  ['Devin Booker', '2022-24', 94, 'All-NBA'],
  ['Paul George', '2018-20', 94, 'All-NBA'],
  ['Walt Frazier', '1970-72', 93, 'All-NBA'],
  ['Klay Thompson', '2014-16', 92, 'All-NBA'],
  ['Reggie Miller', '1993-95', 91, 'All-NBA'],
  ['Chris Mullin', '1988-90', 91, 'All-NBA'],
  ['Chris Webber', '2000-02', 91, 'All-NBA'],
  ['Moses Malone', '1981-83', 90, 'All-NBA'],
  ['John Havlicek', '1972-74', 89, 'All-NBA'],
  ['Rudy Gobert', '2017-19', 88, 'All-NBA'],
  ['Jimmy Butler', '2019-21', 88, 'All-NBA'],
  ['Jalen Brunson', '2024-26', 88, 'All-NBA'],
  ['Jalen Williams', '2023-25', 87, 'All-NBA'],
  ['Chauncey Billups', '2004-06', 86, 'All-NBA'],
  ['Jrue Holiday', '2017-19', 86, 'All-NBA'],
  ['Kristaps Porziņģis', '2022-24', 86, 'All-NBA'],
  ['Kyrie Irving', '2022-24', 85, 'All-NBA'],
  ['Shawn Marion', '2001-03', 85, 'All-NBA'],
  // 2026-12-11, the user: Mobley went before Karl Malone — All-NBA -> All-star.
  ['Evan Mobley', '2024-26', 84, 'All-star'],
  ['Victor Oladipo', '2017-19', 84, 'All-NBA'],
  ['Terry Porter', '1990-92', 84, 'All-NBA'],
  ['Mark Price', '1988-90', 84, 'All-NBA'],
  ['Derrick Rose', '2010-12', 84, 'All-NBA'],
  ['Carmelo Anthony', '2012-14', 83, 'All-NBA'],
  // 2026-11-13, the user's sub-tier review ("Brown nie"): All-star, not All-NBA.
  ['Jaylen Brown', '2020-22', 83, 'All-star'],
  ['Eddie Jones', '1997-99', 83, 'All-NBA'],
  ['Kyle Lowry', '2016-18', 83, 'All-NBA'],
  ['Kevin McHale', '1986-88', 83, 'All-NBA'],
  ['Khris Middleton', '2019-21', 83, 'All-NBA'],
  ['Deron Williams', '2007-09', 83, 'All-NBA'],
  ['Anfernee Hardaway', '1995-97', 81, 'All-NBA'],
  ['Rasheed Wallace', '2000-02', 81, 'All-NBA'],
  ['Ben Wallace', '2002-04', 80, 'All-NBA'],
  ['Pau Gasol', '2008-10', 80, 'All-NBA'],
  ['Manu Ginóbili', '2004-06', 80, 'All-NBA'],
  ['Tyrese Haliburton', '2022-24', 80, 'All-NBA'],
  ['Pascal Siakam', '2024-26', 80, 'All-NBA'],
  // 2026-11-13, the user: "Mutombo trochę niżej niż Gobert" (Gobert 84) — All-star, 83.
  ['Dikembe Mutombo', '1996-98', 79, 'All-star'],
  ['Marc Gasol', '2015-17', 79, 'All-NBA'],
  ['Al Horford', '2014-16', 79, 'All-NBA'],
  // All-star
  ['Tiny Archibald', '1971-73', 96, 'All-star'],
  ['Adrian Dantley', '1980-82', 96, 'All-star'],
  ['Alvin Robertson', '1985-87', 94, 'All-star'],
  ['Alex English', '1983-85', 93, 'All-star'],
  ['Tim Hardaway', '1990-92', 93, 'All-star'],
  ['Elgin Baylor', '1960-62', 92, 'All-star'],
  ['Domantas Sabonis', '2022-24', 92, 'All-star'],
  ['Mookie Blaylock', '1993-95', 91, 'All-star'],
  ['DeMarcus Cousins', '2016-18', 90, 'All-star'],
  ['Glen Rice', '1996-98', 89, 'All-star'],
  ['Trae Young', '2019-21', 89, 'All-star'],
  ['Bob Lanier', '1973-75', 88, 'All-star'],
  ['Zach LaVine', '2020-22', 88, 'All-star'],
  ['Fat Lever', '1987-89', 88, 'All-star'],
  ['Baron Davis', '2006-08', 87, 'All-star'],
  ['Mitch Richmond', '1995-97', 87, 'All-star'],
  ['Kiki Vandeweghe', '1982-84', 87, 'All-star'],
  ['Walt Bellamy', '1961-63', 85, 'All-star'],
  ['Walter Davis', '1977-79', 85, 'All-star'],
  ['Danny Granger', '2008-10', 85, 'All-star'],
  ['Bob Pettit', '1958-60', 85, 'All-star'],
  ['Sleepy Floyd', '1985-87', 84, 'All-star'],
  ['Bradley Beal', '2018-20', 83, 'All-star'],
  ['Ron Artest', '2002-04', 82, 'All-star'],
  ['Gordon Hayward', '2015-17', 82, 'All-star'],
  ['Kevin Love', '2013-15', 82, 'All-star'],
  ['Dominique Wilkins', '1991-93', 82, 'All-star'],
  ['Blake Griffin', '2013-15', 81, 'All-star'],
  ['Ron Harper', '1988-90', 81, 'All-star'],
  ['Brandon Roy', '2008-10', 81, 'All-star'],
  ['Peja Stojaković', '2002-04', 81, 'All-star'],
  ['Elton Brand', '2005-07', 80, 'All-star'],
  ['Hersey Hawkins', '1989-91', 80, 'All-star'],
  ['Jeff Hornacek', '1990-92', 80, 'All-star'],
  ['Tyrese Maxey', '2024-26', 80, 'All-star'],
  ['Karl-Anthony Towns', '2016-18', 80, 'All-star'],
  ['Derrick White', '2023-25', 80, 'All-star'],
  ['Mike Conley', '2015-17', 79, 'All-star'],
  ['Clifford Robinson', '1998-00', 79, 'All-star'],
  ['James Worthy', '1987-89', 79, 'All-star'],
  ['Bam Adebayo', '2019-21', 78, 'All-star'],
  ['Yao Ming', '2007-09', 78, 'All-star'],
  ['Michael Ray Richardson', '1979-81', 78, 'All-star'],
  ['Andre Iguodala', '2008-10', 77, 'All-star'],
  ['Joe Dumars', '1990-92', 77, 'All-star'],
  ['Bobby Jones', '1976-78', 77, 'All-star'],
  // 2026-12-11 (CAL_OFF measured, the user: deploy): Parker's tiers left out — +11 TAL over the engine, his real teams fell short; series +0.0017.
  ['Artis Gilmore', '1976-78', 76, 'All-star'],
  ['Gerald Wallace', '2008-10', 76, 'All-star'],
  ['Elvin Hayes', '1973-75', 75, 'All-star'],
  ['Brad Daugherty', '1990-92', 74, 'All-star'],
  ['Larry Nance', '1987-89', 74, 'All-star'],
  ['John Wall', '2015-17', 74, 'All-star'],
  // Starter
  ['Jamal Murray', '2024-26', 83, 'Starter'],
  ['Kemba Walker', '2017-19', 83, 'Starter'],
  ['De\'Aaron Fox', '2022-24', 82, 'Starter'],
  ['Ja Morant', '2021-23', 81, 'Starter'],
  ['DeMar DeRozan', '2022-24', 80, 'Starter'],
  ['Michael Finley', '1998-00', 80, 'Starter'],
  ['Joe Johnson', '2004-06', 79, 'Starter'],
  ['Lauri Markkanen', '2022-24', 79, 'Starter'],
  ['Jamal Mashburn', '2000-02', 79, 'Starter'],
  ['Detlef Schrempf', '1994-96', 79, 'Starter'],
  ['Josh Smith', '2011-13', 79, 'Starter'],
  ['Paul Westphal', '1977-79', 79, 'Starter'],
  ['Tyler Herro', '2023-25', 78, 'Starter'],
  ['Brandon Ingram', '2019-21', 78, 'Starter'],
  ['Rashard Lewis', '2005-07', 78, 'Starter'],
  ['Michael Redd', '2005-07', 77, 'Starter'],
  ['Mark Aguirre', '1983-85', 76, 'Starter'],
  ['Rajon Rondo', '2009-11', 76, 'Starter'],
  ['Ben Simmons', '2018-20', 76, 'Starter'],
  ['Danny Green', '2013-15', 75, 'Starter'],
  ['Desmond Bane', '2023-25', 75, 'Starter'],
  ['Maurice Cheeks', '1984-86', 75, 'Starter'],
  ['Sean Elliott', '1994-96', 75, 'Starter'],
  ['Richard Jefferson', '2004-06', 75, 'Starter'],
  ['Sidney Moncrief', '1981-83', 75, 'Starter'],
  ['Dejounte Murray', '2022-24', 75, 'Starter'],
  ['Hedo Türkoğlu', '2007-09', 75, 'Starter'],
  ['Nikola Vučević', '2019-21', 75, 'Starter'],
  ['Darius Garland', '2021-23', 74, 'Starter'],
  ['Cedric Maxwell', '1978-80', 74, 'Starter'],
  ['Paul Pressey', '1984-86', 74, 'Starter'],
  ['Jalen Rose', '1999-01', 74, 'Starter'],
  ['Brent Barry', '2000-02', 73, 'Starter'],
  ['Marcus Camby', '2006-08', 73, 'Starter'],
  ['Billy Cunningham', '1970-72', 73, 'Starter'],
  ['Serge Ibaka', '2013-15', 73, 'Starter'],
  ['Stephon Marbury', '2003-05', 73, 'Starter'],
  // Sixth Man
  ['Dana Barros', '1993-95', 80, 'Sixth Man'],
  ['LaMelo Ball', '2021-23', 78, 'Sixth Man'],
  ['Steve Francis', '2002-04', 78, 'Sixth Man'],
  ['CJ McCollum', '2015-17', 76, 'Sixth Man'],
  ['Brad Miller', '2004-06', 74, 'Sixth Man'],
  ['Derrick Coleman', '1992-94', 73, 'Sixth Man'],
  ['Goran Dragić', '2012-14', 73, 'Sixth Man'],
  ['Joe Ingles', '2019-21', 73, 'Sixth Man'],
];

/**
 * 2026-10-30, the user's second review (the tier page, every player All-star and up): tier changes
 * that win over the table above. They move a player between bands but do not stretch a band's raw
 * range (that stays the table's), so nobody else in the band moves. Chris Bosh is new (raw 68).
 */
export const USER_TIER_REVIEW_2: ReadonlyArray<readonly [name: string, spanLabel: string, rawAtReview: number, tier: OverallTier]> = [
  ['Damian Lillard', '2019-21', 109, 'All-NBA'],
  ['Bam Adebayo', '2019-21', 78, 'All-NBA'],
  ['Chris Bosh', '2007-09', 68, 'All-NBA'],
  ['Walt Bellamy', '1961-63', 85, 'Starter'],
  ['Kiki Vandeweghe', '1982-84', 87, 'Starter'],
  ['Michael Ray Richardson', '1979-81', 78, 'Starter'],
  ['Jeff Hornacek', '1990-92', 80, 'Starter'],
  ['Fat Lever', '1987-89', 88, 'Starter'],
  ['Domantas Sabonis', '2022-24', 92, 'Starter'],
  ['Zach LaVine', '2020-22', 88, 'Starter'],
  ['Ron Harper', '1988-90', 81, 'Starter'],
  // 2026-11-12, the user's TAL Board review: "Hardena bym przerzucił do MVP", "Dwyane Wade też do MVP",
  // "Kawhi też". (Eddie Jones to All-star was a slip — "Eddie Jones źle napisałem … wróć go".)
  ['James Harden', '2017-19', 122, 'MVP'],
  ['Dwyane Wade', '2008-10', 117, 'MVP'],
  ['Kawhi Leonard', '2015-17', 132, 'MVP'],
  // 2026-11-13, the user: "Russella z Wiltem bym zrównał … oboje wysokie All NBA".
  ['Wilt Chamberlain', '1966-68', 111, 'All-NBA'],
];

/**
 * 2026-11-13, the user's review ("Manu za wysoko … koniec końców to był 6th man", Gobert "w ataku to
 * tylko lob threat", "Ben Wallace to samo" — "wszyscy mogą być All NBA dolny próg"): the highest TAL
 * any window of the player shows, on the card's label scale. His other windows climbed past his
 * reviewed one to the top of the band on raw talent alone.
 */
export const USER_TAL_CEILING: Readonly<Record<string, number>> = {
  'Manu Ginóbili': 84,
  'Rudy Gobert': 84,
  'Ben Wallace': 84,
  // 2026-11-13, the user: "Kirilenko na 99% przeszacowany … 46% fg jako PF, na niskim wolumenie".
  'Andrei Kirilenko': 84,
};

/**
 * 2026-11-13, the user: "Magica i Birda bym zrównał", "KD i Kobe bym zrównał", and Russell beside Wilt
 * ("oboje wysokie All NBA"): the TAL the player's reviewed window reads; his other windows keep their
 * distance to it. Wins over the placement inside the band.
 */
export const USER_TAL_TARGET: Readonly<Record<string, number>> = {
  'Magic Johnson': 97,
  'Larry Bird': 97,
  'Kevin Durant': 97,
  'Kobe Bryant': 97,
  'Bill Russell': 89,
  'Wilt Chamberlain': 89,
  // 2026-11-13, the user's sub-tier review: McHale (one All-NBA, First Team 1987) reads Third Team,
  // not above Moses; Mutombo a point under Gobert's 84.
  'Kevin McHale': 85,
  'Dikembe Mutombo': 83,
  // 2026-12-17, the user: "Pippen i George oboje powinni mieć około 90" (Pippen read 95, George's 2018-20 84 under an
  // engine 96 — his reviewed window moves to 2018-20).
  'Scottie Pippen': 90,
  'Paul George': 90,
};

/**
 * Single windows the user tiered on their own, beyond the one reviewed window per player. The
 * window reads at least the bottom of that tier's band (never above the player's own tier).
 * 2026-09-27: Curry 2016-18 at Legend (the user, on the review page).
 */
export const USER_WINDOW_TIERS: ReadonlyArray<readonly [name: string, spanLabel: string, tier: OverallTier]> = [
  ['Stephen Curry', '2016-18', 'Legend'],
  // 2026-11-27, the user: Jokic's MVP windows read 93 under Embiid (BPM 12.9-13.4, best of the top tier).
  ['Nikola Jokic', '2020-22', 'Legend'],
  ['Nikola Jokic', '2021-23', 'Legend'],
  ['Nikola Jokic', '2022-24', 'Legend'],
  // 2026-12-11, the user: Malone 1997-99 (MVP 1997 and 1999) read 86, under Mobley.
  ['Karl Malone', '1997-99', 'MVP'],
];

/**
 * A player's best windows in the user's own order, best first (2026-10-14, the user: LeBron's
 * default window and highest TAL is 2012-14, then 2011-13, 2016-18, 2014-16, and only then
 * 2008-10). The listed windows take the top of the player's tier one point apart; every other
 * window of his keeps its own number but reads below the last listed one.
 */
export const USER_WINDOW_ORDER: Readonly<Record<string, readonly string[]>> = {
  'LeBron James': ['2012-14', '2011-13', '2016-18', '2014-16', '2008-10'],
};

/**
 * Small TAL nudges inside the player's own tier, from the second review page (2026-09-27): the
 * user marked these "a little higher" or "a little lower" without asking for a tier change. The
 * nudge moves every window of the player; the reviewed window stays inside its tier's band.
 */
const NUDGE = 3;
export const USER_TAL_NUDGE: Readonly<Record<string, number>> = {
  'Andre Iguodala': NUDGE,
  'Anfernee Hardaway': 5,
  'Bam Adebayo': NUDGE,
  'Bill Russell': NUDGE,
  'Derrick White': NUDGE,
  'Eddie Jones': NUDGE,
  'Jalen Brunson': NUDGE,
  'Jimmy Butler': NUDGE,
  'Kyle Lowry': NUDGE,
  'Mike Conley': 6,
  'Paul George': NUDGE,
  'Shai Gilgeous-Alexander': NUDGE,
  // 2026-11-05, the user (new label scale, MVP 90-94): "Nasha podciągnij do MVP".
  'Steve Nash': 2,
  'Yao Ming': NUDGE,
  // 2026-10-30, the user: "Oscar bliżej Westa", "Gobert all-nba ok, ale 87 też za dużo".
  'Oscar Robertson': -4,
  'Rudy Gobert': -NUDGE,
  // 2026-10-30, the user after the window cap: Conley and Penny underrated, Manu 80-83, Dwight 87.
  'Manu Ginóbili': 1,
  'Dwight Howard': 2,
  'Gilbert Arenas': -NUDGE,
  'Victor Oladipo': -NUDGE,
};
