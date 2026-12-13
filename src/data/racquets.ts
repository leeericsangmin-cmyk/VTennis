import type { ChampionSurface, CreativeRacketSpec } from './champions';

export interface HallRacquet {
  id: string;
  index: number;
  name: string;
  era: string;
  surface: ChampionSurface;
  description: string; // Concise 2-sentence highlight of what this iconic racquet was known for
  spec: CreativeRacketSpec;
  spotlightTint: string;
}

export const SELECTED_RACKET_STORAGE_KEY = 'vtennis_selected_racket_v1';

/**
 * Hall of Racquets — 20 iconic tennis racquets displayed by their real names,
 * rendered with creative, logo-free original frame geometries inspired by each frame's colors.
 */
export const HALL_RACQUETS: readonly HallRacquet[] = [
  {
    id: 'donnay-borg-pro',
    index: 0,
    name: 'Donnay Borg Pro',
    era: '1970s Wood Classic',
    surface: 'clay_vintage',
    description:
      'Laminated ashwood legend prized for pure ball feel and heavy baseline topspin. Known for powering back-to-back Paris and Wimbledon triumphs.',
    spec: {
      geometry: 'open_arch_wood',
      framePrimary: '#B88148',
      frameSecondary: '#7B1E2E',
      accent: '#F3E7CE',
      gripColor: '#8B542E',
      stringTint: 'rgba(236, 224, 194, 0.62)',
    },
    spotlightTint: '#E9D69B',
  },
  {
    id: 'wilson-t2000',
    index: 1,
    name: 'Wilson T2000',
    era: '1970s Metal Revolution',
    surface: 'hard_teal',
    description:
      'Tubular steel breakthrough that replaced wood with crisp rebound pop. Known for lightning-flat returns and fearless baseline pressure.',
    spec: {
      geometry: 'hex_twin_spar',
      framePrimary: '#C9D2DA',
      frameSecondary: '#1B2531',
      accent: '#D1343D',
      gripColor: '#8A5632',
      stringTint: 'rgba(236, 242, 248, 0.6)',
    },
    spotlightTint: '#CBD5E1',
  },
  {
    id: 'wilson-pro-staff-85',
    index: 2,
    name: 'Wilson Pro Staff 6.0 85',
    era: '1980s Tour Graphite',
    surface: 'grass',
    description:
      'Braided graphite tour frame revered for surgical pinpoint precision. Known for razor-clean volleys, heavy serves, and total directional control.',
    spec: {
      geometry: 'chamfer_box',
      framePrimary: '#16191D',
      frameSecondary: '#C42834',
      accent: '#DFB858',
      gripColor: '#965B32',
      stringTint: 'rgba(244, 236, 210, 0.58)',
    },
    spotlightTint: '#E8C56E',
  },
  {
    id: 'prince-original-graphite',
    index: 3,
    name: 'Prince Original Graphite',
    era: '1980s Oversize Era',
    surface: 'clay_vintage',
    description:
      'Iconic green-trimmed crossbar pioneer that brought oversized forgiveness to tour play. Known for massive spin stability and rock-solid baseline depth.',
    spec: {
      geometry: 'diamond_bridge',
      framePrimary: '#145C44',
      frameSecondary: '#161B19',
      accent: '#A4F04A',
      gripColor: '#1E2422',
      stringTint: 'rgba(228, 248, 234, 0.56)',
    },
    spotlightTint: '#8CE884',
  },
  {
    id: 'head-prestige-classic-600',
    index: 4,
    name: 'Head Prestige Classic 600',
    era: '1990s Precision Classic',
    surface: 'hard_blue',
    description:
      'Plush burgundy player\'s frame beloved by smooth all-court shotmakers. Known for buttery flex, dense string control, and effortless flat drives.',
    spec: {
      geometry: 'chamfer_box',
      framePrimary: '#8E1D2D',
      frameSecondary: '#1B2026',
      accent: '#E6E9ED',
      gripColor: '#F3F5F7',
      stringTint: 'rgba(244, 240, 236, 0.58)',
    },
    spotlightTint: '#F29A9A',
  },
  {
    id: 'head-radical-tour',
    index: 5,
    name: 'Head Radical Tour',
    era: '1990s Baseline Fire',
    surface: 'hard_teal',
    description:
      'Bold orange-and-charcoal frame built for aggressive early-ball strikers. Known for crisp return punch, quick handling, and electric court energy.',
    spec: {
      geometry: 'tri_spoke',
      framePrimary: '#EC741A',
      frameSecondary: '#171A1E',
      accent: '#E2E8F0',
      gripColor: '#1B1E22',
      stringTint: 'rgba(244, 244, 240, 0.58)',
    },
    spotlightTint: '#F5B062',
  },
  {
    id: 'babolat-pure-drive',
    index: 6,
    name: 'Babolat Pure Drive',
    era: '2000s Modern Power',
    surface: 'hard_blue',
    description:
      'Crisp electric-blue power frame that sparked the modern baseline revolution. Known for explosive serve pace, generous sweet spot, and lively pop.',
    spec: {
      geometry: 'aero_facet',
      framePrimary: '#1D6FE0',
      frameSecondary: '#111824',
      accent: '#F1F6FC',
      gripColor: '#F4F7FA',
      stringTint: 'rgba(224, 240, 255, 0.6)',
    },
    spotlightTint: '#93C5FD',
  },
  {
    id: 'babolat-pure-aero',
    index: 7,
    name: 'Babolat Pure Aero',
    era: '2000s Spin Revolution',
    surface: 'clay',
    description:
      'Aerodynamic yellow-and-obsidian frame engineered to whip brutal topspin. Known for heavy clay-court kick and rapid racquet-head acceleration.',
    spec: {
      geometry: 'split_wing',
      framePrimary: '#E3EE1B',
      frameSecondary: '#14171A',
      accent: '#F56918',
      gripColor: '#F5F6F2',
      stringTint: 'rgba(24, 28, 30, 0.64)',
    },
    spotlightTint: '#ECF468',
  },
  {
    id: 'wilson-pro-staff-rf97',
    index: 8,
    name: 'Wilson Pro Staff RF97',
    era: 'Modern All-Court Icon',
    surface: 'grass',
    description:
      'Monochrome matte-black and pearl frame tuned for attacking artists. Known for effortless one-handed backhands, crisp slices, and net finesse.',
    spec: {
      geometry: 'diamond_bridge',
      framePrimary: '#13161A',
      frameSecondary: '#F3F5F2',
      accent: '#CC2D36',
      gripColor: '#F5F7F5',
      stringTint: 'rgba(246, 241, 224, 0.58)',
    },
    spotlightTint: '#E9DFC0',
  },
  {
    id: 'head-speed-pro',
    index: 9,
    name: 'Head Speed Pro',
    era: 'Modern Elastic Defense',
    surface: 'hard_blue',
    description:
      'Balanced pearl-white and jet-black tour frame built for all-surface mastery. Known for laser depth, return stability, and rock-solid defense.',
    spec: {
      geometry: 'hex_twin_spar',
      framePrimary: '#F1F5F8',
      frameSecondary: '#15191F',
      accent: '#8FA3B8',
      gripColor: '#F6F8FA',
      stringTint: 'rgba(232, 242, 250, 0.6)',
    },
    spotlightTint: '#B9D6F2',
  },
  {
    id: 'wilson-blade-sw104',
    index: 10,
    name: 'Wilson Blade SW104',
    era: 'Championship Power Icon',
    surface: 'hard_night',
    description:
      'Commanding black-and-gold extended frame built for overpowering play. Known for massive first serves and unstoppable baseline depth.',
    spec: {
      geometry: 'wave_throat',
      framePrimary: '#15161B',
      frameSecondary: '#DFB654',
      accent: '#F8F6EE',
      gripColor: '#191B20',
      stringTint: 'rgba(242, 224, 172, 0.58)',
    },
    spotlightTint: '#F2D27C',
  },
  {
    id: 'wilson-blade-98',
    index: 11,
    name: 'Wilson Blade 98',
    era: 'Modern Tour Control',
    surface: 'hard_teal',
    description:
      'Deep forest-emerald control frame favored by aggressive modern strikers. Known for connected ball pocketing, smooth flex, and clean angles.',
    spec: {
      geometry: 'chamfer_box',
      framePrimary: '#144D3E',
      frameSecondary: '#0E1514',
      accent: '#C4F030',
      gripColor: '#171C1A',
      stringTint: 'rgba(226, 244, 236, 0.58)',
    },
    spotlightTint: '#7CE0B6',
  },
  {
    id: 'yonex-vcore-98',
    index: 12,
    name: 'Yonex VCORE 98',
    era: 'Modern Aggressive Spin',
    surface: 'clay_sunlit',
    description:
      'Crisp scarlet-red and carbon frame tuned for fast, fearless ball striking. Known for sharp directional pop and lively topspin off both wings.',
    spec: {
      geometry: 'split_wing',
      framePrimary: '#E13932',
      frameSecondary: '#171A1F',
      accent: '#F7F8F7',
      gripColor: '#F5F7F5',
      stringTint: 'rgba(246, 238, 234, 0.58)',
    },
    spotlightTint: '#F8968E',
  },
  {
    id: 'yonex-ezone-98',
    index: 13,
    name: 'Yonex EZONE 98',
    era: 'Modern Easy Power',
    surface: 'hard_night',
    description:
      'Sleek sky-blue and volt frame engineered for rapid swing speed and comfort. Known for effortless power, crisp spin, and a forgiving sweet spot.',
    spec: {
      geometry: 'tri_spoke',
      framePrimary: '#12A8BE',
      frameSecondary: '#151B22',
      accent: '#E3F228',
      gripColor: '#F3F7F8',
      stringTint: 'rgba(224, 248, 252, 0.58)',
    },
    spotlightTint: '#6CE3F2',
  },
  {
    id: 'head-extreme-pro',
    index: 14,
    name: 'Head Extreme Pro',
    era: 'Next-Gen Spin Power',
    surface: 'clay_sunlit',
    description:
      'Vibrant sunlit-yellow and carbon frame designed for heavy topspin attackers. Known for explosive whip, towering bounce, and sharp court angles.',
    spec: {
      geometry: 'aero_facet',
      framePrimary: '#EBCC22',
      frameSecondary: '#16191D',
      accent: '#F6F8F6',
      gripColor: '#F4F6F4',
      stringTint: 'rgba(30, 34, 38, 0.6)',
    },
    spotlightTint: '#FDE068',
  },
  {
    id: 'yonex-percept-97',
    index: 15,
    name: 'Yonex Percept 97',
    era: 'Modern Tempo Control',
    surface: 'clay',
    description:
      'Refined deep-navy and electric-lime control frame built for crisp court feel. Known for pinpoint placement, clean feedback, and steady rallies.',
    spec: {
      geometry: 'hex_twin_spar',
      framePrimary: '#1A3462',
      frameSecondary: '#BBE92C',
      accent: '#F5F8FA',
      gripColor: '#F4F7F9',
      stringTint: 'rgba(232, 246, 238, 0.58)',
    },
    spotlightTint: '#B4EC7C',
  },
  {
    id: 'yonex-rq-180',
    index: 16,
    name: 'Yonex RQ-180',
    era: '1990s Widebody Power',
    surface: 'hard_night',
    description:
      'Sculpted violet-and-gold widebody icon that brought huge power to baseline play. Known for massive sweet-spot pop and thunderous two-handers.',
    spec: {
      geometry: 'wave_throat',
      framePrimary: '#5D35A8',
      frameSecondary: '#171922',
      accent: '#F3D274',
      gripColor: '#F6F4FA',
      stringTint: 'rgba(242, 234, 252, 0.58)',
    },
    spotlightTint: '#C4A8F8',
  },
  {
    id: 'babolat-pure-strike-98',
    index: 17,
    name: 'Babolat Pure Strike 98',
    era: 'Modern Fast Tempo',
    surface: 'clay_sunlit',
    description:
      'Crisp pearl-white and coral-crimson frame built for fearless early strikers. Known for sharp directional precision and blazing winners on the rise.',
    spec: {
      geometry: 'wave_throat',
      framePrimary: '#F3F5F7',
      frameSecondary: '#E03C4B',
      accent: '#1C222B',
      gripColor: '#F8F9FB',
      stringTint: 'rgba(248, 236, 238, 0.58)',
    },
    spotlightTint: '#F6A4AE',
  },
  {
    id: 'dunlop-maxply-fort',
    index: 18,
    name: 'Dunlop Maxply Fort',
    era: '1960s Grand Slam Wood',
    surface: 'grass_classic',
    description:
      'Rich mahogany-and-emerald wooden icon of tennis\'s golden championship era. Known for soft half-volley touch and timeless Wimbledon elegance.',
    spec: {
      geometry: 'open_arch_wood',
      framePrimary: '#9E6132',
      frameSecondary: '#1E4D3B',
      accent: '#F2E6CA',
      gripColor: '#7A4927',
      stringTint: 'rgba(238, 228, 200, 0.6)',
    },
    spotlightTint: '#DFC38D',
  },
  {
    id: 'tecnifibre-t-fight-305',
    index: 19,
    name: 'Tecnifibre T-Fight 305',
    era: 'Modern Precision Tour',
    surface: 'hard_blue',
    description:
      'Clean frost-white and graphite control frame tuned for fearless counterpunchers. Known for crisp feedback, rapid redirection, and calm control.',
    spec: {
      geometry: 'chamfer_box',
      framePrimary: '#E5ECF2',
      frameSecondary: '#1C2632',
      accent: '#27B89A',
      gripColor: '#19212A',
      stringTint: 'rgba(220, 242, 240, 0.58)',
    },
    spotlightTint: '#9AE6D8',
  },
];

export interface RacquetCustomization {
  framePrimary?: string;
  accent?: string;
  gripColor?: string;
  stringTint?: string;
}

export const RACQUET_CUSTOM_STORAGE_KEY = 'vtennis_racquet_custom_v1';

export interface ColorSwatchOption {
  label: string;
  value: string;
  preview: string;
}

export const RACQUET_FRAME_SWATCHES: readonly ColorSwatchOption[] = [
  { label: 'Obsidian', value: '#171C20', preview: '#171C20' },
  { label: 'Emerald', value: '#1E5B45', preview: '#1E5B45' },
  { label: 'Cobalt', value: '#1D5AC4', preview: '#1D5AC4' },
  { label: 'Crimson', value: '#B5222E', preview: '#B5222E' },
  { label: 'Pearl', value: '#EAEFF2', preview: '#EAEFF2' },
  { label: 'Solar Gold', value: '#E4BA1E', preview: '#E4BA1E' },
];

export const RACQUET_ACCENT_SWATCHES: readonly ColorSwatchOption[] = [
  { label: 'Volt Lime', value: '#DCF218', preview: '#DCF218' },
  { label: 'Pure White', value: '#F5F7F5', preview: '#F5F7F5' },
  { label: 'Flame', value: '#F05336', preview: '#F05336' },
  { label: 'Cyan', value: '#38D6F0', preview: '#38D6F0' },
  { label: 'Champagne', value: '#E4C16B', preview: '#E4C16B' },
  { label: 'Violet', value: '#A86BFF', preview: '#A86BFF' },
];

export const RACQUET_GRIP_SWATCHES: readonly ColorSwatchOption[] = [
  { label: 'Tour White', value: '#F4F6F4', preview: '#F4F6F4' },
  { label: 'Carbon Black', value: '#161B19', preview: '#161B19' },
  { label: 'Tan Leather', value: '#8E5830', preview: '#8E5830' },
  { label: 'Volt Grip', value: '#D8EC22', preview: '#D8EC22' },
  { label: 'Navy', value: '#1C365E', preview: '#1C365E' },
  { label: 'Coral', value: '#E05A47', preview: '#E05A47' },
];

export const RACQUET_STRING_SWATCHES: readonly ColorSwatchOption[] = [
  { label: 'Natural', value: 'rgba(236, 224, 194, 0.65)', preview: '#ECE0C2' },
  { label: 'Carbon', value: 'rgba(28, 32, 36, 0.68)', preview: '#282E34' },
  { label: 'Volt Poly', value: 'rgba(220, 242, 24, 0.65)', preview: '#DCF218' },
  { label: 'Sky Poly', value: 'rgba(98, 210, 245, 0.64)', preview: '#62D2F5' },
  { label: 'Crimson', value: 'rgba(232, 72, 82, 0.62)', preview: '#E84852' },
];

export function readSavedRacquetId(): string | null {
  try {
    const raw = window.localStorage.getItem(SELECTED_RACKET_STORAGE_KEY);
    if (raw && HALL_RACQUETS.some((r) => r.id === raw)) {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function saveSelectedRacquetId(id: string | null): void {
  try {
    if (id) {
      window.localStorage.setItem(SELECTED_RACKET_STORAGE_KEY, id);
    } else {
      window.localStorage.removeItem(SELECTED_RACKET_STORAGE_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
}

export function readRacquetCustomizations(): Record<string, RacquetCustomization> {
  try {
    const raw = window.localStorage.getItem(RACQUET_CUSTOM_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, RacquetCustomization> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!HALL_RACQUETS.some((r) => r.id === id)) continue;
      if (!value || typeof value !== 'object') continue;
      const v = value as Record<string, unknown>;
      const cleaned: RacquetCustomization = {};
      if (typeof v.framePrimary === 'string') cleaned.framePrimary = v.framePrimary;
      if (typeof v.accent === 'string') cleaned.accent = v.accent;
      if (typeof v.gripColor === 'string') cleaned.gripColor = v.gripColor;
      if (typeof v.stringTint === 'string') cleaned.stringTint = v.stringTint;
      if (Object.keys(cleaned).length > 0) {
        result[id] = cleaned;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveRacquetCustomizations(
  customizations: Record<string, RacquetCustomization>
): void {
  try {
    window.localStorage.setItem(RACQUET_CUSTOM_STORAGE_KEY, JSON.stringify(customizations));
  } catch {
    // Ignore storage write errors
  }
}

export function applyRacquetCustomization(
  racquet: HallRacquet,
  customization?: RacquetCustomization | null
): HallRacquet {
  if (!customization) return racquet;
  const hasAny =
    customization.framePrimary ||
    customization.accent ||
    customization.gripColor ||
    customization.stringTint;
  if (!hasAny) return racquet;
  return {
    ...racquet,
    spec: {
      ...racquet.spec,
      framePrimary: customization.framePrimary ?? racquet.spec.framePrimary,
      accent: customization.accent ?? racquet.spec.accent,
      gripColor: customization.gripColor ?? racquet.spec.gripColor,
      stringTint: customization.stringTint ?? racquet.spec.stringTint,
    },
  };
}

export function getHallRacquetById(
  id: string | null | undefined,
  customizations?: Record<string, RacquetCustomization>
): HallRacquet | null {
  if (!id) return null;
  const found = HALL_RACQUETS.find((r) => r.id === id) ?? null;
  if (!found) return null;
  return applyRacquetCustomization(found, customizations?.[found.id]);
}
