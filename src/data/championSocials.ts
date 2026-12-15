export interface ChampionSocialLink {
  platform: 'instagram' | 'x' | 'website';
  label: string;
  handle: string;
  url: string;
}

const ig = (handle: string): ChampionSocialLink => ({
  platform: 'instagram',
  label: 'Instagram',
  handle: `@${handle}`,
  url: `https://www.instagram.com/${handle}/`,
});

const x = (handle: string): ChampionSocialLink => ({
  platform: 'x',
  label: 'X',
  handle: `@${handle}`,
  url: `https://x.com/${handle}`,
});

const web = (label: string, url: string): ChampionSocialLink => ({
  platform: 'website',
  label,
  handle: url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''),
  url,
});

/**
 * Verified official social media profiles for Hall of Champions legends who maintain
 * public accounts. Historical icons without personal social accounts are intentionally omitted.
 */
export const CHAMPION_SOCIALS: Readonly<Record<string, readonly ChampionSocialLink[]>> = {
  // Men's Champions
  'Novak Djokovic': [ig('djokernole'), x('DjokerNole')],
  'Rafael Nadal': [ig('rafaelnadal'), x('RafaelNadal')],
  'Roger Federer': [ig('rogerfederer'), x('rogerfederer')],
  'Rod Laver': [x('rodlaver')],
  'Boris Becker': [ig('borisbeckerofficial')],
  'Andy Murray': [ig('andymurray'), x('andy_murray')],
  'Stan Wawrinka': [ig('stanwawrinka85'), x('stanwawrinka')],
  'Carlos Alcaraz': [ig('carlitosalcaraz'), x('carlosalcaraz')],
  'Jannik Sinner': [ig('janniksin'), x('janniksin')],
  'Daniil Medvedev': [ig('medwed33'), x('DaniilMedwed')],
  'Goran Ivanisevic': [ig('goranivanisevicofficial')],
  'Lleyton Hewitt': [ig('lleytonhewitt89')],
  'Andy Roddick': [x('andyroddick')],
  'Juan Martin del Potro': [ig('delpotrojuan'), x('delpotrojuan')],
  'Dominic Thiem': [web('Official Site', 'https://dominicthiem.com')],
  'Marin Cilic': [ig('marincilic'), x('cilic_marin')],
  'Gustavo Kuerten': [ig('gugakuerten')],
  'Jo-Wilfried Tsonga': [ig('tsongaofficiel')],
  'Tomas Berdych': [ig('tomasberdych')],
  'Kei Nishikori': [ig('keinishikori'), x('keinishikori')],
  'Milos Raonic': [ig('mraonic')],
  'Grigor Dimitrov': [ig('grigordimitrov'), x('GrigorDimitrov')],
  'Alexander Zverev': [ig('alexzverev123')],
  'Stefanos Tsitsipas': [ig('stefanostsitsipas98'), x('steftsitsipas')],
  'Casper Ruud': [ig('casperruud'), x('CasperRuud98')],
  'Andrey Rublev': [ig('andreyrublev'), x('AndreyRublev97')],
  'Taylor Fritz': [ig('taylor_fritz'), x('Taylor_Fritz97')],
  'James Blake': [ig('jamesblake'), x('JRBlake')],
  'Tommy Haas': [ig('tommyhaasofficial')],
  'Yannick Noah': [ig('yannicknoah')],
  'Brad Gilbert': [x('bgtennisnation')],

  // Women's Champions
  'Serena Williams': [ig('serenawilliams'), x('serenawilliams')],
  'Martina Navratilova': [x('Martina')],
  'Chris Evert': [x('ChrissieEvert')],
  'Billie Jean King': [x('BillieJeanKing'), web('Official Site', 'https://www.billiejeanking.com')],
  'Venus Williams': [ig('venuswilliams'), x('Venuseswilliams')],
  'Maria Sharapova': [ig('mariasharapova'), x('MariaSharapova')],
  'Martina Hingis': [ig('martinahingis80')],
  'Kim Clijsters': [ig('clijsterskim'), x('Clijsterskim')],
  'Gabriela Sabatini': [ig('sabatinigaby'), x('sabatinigabyok')],
  'Simona Halep': [ig('simonahalep'), x('Simona_Halep')],
  'Angelique Kerber': [ig('angie.kerber'), x('AngeliqueKerber')],
  'Petra Kvitova': [ig('petrakvitova'), x('Petra_Kvitova')],
  'Victoria Azarenka': [ig('vichka35'), x('vika7')],
  'Caroline Wozniacki': [ig('carowozniacki'), x('CaroWozniacki')],
  'Ashleigh Barty': [ig('ashbarty')],
  'Iga Swiatek': [ig('iga.swiatek'), x('iga_swiatek')],
  'Aryna Sabalenka': [ig('sabalenka_aryna'), x('SabalenkaA')],
  'Naomi Osaka': [ig('naomiosaka'), x('naomiosaka')],
  'Coco Gauff': [ig('cocogauff'), x('CocoGauff')],
  'Elena Rybakina': [ig('lenarybakina')],
  'Garbine Muguruza': [ig('garbimuguruza'), x('GarbiMuguruza')],
  'Francesca Schiavone': [ig('francescaschiav1')],
  'Flavia Pennetta': [ig('flaviapennetta82'), x('flavia_pennetta')],
  'Jelena Ostapenko': [ig('jelena.ostapenko')],
  'Sloane Stephens': [ig('sloanestephens'), x('SloaneStephens')],
  'Bianca Andreescu': [ig('biancaandreescu_'), x('Bandreescu_')],
  'Sofia Kenin': [ig('sofiakenin'), x('SofiaKenin')],
  'Emma Raducanu': [ig('emmaraducanu'), x('EmmaRaducanu')],
  'Barbora Krejcikova': [ig('barborakrejcikova')],
  'Marketa Vondrousova': [ig('marketavondrousova')],
  'Ons Jabeur': [ig('onsjabeur'), x('Ons_Jabeur')],
  'Karolina Pliskova': [ig('karolinapliskova'), x('KaPliskova')],
  'Elina Svitolina': [ig('elisvitolina'), x('ElinaSvitolina')],
  'Agnieszka Radwanska': [ig('aradwanska'), x('ARadwanska')],
  'Ana Ivanovic': [ig('anaivanovic'), x('anaivanovic')],
  'Daniela Hantuchova': [ig('danielahantuchova')],
};
