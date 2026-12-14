import type { CourtSurfaceSettings, CourtSurfaceType } from '../types/tennis';

export interface SurfacePreset {
  id: CourtSurfaceType;
  label: string;
  subtitle: string;
  playTrait: string;
  courtColor: string;
  apronColor: string;
  accentDot: string;
}

export interface SurfaceGameplayProfile {
  /** Multiplier on post-bounce ball speed (<1 slows down on clay, >1 skids fast on grass) */
  postBounceSpeedMult: number;
  /** Multiplier on post-bounce vertical arc height (>1 kicks high on clay, <1 stays low on grass) */
  bounceHeightMult: number;
  /** Multiplier on pre-bounce trajectory clearance arc */
  arcHeightMult: number;
  /** Vertical contact-height shift in meters (+higher shoulder-level on clay, -lower knee-level on grass) */
  contactYOffset: number;
  /** Meters added to baseline standing distance (+further behind baseline on clay, -closer/inside on grass) */
  stanceDepthOffset: number;
  /** Multiplier on service ace probability for both user and opponent */
  aceChanceMult: number;
  /** Multiplier on Serve & Volley frequency */
  serveAndVolleyMult: number;
  /** Probability [0..1] that a short service-box ball triggers a net approach (low on clay -> groundstrokes) */
  netApproachChance: number;
  /** Multiplier on outright groundstroke winner probability (lower on clay -> longer rallies) */
  groundstrokeWinnerMult: number;
  /** Multiplier on groundstroke unforced error probability (lower on clay -> longer rallies) */
  groundstrokeErrorMult: number;
  /** Minimum rally shot count before AI can hit an unprompted long-rally winner */
  longRallyAIWinnerMinShots: number;
  /** Probability of AI long-rally winner once min shots reached */
  longRallyAIWinnerChance: number;
  /** Extra reach tolerance (meters) before a ball is ruled out-of-reach (+clay gives more time to reach) */
  outOfReachDistBonus: number;
  /** Probability of standing deep on 1st-serve return */
  deepReturnBias: number;
  /** Dust particle colors spawned on ball bounce and shoe slides */
  bounceDustColors: [string, string];
  slideDustColors: [string, string];
  /** Slide mark persistence in ms (longer on clay) */
  skidMarkMaxAgeMs: number;
}

export const SURFACE_GAMEPLAY_PROFILES: Record<CourtSurfaceType, SurfaceGameplayProfile> = {
  hard: {
    postBounceSpeedMult: 1.0,
    bounceHeightMult: 1.0,
    arcHeightMult: 1.0,
    contactYOffset: 0,
    stanceDepthOffset: 0,
    aceChanceMult: 1.0,
    serveAndVolleyMult: 1.0,
    netApproachChance: 0.78,
    groundstrokeWinnerMult: 1.0,
    groundstrokeErrorMult: 1.0,
    longRallyAIWinnerMinShots: 5,
    longRallyAIWinnerChance: 0.24,
    outOfReachDistBonus: 0,
    deepReturnBias: 0.45,
    bounceDustColors: ['rgba(232,240,235,0.92)', 'rgba(220,242,24,0.85)'],
    slideDustColors: ['rgba(228,242,236,0.78)', 'rgba(196,218,210,0.62)'],
    skidMarkMaxAgeMs: 900,
  },
  clay: {
    postBounceSpeedMult: 0.82,
    bounceHeightMult: 1.42,
    arcHeightMult: 1.12,
    contactYOffset: 0.26,
    stanceDepthOffset: 1.65,
    aceChanceMult: 0.32,
    serveAndVolleyMult: 0.22,
    netApproachChance: 0.28,
    groundstrokeWinnerMult: 0.5,
    groundstrokeErrorMult: 0.66,
    longRallyAIWinnerMinShots: 9,
    longRallyAIWinnerChance: 0.14,
    outOfReachDistBonus: 1.15,
    deepReturnBias: 0.82,
    bounceDustColors: ['rgba(222,118,74,0.94)', 'rgba(244,174,132,0.88)'],
    slideDustColors: ['rgba(216,108,64,0.86)', 'rgba(238,158,116,0.74)'],
    skidMarkMaxAgeMs: 1650,
  },
  grass: {
    postBounceSpeedMult: 1.18,
    bounceHeightMult: 0.68,
    arcHeightMult: 0.89,
    contactYOffset: -0.22,
    stanceDepthOffset: -0.9,
    aceChanceMult: 1.58,
    serveAndVolleyMult: 2.15,
    netApproachChance: 1.0,
    groundstrokeWinnerMult: 1.4,
    groundstrokeErrorMult: 1.16,
    longRallyAIWinnerMinShots: 3,
    longRallyAIWinnerChance: 0.36,
    outOfReachDistBonus: -0.45,
    deepReturnBias: 0.14,
    bounceDustColors: ['rgba(224,242,222,0.88)', 'rgba(164,208,156,0.8)'],
    slideDustColors: ['rgba(208,232,204,0.72)', 'rgba(154,196,146,0.58)'],
    skidMarkMaxAgeMs: 650,
  },
};

export function getSurfaceGameplayProfile(surface: CourtSurfaceType = 'hard'): SurfaceGameplayProfile {
  return SURFACE_GAMEPLAY_PROFILES[surface] ?? SURFACE_GAMEPLAY_PROFILES.hard;
}

export const COURT_SURFACE_PRESETS: Record<CourtSurfaceType, SurfacePreset> = {
  hard: {
    id: 'hard',
    label: 'Hard',
    subtitle: 'Acrylic Stadium Court',
    playTrait: 'Medium bounce · Balanced rallies',
    courtColor: '#23614B',
    apronColor: '#162B25',
    accentDot: '#286C53',
  },
  clay: {
    id: 'clay',
    label: 'Clay',
    subtitle: 'Crushed Red Terracotta',
    playTrait: 'High bounce · Deep stance · Long rallies',
    courtColor: '#B54E2A',
    apronColor: '#7A321A',
    accentDot: '#C95A33',
  },
  grass: {
    id: 'grass',
    label: 'Grass',
    subtitle: 'Championship Mowed Turf',
    playTrait: 'Low skid · Close stance · Fast points',
    courtColor: '#246B33',
    apronColor: '#174421',
    accentDot: '#2F8540',
  },
};

export interface ColorSwatch {
  id: string;
  label: string;
  hex: string;
}

export const COURT_COLOR_SWATCHES: readonly ColorSwatch[] = [
  { id: 'emerald', label: 'Club Emerald', hex: '#23614B' },
  { id: 'us_blue', label: 'Championship Blue', hex: '#255894' },
  { id: 'melbourne_blue', label: 'Pacific Blue', hex: '#2272A8' },
  { id: 'terracotta', label: 'Red Clay', hex: '#B54E2A' },
  { id: 'wimbledon', label: 'Turf Green', hex: '#246B33' },
  { id: 'midnight', label: 'Midnight Slate', hex: '#2E3D52' },
  { id: 'violet', label: 'Royal Violet', hex: '#523A7D' },
  { id: 'rose_clay', label: 'Desert Coral', hex: '#B4564E' },
];

export const APRON_COLOR_SWATCHES: readonly ColorSwatch[] = [
  { id: 'forest', label: 'Deep Forest', hex: '#162B25' },
  { id: 'navy', label: 'Stadium Navy', hex: '#16263C' },
  { id: 'clay_umber', label: 'Clay Umber', hex: '#7A321A' },
  { id: 'turf_dark', label: 'Deep Turf', hex: '#174421' },
  { id: 'charcoal', label: 'Graphite', hex: '#1D2226' },
  { id: 'teal', label: 'Deep Teal', hex: '#143C3F' },
];

export const DEFAULT_COURT_SURFACE_SETTINGS: CourtSurfaceSettings = {
  surface: 'hard',
  customCourtColor: null,
  customApronColor: null,
};

const COURT_SURFACE_STORAGE_KEY = 'vtennis_court_surface_v1';

function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function loadCourtSurfaceSettings(): CourtSurfaceSettings {
  try {
    const raw = window.localStorage.getItem(COURT_SURFACE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_COURT_SURFACE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<CourtSurfaceSettings>;
    const surface: CourtSurfaceType =
      parsed.surface === 'clay' || parsed.surface === 'grass' || parsed.surface === 'hard'
        ? parsed.surface
        : 'hard';
    return {
      surface,
      customCourtColor: isValidHexColor(parsed.customCourtColor) ? parsed.customCourtColor : null,
      customApronColor: isValidHexColor(parsed.customApronColor) ? parsed.customApronColor : null,
    };
  } catch {
    return { ...DEFAULT_COURT_SURFACE_SETTINGS };
  }
}

export function saveCourtSurfaceSettings(settings: CourtSurfaceSettings): void {
  try {
    window.localStorage.setItem(COURT_SURFACE_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage write failures
  }
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Lightens (amount > 0) or darkens (amount < 0) a #RRGGBB hex color cleanly.
 * amount is in [-1, 1], e.g. 0.15 lightens by 15%, -0.20 darkens by 20%.
 */
export function shadeHexColor(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = Number.parseInt(clean, 16);
  if (Number.isNaN(num)) return hex;
  const r = (num >> 16) & 0xff;
  const g = (num >> 8) & 0xff;
  const b = num & 0xff;

  const adjust = (c: number) =>
    amount >= 0 ? clampByte(c + (255 - c) * amount) : clampByte(c * (1 + amount));

  const nr = adjust(r).toString(16).padStart(2, '0');
  const ng = adjust(g).toString(16).padStart(2, '0');
  const nb = adjust(b).toString(16).padStart(2, '0');
  return `#${nr}${ng}${nb}`;
}

export function resolveCourtPalette(settings?: CourtSurfaceSettings): {
  surface: CourtSurfaceType;
  apronTop: string;
  apronBot: string;
  doublesFar: string;
  doublesNear: string;
  singlesFar: string;
  singlesMid: string;
  singlesNear: string;
  stripeDark: string;
  stripeLight: string;
  lineColor: string;
} {
  const active = settings ?? DEFAULT_COURT_SURFACE_SETTINGS;
  const preset = COURT_SURFACE_PRESETS[active.surface] ?? COURT_SURFACE_PRESETS.hard;
  const baseCourt = isValidHexColor(active.customCourtColor)
    ? active.customCourtColor
    : preset.courtColor;
  const baseApron = isValidHexColor(active.customApronColor)
    ? active.customApronColor
    : preset.apronColor;

  return {
    surface: active.surface,
    apronTop: shadeHexColor(baseApron, -0.18),
    apronBot: shadeHexColor(baseApron, 0.06),
    doublesFar: shadeHexColor(baseCourt, -0.2),
    doublesNear: shadeHexColor(baseCourt, -0.08),
    singlesFar: shadeHexColor(baseCourt, -0.11),
    singlesMid: baseCourt,
    singlesNear: shadeHexColor(baseCourt, 0.1),
    stripeDark: shadeHexColor(baseCourt, -0.07),
    stripeLight: shadeHexColor(baseCourt, 0.08),
    lineColor:
      active.surface === 'grass'
        ? 'rgba(252, 255, 252, 0.96)'
        : active.surface === 'clay'
          ? 'rgba(255, 252, 248, 0.94)'
          : 'rgba(244, 248, 245, 0.94)',
  };
}
