import type {
  AIOpponentProfile,
  GroundstrokeType,
  PlayExecutionType,
  ReturnPosition,
  ServeZone,
  ShotDepth,
  ShotDirection,
  ShotSpeedBucket,
  TacticStyle,
} from '../types/tennis';

/**
 * Fully deterministic, zero-AI pre-set move library for opponents and the user's character.
 * No external API or AI model is ever invoked during gameplay; every automated serve,
 * return, and groundstroke is drawn from these pre-authored move tables and rally playbooks.
 */

export interface PresetServeMove {
  id: string;
  name: string;
  zone: ServeZone;
  serveAttempt: 1 | 2;
  depth: ShotDepth;
  speedBucket: ShotSpeedBucket;
  speedOffsetMph: number;
  bounceXNorm: number; // 0..1 within zone
  bounceZOffset: number; // relative offset within service box
  playType: PlayExecutionType;
  faultRate: number;
  tactic: TacticStyle;
}

export interface PresetRallyMove {
  id: string;
  name: string;
  direction: ShotDirection;
  groundstroke: GroundstrokeType;
  depth: ShotDepth;
  speedBucket: ShotSpeedBucket;
  speedMph: number;
  laneOffset: number; // -0.45..+0.45 relative lane offset
  bounceZAdjust: number; // fine depth offset in meters
  playType: PlayExecutionType;
  tactic: TacticStyle;
  errorRate: number;
  winnerBonus: number;
  tags: readonly ('aggressive' | 'neutral' | 'defensive' | 'short_ball' | 'return' | 'finisher')[];
}

export interface PresetSequenceStep {
  actor: 'opponent' | 'player';
  moveId: string;
}

export interface PresetRallySequence {
  id: string;
  name: string;
  archetypeMatch: readonly string[]; // opponent ids or 'all'
  openingServeId: string;
  steps: readonly PresetSequenceStep[];
}

// ============================================================================
// 1. PRE-SET OPPONENT SERVE MOVES (36 pre-set serves across 1st & 2nd serve)
// ============================================================================
export const PRESET_OPPONENT_SERVES: readonly PresetServeMove[] = [
  // 1st Serves — Down the T (Center Line)
  { id: 'srv-t-flat-cannon', name: 'Flat Center Cannon', zone: 'down_the_t', serveAttempt: 1, depth: 'long', speedBucket: 'fast', speedOffsetMph: 14, bounceXNorm: 0.18, bounceZOffset: -0.35, playType: 'Flat Drive', faultRate: 0.16, tactic: 'fast' },
  { id: 'srv-t-flat-skid', name: 'Skidding T Drive', zone: 'down_the_t', serveAttempt: 1, depth: 'mid', speedBucket: 'fast', speedOffsetMph: 10, bounceXNorm: 0.35, bounceZOffset: 0.0, playType: 'Flat Drive', faultRate: 0.14, tactic: 'fast' },
  { id: 'srv-t-heavy-spin', name: 'Heavy Spin Down the T', zone: 'down_the_t', serveAttempt: 1, depth: 'long', speedBucket: 'medium', speedOffsetMph: -3, bounceXNorm: 0.45, bounceZOffset: -0.2, playType: 'Heavy Topspin', faultRate: 0.08, tactic: 'fast' },
  { id: 'srv-t-placed-mid', name: 'Placed Center Serve', zone: 'down_the_t', serveAttempt: 1, depth: 'mid', speedBucket: 'medium', speedOffsetMph: -6, bounceXNorm: 0.62, bounceZOffset: 0.15, playType: 'Heavy Topspin', faultRate: 0.07, tactic: 'slow' },
  { id: 'srv-t-slice-curl', name: 'Curving T Slice', zone: 'down_the_t', serveAttempt: 1, depth: 'short', speedBucket: 'slow', speedOffsetMph: -20, bounceXNorm: 0.55, bounceZOffset: 0.35, playType: 'Skidding Slice', faultRate: 0.04, tactic: 'slow' },
  { id: 'srv-t-kick-high', name: 'High-Bounce T Kick', zone: 'down_the_t', serveAttempt: 1, depth: 'long', speedBucket: 'slow', speedOffsetMph: -22, bounceXNorm: 0.42, bounceZOffset: -0.1, playType: 'Heavy Topspin', faultRate: 0.03, tactic: 'slow' },

  // 1st Serves — Middle (At Body)
  { id: 'srv-m-body-jam', name: 'Fast Body Jam', zone: 'middle', serveAttempt: 1, depth: 'long', speedBucket: 'fast', speedOffsetMph: 11, bounceXNorm: 0.5, bounceZOffset: -0.25, playType: 'Flat Drive', faultRate: 0.12, tactic: 'fast' },
  { id: 'srv-m-hip-drive', name: 'Driving Hip Serve', zone: 'middle', serveAttempt: 1, depth: 'mid', speedBucket: 'fast', speedOffsetMph: 8, bounceXNorm: 0.35, bounceZOffset: 0.05, playType: 'Flat Drive', faultRate: 0.11, tactic: 'fast' },
  { id: 'srv-m-kick-cramp', name: 'Cramping Body Kick', zone: 'middle', serveAttempt: 1, depth: 'long', speedBucket: 'medium', speedOffsetMph: -5, bounceXNorm: 0.52, bounceZOffset: -0.15, playType: 'Heavy Topspin', faultRate: 0.06, tactic: 'slow' },
  { id: 'srv-m-body-spin', name: 'Mid-Box Heavy Spin', zone: 'middle', serveAttempt: 1, depth: 'mid', speedBucket: 'medium', speedOffsetMph: -8, bounceXNorm: 0.68, bounceZOffset: 0.1, playType: 'Heavy Topspin', faultRate: 0.06, tactic: 'slow' },
  { id: 'srv-m-slice-jam', name: 'Skidding Body Slice', zone: 'middle', serveAttempt: 1, depth: 'short', speedBucket: 'slow', speedOffsetMph: -19, bounceXNorm: 0.48, bounceZOffset: 0.3, playType: 'Skidding Slice', faultRate: 0.03, tactic: 'slow' },
  { id: 'srv-m-safe-loop', name: 'Controlled Center Kick', zone: 'middle', serveAttempt: 1, depth: 'mid', speedBucket: 'slow', speedOffsetMph: -23, bounceXNorm: 0.4, bounceZOffset: 0.1, playType: 'Heavy Topspin', faultRate: 0.02, tactic: 'slow' },

  // 1st Serves — Out Wide (Outer Edge)
  { id: 'srv-w-flat-corner', name: 'Blistering Wide Corner', zone: 'out_wide', serveAttempt: 1, depth: 'mid', speedBucket: 'fast', speedOffsetMph: 13, bounceXNorm: 0.82, bounceZOffset: -0.15, playType: 'Flat Drive', faultRate: 0.16, tactic: 'fast' },
  { id: 'srv-w-sharp-slider', name: 'Sharp Wide Slider', zone: 'out_wide', serveAttempt: 1, depth: 'short', speedBucket: 'fast', speedOffsetMph: 9, bounceXNorm: 0.9, bounceZOffset: 0.35, playType: 'Skidding Slice', faultRate: 0.15, tactic: 'fast' },
  { id: 'srv-w-heavy-kick', name: 'High Wide Kicker', zone: 'out_wide', serveAttempt: 1, depth: 'short', speedBucket: 'medium', speedOffsetMph: -4, bounceXNorm: 0.78, bounceZOffset: 0.25, playType: 'Heavy Topspin', faultRate: 0.09, tactic: 'fast' },
  { id: 'srv-w-deep-angle', name: 'Deep Wide Angle', zone: 'out_wide', serveAttempt: 1, depth: 'long', speedBucket: 'medium', speedOffsetMph: -7, bounceXNorm: 0.66, bounceZOffset: -0.2, playType: 'Heavy Topspin', faultRate: 0.08, tactic: 'slow' },
  { id: 'srv-w-curving-slice', name: 'Curving Outer Slice', zone: 'out_wide', serveAttempt: 1, depth: 'short', speedBucket: 'slow', speedOffsetMph: -21, bounceXNorm: 0.74, bounceZOffset: 0.32, playType: 'Skidding Slice', faultRate: 0.04, tactic: 'slow' },
  { id: 'srv-w-safe-kick', name: 'High-Margin Wide Kick', zone: 'out_wide', serveAttempt: 1, depth: 'mid', speedBucket: 'slow', speedOffsetMph: -24, bounceXNorm: 0.62, bounceZOffset: 0.12, playType: 'Heavy Topspin', faultRate: 0.03, tactic: 'slow' },

  // 2nd Serves — Down the T
  { id: 'srv2-t-kick', name: '2nd Serve T Kick', zone: 'down_the_t', serveAttempt: 2, depth: 'long', speedBucket: 'slow', speedOffsetMph: -36, bounceXNorm: 0.45, bounceZOffset: -0.15, playType: 'Heavy Topspin', faultRate: 0.04, tactic: 'slow' },
  { id: 'srv2-t-spin-mid', name: '2nd Serve T Spin', zone: 'down_the_t', serveAttempt: 2, depth: 'mid', speedBucket: 'medium', speedOffsetMph: -25, bounceXNorm: 0.55, bounceZOffset: 0.05, playType: 'Heavy Topspin', faultRate: 0.05, tactic: 'slow' },
  { id: 'srv2-t-slice', name: '2nd Serve T Slice', zone: 'down_the_t', serveAttempt: 2, depth: 'mid', speedBucket: 'slow', speedOffsetMph: -38, bounceXNorm: 0.5, bounceZOffset: 0.18, playType: 'Skidding Slice', faultRate: 0.03, tactic: 'slow' },

  // 2nd Serves — Middle (Body)
  { id: 'srv2-m-body-kick', name: '2nd Serve Body Kick', zone: 'middle', serveAttempt: 2, depth: 'long', speedBucket: 'slow', speedOffsetMph: -37, bounceXNorm: 0.5, bounceZOffset: -0.1, playType: 'Heavy Topspin', faultRate: 0.03, tactic: 'slow' },
  { id: 'srv2-m-safe-spin', name: '2nd Serve Safe Body', zone: 'middle', serveAttempt: 2, depth: 'mid', speedBucket: 'slow', speedOffsetMph: -40, bounceXNorm: 0.48, bounceZOffset: 0.12, playType: 'Heavy Topspin', faultRate: 0.02, tactic: 'slow' },
  { id: 'srv2-m-heavy-jam', name: '2nd Serve Heavy Jam', zone: 'middle', serveAttempt: 2, depth: 'mid', speedBucket: 'medium', speedOffsetMph: -24, bounceXNorm: 0.56, bounceZOffset: 0.0, playType: 'Heavy Topspin', faultRate: 0.04, tactic: 'slow' },

  // 2nd Serves — Out Wide
  { id: 'srv2-w-kick-wide', name: '2nd Serve High Wide Kick', zone: 'out_wide', serveAttempt: 2, depth: 'short', speedBucket: 'slow', speedOffsetMph: -35, bounceXNorm: 0.72, bounceZOffset: 0.25, playType: 'Heavy Topspin', faultRate: 0.04, tactic: 'slow' },
  { id: 'srv2-w-slice-wide', name: '2nd Serve Wide Slice', zone: 'out_wide', serveAttempt: 2, depth: 'mid', speedBucket: 'medium', speedOffsetMph: -23, bounceXNorm: 0.7, bounceZOffset: 0.1, playType: 'Skidding Slice', faultRate: 0.05, tactic: 'slow' },
  { id: 'srv2-w-loop-wide', name: '2nd Serve Safe Wide Loop', zone: 'out_wide', serveAttempt: 2, depth: 'mid', speedBucket: 'slow', speedOffsetMph: -39, bounceXNorm: 0.6, bounceZOffset: 0.15, playType: 'Heavy Topspin', faultRate: 0.03, tactic: 'slow' },
];

// ============================================================================
// 2. PRE-SET OPPONENT RALLY MOVES (50 pre-set groundstrokes across all styles)
// ============================================================================
export const PRESET_OPPONENT_MOVES: readonly PresetRallyMove[] = [
  // Crosscourt (Diagonal Across) — 12 preset moves
  { id: 'opp-cc-fh-heavy-deep', name: 'Heavy Crosscourt Topspin', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'fast', speedMph: 98, laneOffset: 0.22, bounceZAdjust: -0.6, playType: 'Heavy Topspin', tactic: 'fast', errorRate: 0.08, winnerBonus: 0.12, tags: ['aggressive'] },
  { id: 'opp-cc-fh-angle-short', name: 'Short-Angle Topspin Dip', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'short', speedBucket: 'medium', speedMph: 81, laneOffset: 0.36, bounceZAdjust: 0.4, playType: 'Sharp Angle', tactic: 'fast', errorRate: 0.09, winnerBonus: 0.1, tags: ['aggressive', 'short_ball'] },
  { id: 'opp-cc-fh-loop-deep', name: 'High-Clearance Crosscourt Loop', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'slow', speedMph: 66, laneOffset: 0.08, bounceZAdjust: -0.5, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.0, tags: ['neutral', 'defensive'] },
  { id: 'opp-cc-fh-mid-rally', name: 'Solid Crosscourt Forehand', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'mid', speedBucket: 'medium', speedMph: 78, laneOffset: 0.12, bounceZAdjust: 0.0, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.06, winnerBonus: 0.02, tags: ['neutral'] },
  { id: 'opp-cc-fh-flat-rip', name: 'Flat Crosscourt Strike', direction: 'crosscourt', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 103, laneOffset: 0.26, bounceZAdjust: -0.45, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.11, winnerBonus: 0.16, tags: ['aggressive', 'finisher'] },
  { id: 'opp-cc-fh-flat-mid', name: 'Early Flat Crosscourt', direction: 'crosscourt', groundstroke: 'forehand_flat', depth: 'mid', speedBucket: 'medium', speedMph: 86, laneOffset: 0.18, bounceZAdjust: 0.1, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.08, winnerBonus: 0.06, tags: ['neutral', 'aggressive'] },
  { id: 'opp-cc-bh-drive-deep', name: 'Deep Crosscourt Backhand', direction: 'crosscourt', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'fast', speedMph: 94, laneOffset: 0.2, bounceZAdjust: -0.5, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.09, winnerBonus: 0.1, tags: ['aggressive'] },
  { id: 'opp-cc-bh-drive-mid', name: 'Steady Backhand Crosscourt', direction: 'crosscourt', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'medium', speedMph: 76, laneOffset: 0.1, bounceZAdjust: 0.05, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.06, winnerBonus: 0.02, tags: ['neutral'] },
  { id: 'opp-cc-bh-angle', name: 'Sharp Backhand Angle', direction: 'crosscourt', groundstroke: 'backhand_drive', depth: 'short', speedBucket: 'medium', speedMph: 79, laneOffset: 0.34, bounceZAdjust: 0.5, playType: 'Sharp Angle', tactic: 'fast', errorRate: 0.09, winnerBonus: 0.09, tags: ['aggressive', 'short_ball'] },
  { id: 'opp-cc-bh-slice-short', name: 'Skidding Short Slice', direction: 'crosscourt', groundstroke: 'backhand_slice', depth: 'short', speedBucket: 'slow', speedMph: 61, laneOffset: 0.24, bounceZAdjust: 0.65, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.02, tags: ['neutral', 'short_ball'] },
  { id: 'opp-cc-bh-slice-deep', name: 'Floating Deep Slice', direction: 'crosscourt', groundstroke: 'backhand_slice', depth: 'long', speedBucket: 'slow', speedMph: 58, laneOffset: 0.05, bounceZAdjust: -0.4, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['defensive', 'neutral'] },
  { id: 'opp-cc-fh-short-sit', name: 'Pushed Short Forehand', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'short', speedBucket: 'slow', speedMph: 60, laneOffset: 0.06, bounceZAdjust: 0.75, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.0, tags: ['defensive', 'short_ball'] },

  // Down the Middle — 10 preset moves
  { id: 'opp-mid-fh-heavy', name: 'Heavy Center Topspin', direction: 'middle', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'medium', speedMph: 84, laneOffset: 0.0, bounceZAdjust: -0.5, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.0, tags: ['neutral'] },
  { id: 'opp-mid-fh-loop', name: 'Deep Center Reset Loop', direction: 'middle', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'slow', speedMph: 64, laneOffset: -0.1, bounceZAdjust: -0.6, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['defensive', 'neutral'] },
  { id: 'opp-mid-fh-flat', name: 'Flat Body-Lane Drive', direction: 'middle', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 99, laneOffset: 0.08, bounceZAdjust: -0.4, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.08, winnerBonus: 0.04, tags: ['aggressive'] },
  { id: 'opp-mid-fh-short', name: 'Short Center Sit-Up', direction: 'middle', groundstroke: 'forehand_topspin', depth: 'short', speedBucket: 'slow', speedMph: 57, laneOffset: 0.04, bounceZAdjust: 0.85, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['defensive', 'short_ball'] },
  { id: 'opp-mid-bh-drive', name: 'Solid Center Backhand', direction: 'middle', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'medium', speedMph: 75, laneOffset: -0.06, bounceZAdjust: 0.0, playType: 'Flat Drive', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.0, tags: ['neutral'] },
  { id: 'opp-mid-bh-deep', name: 'Deep Center Backhand', direction: 'middle', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'medium', speedMph: 80, laneOffset: 0.05, bounceZAdjust: -0.45, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.0, tags: ['neutral', 'defensive'] },
  { id: 'opp-mid-bh-slice', name: 'Low Center Slice', direction: 'middle', groundstroke: 'backhand_slice', depth: 'mid', speedBucket: 'slow', speedMph: 61, laneOffset: 0.0, bounceZAdjust: 0.25, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['defensive', 'neutral'] },
  { id: 'opp-mid-bh-chip-short', name: 'Short Center Chip', direction: 'middle', groundstroke: 'backhand_slice', depth: 'short', speedBucket: 'slow', speedMph: 56, laneOffset: -0.05, bounceZAdjust: 0.75, playType: 'Low Chip', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['defensive', 'short_ball'] },
  { id: 'opp-mid-fh-jam', name: 'Fast Center Jam', direction: 'middle', groundstroke: 'forehand_flat', depth: 'mid', speedBucket: 'fast', speedMph: 95, laneOffset: -0.12, bounceZAdjust: 0.0, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.07, winnerBonus: 0.03, tags: ['aggressive'] },
  { id: 'opp-mid-bh-high', name: 'High Defensive Center Ball', direction: 'middle', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'slow', speedMph: 59, laneOffset: 0.08, bounceZAdjust: -0.35, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['defensive'] },

  // Down the Line (Straight Sideline) — 12 preset moves
  { id: 'opp-dtl-fh-laser', name: 'Flat Sideline Laser', direction: 'down_the_line', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 105, laneOffset: 0.25, bounceZAdjust: -0.65, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.12, winnerBonus: 0.2, tags: ['aggressive', 'finisher'] },
  { id: 'opp-dtl-fh-heavy', name: 'Heavy Topspin Down the Line', direction: 'down_the_line', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'fast', speedMph: 96, laneOffset: 0.18, bounceZAdjust: -0.5, playType: 'Heavy Topspin', tactic: 'fast', errorRate: 0.1, winnerBonus: 0.15, tags: ['aggressive', 'finisher'] },
  { id: 'opp-dtl-fh-mid', name: 'Controlled Sideline Forehand', direction: 'down_the_line', groundstroke: 'forehand_topspin', depth: 'mid', speedBucket: 'medium', speedMph: 82, laneOffset: 0.08, bounceZAdjust: 0.0, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.07, winnerBonus: 0.06, tags: ['neutral'] },
  { id: 'opp-dtl-fh-flat-rise', name: 'On-the-Rise Line Drive', direction: 'down_the_line', groundstroke: 'forehand_flat', depth: 'mid', speedBucket: 'fast', speedMph: 101, laneOffset: 0.2, bounceZAdjust: -0.25, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.11, winnerBonus: 0.16, tags: ['aggressive', 'finisher'] },
  { id: 'opp-dtl-bh-rip', name: 'Flat Backhand Down the Line', direction: 'down_the_line', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'fast', speedMph: 98, laneOffset: 0.22, bounceZAdjust: -0.55, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.11, winnerBonus: 0.18, tags: ['aggressive', 'finisher'] },
  { id: 'opp-dtl-bh-redirect', name: 'Clean Backhand Line Redirect', direction: 'down_the_line', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'medium', speedMph: 85, laneOffset: 0.12, bounceZAdjust: -0.35, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.08, winnerBonus: 0.1, tags: ['aggressive', 'neutral'] },
  { id: 'opp-dtl-bh-steady', name: 'Safe Sideline Backhand', direction: 'down_the_line', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'slow', speedMph: 68, laneOffset: 0.02, bounceZAdjust: 0.15, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.02, tags: ['neutral'] },
  { id: 'opp-dtl-bh-slice-skid', name: 'Knife Slice Down the Line', direction: 'down_the_line', groundstroke: 'backhand_slice', depth: 'long', speedBucket: 'slow', speedMph: 64, laneOffset: 0.15, bounceZAdjust: -0.3, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.04, tags: ['neutral'] },
  { id: 'opp-dtl-bh-slice-short', name: 'Short Sideline Slice', direction: 'down_the_line', groundstroke: 'backhand_slice', depth: 'short', speedBucket: 'slow', speedMph: 59, laneOffset: 0.1, bounceZAdjust: 0.65, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.02, tags: ['short_ball'] },
  { id: 'opp-dtl-fh-short', name: 'Short Line Reply', direction: 'down_the_line', groundstroke: 'forehand_flat', depth: 'short', speedBucket: 'slow', speedMph: 63, laneOffset: 0.0, bounceZAdjust: 0.6, playType: 'Low Chip', tactic: 'slow', errorRate: 0.06, winnerBonus: 0.0, tags: ['defensive', 'short_ball'] },
  { id: 'opp-dtl-fh-loop', name: 'Looped Sideline Recovery', direction: 'down_the_line', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'slow', speedMph: 67, laneOffset: -0.05, bounceZAdjust: -0.4, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.0, tags: ['defensive'] },
  { id: 'opp-dtl-bh-ambush', name: 'Early Backhand Ambush', direction: 'down_the_line', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'fast', speedMph: 96, laneOffset: 0.24, bounceZAdjust: -0.2, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.1, winnerBonus: 0.15, tags: ['aggressive', 'finisher'] },

  // Inside-Out (Sharp Wide Diagonal) — 8 preset moves
  { id: 'opp-io-fh-whip', name: 'Whipped Inside-Out Forehand', direction: 'inside_out', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'fast', speedMph: 97, laneOffset: 0.26, bounceZAdjust: -0.4, playType: 'Heavy Topspin', tactic: 'fast', errorRate: 0.1, winnerBonus: 0.17, tags: ['aggressive', 'finisher'] },
  { id: 'opp-io-fh-angle', name: 'Short Wide Inside-Out Angle', direction: 'inside_out', groundstroke: 'forehand_topspin', depth: 'short', speedBucket: 'medium', speedMph: 84, laneOffset: 0.34, bounceZAdjust: 0.45, playType: 'Sharp Angle', tactic: 'fast', errorRate: 0.09, winnerBonus: 0.14, tags: ['aggressive', 'short_ball'] },
  { id: 'opp-io-fh-flat', name: 'Flat Inside-Out Hammer', direction: 'inside_out', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 104, laneOffset: 0.2, bounceZAdjust: -0.5, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.12, winnerBonus: 0.2, tags: ['aggressive', 'finisher'] },
  { id: 'opp-io-fh-build', name: 'Heavy Inside-Out Builder', direction: 'inside_out', groundstroke: 'forehand_topspin', depth: 'mid', speedBucket: 'medium', speedMph: 82, laneOffset: 0.12, bounceZAdjust: 0.0, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.06, winnerBonus: 0.05, tags: ['neutral', 'aggressive'] },
  { id: 'opp-io-fh-loop', name: 'High Inside-Out Topspin', direction: 'inside_out', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'slow', speedMph: 70, laneOffset: 0.08, bounceZAdjust: -0.35, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.02, tags: ['neutral'] },
  { id: 'opp-io-bh-angle', name: 'Wide Backhand Cross-Angle', direction: 'inside_out', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'medium', speedMph: 80, laneOffset: 0.22, bounceZAdjust: 0.1, playType: 'Sharp Angle', tactic: 'fast', errorRate: 0.08, winnerBonus: 0.08, tags: ['aggressive'] },
  { id: 'opp-io-bh-slice', name: 'Wide Short Slice Angle', direction: 'inside_out', groundstroke: 'backhand_slice', depth: 'short', speedBucket: 'slow', speedMph: 62, laneOffset: 0.28, bounceZAdjust: 0.6, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.04, tags: ['short_ball'] },
  { id: 'opp-io-fh-flat-mid', name: 'Early Flat Inside-Out', direction: 'inside_out', groundstroke: 'forehand_flat', depth: 'mid', speedBucket: 'fast', speedMph: 98, laneOffset: 0.16, bounceZAdjust: -0.1, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.1, winnerBonus: 0.14, tags: ['aggressive'] },

  // Inside-In (Step-Around Straight) — 8 preset moves
  { id: 'opp-ii-fh-cannon', name: 'Step-Around Straight Cannon', direction: 'inside_in', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 105, laneOffset: 0.22, bounceZAdjust: -0.6, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.12, winnerBonus: 0.22, tags: ['aggressive', 'finisher'] },
  { id: 'opp-ii-fh-heavy', name: 'Heavy Inside-In Drive', direction: 'inside_in', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'fast', speedMph: 95, laneOffset: 0.16, bounceZAdjust: -0.45, playType: 'Heavy Topspin', tactic: 'fast', errorRate: 0.1, winnerBonus: 0.16, tags: ['aggressive', 'finisher'] },
  { id: 'opp-ii-fh-placed', name: 'Placed Inside-In Forehand', direction: 'inside_in', groundstroke: 'forehand_topspin', depth: 'mid', speedBucket: 'medium', speedMph: 84, laneOffset: 0.08, bounceZAdjust: 0.0, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.07, winnerBonus: 0.08, tags: ['neutral', 'aggressive'] },
  { id: 'opp-ii-fh-flat-short', name: 'Early Step-Around Strike', direction: 'inside_in', groundstroke: 'forehand_flat', depth: 'mid', speedBucket: 'fast', speedMph: 100, laneOffset: 0.18, bounceZAdjust: -0.2, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.11, winnerBonus: 0.16, tags: ['aggressive', 'finisher'] },
  { id: 'opp-ii-bh-line', name: 'Step-Around Backhand Line', direction: 'inside_in', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'fast', speedMph: 93, laneOffset: 0.15, bounceZAdjust: -0.4, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.1, winnerBonus: 0.14, tags: ['aggressive'] },
  { id: 'opp-ii-bh-mid', name: 'Controlled Straight Backhand', direction: 'inside_in', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'medium', speedMph: 78, laneOffset: 0.05, bounceZAdjust: 0.1, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.06, winnerBonus: 0.04, tags: ['neutral'] },
  { id: 'opp-ii-bh-slice', name: 'Sideline Skidding Chip', direction: 'inside_in', groundstroke: 'backhand_slice', depth: 'mid', speedBucket: 'slow', speedMph: 63, laneOffset: 0.1, bounceZAdjust: 0.2, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.02, tags: ['neutral', 'defensive'] },
  { id: 'opp-ii-fh-loop', name: 'High-Margin Inside-In', direction: 'inside_in', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'slow', speedMph: 71, laneOffset: 0.04, bounceZAdjust: -0.3, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.03, tags: ['neutral'] },
];

// ============================================================================
// 3. PRE-SET USER CHARACTER AUTO-PLAY MOVES (Serves, Returns & Rally Shots)
// ============================================================================
export const PRESET_PLAYER_AUTO_SERVES: readonly {
  id: string;
  name: string;
  zone: ServeZone;
  tactic: TacticStyle;
  serveAttempt: 1 | 2;
}[] = [
  { id: 'psrv-1-t-fast', name: 'Fast Center-Line 1st Serve', zone: 'down_the_t', tactic: 'fast', serveAttempt: 1 },
  { id: 'psrv-1-w-fast', name: 'Fast Outer-Edge 1st Serve', zone: 'out_wide', tactic: 'fast', serveAttempt: 1 },
  { id: 'psrv-1-m-fast', name: 'Fast Body Jam 1st Serve', zone: 'middle', tactic: 'fast', serveAttempt: 1 },
  { id: 'psrv-1-t-slow', name: 'Placed Spin T Serve', zone: 'down_the_t', tactic: 'slow', serveAttempt: 1 },
  { id: 'psrv-1-w-slow', name: 'Curving Wide 1st Serve', zone: 'out_wide', tactic: 'slow', serveAttempt: 1 },
  { id: 'psrv-1-m-slow', name: 'High-Margin Body 1st Serve', zone: 'middle', tactic: 'slow', serveAttempt: 1 },
  { id: 'psrv-2-m-slow', name: 'Safe Body 2nd Serve', zone: 'middle', tactic: 'slow', serveAttempt: 2 },
  { id: 'psrv-2-t-slow', name: 'Kick Center 2nd Serve', zone: 'down_the_t', tactic: 'slow', serveAttempt: 2 },
  { id: 'psrv-2-w-slow', name: 'Kick Wide 2nd Serve', zone: 'out_wide', tactic: 'slow', serveAttempt: 2 },
];

export const PRESET_PLAYER_AUTO_MOVES: readonly PresetRallyMove[] = [
  // Pre-set Auto Returns (12 moves)
  { id: 'pl-ret-cc-deep', name: 'Deep Crosscourt Return', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'medium', speedMph: 76, laneOffset: 0.14, bounceZAdjust: 0.45, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.02, tags: ['return', 'neutral'] },
  { id: 'pl-ret-cc-fast', name: 'Aggressive Crosscourt Return', direction: 'crosscourt', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 98, laneOffset: 0.24, bounceZAdjust: 0.5, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.14, winnerBonus: 0.12, tags: ['return', 'aggressive'] },
  { id: 'pl-ret-mid-block', name: 'Deep Center Block Return', direction: 'middle', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'slow', speedMph: 65, laneOffset: 0.0, bounceZAdjust: 0.4, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['return', 'defensive'] },
  { id: 'pl-ret-mid-chip', name: 'Low Center Chip Return', direction: 'middle', groundstroke: 'backhand_slice', depth: 'mid', speedBucket: 'slow', speedMph: 62, laneOffset: 0.06, bounceZAdjust: -0.1, playType: 'Low Chip', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['return', 'defensive'] },
  { id: 'pl-ret-mid-drive', name: 'Firm Center Counter Return', direction: 'middle', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 94, laneOffset: -0.05, bounceZAdjust: 0.35, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.09, winnerBonus: 0.04, tags: ['return', 'aggressive'] },
  { id: 'pl-ret-dtl-redirect', name: 'Clean Sideline Return', direction: 'down_the_line', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'fast', speedMph: 99, laneOffset: 0.18, bounceZAdjust: 0.5, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.15, winnerBonus: 0.14, tags: ['return', 'aggressive'] },
  { id: 'pl-ret-dtl-safe', name: 'Placed Sideline Return', direction: 'down_the_line', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'slow', speedMph: 69, laneOffset: 0.08, bounceZAdjust: 0.1, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.06, winnerBonus: 0.03, tags: ['return', 'neutral'] },
  { id: 'pl-ret-cc-slice', name: 'Short-Angle Slice Return', direction: 'crosscourt', groundstroke: 'backhand_slice', depth: 'short', speedBucket: 'slow', speedMph: 61, laneOffset: 0.2, bounceZAdjust: -0.3, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.04, tags: ['return', 'neutral'] },
  { id: 'pl-ret-mid-high', name: 'High Recovery Return', direction: 'middle', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'slow', speedMph: 60, laneOffset: -0.08, bounceZAdjust: 0.55, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.02, winnerBonus: 0.0, tags: ['return', 'defensive'] },
  { id: 'pl-ret-cc-bh-solid', name: 'Solid Backhand Crosscourt Return', direction: 'crosscourt', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'medium', speedMph: 74, laneOffset: 0.12, bounceZAdjust: 0.05, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.02, tags: ['return', 'neutral'] },
  { id: 'pl-ret-dtl-bh-fast', name: 'Fast Backhand Line Return', direction: 'down_the_line', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'fast', speedMph: 96, laneOffset: 0.2, bounceZAdjust: 0.4, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.14, winnerBonus: 0.12, tags: ['return', 'aggressive'] },
  { id: 'pl-ret-cc-loop', name: 'Spinning Crosscourt Return', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'mid', speedBucket: 'slow', speedMph: 66, laneOffset: 0.1, bounceZAdjust: 0.15, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.01, tags: ['return', 'neutral'] },

  // Pre-set Auto Rally Groundstrokes (24 moves)
  { id: 'pl-gs-cc-topspin-deep', name: 'Heavy Crosscourt Topspin', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'fast', speedMph: 99, laneOffset: 0.22, bounceZAdjust: 0.5, playType: 'Heavy Topspin', tactic: 'fast', errorRate: 0.13, winnerBonus: 0.12, tags: ['aggressive'] },
  { id: 'pl-gs-cc-topspin-mid', name: 'Steady Crosscourt Rally', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'mid', speedBucket: 'slow', speedMph: 68, laneOffset: 0.12, bounceZAdjust: 0.0, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.02, tags: ['neutral'] },
  { id: 'pl-gs-cc-angle', name: 'Sharp Crosscourt Angle', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'short', speedBucket: 'fast', speedMph: 92, laneOffset: 0.34, bounceZAdjust: -0.35, playType: 'Sharp Angle', tactic: 'fast', errorRate: 0.14, winnerBonus: 0.14, tags: ['aggressive'] },
  { id: 'pl-gs-cc-flat', name: 'Flat Crosscourt Counter', direction: 'crosscourt', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 103, laneOffset: 0.2, bounceZAdjust: 0.45, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.15, winnerBonus: 0.16, tags: ['aggressive', 'finisher'] },
  { id: 'pl-gs-cc-bh-solid', name: 'Deep Backhand Crosscourt', direction: 'crosscourt', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'slow', speedMph: 67, laneOffset: 0.1, bounceZAdjust: 0.35, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.02, tags: ['neutral'] },
  { id: 'pl-gs-cc-bh-drive', name: 'Fast Backhand Crosscourt', direction: 'crosscourt', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'fast', speedMph: 95, laneOffset: 0.2, bounceZAdjust: 0.1, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.13, winnerBonus: 0.1, tags: ['aggressive'] },
  { id: 'pl-gs-cc-slice-low', name: 'Low Skidding Slice', direction: 'crosscourt', groundstroke: 'backhand_slice', depth: 'short', speedBucket: 'slow', speedMph: 60, laneOffset: 0.22, bounceZAdjust: -0.45, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.02, tags: ['neutral'] },
  { id: 'pl-gs-cc-loop-high', name: 'High Crosscourt Recovery', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'slow', speedMph: 61, laneOffset: 0.06, bounceZAdjust: 0.55, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['defensive'] },

  { id: 'pl-gs-mid-deep', name: 'Deep Center Neutralizer', direction: 'middle', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'slow', speedMph: 66, laneOffset: 0.0, bounceZAdjust: 0.45, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['neutral', 'defensive'] },
  { id: 'pl-gs-mid-heavy', name: 'Heavy Center Topspin', direction: 'middle', groundstroke: 'forehand_topspin', depth: 'mid', speedBucket: 'fast', speedMph: 94, laneOffset: 0.08, bounceZAdjust: 0.1, playType: 'Heavy Topspin', tactic: 'fast', errorRate: 0.08, winnerBonus: 0.03, tags: ['neutral', 'aggressive'] },
  { id: 'pl-gs-mid-flat', name: 'Flat Center Pressure', direction: 'middle', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 100, laneOffset: -0.06, bounceZAdjust: 0.4, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.09, winnerBonus: 0.04, tags: ['aggressive'] },
  { id: 'pl-gs-mid-bh', name: 'Steady Center Backhand', direction: 'middle', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'slow', speedMph: 64, laneOffset: -0.04, bounceZAdjust: 0.05, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.03, winnerBonus: 0.0, tags: ['neutral'] },
  { id: 'pl-gs-mid-slice', name: 'Center Reset Slice', direction: 'middle', groundstroke: 'backhand_slice', depth: 'mid', speedBucket: 'slow', speedMph: 59, laneOffset: 0.02, bounceZAdjust: -0.1, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.02, winnerBonus: 0.0, tags: ['defensive'] },
  { id: 'pl-gs-mid-loop', name: 'High Center Moonball', direction: 'middle', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'slow', speedMph: 58, laneOffset: 0.05, bounceZAdjust: 0.6, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.02, winnerBonus: 0.0, tags: ['defensive'] },

  { id: 'pl-gs-dtl-fh-fast', name: 'Flat Sideline Winner Try', direction: 'down_the_line', groundstroke: 'forehand_flat', depth: 'long', speedBucket: 'fast', speedMph: 104, laneOffset: 0.2, bounceZAdjust: 0.55, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.16, winnerBonus: 0.18, tags: ['aggressive', 'finisher'] },
  { id: 'pl-gs-dtl-fh-topspin', name: 'Heavy Sideline Topspin', direction: 'down_the_line', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'fast', speedMph: 97, laneOffset: 0.15, bounceZAdjust: 0.45, playType: 'Heavy Topspin', tactic: 'fast', errorRate: 0.14, winnerBonus: 0.14, tags: ['aggressive'] },
  { id: 'pl-gs-dtl-fh-safe', name: 'Controlled Sideline Rally', direction: 'down_the_line', groundstroke: 'forehand_topspin', depth: 'mid', speedBucket: 'slow', speedMph: 67, laneOffset: 0.06, bounceZAdjust: 0.0, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.06, winnerBonus: 0.04, tags: ['neutral'] },
  { id: 'pl-gs-dtl-bh-laser', name: 'Backhand Sideline Drive', direction: 'down_the_line', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'fast', speedMph: 99, laneOffset: 0.18, bounceZAdjust: 0.5, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.15, winnerBonus: 0.16, tags: ['aggressive', 'finisher'] },
  { id: 'pl-gs-dtl-bh-steady', name: 'Steady Sideline Backhand', direction: 'down_the_line', groundstroke: 'backhand_drive', depth: 'mid', speedBucket: 'slow', speedMph: 66, laneOffset: 0.04, bounceZAdjust: 0.1, playType: 'Deep Loop', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.03, tags: ['neutral'] },
  { id: 'pl-gs-dtl-slice', name: 'Sideline Skidding Slice', direction: 'down_the_line', groundstroke: 'backhand_slice', depth: 'long', speedBucket: 'slow', speedMph: 61, laneOffset: 0.12, bounceZAdjust: 0.3, playType: 'Skidding Slice', tactic: 'slow', errorRate: 0.04, winnerBonus: 0.03, tags: ['neutral'] },
  { id: 'pl-gs-dtl-chip', name: 'Short Sideline Chip', direction: 'down_the_line', groundstroke: 'backhand_slice', depth: 'short', speedBucket: 'slow', speedMph: 58, laneOffset: 0.1, bounceZAdjust: -0.4, playType: 'Low Chip', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.02, tags: ['defensive'] },
  { id: 'pl-gs-cc-fh-build', name: 'Building Crosscourt Drive', direction: 'crosscourt', groundstroke: 'forehand_topspin', depth: 'long', speedBucket: 'medium', speedMph: 74, laneOffset: 0.16, bounceZAdjust: 0.4, playType: 'Heavy Topspin', tactic: 'slow', errorRate: 0.05, winnerBonus: 0.04, tags: ['neutral'] },
  { id: 'pl-gs-mid-bh-firm', name: 'Firm Center Backhand', direction: 'middle', groundstroke: 'backhand_drive', depth: 'long', speedBucket: 'fast', speedMph: 93, laneOffset: 0.04, bounceZAdjust: 0.35, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.08, winnerBonus: 0.03, tags: ['aggressive'] },
  { id: 'pl-gs-dtl-fh-early', name: 'Early Line Counter', direction: 'down_the_line', groundstroke: 'forehand_flat', depth: 'mid', speedBucket: 'fast', speedMph: 101, laneOffset: 0.16, bounceZAdjust: 0.15, playType: 'Flat Drive', tactic: 'fast', errorRate: 0.14, winnerBonus: 0.14, tags: ['aggressive'] },
];

// ============================================================================
// 4. PRE-SET MULTI-SHOT RALLY SEQUENCES (Playbook Patterns per Opponent Style)
// ============================================================================
export const PRESET_RALLY_SEQUENCES: readonly PresetRallySequence[] = [
  // M. Vance — Aggressive Baseliner
  {
    id: 'seq-vance-1',
    name: 'Center Serve + Inside-Out Whip',
    archetypeMatch: ['vance'],
    openingServeId: 'srv-t-flat-cannon',
    steps: [
      { actor: 'player', moveId: 'pl-ret-mid-block' },
      { actor: 'opponent', moveId: 'opp-io-fh-whip' },
      { actor: 'player', moveId: 'pl-gs-cc-loop-high' },
      { actor: 'opponent', moveId: 'opp-ii-fh-cannon' },
    ],
  },
  {
    id: 'seq-vance-2',
    name: 'Wide Serve + Step-Around Finish',
    archetypeMatch: ['vance'],
    openingServeId: 'srv-w-sharp-slider',
    steps: [
      { actor: 'player', moveId: 'pl-ret-cc-deep' },
      { actor: 'opponent', moveId: 'opp-io-fh-build' },
      { actor: 'player', moveId: 'pl-gs-mid-deep' },
      { actor: 'opponent', moveId: 'opp-dtl-fh-heavy' },
    ],
  },
  {
    id: 'seq-vance-3',
    name: 'Heavy Crosscourt Trade + Line Change',
    archetypeMatch: ['vance'],
    openingServeId: 'srv-t-heavy-spin',
    steps: [
      { actor: 'player', moveId: 'pl-ret-cc-bh-solid' },
      { actor: 'opponent', moveId: 'opp-cc-fh-heavy-deep' },
      { actor: 'player', moveId: 'pl-gs-cc-topspin-mid' },
      { actor: 'opponent', moveId: 'opp-dtl-fh-laser' },
    ],
  },

  // K. Sato — Precision Counterpuncher
  {
    id: 'seq-sato-1',
    name: 'Body Kick + Diagonal Attrition',
    archetypeMatch: ['sato'],
    openingServeId: 'srv-m-kick-cramp',
    steps: [
      { actor: 'player', moveId: 'pl-ret-mid-chip' },
      { actor: 'opponent', moveId: 'opp-cc-bh-drive-deep' },
      { actor: 'player', moveId: 'pl-gs-cc-bh-solid' },
      { actor: 'opponent', moveId: 'opp-dtl-bh-redirect' },
    ],
  },
  {
    id: 'seq-sato-2',
    name: 'Skidding Slice Trap + Sideline Redirect',
    archetypeMatch: ['sato'],
    openingServeId: 'srv-m-body-spin',
    steps: [
      { actor: 'player', moveId: 'pl-ret-cc-loop' },
      { actor: 'opponent', moveId: 'opp-cc-bh-slice-short' },
      { actor: 'player', moveId: 'pl-gs-dtl-fh-safe' },
      { actor: 'opponent', moveId: 'opp-dtl-bh-rip' },
    ],
  },
  {
    id: 'seq-sato-3',
    name: 'Wide Kick + Open-Court Angle',
    archetypeMatch: ['sato'],
    openingServeId: 'srv-w-heavy-kick',
    steps: [
      { actor: 'player', moveId: 'pl-ret-mid-high' },
      { actor: 'opponent', moveId: 'opp-cc-bh-angle' },
      { actor: 'player', moveId: 'pl-gs-mid-slice' },
      { actor: 'opponent', moveId: 'opp-mid-bh-deep' },
    ],
  },

  // L. Kovac — First-Strike Flat Hitter
  {
    id: 'seq-kovac-1',
    name: 'Wide Slider + Early Flat Ambush',
    archetypeMatch: ['kovac'],
    openingServeId: 'srv-w-flat-corner',
    steps: [
      { actor: 'player', moveId: 'pl-ret-mid-chip' },
      { actor: 'opponent', moveId: 'opp-dtl-fh-flat-rise' },
      { actor: 'player', moveId: 'pl-gs-mid-deep' },
      { actor: 'opponent', moveId: 'opp-cc-fh-flat-rip' },
    ],
  },
  {
    id: 'seq-kovac-2',
    name: 'T Cannon + Backhand Line Hammer',
    archetypeMatch: ['kovac'],
    openingServeId: 'srv-t-flat-cannon',
    steps: [
      { actor: 'player', moveId: 'pl-ret-cc-deep' },
      { actor: 'opponent', moveId: 'opp-dtl-bh-ambush' },
      { actor: 'player', moveId: 'pl-gs-cc-loop-high' },
      { actor: 'opponent', moveId: 'opp-ii-fh-flat-short' },
    ],
  },
  {
    id: 'seq-kovac-3',
    name: 'Wide Flat + Straight Finish',
    archetypeMatch: ['kovac'],
    openingServeId: 'srv-w-sharp-slider',
    steps: [
      { actor: 'player', moveId: 'pl-ret-dtl-safe' },
      { actor: 'opponent', moveId: 'opp-dtl-fh-laser' },
      { actor: 'player', moveId: 'pl-gs-mid-bh' },
      { actor: 'opponent', moveId: 'opp-cc-bh-drive-deep' },
    ],
  },

  // R. Silva — Heavy Topspin Grinder
  {
    id: 'seq-silva-1',
    name: 'High Kick Wide + Heavy Topspin Loop',
    archetypeMatch: ['silva'],
    openingServeId: 'srv-w-heavy-kick',
    steps: [
      { actor: 'player', moveId: 'pl-ret-mid-high' },
      { actor: 'opponent', moveId: 'opp-cc-fh-heavy-deep' },
      { actor: 'player', moveId: 'pl-gs-cc-topspin-mid' },
      { actor: 'opponent', moveId: 'opp-cc-fh-angle-short' },
    ],
  },
  {
    id: 'seq-silva-2',
    name: 'Body Kick + Inside-Out Grinder',
    archetypeMatch: ['silva'],
    openingServeId: 'srv-m-kick-cramp',
    steps: [
      { actor: 'player', moveId: 'pl-ret-mid-block' },
      { actor: 'opponent', moveId: 'opp-io-fh-whip' },
      { actor: 'player', moveId: 'pl-gs-cc-bh-solid' },
      { actor: 'opponent', moveId: 'opp-io-fh-angle' },
    ],
  },
  {
    id: 'seq-silva-3',
    name: 'Deep Loop Exchange + Heavy Corner',
    archetypeMatch: ['silva'],
    openingServeId: 'srv-w-deep-angle',
    steps: [
      { actor: 'player', moveId: 'pl-ret-cc-loop' },
      { actor: 'opponent', moveId: 'opp-cc-fh-loop-deep' },
      { actor: 'player', moveId: 'pl-gs-cc-fh-build' },
      { actor: 'opponent', moveId: 'opp-cc-fh-heavy-deep' },
    ],
  },

  // E. Brooks — Big-Serve Attacker
  {
    id: 'seq-brooks-1',
    name: 'Center Cannon + First-Strike Put-Away',
    archetypeMatch: ['brooks'],
    openingServeId: 'srv-t-flat-cannon',
    steps: [
      { actor: 'player', moveId: 'pl-ret-mid-block' },
      { actor: 'opponent', moveId: 'opp-dtl-fh-laser' },
      { actor: 'player', moveId: 'pl-gs-mid-loop' },
      { actor: 'opponent', moveId: 'opp-io-fh-flat' },
    ],
  },
  {
    id: 'seq-brooks-2',
    name: 'Skidding T + Early Flat Drive',
    archetypeMatch: ['brooks'],
    openingServeId: 'srv-t-flat-skid',
    steps: [
      { actor: 'player', moveId: 'pl-ret-cc-deep' },
      { actor: 'opponent', moveId: 'opp-cc-fh-flat-rip' },
      { actor: 'player', moveId: 'pl-gs-mid-slice' },
      { actor: 'opponent', moveId: 'opp-ii-fh-cannon' },
    ],
  },
  {
    id: 'seq-brooks-3',
    name: 'Wide Slider + Sideline Strike',
    archetypeMatch: ['brooks'],
    openingServeId: 'srv-w-flat-corner',
    steps: [
      { actor: 'player', moveId: 'pl-ret-mid-chip' },
      { actor: 'opponent', moveId: 'opp-dtl-bh-rip' },
      { actor: 'player', moveId: 'pl-gs-cc-topspin-mid' },
      { actor: 'opponent', moveId: 'opp-dtl-fh-flat-rise' },
    ],
  },

  // Universal Balanced Rally Playbooks
  {
    id: 'seq-all-1',
    name: 'Neutral Crosscourt Rhythm',
    archetypeMatch: ['all'],
    openingServeId: 'srv-m-body-spin',
    steps: [
      { actor: 'player', moveId: 'pl-ret-cc-bh-solid' },
      { actor: 'opponent', moveId: 'opp-cc-fh-mid-rally' },
      { actor: 'player', moveId: 'pl-gs-cc-topspin-deep' },
      { actor: 'opponent', moveId: 'opp-mid-bh-deep' },
    ],
  },
  {
    id: 'seq-all-2',
    name: 'Center Reset to Sideline Opening',
    archetypeMatch: ['all'],
    openingServeId: 'srv-t-placed-mid',
    steps: [
      { actor: 'player', moveId: 'pl-ret-mid-drive' },
      { actor: 'opponent', moveId: 'opp-mid-fh-heavy' },
      { actor: 'player', moveId: 'pl-gs-dtl-fh-topspin' },
      { actor: 'opponent', moveId: 'opp-cc-bh-drive-mid' },
    ],
  },
  {
    id: 'seq-all-3',
    name: 'Short-Ball Slice Transition',
    archetypeMatch: ['all'],
    openingServeId: 'srv-w-curving-slice',
    steps: [
      { actor: 'player', moveId: 'pl-ret-cc-slice' },
      { actor: 'opponent', moveId: 'opp-cc-fh-short-sit' },
      { actor: 'player', moveId: 'pl-gs-dtl-fh-fast' },
      { actor: 'opponent', moveId: 'opp-mid-bh-high' },
    ],
  },
];

// Fast lookup maps for O(1) pre-set move retrieval
const OPPONENT_SERVE_BY_ID = new Map<string, PresetServeMove>(
  PRESET_OPPONENT_SERVES.map((m) => [m.id, m])
);
const OPPONENT_MOVE_BY_ID = new Map<string, PresetRallyMove>(
  PRESET_OPPONENT_MOVES.map((m) => [m.id, m])
);
const PLAYER_MOVE_BY_ID = new Map<string, PresetRallyMove>(
  PRESET_PLAYER_AUTO_MOVES.map((m) => [m.id, m])
);

function pickByWeight<T extends string>(weights: Record<T, number>, seedIndex: number): T {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  // Blend deterministic rotation with uniform cycle so distribution strictly mirrors opponent stats
  const roll = (((seedIndex * 37) % 100) / 100 + Math.random()) * 0.5 * total;
  let cursor = roll;
  for (const [key, w] of entries) {
    cursor -= w;
    if (cursor <= 0) return key;
  }
  return entries[entries.length - 1][0];
}

let sequenceCursor = 0;
let moveCursor = 0;

export function selectPresetSequence(opponent: AIOpponentProfile): PresetRallySequence {
  const matching = PRESET_RALLY_SEQUENCES.filter(
    (seq) => seq.archetypeMatch.includes(opponent.id) || seq.archetypeMatch.includes('all')
  );
  const pool = matching.length > 0 ? matching : PRESET_RALLY_SEQUENCES;
  sequenceCursor = (sequenceCursor + 1 + Math.floor(Math.random() * pool.length)) % pool.length;
  return pool[sequenceCursor];
}

export function getPresetOpponentServeById(id: string): PresetServeMove | undefined {
  return OPPONENT_SERVE_BY_ID.get(id);
}

export function getPresetOpponentMoveById(id: string): PresetRallyMove | undefined {
  return OPPONENT_MOVE_BY_ID.get(id);
}

export function getPresetPlayerMoveById(id: string): PresetRallyMove | undefined {
  return PLAYER_MOVE_BY_ID.get(id);
}

/**
 * Selects a pre-set serve move from the opponent's serve bank honoring their scouted serve %.
 */
export function selectPresetOpponentServe(
  opponent: AIOpponentProfile,
  serveAttempt: 1 | 2,
  preferredServeId?: string
): PresetServeMove {
  if (serveAttempt === 1 && preferredServeId) {
    const exact = OPPONENT_SERVE_BY_ID.get(preferredServeId);
    if (exact && Math.random() < 0.45) {
      return exact;
    }
  }

  moveCursor += 1;
  const zone = pickByWeight(opponent.serveTendency, moveCursor);
  const candidates = PRESET_OPPONENT_SERVES.filter(
    (s) => s.serveAttempt === serveAttempt && s.zone === zone
  );
  const pool =
    candidates.length > 0
      ? candidates
      : PRESET_OPPONENT_SERVES.filter((s) => s.serveAttempt === serveAttempt);

  if (serveAttempt === 1 && pool.length > 1) {
    // Style-weighted 1st-serve speed selection: big servers attack with fast serves far more often
    const f = opponent.aceFactor;
    const speedWeights: Record<ShotSpeedBucket, number> =
      f >= 1.6
        ? { fast: 68, medium: 24, slow: 8 }
        : f >= 1.25
          ? { fast: 56, medium: 32, slow: 12 }
          : f >= 0.85
            ? { fast: 42, medium: 38, slow: 20 }
            : f >= 0.45
              ? { fast: 24, medium: 46, slow: 30 }
              : { fast: 16, medium: 44, slow: 40 };

    const weightedTotal = pool.reduce((sum, s) => sum + speedWeights[s.speedBucket], 0);
    let roll = Math.random() * weightedTotal;
    for (const s of pool) {
      roll -= speedWeights[s.speedBucket];
      if (roll <= 0) return s;
    }
  }

  return pool[(moveCursor + Math.floor(Math.random() * pool.length)) % pool.length];
}

/**
 * Selects a pre-set groundstroke move from the opponent's move bank honoring their
 * Groundstroke & Direction Match Quick Guide percentages.
 */
export function selectPresetOpponentMove(
  opponent: AIOpponentProfile,
  opponentHasInitiative: boolean,
  favorShortBall = false,
  preferredMoveId?: string
): PresetRallyMove {
  if (preferredMoveId && !favorShortBall) {
    const exact = OPPONENT_MOVE_BY_ID.get(preferredMoveId);
    if (exact) return exact;
  }

  moveCursor += 1;
  if (favorShortBall) {
    const shortMoves = PRESET_OPPONENT_MOVES.filter((m) => m.tags.includes('short_ball'));
    if (shortMoves.length > 0 && Math.random() < 0.72) {
      return shortMoves[(moveCursor + Math.floor(Math.random() * shortMoves.length)) % shortMoves.length];
    }
  }

  const targetDir = pickByWeight(opponent.directionLikelihood, moveCursor);
  const targetStroke = pickByWeight(opponent.groundstrokeLikelihood, moveCursor + 11);

  const exactPool = PRESET_OPPONENT_MOVES.filter(
    (m) => m.direction === targetDir && m.groundstroke === targetStroke
  );
  const dirPool = PRESET_OPPONENT_MOVES.filter((m) => m.direction === targetDir);
  const basePool = exactPool.length > 0 ? exactPool : dirPool.length > 0 ? dirPool : PRESET_OPPONENT_MOVES;

  const styleFiltered = opponentHasInitiative
    ? basePool.filter((m) => m.tags.includes('aggressive') || m.tags.includes('finisher'))
    : basePool.filter((m) => m.tags.includes('neutral') || m.tags.includes('defensive'));

  const finalPool = styleFiltered.length > 0 ? styleFiltered : basePool;
  return finalPool[(moveCursor + Math.floor(Math.random() * finalPool.length)) % finalPool.length];
}

/**
 * Selects a pre-set auto-play serve for the user's character.
 */
export function selectPresetPlayerAutoServe(serveAttempt: 1 | 2): {
  id: string;
  name: string;
  zone: ServeZone;
  tactic: TacticStyle;
} {
  moveCursor += 1;
  const pool = PRESET_PLAYER_AUTO_SERVES.filter((s) => s.serveAttempt === serveAttempt);
  return pool[(moveCursor + Math.floor(Math.random() * pool.length)) % pool.length];
}

/**
 * Selects a pre-set auto-play return or rally move for the user's character.
 */
export function selectPresetPlayerAutoMove(
  shotKind: 'return' | 'groundstroke',
  preferredMoveId?: string
): PresetRallyMove {
  if (preferredMoveId) {
    const exact = PLAYER_MOVE_BY_ID.get(preferredMoveId);
    if (exact) return exact;
  }

  moveCursor += 1;
  const pool = PRESET_PLAYER_AUTO_MOVES.filter((m) =>
    shotKind === 'return' ? m.tags.includes('return') : !m.tags.includes('return')
  );
  return pool[(moveCursor + Math.floor(Math.random() * pool.length)) % pool.length];
}

/**
 * Pre-set 1st-serve return depth rotation pool (never inside the baseline).
 */
export const PRESET_RETURN_DEPTH_SEQUENCE: readonly ReturnPosition[] = [
  'standard',
  'deep',
  'standard',
  'deep',
  'standard',
  'deep',
];

/**
 * Pre-set 2nd-serve return depth rotation pool (moving inside the baseline happens only on 2nd serves).
 */
export const PRESET_SECOND_SERVE_RETURN_DEPTH_SEQUENCE: readonly ReturnPosition[] = [
  'up',
  'standard',
  'up',
  'up',
  'standard',
  'deep',
];
