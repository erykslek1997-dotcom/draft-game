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
  licenseUrl: string;
  source: string;
}

export const PHOTO_CREDITS: PhotoCredit[] = [
  { player: 'Jason Kidd', title: 'Jason Kidd.jpg', author: 'Keith Allison from Owings Mills, USA', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Jason_Kidd.jpg' },
  { player: 'Andrei Kirilenko', title: 'Kirilenko (cropped).jpg', author: 'Stephanie Young Merzel', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0', source: 'https://commons.wikimedia.org/wiki/File:Kirilenko_(cropped).jpg' },
  { player: 'Rashard Lewis', title: 'Rashard Lewis.jpg', author: 'Keith Allison from Baltimore, USA', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Rashard_Lewis.jpg' },
  { player: 'Lamar Odom', title: 'LamarOdomLakers.jpg', author: 'Bridget Samuels from College Park, MD', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0', source: 'https://commons.wikimedia.org/wiki/File:LamarOdomLakers.jpg' },
  { player: 'Shane Battier', title: 'Shane Battier Houston.jpg', author: 'Keith Allison', license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0', source: 'https://commons.wikimedia.org/wiki/File:Shane_Battier_Houston.jpg' },
];
