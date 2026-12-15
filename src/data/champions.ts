import { CHAMPION_BIOS } from './championBios';
import { CHAMPION_SOCIALS, type ChampionSocialLink } from './championSocials';

export type { ChampionSocialLink };

export type ChampionSurface =
  | 'grass'
  | 'clay'
  | 'hard_blue'
  | 'hard_night'
  | 'clay_vintage'
  | 'grass_classic'
  | 'hard_teal'
  | 'clay_sunlit';

export type ChampionSignatureMove =
  | 'one_hand_backhand'
  | 'lasso_forehand'
  | 'elastic_slide_bh'
  | 'power_serve'
  | 'vintage_two_hand_bh'
  | 'jump_smash'
  | 'rising_return'
  | 'drop_shot_whip';

export type CreativeRacketGeometry =
  | 'diamond_bridge'
  | 'split_wing'
  | 'hex_twin_spar'
  | 'wave_throat'
  | 'open_arch_wood'
  | 'chamfer_box'
  | 'tri_spoke'
  | 'aero_facet';

export type TableGearItem =
  | 'white_cardigan'
  | 'white_headband'
  | 'gold_trim_shoes'
  | 'twin_bottles'
  | 'tied_bandana'
  | 'clay_shoes'
  | 'arm_sleeve'
  | 'slide_shoes'
  | 'polo_fold'
  | 'beaded_band'
  | 'pleated_dress_fold'
  | 'gold_shoes'
  | 'striped_headband'
  | 'vintage_canvas_shoes'
  | 'leather_grip_roll'
  | 'classic_white_shoes'
  | 'denim_shorts_fold'
  | 'neon_bandana'
  | 'neon_hightops'
  | 'sleeveless_fold'
  | 'vibrant_shoes'
  | 'wristbands';

export interface ChampionKitStyle {
  skin: string;
  skinShadow: string;
  hair: string;
  jersey: string;
  jerseyShadow: string;
  jerseyTrim: string;
  shorts: string;
  shortsShadow: string;
  shoe: string;
  shoeAccent: string;
  headband: string | null;
  bandanaTails?: boolean;
  sleeveless?: boolean;
  isDress?: boolean;
  longHair?: boolean;
  hairBraids?: boolean;
  capriShorts?: boolean;
  pinstripes?: boolean;
  wristbandColor: string;
}

export interface CreativeRacketSpec {
  geometry: CreativeRacketGeometry;
  framePrimary: string;
  frameSecondary: string;
  accent: string;
  gripColor: string;
  stringTint: string;
}

export interface HallwayChampion {
  id: string;
  index: number;
  name: string;
  bio: string;
  surface: ChampionSurface;
  handedness: 'Right-handed' | 'Left-handed';
  signatureMove: ChampionSignatureMove;
  matchedOpponentId: string;
  portraitPalette: {
    bgTop: string;
    bgBottom: string;
    rimGlow: string;
    silhouetteFill: string;
    frameGold: string;
  };
  kit: ChampionKitStyle;
  racket: CreativeRacketSpec;
  gearItems: TableGearItem[];
  ballTint: string;
  socials: readonly ChampionSocialLink[];
}

type EraCode = 'classic' | 'golden' | 'nineties' | 'modern';
type GenderCode = 'M' | 'W';
type HandCode = 'R' | 'L';
type SkinToneKey = 'fair' | 'light' | 'tan' | 'olive' | 'brown' | 'deep';

type ChampionSeed = [
  name: string,
  gender: GenderCode,
  era: EraCode,
  surface: ChampionSurface,
  hand: HandCode,
  move: ChampionSignatureMove,
  opponentId: 'vance' | 'sato' | 'kovac' | 'silva' | 'brooks',
  skin: SkinToneKey,
  hair: string,
  racketTheme: string,
];

const SKIN_TONES: Record<SkinToneKey, { skin: string; shadow: string }> = {
  fair: { skin: '#E6C2A3', shadow: '#C29A79' },
  light: { skin: '#DCAD8A', shadow: '#B78866' },
  tan: { skin: '#CE956D', shadow: '#A8714C' },
  olive: { skin: '#C78F68', shadow: '#A16C48' },
  brown: { skin: '#9E6A47', shadow: '#794C2E' },
  deep: { skin: '#7C4B30', shadow: '#5B341E' },
};

const SURFACE_PORTRAIT_PALETTES: Record<
  ChampionSurface,
  HallwayChampion['portraitPalette']
> = {
  grass: {
    bgTop: '#10291F',
    bgBottom: '#1F4B38',
    rimGlow: '#E9D69B',
    silhouetteFill: '#0B1712',
    frameGold: '#C8A962',
  },
  grass_classic: {
    bgTop: '#12241C',
    bgBottom: '#264D3B',
    rimGlow: '#E2E8D5',
    silhouetteFill: '#0A140F',
    frameGold: '#C9AD67',
  },
  clay: {
    bgTop: '#3B180D',
    bgBottom: '#8C3B1E',
    rimGlow: '#F5C443',
    silhouetteFill: '#1B0B06',
    frameGold: '#D1A04E',
  },
  clay_vintage: {
    bgTop: '#2E1E16',
    bgBottom: '#6E3B25',
    rimGlow: '#EBD3A2',
    silhouetteFill: '#170F0B',
    frameGold: '#C69F59',
  },
  clay_sunlit: {
    bgTop: '#2E1A11',
    bgBottom: '#984723',
    rimGlow: '#FDE047',
    silhouetteFill: '#180D08',
    frameGold: '#D8B35B',
  },
  hard_blue: {
    bgTop: '#0E1D33',
    bgBottom: '#1F497A',
    rimGlow: '#93C5FD',
    silhouetteFill: '#08111E',
    frameGold: '#C5B076',
  },
  hard_night: {
    bgTop: '#16141F',
    bgBottom: '#342A47',
    rimGlow: '#F0CF7B',
    silhouetteFill: '#0B0A10',
    frameGold: '#DFB864',
  },
  hard_teal: {
    bgTop: '#132429',
    bgBottom: '#1F535C',
    rimGlow: '#F59E0B',
    silhouetteFill: '#0A1417',
    frameGold: '#D2A657',
  },
};

/**
 * Curated logo-free creative racquet colorways.
 * Each theme pairs an original structural geometry with unmistakable signature colors.
 */
const RACKET_THEMES: Record<string, CreativeRacketSpec> = {
  alpine_obsidian: {
    geometry: 'hex_twin_spar',
    framePrimary: '#F2F5F8',
    frameSecondary: '#161A20',
    accent: '#94A3B8',
    gripColor: '#F5F7FA',
    stringTint: 'rgba(235, 242, 248, 0.56)',
  },
  volt_carbon: {
    geometry: 'split_wing',
    framePrimary: '#E1EC1D',
    frameSecondary: '#15181A',
    accent: '#F26419',
    gripColor: '#F4F5F2',
    stringTint: 'rgba(28, 30, 32, 0.62)',
  },
  tuxedo_pearl: {
    geometry: 'diamond_bridge',
    framePrimary: '#14171A',
    frameSecondary: '#F2F4F2',
    accent: '#C92A32',
    gripColor: '#F4F6F4',
    stringTint: 'rgba(245, 240, 224, 0.56)',
  },
  stealth_crimson: {
    geometry: 'chamfer_box',
    framePrimary: '#16181B',
    frameSecondary: '#B82632',
    accent: '#D8B256',
    gripColor: '#9A5F34',
    stringTint: 'rgba(240, 232, 206, 0.54)',
  },
  heritage_ashwood: {
    geometry: 'open_arch_wood',
    framePrimary: '#B88148',
    frameSecondary: '#7B1E2E',
    accent: '#F3E7CE',
    gripColor: '#8B542E',
    stringTint: 'rgba(236, 224, 194, 0.58)',
  },
  classic_mahogany: {
    geometry: 'open_arch_wood',
    framePrimary: '#9E6234',
    frameSecondary: '#1E4D3B',
    accent: '#F0E4C8',
    gripColor: '#7C4B28',
    stringTint: 'rgba(236, 226, 198, 0.58)',
  },
  silver_steel: {
    geometry: 'hex_twin_spar',
    framePrimary: '#C5CDD4',
    frameSecondary: '#1D2733',
    accent: '#C93038',
    gripColor: '#8B542E',
    stringTint: 'rgba(236, 240, 244, 0.58)',
  },
  radical_amber: {
    geometry: 'tri_spoke',
    framePrimary: '#E9721B',
    frameSecondary: '#15171A',
    accent: '#D8DEE6',
    gripColor: '#191C1F',
    stringTint: 'rgba(244, 244, 240, 0.54)',
  },
  obsidian_gold: {
    geometry: 'wave_throat',
    framePrimary: '#16171C',
    frameSecondary: '#D8B256',
    accent: '#F5F4F0',
    gripColor: '#1B1D20',
    stringTint: 'rgba(238, 220, 168, 0.55)',
  },
  solar_gold: {
    geometry: 'aero_facet',
    framePrimary: '#E8CB24',
    frameSecondary: '#16191C',
    accent: '#F4F7F5',
    gripColor: '#F4F6F4',
    stringTint: 'rgba(32, 36, 38, 0.58)',
  },
  flame_coral: {
    geometry: 'split_wing',
    framePrimary: '#DF3731',
    frameSecondary: '#181A1F',
    accent: '#F4F6F5',
    gripColor: '#F4F6F4',
    stringTint: 'rgba(244, 240, 236, 0.54)',
  },
  cobalt_flash: {
    geometry: 'aero_facet',
    framePrimary: '#1F6BD6',
    frameSecondary: '#131822',
    accent: '#F1F5F9',
    gripColor: '#F4F6F8',
    stringTint: 'rgba(232, 242, 255, 0.55)',
  },
  emerald_mint: {
    geometry: 'diamond_bridge',
    framePrimary: '#155C46',
    frameSecondary: '#161A19',
    accent: '#9AF24C',
    gripColor: '#F3F6F4',
    stringTint: 'rgba(232, 246, 238, 0.55)',
  },
  royal_violet: {
    geometry: 'wave_throat',
    framePrimary: '#5B34A2',
    frameSecondary: '#161820',
    accent: '#F1D075',
    gripColor: '#F5F4F7',
    stringTint: 'rgba(242, 236, 250, 0.55)',
  },
  crimson_slate: {
    geometry: 'chamfer_box',
    framePrimary: '#B82534',
    frameSecondary: '#20262D',
    accent: '#ECEFF2',
    gripColor: '#F3F5F6',
    stringTint: 'rgba(240, 242, 245, 0.56)',
  },
  aqua_volt: {
    geometry: 'tri_spoke',
    framePrimary: '#14A3B8',
    frameSecondary: '#161B22',
    accent: '#E2F228',
    gripColor: '#F2F6F7',
    stringTint: 'rgba(232, 248, 250, 0.55)',
  },
  rose_pearl: {
    geometry: 'wave_throat',
    framePrimary: '#D9467A',
    frameSecondary: '#F3F5F7',
    accent: '#1C222B',
    gripColor: '#F7F8FA',
    stringTint: 'rgba(248, 238, 244, 0.56)',
  },
  navy_lime: {
    geometry: 'hex_twin_spar',
    framePrimary: '#182F58',
    frameSecondary: '#B8E92B',
    accent: '#F4F7FA',
    gripColor: '#F4F6F8',
    stringTint: 'rgba(235, 245, 240, 0.55)',
  },
};

const KIT_PALETTES = [
  { jersey: '#F6F7F4', shadow: '#D5DBD6', trim: '#1E4D3B', shorts: '#F4F5F2', shortsShadow: '#D2D8D3', shoe: '#F6F7F5', shoeAccent: '#1E4D3B' },
  { jersey: '#1C5392', shadow: '#123966', trim: '#F2F6FA', shorts: '#132238', shortsShadow: '#0B1524', shoe: '#EEF3F8', shoeAccent: '#2563EB' },
  { jersey: '#E86122', shadow: '#B54210', trim: '#1A1C1D', shorts: '#191C1F', shortsShadow: '#0E1113', shoe: '#F2EFEA', shoeAccent: '#E86122' },
  { jersey: '#1A1822', shadow: '#0F0E15', trim: '#E2BE68', shorts: '#1A1822', shortsShadow: '#0F0E15', shoe: '#1D1B24', shoeAccent: '#E2BE68' },
  { jersey: '#B82834', shadow: '#891B24', trim: '#F6F7F5', shorts: '#181E24', shortsShadow: '#0E1318', shoe: '#F4F5F4', shoeAccent: '#C93038' },
  { jersey: '#1A4B42', shadow: '#10332C', trim: '#DCF218', shorts: '#141B19', shortsShadow: '#0B100F', shoe: '#F2F6F4', shoeAccent: '#24B082' },
  { jersey: '#F4F1E8', shadow: '#D7D1C2', trim: '#1D3252', shorts: '#1D3252', shortsShadow: '#122038', shoe: '#F5F2EA', shoeAccent: '#822433' },
  { jersey: '#2B3A67', shadow: '#1B2545', trim: '#F4C95D', shorts: '#182038', shortsShadow: '#0F1526', shoe: '#F2F4F8', shoeAccent: '#F4C95D' },
  { jersey: '#17191C', shadow: '#0C0E10', trim: '#EC3B83', shorts: '#28456A', shortsShadow: '#1A304C', shoe: '#F3F4F6', shoeAccent: '#EC3B83' },
  { jersey: '#6B2D5C', shadow: '#4A1D3F', trim: '#F6E8EA', shorts: '#231624', shortsShadow: '#150C16', shoe: '#F5F3F6', shoeAccent: '#D9467A' },
  { jersey: '#0F6B7A', shadow: '#0A4B56', trim: '#F2F8F9', shorts: '#13262C', shortsShadow: '#0A171B', shoe: '#EFF7F8', shoeAccent: '#14A3B8' },
  { jersey: '#E6B830', shadow: '#B68C1C', trim: '#162032', shorts: '#162032', shortsShadow: '#0D1421', shoe: '#F5F6F8', shoeAccent: '#E6B830' },
];

const CHAMPION_SEEDS: readonly ChampionSeed[] = [
  // --- 100 Men's Tennis Legends ---
  ['Novak Djokovic', 'M', 'modern', 'hard_blue', 'R', 'elastic_slide_bh', 'sato', 'light', '#1B1A19', 'alpine_obsidian'],
  ['Rafael Nadal', 'M', 'modern', 'clay', 'L', 'lasso_forehand', 'silva', 'tan', '#231A15', 'volt_carbon'],
  ['Roger Federer', 'M', 'modern', 'grass', 'R', 'one_hand_backhand', 'vance', 'light', '#3A2A1E', 'tuxedo_pearl'],
  ['Pete Sampras', 'M', 'nineties', 'grass_classic', 'R', 'jump_smash', 'brooks', 'tan', '#1E1A18', 'stealth_crimson'],
  ['Rod Laver', 'M', 'classic', 'grass_classic', 'L', 'one_hand_backhand', 'kovac', 'fair', '#9C512B', 'heritage_ashwood'],
  ['Bjorn Borg', 'M', 'golden', 'clay_vintage', 'R', 'vintage_two_hand_bh', 'sato', 'fair', '#9C7543', 'heritage_ashwood'],
  ['Ivan Lendl', 'M', 'golden', 'hard_teal', 'R', 'one_hand_backhand', 'vance', 'fair', '#5A4331', 'crimson_slate'],
  ['Jimmy Connors', 'M', 'golden', 'hard_teal', 'L', 'vintage_two_hand_bh', 'kovac', 'fair', '#4A3626', 'silver_steel'],
  ['John McEnroe', 'M', 'golden', 'grass_classic', 'L', 'drop_shot_whip', 'kovac', 'fair', '#3A281E', 'classic_mahogany'],
  ['Andre Agassi', 'M', 'nineties', 'hard_teal', 'R', 'rising_return', 'kovac', 'light', '#5A412B', 'radical_amber'],
  ['Ken Rosewall', 'M', 'classic', 'grass_classic', 'R', 'one_hand_backhand', 'sato', 'light', '#2A221D', 'classic_mahogany'],
  ['Roy Emerson', 'M', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'light', '#3A2B20', 'heritage_ashwood'],
  ['Bill Tilden', 'M', 'classic', 'grass_classic', 'R', 'power_serve', 'brooks', 'fair', '#32261E', 'classic_mahogany'],
  ['Fred Perry', 'M', 'classic', 'grass_classic', 'R', 'rising_return', 'vance', 'fair', '#241E1A', 'heritage_ashwood'],
  ['Don Budge', 'M', 'classic', 'grass_classic', 'R', 'one_hand_backhand', 'vance', 'fair', '#9E532E', 'classic_mahogany'],
  ['Pancho Gonzales', 'M', 'classic', 'hard_teal', 'R', 'power_serve', 'brooks', 'tan', '#1B1816', 'heritage_ashwood'],
  ['Lew Hoad', 'M', 'classic', 'grass_classic', 'R', 'power_serve', 'brooks', 'fair', '#B28C50', 'classic_mahogany'],
  ['John Newcombe', 'M', 'golden', 'grass_classic', 'R', 'jump_smash', 'brooks', 'light', '#4B3624', 'heritage_ashwood'],
  ['Stefan Edberg', 'M', 'nineties', 'grass', 'R', 'one_hand_backhand', 'vance', 'fair', '#B8955A', 'stealth_crimson'],
  ['Boris Becker', 'M', 'nineties', 'grass', 'R', 'jump_smash', 'brooks', 'fair', '#C48A47', 'radical_amber'],
  ['Mats Wilander', 'M', 'golden', 'clay_vintage', 'R', 'vintage_two_hand_bh', 'sato', 'fair', '#7D5C3B', 'emerald_mint'],
  ['Guillermo Vilas', 'M', 'golden', 'clay_vintage', 'L', 'one_hand_backhand', 'silva', 'olive', '#1E1916', 'classic_mahogany'],
  ['Arthur Ashe', 'M', 'golden', 'grass_classic', 'R', 'power_serve', 'brooks', 'deep', '#161414', 'silver_steel'],
  ['Stan Smith', 'M', 'golden', 'grass_classic', 'R', 'power_serve', 'brooks', 'fair', '#8A6943', 'classic_mahogany'],
  ['Ilie Nastase', 'M', 'golden', 'clay_vintage', 'R', 'drop_shot_whip', 'vance', 'olive', '#1F1B18', 'heritage_ashwood'],
  ['Manuel Santana', 'M', 'classic', 'clay_vintage', 'R', 'drop_shot_whip', 'silva', 'olive', '#221C18', 'classic_mahogany'],
  ['Nicola Pietrangeli', 'M', 'classic', 'clay_vintage', 'R', 'one_hand_backhand', 'silva', 'olive', '#231D19', 'heritage_ashwood'],
  ['Tony Trabert', 'M', 'classic', 'clay_vintage', 'R', 'power_serve', 'brooks', 'fair', '#3C2D22', 'classic_mahogany'],
  ['Jack Kramer', 'M', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'fair', '#584431', 'heritage_ashwood'],
  ['Frank Sedgman', 'M', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'fair', '#6E5338', 'classic_mahogany'],
  ['Bobby Riggs', 'M', 'classic', 'grass_classic', 'R', 'drop_shot_whip', 'sato', 'fair', '#2C231D', 'heritage_ashwood'],
  ['Ellsworth Vines', 'M', 'classic', 'grass_classic', 'R', 'power_serve', 'brooks', 'fair', '#4A3828', 'classic_mahogany'],
  ['Henri Cochet', 'M', 'classic', 'clay_vintage', 'R', 'rising_return', 'sato', 'light', '#251F1B', 'heritage_ashwood'],
  ['Rene Lacoste', 'M', 'classic', 'clay_vintage', 'R', 'elastic_slide_bh', 'sato', 'light', '#211C19', 'classic_mahogany'],
  ['Jean Borotra', 'M', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'light', '#241F1C', 'heritage_ashwood'],
  ['Norman Brookes', 'M', 'classic', 'grass_classic', 'L', 'drop_shot_whip', 'kovac', 'fair', '#2A231E', 'classic_mahogany'],
  ['Anthony Wilding', 'M', 'classic', 'grass_classic', 'R', 'one_hand_backhand', 'vance', 'fair', '#3F2F22', 'heritage_ashwood'],
  ['William Renshaw', 'M', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'fair', '#3D2E21', 'classic_mahogany'],
  ['Laurence Doherty', 'M', 'classic', 'grass_classic', 'R', 'one_hand_backhand', 'sato', 'fair', '#4B3929', 'heritage_ashwood'],
  ['Reginald Doherty', 'M', 'classic', 'grass_classic', 'R', 'power_serve', 'brooks', 'fair', '#463425', 'classic_mahogany'],
  ['Andy Murray', 'M', 'modern', 'grass', 'R', 'elastic_slide_bh', 'sato', 'fair', '#3C2D22', 'radical_amber'],
  ['Stan Wawrinka', 'M', 'modern', 'clay_sunlit', 'R', 'one_hand_backhand', 'vance', 'light', '#35281F', 'crimson_slate'],
  ['Carlos Alcaraz', 'M', 'modern', 'clay_sunlit', 'R', 'drop_shot_whip', 'vance', 'tan', '#1D1815', 'solar_gold'],
  ['Jannik Sinner', 'M', 'modern', 'hard_blue', 'R', 'rising_return', 'vance', 'fair', '#B35B2B', 'alpine_obsidian'],
  ['Daniil Medvedev', 'M', 'modern', 'hard_blue', 'R', 'elastic_slide_bh', 'sato', 'fair', '#4C3B2B', 'tuxedo_pearl'],
  ['Jim Courier', 'M', 'nineties', 'clay', 'R', 'rising_return', 'vance', 'fair', '#B86A35', 'stealth_crimson'],
  ['Michael Chang', 'M', 'nineties', 'clay', 'R', 'elastic_slide_bh', 'sato', 'light', '#19191B', 'emerald_mint'],
  ['Goran Ivanisevic', 'M', 'nineties', 'grass', 'L', 'power_serve', 'brooks', 'light', '#3A2C21', 'cobalt_flash'],
  ['Yevgeny Kafelnikov', 'M', 'nineties', 'hard_teal', 'R', 'rising_return', 'vance', 'fair', '#685038', 'crimson_slate'],
  ['Marat Safin', 'M', 'modern', 'hard_blue', 'R', 'power_serve', 'vance', 'light', '#2A221C', 'crimson_slate'],
  ['Lleyton Hewitt', 'M', 'modern', 'grass', 'R', 'rising_return', 'sato', 'fair', '#A6834D', 'navy_lime'],
  ['Andy Roddick', 'M', 'modern', 'hard_night', 'R', 'power_serve', 'brooks', 'fair', '#4E3928', 'cobalt_flash'],
  ['Juan Martin del Potro', 'M', 'modern', 'hard_night', 'R', 'power_serve', 'vance', 'light', '#2E231C', 'radical_amber'],
  ['Dominic Thiem', 'M', 'modern', 'clay', 'R', 'one_hand_backhand', 'silva', 'fair', '#6E5238', 'flame_coral'],
  ['Marin Cilic', 'M', 'modern', 'hard_night', 'R', 'power_serve', 'brooks', 'fair', '#352A22', 'crimson_slate'],
  ['Patrick Rafter', 'M', 'nineties', 'hard_teal', 'R', 'jump_smash', 'brooks', 'light', '#3B2C20', 'cobalt_flash'],
  ['Gustavo Kuerten', 'M', 'nineties', 'clay', 'R', 'one_hand_backhand', 'silva', 'tan', '#4C3623', 'aqua_volt'],
  ['Carlos Moya', 'M', 'nineties', 'clay', 'R', 'lasso_forehand', 'silva', 'tan', '#231B16', 'cobalt_flash'],
  ['Juan Carlos Ferrero', 'M', 'modern', 'clay', 'R', 'elastic_slide_bh', 'silva', 'tan', '#3A2C21', 'radical_amber'],
  ['Sergi Bruguera', 'M', 'nineties', 'clay', 'R', 'lasso_forehand', 'silva', 'olive', '#251E19', 'emerald_mint'],
  ['Thomas Muster', 'M', 'nineties', 'clay', 'L', 'lasso_forehand', 'silva', 'fair', '#523B29', 'crimson_slate'],
  ['Michael Stich', 'M', 'nineties', 'grass', 'R', 'jump_smash', 'brooks', 'fair', '#7E613E', 'tuxedo_pearl'],
  ['Richard Krajicek', 'M', 'nineties', 'grass', 'R', 'power_serve', 'brooks', 'fair', '#594430', 'navy_lime'],
  ['Petr Korda', 'M', 'nineties', 'hard_blue', 'L', 'rising_return', 'kovac', 'fair', '#7D6040', 'aqua_volt'],
  ['Thomas Johansson', 'M', 'modern', 'hard_blue', 'R', 'rising_return', 'vance', 'fair', '#947448', 'cobalt_flash'],
  ['Gaston Gaudio', 'M', 'modern', 'clay', 'R', 'one_hand_backhand', 'silva', 'olive', '#2E231B', 'stealth_crimson'],
  ['Albert Costa', 'M', 'modern', 'clay', 'R', 'elastic_slide_bh', 'silva', 'olive', '#261E19', 'radical_amber'],
  ['Alex Corretja', 'M', 'nineties', 'clay', 'R', 'elastic_slide_bh', 'silva', 'olive', '#231C18', 'cobalt_flash'],
  ['Marcelo Rios', 'M', 'nineties', 'hard_teal', 'L', 'drop_shot_whip', 'kovac', 'olive', '#1E1916', 'navy_lime'],
  ['David Nalbandian', 'M', 'modern', 'hard_blue', 'R', 'rising_return', 'sato', 'olive', '#2A211B', 'crimson_slate'],
  ['David Ferrer', 'M', 'modern', 'clay', 'R', 'elastic_slide_bh', 'sato', 'tan', '#4C3625', 'aqua_volt'],
  ['Jo-Wilfried Tsonga', 'M', 'modern', 'hard_blue', 'R', 'jump_smash', 'brooks', 'brown', '#181615', 'volt_carbon'],
  ['Tomas Berdych', 'M', 'modern', 'hard_blue', 'R', 'power_serve', 'vance', 'fair', '#685038', 'alpine_obsidian'],
  ['Robin Soderling', 'M', 'modern', 'clay_sunlit', 'R', 'power_serve', 'vance', 'fair', '#9C7B4C', 'radical_amber'],
  ['Kei Nishikori', 'M', 'modern', 'hard_night', 'R', 'rising_return', 'sato', 'light', '#17181A', 'flame_coral'],
  ['Milos Raonic', 'M', 'modern', 'grass', 'R', 'power_serve', 'brooks', 'light', '#241E1B', 'emerald_mint'],
  ['Grigor Dimitrov', 'M', 'modern', 'grass', 'R', 'one_hand_backhand', 'vance', 'light', '#3A2B20', 'tuxedo_pearl'],
  ['Alexander Zverev', 'M', 'modern', 'hard_blue', 'R', 'power_serve', 'brooks', 'fair', '#8E6F45', 'radical_amber'],
  ['Stefanos Tsitsipas', 'M', 'modern', 'clay_sunlit', 'R', 'one_hand_backhand', 'silva', 'light', '#5A412A', 'emerald_mint'],
  ['Casper Ruud', 'M', 'modern', 'clay', 'R', 'lasso_forehand', 'silva', 'fair', '#7D603D', 'navy_lime'],
  ['Andrey Rublev', 'M', 'modern', 'clay_sunlit', 'R', 'rising_return', 'vance', 'fair', '#9E542E', 'aqua_volt'],
  ['Taylor Fritz', 'M', 'modern', 'hard_night', 'R', 'power_serve', 'brooks', 'fair', '#4B3828', 'radical_amber'],
  ['Nikolay Davydenko', 'M', 'modern', 'hard_blue', 'R', 'rising_return', 'sato', 'fair', '#66523E', 'aqua_volt'],
  ['Fernando Gonzalez', 'M', 'modern', 'hard_blue', 'R', 'lasso_forehand', 'vance', 'olive', '#2A211A', 'cobalt_flash'],
  ['James Blake', 'M', 'modern', 'hard_night', 'R', 'rising_return', 'vance', 'brown', '#181615', 'crimson_slate'],
  ['Tommy Haas', 'M', 'modern', 'grass', 'R', 'one_hand_backhand', 'vance', 'fair', '#73573A', 'alpine_obsidian'],
  ['Tim Henman', 'M', 'nineties', 'grass', 'R', 'jump_smash', 'brooks', 'fair', '#4D3B2A', 'stealth_crimson'],
  ['Greg Rusedski', 'M', 'nineties', 'grass', 'L', 'power_serve', 'brooks', 'fair', '#473628', 'cobalt_flash'],
  ['Todd Martin', 'M', 'nineties', 'hard_teal', 'R', 'power_serve', 'brooks', 'fair', '#524030', 'navy_lime'],
  ['Wayne Ferreira', 'M', 'nineties', 'hard_teal', 'R', 'rising_return', 'vance', 'fair', '#6B5239', 'emerald_mint'],
  ['Cedric Pioline', 'M', 'nineties', 'grass', 'R', 'one_hand_backhand', 'vance', 'light', '#362920', 'crimson_slate'],
  ['Guy Forget', 'M', 'nineties', 'hard_teal', 'L', 'power_serve', 'kovac', 'light', '#382B21', 'cobalt_flash'],
  ['Henri Leconte', 'M', 'golden', 'clay_vintage', 'L', 'drop_shot_whip', 'kovac', 'light', '#3A2B20', 'flame_coral'],
  ['Yannick Noah', 'M', 'golden', 'clay_vintage', 'R', 'jump_smash', 'silva', 'deep', '#161413', 'emerald_mint'],
  ['Andres Gomez', 'M', 'nineties', 'clay_vintage', 'L', 'lasso_forehand', 'silva', 'tan', '#1F1A17', 'navy_lime'],
  ['Emilio Sanchez', 'M', 'golden', 'clay_vintage', 'R', 'elastic_slide_bh', 'silva', 'olive', '#251E19', 'crimson_slate'],
  ['Miloslav Mecir', 'M', 'golden', 'hard_teal', 'R', 'drop_shot_whip', 'sato', 'fair', '#7A5D3E', 'heritage_ashwood'],
  ['Brad Gilbert', 'M', 'golden', 'hard_teal', 'R', 'drop_shot_whip', 'sato', 'light', '#2A221D', 'stealth_crimson'],
  ['Roscoe Tanner', 'M', 'golden', 'grass_classic', 'L', 'power_serve', 'brooks', 'fair', '#9E7C4C', 'silver_steel'],
  ['Vitas Gerulaitis', 'M', 'golden', 'hard_teal', 'R', 'elastic_slide_bh', 'vance', 'fair', '#C49F58', 'heritage_ashwood'],

  // --- 100 Women's Tennis Legends ---
  ['Serena Williams', 'W', 'modern', 'hard_night', 'R', 'power_serve', 'brooks', 'deep', '#171413', 'obsidian_gold'],
  ['Steffi Graf', 'W', 'nineties', 'grass', 'R', 'one_hand_backhand', 'vance', 'fair', '#B99457', 'tuxedo_pearl'],
  ['Martina Navratilova', 'W', 'golden', 'grass_classic', 'L', 'jump_smash', 'kovac', 'fair', '#8E6E46', 'navy_lime'],
  ['Chris Evert', 'W', 'golden', 'clay_vintage', 'R', 'vintage_two_hand_bh', 'sato', 'fair', '#9E7849', 'heritage_ashwood'],
  ['Margaret Court', 'W', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'fair', '#664B33', 'classic_mahogany'],
  ['Billie Jean King', 'W', 'golden', 'grass_classic', 'R', 'jump_smash', 'vance', 'fair', '#563F2D', 'silver_steel'],
  ['Monica Seles', 'W', 'nineties', 'hard_teal', 'L', 'vintage_two_hand_bh', 'kovac', 'light', '#3E2D21', 'royal_violet'],
  ['Venus Williams', 'W', 'modern', 'grass', 'R', 'power_serve', 'brooks', 'deep', '#191514', 'obsidian_gold'],
  ['Justine Henin', 'W', 'modern', 'clay', 'R', 'one_hand_backhand', 'silva', 'fair', '#694E35', 'flame_coral'],
  ['Evonne Goolagong Cawley', 'W', 'golden', 'grass_classic', 'R', 'drop_shot_whip', 'vance', 'brown', '#1D1816', 'classic_mahogany'],
  ['Maria Sharapova', 'W', 'modern', 'hard_blue', 'R', 'power_serve', 'vance', 'fair', '#C9A96A', 'aqua_volt'],
  ['Martina Hingis', 'W', 'nineties', 'hard_blue', 'R', 'rising_return', 'sato', 'fair', '#6A4E36', 'cobalt_flash'],
  ['Lindsay Davenport', 'W', 'nineties', 'hard_night', 'R', 'power_serve', 'brooks', 'fair', '#7D5E3F', 'crimson_slate'],
  ['Kim Clijsters', 'W', 'modern', 'hard_night', 'R', 'elastic_slide_bh', 'sato', 'fair', '#B28F55', 'cobalt_flash'],
  ['Arantxa Sanchez Vicario', 'W', 'nineties', 'clay', 'R', 'elastic_slide_bh', 'sato', 'olive', '#38291E', 'navy_lime'],
  ['Suzanne Lenglen', 'W', 'classic', 'grass_classic', 'R', 'drop_shot_whip', 'sato', 'light', '#241D19', 'heritage_ashwood'],
  ['Helen Wills Moody', 'W', 'classic', 'grass_classic', 'R', 'power_serve', 'vance', 'fair', '#463425', 'classic_mahogany'],
  ['Maureen Connolly', 'W', 'classic', 'grass_classic', 'R', 'rising_return', 'vance', 'fair', '#684E36', 'heritage_ashwood'],
  ['Althea Gibson', 'W', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'deep', '#161414', 'classic_mahogany'],
  ['Maria Bueno', 'W', 'classic', 'grass_classic', 'R', 'one_hand_backhand', 'vance', 'olive', '#231C17', 'heritage_ashwood'],
  ['Hana Mandlikova', 'W', 'golden', 'hard_teal', 'R', 'one_hand_backhand', 'vance', 'fair', '#4C392A', 'crimson_slate'],
  ['Tracy Austin', 'W', 'golden', 'hard_teal', 'R', 'vintage_two_hand_bh', 'sato', 'fair', '#9E7E4E', 'heritage_ashwood'],
  ['Gabriela Sabatini', 'W', 'nineties', 'clay', 'R', 'one_hand_backhand', 'silva', 'olive', '#1E1815', 'royal_violet'],
  ['Conchita Martinez', 'W', 'nineties', 'grass', 'R', 'drop_shot_whip', 'sato', 'olive', '#2B211A', 'emerald_mint'],
  ['Jennifer Capriati', 'W', 'modern', 'hard_blue', 'R', 'rising_return', 'vance', 'light', '#4A3628', 'cobalt_flash'],
  ['Amelie Mauresmo', 'W', 'modern', 'grass', 'R', 'one_hand_backhand', 'vance', 'fair', '#5C4532', 'stealth_crimson'],
  ['Mary Pierce', 'W', 'nineties', 'clay', 'R', 'power_serve', 'vance', 'fair', '#B89458', 'flame_coral'],
  ['Svetlana Kuznetsova', 'W', 'modern', 'clay', 'R', 'lasso_forehand', 'silva', 'fair', '#8E6F46', 'radical_amber'],
  ['Simona Halep', 'W', 'modern', 'clay', 'R', 'elastic_slide_bh', 'sato', 'light', '#4A3526', 'flame_coral'],
  ['Angelique Kerber', 'W', 'modern', 'hard_blue', 'L', 'elastic_slide_bh', 'kovac', 'fair', '#A9854E', 'crimson_slate'],
  ['Petra Kvitova', 'W', 'modern', 'grass', 'L', 'power_serve', 'brooks', 'fair', '#9E7D4D', 'tuxedo_pearl'],
  ['Victoria Azarenka', 'W', 'modern', 'hard_blue', 'R', 'rising_return', 'vance', 'fair', '#C4A262', 'aqua_volt'],
  ['Caroline Wozniacki', 'W', 'modern', 'hard_blue', 'R', 'elastic_slide_bh', 'sato', 'fair', '#C9A868', 'cobalt_flash'],
  ['Ashleigh Barty', 'W', 'modern', 'grass', 'R', 'drop_shot_whip', 'sato', 'tan', '#2B211A', 'alpine_obsidian'],
  ['Iga Swiatek', 'W', 'modern', 'clay_sunlit', 'R', 'lasso_forehand', 'silva', 'fair', '#5C4330', 'navy_lime'],
  ['Aryna Sabalenka', 'W', 'modern', 'hard_blue', 'R', 'power_serve', 'brooks', 'fair', '#6E5138', 'flame_coral'],
  ['Naomi Osaka', 'W', 'modern', 'hard_night', 'R', 'power_serve', 'brooks', 'brown', '#1A1615', 'obsidian_gold'],
  ['Coco Gauff', 'W', 'modern', 'hard_night', 'R', 'elastic_slide_bh', 'sato', 'deep', '#191514', 'aqua_volt'],
  ['Elena Rybakina', 'W', 'modern', 'grass', 'R', 'power_serve', 'brooks', 'fair', '#5B4331', 'crimson_slate'],
  ['Garbine Muguruza', 'W', 'modern', 'clay', 'R', 'power_serve', 'vance', 'olive', '#2B2019', 'cobalt_flash'],
  ['Li Na', 'W', 'modern', 'hard_blue', 'R', 'rising_return', 'vance', 'light', '#1C1A19', 'cobalt_flash'],
  ['Francesca Schiavone', 'W', 'modern', 'clay', 'R', 'one_hand_backhand', 'silva', 'olive', '#281F1A', 'volt_carbon'],
  ['Flavia Pennetta', 'W', 'modern', 'hard_night', 'R', 'rising_return', 'sato', 'olive', '#382A20', 'flame_coral'],
  ['Samantha Stosur', 'W', 'modern', 'clay', 'R', 'lasso_forehand', 'silva', 'fair', '#B28F55', 'volt_carbon'],
  ['Marion Bartoli', 'W', 'modern', 'grass', 'R', 'rising_return', 'vance', 'fair', '#523C2B', 'royal_violet'],
  ['Jelena Ostapenko', 'W', 'modern', 'clay_sunlit', 'R', 'power_serve', 'vance', 'fair', '#C5A263', 'rose_pearl'],
  ['Sloane Stephens', 'W', 'modern', 'hard_night', 'R', 'elastic_slide_bh', 'sato', 'deep', '#181413', 'radical_amber'],
  ['Bianca Andreescu', 'W', 'modern', 'hard_night', 'R', 'drop_shot_whip', 'vance', 'light', '#2A211B', 'alpine_obsidian'],
  ['Sofia Kenin', 'W', 'modern', 'hard_blue', 'R', 'rising_return', 'sato', 'fair', '#B6935A', 'cobalt_flash'],
  ['Emma Raducanu', 'W', 'modern', 'hard_night', 'R', 'rising_return', 'vance', 'light', '#261E19', 'flame_coral'],
  ['Barbora Krejcikova', 'W', 'modern', 'clay', 'R', 'drop_shot_whip', 'sato', 'fair', '#7D5E3F', 'aqua_volt'],
  ['Marketa Vondrousova', 'W', 'modern', 'grass', 'L', 'drop_shot_whip', 'kovac', 'fair', '#664D36', 'cobalt_flash'],
  ['Ons Jabeur', 'W', 'modern', 'grass', 'R', 'drop_shot_whip', 'vance', 'olive', '#231C18', 'tuxedo_pearl'],
  ['Karolina Pliskova', 'W', 'modern', 'hard_night', 'R', 'power_serve', 'brooks', 'fair', '#8A6B44', 'cobalt_flash'],
  ['Elina Svitolina', 'W', 'modern', 'clay', 'R', 'elastic_slide_bh', 'sato', 'fair', '#9C7B4C', 'emerald_mint'],
  ['Agnieszka Radwanska', 'W', 'modern', 'grass', 'R', 'drop_shot_whip', 'sato', 'fair', '#8A6B45', 'rose_pearl'],
  ['Elena Dementieva', 'W', 'modern', 'hard_blue', 'R', 'rising_return', 'vance', 'fair', '#C6A666', 'crimson_slate'],
  ['Dinara Safina', 'W', 'modern', 'clay', 'R', 'power_serve', 'vance', 'fair', '#9B7B4D', 'cobalt_flash'],
  ['Vera Zvonareva', 'W', 'modern', 'hard_blue', 'R', 'rising_return', 'sato', 'fair', '#B9985D', 'royal_violet'],
  ['Nadia Petrova', 'W', 'modern', 'hard_blue', 'R', 'power_serve', 'brooks', 'fair', '#A98850', 'crimson_slate'],
  ['Anastasia Myskina', 'W', 'modern', 'clay', 'R', 'rising_return', 'sato', 'fair', '#664D37', 'radical_amber'],
  ['Ana Ivanovic', 'W', 'modern', 'clay', 'R', 'lasso_forehand', 'vance', 'light', '#2B211A', 'emerald_mint'],
  ['Jelena Jankovic', 'W', 'modern', 'hard_blue', 'R', 'elastic_slide_bh', 'sato', 'light', '#3E2E22', 'rose_pearl'],
  ['Nancy Richey', 'W', 'classic', 'clay_vintage', 'R', 'rising_return', 'sato', 'fair', '#58412E', 'classic_mahogany'],
  ['Patty Schnyder', 'W', 'modern', 'clay', 'L', 'drop_shot_whip', 'kovac', 'fair', '#8E6D44', 'radical_amber'],
  ['Daniela Hantuchova', 'W', 'modern', 'hard_blue', 'R', 'rising_return', 'vance', 'fair', '#B79358', 'cobalt_flash'],
  ['Ai Sugiyama', 'W', 'modern', 'hard_blue', 'R', 'elastic_slide_bh', 'sato', 'light', '#1C1918', 'aqua_volt'],
  ['Kimiko Date', 'W', 'nineties', 'hard_teal', 'R', 'rising_return', 'sato', 'light', '#1B1918', 'crimson_slate'],
  ['Nathalie Tauziat', 'W', 'nineties', 'grass', 'R', 'jump_smash', 'brooks', 'fair', '#684F37', 'cobalt_flash'],
  ['Sandrine Testud', 'W', 'nineties', 'hard_blue', 'R', 'elastic_slide_bh', 'sato', 'light', '#4B392B', 'emerald_mint'],
  ['Amanda Coetzer', 'W', 'nineties', 'clay', 'R', 'elastic_slide_bh', 'sato', 'fair', '#9E7E4E', 'rose_pearl'],
  ['Anke Huber', 'W', 'nineties', 'hard_blue', 'R', 'rising_return', 'vance', 'fair', '#7D603F', 'navy_lime'],
  ['Iva Majoli', 'W', 'nineties', 'clay', 'R', 'rising_return', 'vance', 'fair', '#A9854E', 'royal_violet'],
  ['Jana Novotna', 'W', 'nineties', 'grass', 'R', 'jump_smash', 'brooks', 'fair', '#B9985E', 'tuxedo_pearl'],
  ['Helena Sukova', 'W', 'nineties', 'grass', 'R', 'jump_smash', 'brooks', 'fair', '#7A5D3E', 'cobalt_flash'],
  ['Pam Shriver', 'W', 'golden', 'grass_classic', 'R', 'jump_smash', 'brooks', 'fair', '#6C5138', 'navy_lime'],
  ['Zina Garrison', 'W', 'nineties', 'grass', 'R', 'jump_smash', 'brooks', 'deep', '#181413', 'obsidian_gold'],
  ['Lori McNeil', 'W', 'nineties', 'grass', 'R', 'jump_smash', 'brooks', 'deep', '#1A1614', 'crimson_slate'],
  ['Mary Joe Fernandez', 'W', 'nineties', 'hard_teal', 'R', 'rising_return', 'sato', 'light', '#3A2A1E', 'royal_violet'],
  ['Manuela Maleeva', 'W', 'golden', 'clay_vintage', 'R', 'elastic_slide_bh', 'sato', 'light', '#4B3728', 'cobalt_flash'],
  ['Katerina Maleeva', 'W', 'nineties', 'clay', 'R', 'rising_return', 'sato', 'light', '#463426', 'crimson_slate'],
  ['Magdalena Maleeva', 'W', 'nineties', 'hard_teal', 'R', 'rising_return', 'sato', 'light', '#4E3929', 'emerald_mint'],
  ['Natasha Zvereva', 'W', 'nineties', 'grass', 'R', 'drop_shot_whip', 'sato', 'fair', '#8E6D45', 'aqua_volt'],
  ['Gigi Fernandez', 'W', 'nineties', 'grass', 'R', 'jump_smash', 'brooks', 'olive', '#2B211A', 'navy_lime'],
  ['Wendy Turnbull', 'W', 'golden', 'grass_classic', 'R', 'jump_smash', 'sato', 'fair', '#A6834D', 'heritage_ashwood'],
  ['Virginia Wade', 'W', 'golden', 'grass_classic', 'R', 'power_serve', 'brooks', 'fair', '#4A3626', 'classic_mahogany'],
  ['Sue Barker', 'W', 'golden', 'clay_vintage', 'R', 'lasso_forehand', 'vance', 'fair', '#B28F55', 'heritage_ashwood'],
  ['Ann Haydon-Jones', 'W', 'classic', 'grass_classic', 'L', 'drop_shot_whip', 'kovac', 'fair', '#58412F', 'classic_mahogany'],
  ['Angela Mortimer', 'W', 'classic', 'grass_classic', 'R', 'elastic_slide_bh', 'sato', 'fair', '#4C392A', 'heritage_ashwood'],
  ['Christine Truman', 'W', 'classic', 'clay_vintage', 'R', 'power_serve', 'vance', 'fair', '#684F37', 'classic_mahogany'],
  ['Shirley Fry', 'W', 'classic', 'grass_classic', 'R', 'elastic_slide_bh', 'sato', 'fair', '#5D4632', 'heritage_ashwood'],
  ['Doris Hart', 'W', 'classic', 'grass_classic', 'R', 'drop_shot_whip', 'sato', 'fair', '#846542', 'classic_mahogany'],
  ['Louise Brough', 'W', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'fair', '#7A5E3E', 'heritage_ashwood'],
  ['Margaret Osborne duPont', 'W', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'fair', '#8A6B44', 'classic_mahogany'],
  ['Pauline Betz', 'W', 'classic', 'grass_classic', 'R', 'rising_return', 'vance', 'fair', '#9C5E35', 'heritage_ashwood'],
  ['Alice Marble', 'W', 'classic', 'grass_classic', 'R', 'jump_smash', 'brooks', 'fair', '#C4A15D', 'classic_mahogany'],
  ['Helen Jacobs', 'W', 'classic', 'grass_classic', 'R', 'drop_shot_whip', 'sato', 'fair', '#4E3B2B', 'heritage_ashwood'],
  ['Hilde Krahwinkel Sperling', 'W', 'classic', 'clay_vintage', 'R', 'elastic_slide_bh', 'sato', 'fair', '#8F7148', 'classic_mahogany'],
  ['Simone Mathieu', 'W', 'classic', 'clay_vintage', 'R', 'elastic_slide_bh', 'sato', 'light', '#3A2B20', 'heritage_ashwood'],
  ['Molla Mallory', 'W', 'classic', 'grass_classic', 'R', 'rising_return', 'vance', 'fair', '#56402D', 'classic_mahogany'],
];

function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function buildGearItems(
  name: string,
  gender: GenderCode,
  era: EraCode,
  surface: ChampionSurface
): TableGearItem[] {
  if (name === 'Rafael Nadal') return ['twin_bottles', 'tied_bandana', 'clay_shoes', 'wristbands'];
  if (name === 'Roger Federer') return ['white_cardigan', 'white_headband', 'gold_trim_shoes'];
  if (name === 'Novak Djokovic') return ['polo_fold', 'arm_sleeve', 'slide_shoes', 'wristbands'];
  if (name === 'Andre Agassi') return ['denim_shorts_fold', 'neon_bandana', 'neon_hightops'];
  if (name === 'Bjorn Borg') return ['striped_headband', 'vintage_canvas_shoes', 'wristbands'];
  if (name === 'Serena Williams' || name === 'Venus Williams') {
    return ['pleated_dress_fold', 'beaded_band', 'gold_shoes', 'wristbands'];
  }
  if (name === 'Pete Sampras') return ['polo_fold', 'leather_grip_roll', 'classic_white_shoes'];

  if (era === 'classic') {
    return gender === 'W'
      ? ['pleated_dress_fold', 'white_headband', 'vintage_canvas_shoes']
      : ['white_cardigan', 'leather_grip_roll', 'vintage_canvas_shoes'];
  }
  if (era === 'golden') {
    return gender === 'W'
      ? ['pleated_dress_fold', 'striped_headband', 'classic_white_shoes', 'wristbands']
      : ['polo_fold', 'striped_headband', 'vintage_canvas_shoes', 'wristbands'];
  }
  if (surface === 'clay' || surface === 'clay_sunlit' || surface === 'clay_vintage') {
    return gender === 'W'
      ? ['pleated_dress_fold', 'clay_shoes', 'wristbands']
      : ['sleeveless_fold', 'tied_bandana', 'clay_shoes', 'wristbands'];
  }
  if (surface === 'grass' || surface === 'grass_classic') {
    return gender === 'W'
      ? ['pleated_dress_fold', 'white_headband', 'gold_trim_shoes']
      : ['polo_fold', 'white_headband', 'classic_white_shoes', 'wristbands'];
  }
  return gender === 'W'
    ? ['pleated_dress_fold', 'vibrant_shoes', 'wristbands']
    : ['polo_fold', 'arm_sleeve', 'slide_shoes', 'wristbands'];
}

function buildKit(seed: ChampionSeed, idx: number): ChampionKitStyle {
  const [name, gender, era, surface, , , , skinKey, hair] = seed;
  const tone = SKIN_TONES[skinKey];

  // Bespoke iconic kits for marquee legends
  if (name === 'Roger Federer') {
    return {
      skin: tone.skin,
      skinShadow: tone.shadow,
      hair,
      jersey: '#F6F7F4',
      jerseyShadow: '#D7DDD8',
      jerseyTrim: '#BFA054',
      shorts: '#F4F5F2',
      shortsShadow: '#D5DBD6',
      shoe: '#F6F7F5',
      shoeAccent: '#C8A962',
      headband: '#F6F7F4',
      wristbandColor: '#F6F7F4',
    };
  }
  if (name === 'Rafael Nadal') {
    return {
      skin: tone.skin,
      skinShadow: tone.shadow,
      hair,
      jersey: '#E86122',
      jerseyShadow: '#B54210',
      jerseyTrim: '#1A1C1D',
      shorts: '#191C1F',
      shortsShadow: '#0E1113',
      shoe: '#F2EFEA',
      shoeAccent: '#E86122',
      headband: '#E86122',
      bandanaTails: true,
      sleeveless: true,
      capriShorts: true,
      wristbandColor: '#191C1F',
    };
  }
  if (name === 'Novak Djokovic') {
    return {
      skin: tone.skin,
      skinShadow: tone.shadow,
      hair,
      jersey: '#1C5392',
      jerseyShadow: '#123966',
      jerseyTrim: '#F2F6FA',
      shorts: '#132238',
      shortsShadow: '#0B1524',
      shoe: '#EEF3F8',
      shoeAccent: '#2563EB',
      headband: null,
      wristbandColor: '#F2F6FA',
    };
  }
  if (name === 'Bjorn Borg') {
    return {
      skin: tone.skin,
      skinShadow: tone.shadow,
      hair,
      jersey: '#F4F1E8',
      jerseyShadow: '#D7D1C2',
      jerseyTrim: '#1D3252',
      shorts: '#1D3252',
      shortsShadow: '#122038',
      shoe: '#F5F2EA',
      shoeAccent: '#822433',
      headband: '#1D3252',
      longHair: true,
      pinstripes: true,
      wristbandColor: '#F4F1E8',
    };
  }
  if (name === 'Andre Agassi') {
    return {
      skin: tone.skin,
      skinShadow: tone.shadow,
      hair,
      jersey: '#17191C',
      jerseyShadow: '#0C0E10',
      jerseyTrim: '#EC3B83',
      shorts: '#28456A',
      shortsShadow: '#1A304C',
      shoe: '#F3F4F6',
      shoeAccent: '#EC3B83',
      headband: '#EC3B83',
      bandanaTails: true,
      sleeveless: true,
      wristbandColor: '#DCF218',
    };
  }
  if (name === 'Serena Williams' || name === 'Venus Williams') {
    return {
      skin: tone.skin,
      skinShadow: tone.shadow,
      hair,
      jersey: '#1A1822',
      jerseyShadow: '#0F0E15',
      jerseyTrim: '#E2BE68',
      shorts: '#1A1822',
      shortsShadow: '#0F0E15',
      shoe: '#1D1B24',
      shoeAccent: '#E2BE68',
      headband: '#E2BE68',
      isDress: true,
      hairBraids: true,
      wristbandColor: '#E2BE68',
    };
  }

  const isClassicWhite = era === 'classic' || surface === 'grass_classic';
  const palette = isClassicWhite
    ? KIT_PALETTES[0]
    : KIT_PALETTES[(idx * 5 + 1) % KIT_PALETTES.length];

  return {
    skin: tone.skin,
    skinShadow: tone.shadow,
    hair,
    jersey: palette.jersey,
    jerseyShadow: palette.shadow,
    jerseyTrim: palette.trim,
    shorts: palette.shorts,
    shortsShadow: palette.shortsShadow,
    shoe: palette.shoe,
    shoeAccent: palette.shoeAccent,
    headband:
      era === 'golden' || name === 'John McEnroe' || name === 'Guillermo Vilas' || name === 'Suzanne Lenglen'
        ? palette.trim
        : idx % 5 === 0
          ? palette.jersey
          : null,
    bandanaTails: name === 'Guillermo Vilas' || name === 'Gustavo Kuerten' || name === 'Vitas Gerulaitis',
    sleeveless:
      gender === 'W'
        ? era !== 'classic'
        : name === 'Carlos Alcaraz' || name === 'Carlos Moya' || name === 'Patrick Rafter',
    isDress: gender === 'W',
    longHair:
      gender === 'W' ||
      name === 'Vitas Gerulaitis' ||
      name === 'Guillermo Vilas' ||
      name === 'Stefanos Tsitsipas' ||
      name === 'Gustavo Kuerten' ||
      name === 'Ilie Nastase',
    hairBraids: name === 'Coco Gauff' || name === 'Yannick Noah',
    pinstripes: era === 'golden' && idx % 2 === 0,
    wristbandColor: palette.jersey === '#F6F7F4' ? '#F6F7F4' : palette.trim,
  };
}

/**
 * Interleave men and women champions evenly so viewers walking the Hall of Champions
 * experience both men's and women's legends side by side from the very start.
 */
const MEN_CHAMPION_SEEDS = CHAMPION_SEEDS.filter((seed) => seed[1] === 'M');
const WOMEN_CHAMPION_SEEDS = CHAMPION_SEEDS.filter((seed) => seed[1] === 'W');
const INTERLEAVED_CHAMPION_SEEDS: ChampionSeed[] = [];
const maxSeedCount = Math.max(MEN_CHAMPION_SEEDS.length, WOMEN_CHAMPION_SEEDS.length);
for (let i = 0; i < maxSeedCount; i += 1) {
  if (i < MEN_CHAMPION_SEEDS.length) INTERLEAVED_CHAMPION_SEEDS.push(MEN_CHAMPION_SEEDS[i]);
  if (i < WOMEN_CHAMPION_SEEDS.length) INTERLEAVED_CHAMPION_SEEDS.push(WOMEN_CHAMPION_SEEDS[i]);
}

/**
 * Full 200-legend Hallway of Champions roster with historically grounded surfaces,
 * handedness, animated signature motions, logo-free iconic gear, and signature color racquets.
 */
export const HALLWAY_CHAMPIONS: HallwayChampion[] = INTERLEAVED_CHAMPION_SEEDS.map((seed, index) => {
  const [name, gender, era, surface, hand, move, opponentId, , , racketTheme] = seed;
  return {
    id: slugifyName(name),
    index,
    name,
    bio:
      CHAMPION_BIOS[name] ??
      'Celebrated tennis champion honored across the major tours. Known for memorable match play and signature court style.',
    surface,
    handedness: hand === 'L' ? 'Left-handed' : 'Right-handed',
    signatureMove: move,
    matchedOpponentId: opponentId,
    portraitPalette: SURFACE_PORTRAIT_PALETTES[surface],
    kit: buildKit(seed, index),
    racket: RACKET_THEMES[racketTheme] ?? RACKET_THEMES.tuxedo_pearl,
    gearItems: buildGearItems(name, gender, era, surface),
    ballTint: era === 'classic' ? '#F0F1EC' : '#DCF218',
    socials: CHAMPION_SOCIALS[name] ?? [],
  };
});
