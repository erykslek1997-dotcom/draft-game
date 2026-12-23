/**
 * Player photos from Wikimedia Commons, accepted one by one by the user (2026-12-23). The files sit in
 * `public/headshots/` under the player's id; the licenses need this list on screen (Settings → Photo credits).
 */
export interface PhotoCredit {
  player: string;
  /** The file's name on Commons. */
  title: string;
  author: string;
  license: string;
  /** Empty for the public domain. */
  licenseUrl: string;
  source: string;
}

export const PHOTO_CREDITS: PhotoCredit[] = [
  { player: 'Jason Kidd', title: 'Jason Kidd.jpg', author: 'Keith Allison from Owings Mills, USA', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Jason_Kidd.jpg' },
  { player: 'Andrei Kirilenko', title: 'Kirilenko (cropped).jpg', author: 'Stephanie Young Merzel', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0', source: 'https://commons.wikimedia.org/wiki/File:Kirilenko_(cropped).jpg' },
  { player: 'Rashard Lewis', title: 'Rashard Lewis.jpg', author: 'Keith Allison from Baltimore, USA', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Rashard_Lewis.jpg' },
  { player: 'Lamar Odom', title: 'LamarOdomLakers.jpg', author: 'Bridget Samuels from College Park, MD', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0', source: 'https://commons.wikimedia.org/wiki/File:LamarOdomLakers.jpg' },
  { player: 'Shane Battier', title: 'Shane Battier Houston.jpg', author: 'Keith Allison', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Shane_Battier_Houston.jpg' },
  { player: 'Antawn Jamison', title: 'Antawn Jamison Wizards 2007-08.jpg', author: 'Keith Allison', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Antawn_Jamison_Wizards_2007-08.jpg' },
  { player: 'Raja Bell', title: 'Raja Bell Suns 2007-08 (1).jpg', author: 'Keith Allison', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Raja_Bell_Suns_2007-08_(1).jpg' },
  { player: 'Damon Jones', title: 'Damon Jones.jpg', author: 'Keith Allison from Baltimore, USA', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Damon_Jones.jpg' },
  { player: 'Daniel Gibson', title: 'GibsonCavs.jpg', author: 'Keith Allison', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:GibsonCavs.jpg' },
  { player: 'Neal Walk', title: 'Neal Walk 1969.jpg', author: 'Phoenix Suns / NBA', license: 'Public domain', licenseUrl: '', source: 'https://commons.wikimedia.org/wiki/File:Neal_Walk_1969.jpg' },
  { player: 'Ronny Turiaf', title: 'Ronny-Turiaf 03-23-08 (cropped).jpg', author: 'Modenadude at English Wikipedia', license: 'Public domain', licenseUrl: '', source: 'https://commons.wikimedia.org/wiki/File:Ronny-Turiaf_03-23-08_(cropped).jpg' },
  { player: 'Al Harrington', title: 'Al Harrington Nuggets.jpg', author: 'Keith Allison from Owings Mills, USA', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Al_Harrington_Nuggets.jpg' },
  { player: 'Daequan Cook', title: 'Daequan Cook Thunder.jpg', author: 'Keith Allison from Owings Mills, USA', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Daequan_Cook_Thunder.jpg' },
  { player: 'Darius Songaila', title: 'Darius Songaila Wizards.jpg', author: 'Keith Allison', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Darius_Songaila_Wizards.jpg' },
  { player: 'Devin Brown', title: 'Devin Brown.jpg', author: 'Keith Allison', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Devin_Brown.jpg' },
  { player: 'Chris Quinn', title: 'ChrisQuinn Wizards1.jpg', author: 'Keith Allison', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:ChrisQuinn_Wizards1.jpg' },
  { player: 'Juan Dixon', title: 'J Dixon - Wizards vs Heat 2009-04-04.jpg', author: 'Keith Allison from Baltimore, USA', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:J_Dixon_-_Wizards_vs_Heat_2009-04-04.jpg' },
  { player: 'Robert Traylor', title: 'Robert Traylor portrait photo 1998.jpg', author: 'University of Michigan News and Information Services', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', source: 'https://commons.wikimedia.org/wiki/File:Robert_Traylor_portrait_photo_1998.jpg' },
  { player: 'Brian Scalabrine', title: 'Brian Scalabrine of the Boston Celtics at NBA Media Day 2007.png', author: '8-Hype at en.wikipedia', license: 'CC BY-SA 3.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0', source: 'https://commons.wikimedia.org/wiki/File:Brian_Scalabrine_of_the_Boston_Celtics_at_NBA_Media_Day_2007.png' },
];
