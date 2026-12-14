import type {
  ActiveBallFlight,
  AIOpponentProfile,
  CourtSide,
  CourtSurfaceType,
  GroundstrokeType,
  MatchScore,
  PlayExecutionType,
  PlayerStanceDecision,
  RandomizedShotOutcome,
  ReturnPosition,
  ServeZone,
  ShotContextKind,
  ShotDepth,
  ShotDirection,
  ShotSpeedBucket,
  TacticStyle,
  Vec3,
} from '../types/tennis';
import { getSurfaceGameplayProfile } from '../data/courtSurfaces';
import { DIRECTION_LABELS, GROUNDSTROKE_LABELS, SERVE_ZONE_LABELS } from '../data/opponents';
import {
  selectPresetOpponentMove,
  selectPresetOpponentServe,
  selectPresetPlayerAutoMove,
} from '../data/presetMoves';
import { computeShotPhysics } from './projection';

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Returns the 3 serve return zones ordered left-to-right on screen for the given court side.
 * Deuce court (receiver on right): Down the T (left), Middle (center), Out Wide (right).
 * Ad court (receiver on left): Out Wide (left), Middle (center), Down the T (right).
 */
export function getSpatialServeZones(side: CourtSide, forPlayerServe = false): ServeZone[] {
  const rightSideBox = forPlayerServe ? side === 'ad' : side === 'deuce';
  return rightSideBox ? ['down_the_t', 'middle', 'out_wide'] : ['out_wide', 'middle', 'down_the_t'];
}

export function getCourtSideForScore(score: MatchScore): CourtSide {
  return (score.playerPoints + score.aiPoints) % 2 === 0 ? 'deuce' : 'ad';
}

export function formatPointScore(
  playerPts: number,
  aiPts: number,
  isTiebreak = false
): { player: string; ai: string } {
  if (isTiebreak) {
    return {
      player: String(playerPts),
      ai: String(aiPts),
    };
  }
  const labels = ['0', '15', '30', '40'];
  if (playerPts >= 3 && aiPts >= 3) {
    if (playerPts === aiPts) return { player: '40', ai: '40' };
    return playerPts > aiPts ? { player: 'AD', ai: '40' } : { player: '40', ai: 'AD' };
  }
  return {
    player: labels[Math.min(3, playerPts)] ?? '40',
    ai: labels[Math.min(3, aiPts)] ?? '40',
  };
}

export function applyPointWon(
  score: MatchScore,
  winner: 'player' | 'ai'
): { nextScore: MatchScore; gameEnded: boolean; matchEnded: boolean; matchWinner: 'player' | 'ai' | null } {
  let playerPoints = score.playerPoints + (winner === 'player' ? 1 : 0);
  let aiPoints = score.aiPoints + (winner === 'ai' ? 1 : 0);
  let playerGames = score.playerGames;
  let aiGames = score.aiGames;
  let server = score.server;
  let isTiebreak = Boolean(score.isTiebreak);
  let tiebreakFirstServer = score.tiebreakFirstServer;
  let tiebreakScore = score.tiebreakScore;
  let gameEnded = false;
  let matchEnded = false;
  let matchWinner: 'player' | 'ai' | null = null;

  if (isTiebreak) {
    if (playerPoints >= 7 && playerPoints - aiPoints >= 2) {
      tiebreakScore = { player: playerPoints, ai: aiPoints };
      playerGames += 1;
      gameEnded = true;
      matchEnded = true;
      matchWinner = 'player';
    } else if (aiPoints >= 7 && aiPoints - playerPoints >= 2) {
      tiebreakScore = { player: playerPoints, ai: aiPoints };
      aiGames += 1;
      gameEnded = true;
      matchEnded = true;
      matchWinner = 'ai';
    } else {
      const totalTbPoints = playerPoints + aiPoints;
      const firstServer = tiebreakFirstServer ?? score.server;
      const secondServer = firstServer === 'ai' ? 'player' : 'ai';
      server = Math.floor((totalTbPoints + 1) / 2) % 2 === 1 ? secondServer : firstServer;
    }
  } else {
    if (playerPoints >= 4 && playerPoints - aiPoints >= 2) {
      playerGames += 1;
      playerPoints = 0;
      aiPoints = 0;
      server = server === 'ai' ? 'player' : 'ai';
      gameEnded = true;
    } else if (aiPoints >= 4 && aiPoints - playerPoints >= 2) {
      aiGames += 1;
      playerPoints = 0;
      aiPoints = 0;
      server = server === 'ai' ? 'player' : 'ai';
      gameEnded = true;
    }

    if (playerGames >= score.gamesToWin && playerGames - aiGames >= 2) {
      matchEnded = true;
      matchWinner = 'player';
    } else if (aiGames >= score.gamesToWin && aiGames - playerGames >= 2) {
      matchEnded = true;
      matchWinner = 'ai';
    } else if (playerGames === score.gamesToWin && aiGames === score.gamesToWin) {
      isTiebreak = true;
      tiebreakFirstServer = server;
    }
  }

  return {
    nextScore: {
      ...score,
      playerGames,
      aiGames,
      playerPoints,
      aiPoints,
      server,
      isTiebreak,
      tiebreakFirstServer,
      tiebreakScore,
    },
    gameEnded,
    matchEnded,
    matchWinner,
  };
}

const ALL_PLAY_TYPES: readonly PlayExecutionType[] = [
  'Heavy Topspin',
  'Flat Drive',
  'Skidding Slice',
  'Deep Loop',
  'Sharp Angle',
  'Low Chip',
];

const DEPTH_OPTIONS: readonly ShotDepth[] = ['short', 'mid', 'long'];

export function depthLabel(depth: ShotDepth): string {
  if (depth === 'short') return 'Short';
  if (depth === 'long') return 'Long';
  return 'Mid';
}

export function speedLabel(speed: ShotSpeedBucket): string {
  if (speed === 'fast') return 'Fast';
  if (speed === 'slow') return 'Slow';
  return 'Medium';
}

export interface VisualDirectionInfo {
  arrow: string;
  label: string;
  sublabel: string;
  targetSide: 'left' | 'center' | 'right';
}

/**
 * Translates a serve zone into the exact visual screen direction (Left / Center / Right)
 * with directional arrow for the active court side.
 */
export function getServeVisualDirection(
  zone: ServeZone,
  side: CourtSide,
  forPlayerServe = false
): VisualDirectionInfo {
  const ordered = getSpatialServeZones(side, forPlayerServe);
  const idx = ordered.indexOf(zone);
  if (idx === 0) {
    return {
      arrow: forPlayerServe ? '↖' : '↙',
      label: 'Left',
      sublabel: forPlayerServe ? 'Aim left' : 'Coming left',
      targetSide: 'left',
    };
  }
  if (idx === 2) {
    return {
      arrow: forPlayerServe ? '↗' : '↘',
      label: 'Right',
      sublabel: forPlayerServe ? 'Aim right' : 'Coming right',
      targetSide: 'right',
    };
  }
  return {
    arrow: forPlayerServe ? '↑' : '↓',
    label: 'Middle',
    sublabel: forPlayerServe ? 'Aim middle' : 'Coming middle',
    targetSide: 'center',
  };
}

/**
 * Translates any rally shot direction into plain-English screen direction + arrow
 * showing exactly where the ball might travel on court.
 */
export function getShotVisualDirection(
  direction: ShotDirection,
  fromX: number,
  isAI: boolean,
  handedness: 'Right-handed' | 'Left-handed' = 'Right-handed'
): VisualDirectionInfo {
  if (direction === 'middle') {
    return {
      arrow: isAI ? '↓' : '↑',
      label: 'Middle',
      sublabel: isAI ? 'Down the center' : 'Center of court',
      targetSide: 'center',
    };
  }

  const geom = resolveShotDirectionGeometry(direction, fromX, isAI, handedness);
  const goesLeft = geom.targetCenterX < 0;
  const sideWord = goesLeft ? 'Left' : 'Right';

  if (isAI) {
    const isDiagonal = direction === 'crosscourt' || direction === 'inside_out';
    if (isDiagonal) {
      return {
        arrow: goesLeft ? '↙' : '↘',
        label: `Diagonal ${sideWord}`,
        sublabel: 'Across court',
        targetSide: goesLeft ? 'left' : 'right',
      };
    }
    return {
      arrow: '↓',
      label: `Straight ${sideWord}`,
      sublabel: 'Along sideline',
      targetSide: goesLeft ? 'left' : 'right',
    };
  }

  if (direction === 'inside_out') {
    return {
      arrow: goesLeft ? '↖' : '↗',
      label: `Wide ${sideWord}`,
      sublabel: 'Sharp wide diagonal',
      targetSide: goesLeft ? 'left' : 'right',
    };
  }
  if (direction === 'inside_in') {
    return {
      arrow: '↑',
      label: `Straight ${sideWord}`,
      sublabel: 'Along sideline',
      targetSide: goesLeft ? 'left' : 'right',
    };
  }
  if (direction === 'crosscourt') {
    return {
      arrow: goesLeft ? '↖' : '↗',
      label: `Diagonal ${sideWord}`,
      sublabel: 'Across court',
      targetSide: goesLeft ? 'left' : 'right',
    };
  }
  return {
    arrow: '↑',
    label: `Straight ${sideWord}`,
    sublabel: 'Along sideline',
    targetSide: goesLeft ? 'left' : 'right',
  };
}

/**
 * Checks whether two shot directions travel along the same court path
 * (diagonal across court, down the middle, or straight along the same sideline), eliminating duplicate choices.
 */
export function isSameGroundstrokePath(a: ShotDirection, b: ShotDirection): boolean {
  const pathOf = (d: ShotDirection): 'diagonal' | 'middle' | 'straight' => {
    if (d === 'middle') return 'middle';
    if (d === 'crosscourt' || d === 'inside_out') return 'diagonal';
    return 'straight';
  };
  return pathOf(a) === pathOf(b);
}

/**
 * Combines the AI's scouting likelihood for equivalent court paths
 * (diagonal = crosscourt + inside_out; middle = middle; straight = down_the_line + inside_in).
 */
export function getCombinedPathLikelihood(
  likelihoods: Record<ShotDirection, number>,
  dir: ShotDirection
): number {
  if (dir === 'middle') return likelihoods.middle;
  const isDiagonal = dir === 'crosscourt' || dir === 'inside_out';
  return isDiagonal
    ? likelihoods.crosscourt + likelihoods.inside_out
    : likelihoods.down_the_line + likelihoods.inside_in;
}

/**
 * Orders shot directions left-to-right by their actual court landing x coordinate
 * so buttons [1..N] always match left-to-right spatial court geometry.
 */
export function sortDirectionsSpatially(
  directions: readonly ShotDirection[],
  fromX: number,
  isAI: boolean,
  handedness: 'Right-handed' | 'Left-handed' = 'Right-handed'
): ShotDirection[] {
  return [...directions].sort((a, b) => {
    const xa = resolveShotDirectionGeometry(a, fromX, isAI, handedness).targetCenterX;
    const xb = resolveShotDirectionGeometry(b, fromX, isAI, handedness).targetCenterX;
    return xa - xb;
  });
}

/**
 * Computes realistic contact depth (z) based on bounce depth and ball speed:
 * 1) Deep & Fast/Medium -> player stays near baseline or deep no-man's land
 * 2) Short & Fast/Medium -> player cannot zip up to initial bounce; stays near baseline / no-man's land
 * 3) Short & Slow -> ball sits up slowly so player can run forward close to the ball
 */
export function computeRealisticContactZ(
  bounceZ: number,
  depth: ShotDepth,
  speedBucket: ShotSpeedBucket,
  receiverSign: -1 | 1,
  surface: CourtSurfaceType = 'hard'
): number {
  const absBounce = Math.abs(bounceZ);
  const surfaceOffset = getSurfaceGameplayProfile(surface).stanceDepthOffset;

  if (depth === 'short') {
    if (speedBucket === 'slow') {
      // Short & slow: player moves forward close to the ball (slightly deeper on clay, tighter on grass)
      const forwardZ = Math.max(5.8, Math.min(9.4, absBounce + 1.85 + surfaceOffset * 0.42));
      return receiverSign * forwardZ;
    }
    // Short & fast/medium: ball carries through; clay pushes stance further back behind baseline
    const holdBackZ =
      (speedBucket === 'fast'
        ? 10.3 + Math.random() * 1.35 // 10.3 .. 11.65 on hard
        : 9.2 + Math.random() * 1.25) + // 9.2 .. 10.45 on hard
      surfaceOffset * 0.78;
    return receiverSign * Math.max(8.1, Math.min(13.8, holdBackZ));
  }

  // Deep / Mid bounce: Clay shifts contact well behind the baseline; Grass invites stepping closer inside
  const baseZ = absBounce + 2.44 + surfaceOffset;
  const minZ = Math.max(8.8, (speedBucket === 'slow' ? 9.6 : 10.6) + surfaceOffset * 0.85);
  const maxZ = Math.min(14.9, (speedBucket === 'slow' ? 12.4 : 12.8) + Math.max(0, surfaceOffset) * 1.15);
  const clampedZ = Math.max(minZ, Math.min(maxZ, baseZ));
  return receiverSign * clampedZ;
}

/**
 * Returns true when a groundstroke lands inside the service box or right near the service line
 * (|z| <= 7.15m, regulation service line is 6.40m), prompting players to move forward to the net for a volley.
 */
export function isShortServiceBoxApproachBall(bounceZ: number, isServe: boolean): boolean {
  if (isServe) return false;
  const absZ = Math.abs(bounceZ);
  return absZ > 0.4 && absZ <= 7.15;
}

/**
 * Creates a net-volley dictation stance for the user's character positioned at the net.
 */
export function createPlayerVolleyStance(ballX: number, ballZ = -2.85): PlayerStanceDecision {
  const clampedBallX = Math.max(-3.9, Math.min(3.9, ballX));
  const clampedZ = Math.max(-4.2, Math.min(-2.35, ballZ));
  const playerPosX = Math.max(-4.1, Math.min(4.1, clampedBallX + (clampedBallX >= 0 ? -0.32 : 0.32)));
  return {
    stance: 'net_volley',
    movedAroundBall: false,
    isRare: false,
    label: 'Net Volley',
    movementNote: 'At the net — punch fast to finish or touch slow into the open court',
    availableDirections: ['crosscourt', 'middle', 'down_the_line'],
    ballStrikeX: clampedBallX,
    playerPosX,
    playerPosZ: clampedZ,
  };
}

/**
 * Randomly decides the player's footwork & shot stance upon receiving a ball in Dictation:
 * - On the backhand half (x < 0.25 for a right-hander): randomly either moves around the ball
 *   to hit a sharp wide diagonal or tight straight forehand (~42%), or stays put (~58%).
 * - On the forehand half (x >= 0.25): overwhelmingly stays put (~95%),
 *   with an extreme rarity (~5%) of moving around the ball for a run-around backhand.
 * - Supports wide off-court contact positions when pulled wide by angled heavy topspin,
 *   and respects depth/speed positioning (only moves forward close to short slow balls).
 */
export function rollPlayerDictationStance(
  ballX: number,
  ballZ = -11.3,
  incomingDepth?: ShotDepth,
  incomingSpeed?: ShotSpeedBucket,
  surface: CourtSurfaceType = 'hard'
): PlayerStanceDecision {
  const surfaceOffset = getSurfaceGameplayProfile(surface).stanceDepthOffset;
  const clampedBallX = Math.max(-5.85, Math.min(5.85, ballX));
  const allowForward = incomingDepth === 'short' && incomingSpeed === 'slow';
  const maxForwardZ = allowForward ? -6.1 : Math.max(-11.2, Math.min(-8.2, -9.2 - surfaceOffset * 0.65));
  const deepLimitZ = Math.max(-15.0, -12.6 - Math.max(0, surfaceOffset) * 1.15);
  const clampedBallZ = Math.max(deepLimitZ, Math.min(maxForwardZ, ballZ));
  const randomDepthJitter = Math.random() * 0.45 - 0.22;
  const randomLateralJitter = Math.random() * 0.26 - 0.13;
  const basePlayerZ = Math.max(
    deepLimitZ - 0.25,
    Math.min(maxForwardZ, clampedBallZ - 0.3 + randomDepthJitter)
  );

  const isBackhandWing = clampedBallX < 0.25;

  if (isBackhandWing) {
    const runAroundForehand = Math.random() < 0.42;
    if (runAroundForehand) {
      const strikeX = Math.min(-0.85, clampedBallX);
      const playerPosX = Math.max(-6.35, strikeX - 0.85 + randomLateralJitter);
      return {
        stance: 'inside_forehand',
        movedAroundBall: true,
        isRare: false,
        label: 'Run-Around Forehand',
        movementNote: 'Stepped around the ball — straight left, middle, or wide right diagonal open',
        availableDirections: ['inside_in', 'middle', 'inside_out'],
        ballStrikeX: strikeX,
        playerPosX,
        playerPosZ: basePlayerZ,
      };
    }

    const playerPosX = Math.max(-6.2, Math.min(5.6, clampedBallX + 0.42 + randomLateralJitter));
    return {
      stance: 'standard_backhand',
      movedAroundBall: false,
      isRare: false,
      label: 'Standard Backhand',
      movementNote: 'Stayed in backhand stance — straight left, middle, or diagonal right open',
      availableDirections: ['down_the_line', 'middle', 'crosscourt'],
      ballStrikeX: clampedBallX,
      playerPosX,
      playerPosZ: basePlayerZ,
    };
  }

  const rareRunAroundBackhand = Math.random() < 0.05;
  if (rareRunAroundBackhand) {
    const strikeX = Math.max(0.85, clampedBallX);
    const playerPosX = Math.min(6.35, strikeX + 0.85 + randomLateralJitter);
    return {
      stance: 'inside_backhand',
      movedAroundBall: true,
      isRare: true,
      label: 'Run-Around Backhand (Rare)',
      movementNote: 'Rare step-around on the right — wide left diagonal, middle, or straight right open',
      availableDirections: ['inside_out', 'middle', 'inside_in'],
      ballStrikeX: strikeX,
      playerPosX,
      playerPosZ: basePlayerZ,
    };
  }

  const playerPosX = Math.max(-5.6, Math.min(6.2, clampedBallX - 0.42 + randomLateralJitter));
  return {
    stance: 'standard_forehand',
    movedAroundBall: false,
    isRare: false,
    label: 'Standard Forehand',
    movementNote: 'Stayed in forehand stance — diagonal left, middle, or straight right open',
    availableDirections: ['crosscourt', 'middle', 'down_the_line'],
    ballStrikeX: clampedBallX,
    playerPosX,
    playerPosZ: basePlayerZ,
  };
}

/**
 * Single source of truth for rally shot directional geometry.
 */
export function resolveShotDirectionGeometry(
  direction: ShotDirection,
  fromX: number,
  isAI: boolean,
  handedness: 'Right-handed' | 'Left-handed' = 'Right-handed'
): {
  strikeX: number;
  targetCenterX: number;
  laneHalfWidth: number;
  isWideAngle: boolean;
} {
  const naturalInsideSign = isAI
    ? handedness === 'Right-handed'
      ? 1
      : -1
    : handedness === 'Right-handed'
      ? -1
      : 1;

  const currentSideSign = Math.abs(fromX) < 0.55 ? naturalInsideSign : fromX >= 0 ? 1 : -1;

  if (direction === 'middle') {
    return {
      strikeX: fromX,
      targetCenterX: 0,
      laneHalfWidth: 0.95,
      isWideAngle: false,
    };
  }

  if (direction === 'crosscourt') {
    return {
      strikeX: fromX,
      targetCenterX: -currentSideSign * 2.95,
      laneHalfWidth: 0.95,
      isWideAngle: false,
    };
  }

  if (direction === 'down_the_line') {
    return {
      strikeX: fromX,
      targetCenterX: currentSideSign * 3.35,
      laneHalfWidth: 0.72,
      isWideAngle: false,
    };
  }

  const insideOriginSign = Math.abs(fromX) < 0.55 ? naturalInsideSign : fromX >= 0 ? 1 : -1;
  const strikeX =
    Math.abs(fromX) < 0.55
      ? insideOriginSign * Math.max(0.95, Math.abs(fromX) + 0.4)
      : fromX;

  if (direction === 'inside_out') {
    return {
      strikeX,
      targetCenterX: -insideOriginSign * 3.68,
      laneHalfWidth: 0.44,
      isWideAngle: true,
    };
  }

  return {
    strikeX,
    targetCenterX: insideOriginSign * 3.58,
    laneHalfWidth: 0.48,
    isWideAngle: false,
  };
}

/**
 * Executes a pre-set opponent serve from the move library (zero AI),
 * honoring the opponent's Match Quick Guide serve placement percentages.
 */
export function generateAIServe(
  opponent: AIOpponentProfile,
  side: CourtSide,
  serveAttempt: 1 | 2 = 1,
  returnPosition: ReturnPosition = 'standard',
  preferredServeId?: string,
  surface: CourtSurfaceType = 'hard'
): {
  zone: ServeZone;
  flight: ActiveBallFlight;
  outcome: RandomizedShotOutcome;
  reactionWindowMs: number;
  aiStartX: number;
  receiverStartX: number;
  isServeAndVolley: boolean;
  presetName: string;
} {
  const surfaceProfile = getSurfaceGameplayProfile(surface);
  const preset = selectPresetOpponentServe(opponent, serveAttempt, preferredServeId);
  const { zone, depth, speedBucket, playType } = preset;

  const speedMph = Math.max(
    75,
    Math.min(152, Math.round(opponent.avgFirstServeMph + preset.speedOffsetMph))
  );

  const aiStartX = side === 'deuce' ? -1.05 : 1.05;
  const receiverStartX = side === 'deuce' ? 3.15 : -3.15;

  // Exact pre-set target x inside the near service box
  const sign = side === 'deuce' ? 1 : -1;
  let bounceX = 2.05 * sign;
  if (zone === 'down_the_t') bounceX = (0.38 + preset.bounceXNorm * 0.45) * sign;
  if (zone === 'middle') bounceX = (1.75 + preset.bounceXNorm * 0.55) * sign;
  if (zone === 'out_wide') bounceX = (3.3 + preset.bounceXNorm * 0.58) * sign;

  const isError = Math.random() < preset.faultRate;
  // Serve & Volley frequency adapts to surface (rare on clay, frequent on grass)
  const baseSVChance = serveAttempt === 1 ? 0.22 : 0.14;
  const svChance = Math.min(0.62, baseSVChance * surfaceProfile.serveAndVolleyMult);
  const isServeAndVolley = !isError && Math.random() < svChance;

  const baseBounceZ =
    depth === 'short' ? -4.65 : depth === 'long' ? -5.85 : -5.3;
  const bounceZ = isError ? -7.15 : baseBounceZ + preset.bounceZOffset;

  const endX =
    bounceX +
    (zone === 'out_wide' ? 1.45 * sign : zone === 'down_the_t' ? 0.1 * sign : 0.2 * sign);
  const baseEndZ = returnPosition === 'up' ? -10.35 : returnPosition === 'deep' ? -13.75 : -11.95;
  const endZ = Math.max(-15.25, Math.min(-9.4, baseEndZ - surfaceProfile.stanceDepthOffset));

  const start: Vec3 = { x: aiStartX, y: 2.68, z: 11.75 };
  const bounce: Vec3 = { x: bounceX, y: 0, z: bounceZ };
  const endY = Math.max(0.74, Math.min(1.42, 1.05 + surfaceProfile.contactYOffset));
  const end: Vec3 = { x: endX, y: endY, z: endZ };

  const physics = computeShotPhysics(start, bounce, end, speedMph, playType, true, surface);

  const flight: ActiveBallFlight = {
    actor: 'ai',
    start,
    bounce,
    end,
    peakHeight: physics.peakHeight,
    elapsedMs: 0,
    durationMs: physics.durationMs,
    bounceTimeMs: physics.bounceTimeMs,
    postBounceTimeMs: physics.postBounceTimeMs,
    postBounceSpeedMph: physics.postBounceSpeedMph,
    postBounceHeightMult: physics.postBounceHeightMult,
    dragFactor: physics.dragFactor,
    isServe: true,
    hasBounced: false,
    speedMph,
    label: `${opponent.name} · ${preset.name} (${SERVE_ZONE_LABELS[zone]})`,
  };

  return {
    zone,
    flight,
    outcome: {
      direction: zone,
      depth,
      speedBucket,
      speedMph,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceTimeMs: physics.postBounceTimeMs,
      playType,
      isWinner: false,
      isError,
    },
    reactionWindowMs: physics.reactionWindowMs,
    aiStartX,
    receiverStartX,
    isServeAndVolley,
    presetName: preset.name,
  };
}

/**
 * Computes the probability of an outright service ace when the user's computer is receiving,
 * scaled distinctly by opponent style of play (e.g. Big-Serve Attacker vs Precision Counterpuncher),
 * serve placement, speed, 1st/2nd serve attempt, and return positioning.
 */
export function getOpponentServeAceChance(
  opponent: AIOpponentProfile,
  zone: ServeZone,
  speedBucket: ShotSpeedBucket,
  speedMph: number,
  serveAttempt: 1 | 2,
  returnPosition: ReturnPosition,
  surface: CourtSurfaceType = 'hard'
): number {
  const surfaceProfile = getSurfaceGameplayProfile(surface);
  const styleFactor = opponent.aceFactor;

  // Body (middle) serves almost never produce outright aces except rare 135+ mph cannons
  if (zone === 'middle') {
    if (serveAttempt === 1 && speedBucket === 'fast' && speedMph >= 135 && styleFactor >= 1.5) {
      return 0.03 * surfaceProfile.aceChanceMult;
    }
    return 0;
  }

  // Base corner ace probability for a balanced baseline server (styleFactor = 1.0)
  const baseChance =
    speedBucket === 'fast' ? 0.14 : speedBucket === 'medium' ? 0.048 : 0.016;

  // Scale by opponent play style (Big-Serve Attacker ~1.95x, Counterpuncher ~0.28x)
  let chance = baseChance * styleFactor;

  // Signature serve placement bonus (e.g., Brooks Down the T, lefty Kovac Out Wide)
  if (opponent.preferredAceZone && zone === opponent.preferredAceZone) {
    chance *= 1.18;
  }

  // Extra pace bonus for 130+ mph deliveries
  if (speedMph >= 130) {
    chance += (speedMph - 129) * 0.0045;
  }

  // 2nd serves have far fewer aces across all archetypes
  if (serveAttempt === 2) {
    chance *= 0.32;
  }

  // Return depth adjustment: standing deep covers more court, stepping up risks more aces
  const depthMult = returnPosition === 'deep' ? 0.72 : returnPosition === 'up' ? 1.25 : 1.0;
  chance *= depthMult;

  // Surface impact: Clay drastically reduces aces; Grass rewards big serves with more aces
  chance *= surfaceProfile.aceChanceMult;

  return Math.max(0, Math.min(0.48, chance));
}

export interface ShotErrorProfile {
  errorChance: number;
  errorPct: number;
  isMiddle: boolean;
  computerReactNote: string;
}

/**
 * Single source of truth for unforced error probability across Serve, Return, and Groundstroke dictation.
 * - Speed: Fast raises error risk; Slow lowers it.
 * - Direction: Aiming Middle lowers error risk, but lets the computer react more easily.
 * - Return Depth (serve returns only): Inside baseline adds +6% error (early contact),
 *   At baseline is standard (+0%), Behind baseline reduces error by -3% (more tracking time).
 */
export function getShotErrorChance(
  kind: ShotContextKind,
  tactic: TacticStyle,
  direction: ShotDirection | ServeZone,
  returnPosition?: ReturnPosition,
  surface: CourtSurfaceType = 'hard'
): ShotErrorProfile {
  const isMiddle = direction === 'middle';
  const surfaceProfile = getSurfaceGameplayProfile(surface);

  let base = 0.07;
  if (kind === 'serve') {
    if (tactic === 'fast') {
      base = isMiddle ? 0.1 : 0.18;
    } else {
      base = isMiddle ? 0.02 : 0.05;
    }
  } else if (kind === 'volley') {
    if (tactic === 'fast') {
      base = isMiddle ? 0.12 : 0.21;
    } else {
      base = isMiddle ? 0.03 : 0.08;
    }
  } else {
    // Groundstroke or Return (clay slows bounce for higher rally consistency; grass skids fast)
    if (tactic === 'fast') {
      base = isMiddle ? 0.11 : 0.2;
    } else {
      base = isMiddle ? 0.03 : 0.07;
    }
    base *= surfaceProfile.groundstrokeErrorMult;
  }

  if (kind === 'return' && returnPosition) {
    if (returnPosition === 'up') {
      base += 0.06;
    } else if (returnPosition === 'deep') {
      base = Math.max(0.02, base - 0.03);
    }
  }

  const errorChance = Math.max(0.02, Math.min(0.45, base));
  return {
    errorChance,
    errorPct: Math.round(errorChance * 100),
    isMiddle,
    computerReactNote: isMiddle ? 'Safer · Opponent can react' : 'Corner target · higher risk',
  };
}

/**
 * Generates a Player serve (for Player service games) using real flight physics.
 */
export function generatePlayerServe(
  zone: ServeZone,
  tactic: TacticStyle,
  side: CourtSide,
  aiReturnZ = 12.2,
  surface: CourtSurfaceType = 'hard'
): {
  flight: ActiveBallFlight;
  outcome: RandomizedShotOutcome;
  playerStartX: number;
  aiStartX: number;
  aiGuessedZone: ServeZone;
} {
  const surfaceProfile = getSurfaceGameplayProfile(surface);
  const depth = pickRandom(DEPTH_OPTIONS);
  const speedBucket: ShotSpeedBucket = tactic === 'fast' ? 'fast' : 'slow';
  const speedMph =
    tactic === 'fast'
      ? Math.round(130 + (Math.random() * 12 - 6))
      : Math.round(95 + (Math.random() * 14 - 7));

  const playerStartX = side === 'deuce' ? 1.05 : -1.05;
  // Shade AI returner closer to the singles sideline (±4.115 m)
  const aiStartX = side === 'deuce' ? -3.15 : 3.15;

  // Player serves into far box: Deuce -> far left (negative x), Ad -> far right (positive x)
  const sign = side === 'deuce' ? -1 : 1;
  let bounceX = 2.05 * sign;
  if (zone === 'down_the_t') bounceX = (0.38 + Math.random() * 0.45) * sign;
  if (zone === 'middle') bounceX = (1.75 + Math.random() * 0.55) * sign;
  if (zone === 'out_wide') bounceX = (3.3 + Math.random() * 0.58) * sign;

  const bounceZ =
    depth === 'short'
      ? 4.0 + Math.random() * 0.7
      : depth === 'long'
        ? 5.5 + Math.random() * 0.65
        : 4.8 + Math.random() * 0.65;

  const errorProfile = getShotErrorChance('serve', tactic, zone, undefined, surface);
  const isError = Math.random() < errorProfile.errorChance;

  // A middle serve can NEVER be an ace if the returner reacts Middle.
  // Surface ace multiplier: far fewer aces on Clay, markedly more aces on Grass.
  let aiGuessedZone: ServeZone = zone;
  let isWinner = false;
  if (!isError) {
    if (errorProfile.isMiddle) {
      const oppGuessSideChance = (tactic === 'fast' ? 0.12 : 0.04) * surfaceProfile.aceChanceMult;
      if (Math.random() < oppGuessSideChance) {
        aiGuessedZone = Math.random() < 0.5 ? 'down_the_t' : 'out_wide';
        isWinner = true;
      } else {
        aiGuessedZone = 'middle';
        isWinner = false;
      }
    } else {
      const cornerAceChance = Math.min(
        0.56,
        (tactic === 'fast' ? 0.34 : 0.1) * surfaceProfile.aceChanceMult
      );
      if (Math.random() < cornerAceChance) {
        aiGuessedZone =
          Math.random() < 0.55
            ? zone === 'down_the_t'
              ? 'out_wide'
              : 'down_the_t'
            : 'middle';
        isWinner = true;
      }
    }
  }

  const endX = bounceX + (zone === 'out_wide' ? 1.4 * sign : 0.2 * sign);
  const playType: PlayExecutionType = tactic === 'fast' ? 'Flat Drive' : 'Heavy Topspin';

  const start: Vec3 = { x: playerStartX, y: 2.65, z: -11.75 };
  const bounce: Vec3 = { x: bounceX, y: 0, z: isError ? 6.85 : bounceZ };
  const endY = Math.max(0.74, Math.min(1.42, 1.05 + surfaceProfile.contactYOffset));
  const end: Vec3 = { x: endX, y: endY, z: aiReturnZ };

  const physics = computeShotPhysics(start, bounce, end, speedMph, playType, true, surface);

  return {
    flight: {
      actor: 'player',
      start,
      bounce,
      end,
      peakHeight: physics.peakHeight,
      elapsedMs: 0,
      durationMs: physics.durationMs,
      bounceTimeMs: physics.bounceTimeMs,
      postBounceTimeMs: physics.postBounceTimeMs,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceHeightMult: physics.postBounceHeightMult,
      dragFactor: physics.dragFactor,
      isServe: true,
      hasBounced: false,
      speedMph,
      label: `Your Serve · ${SERVE_ZONE_LABELS[zone]}`,
    },
    outcome: {
      direction: zone,
      depth,
      speedBucket,
      speedMph,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceTimeMs: physics.postBounceTimeMs,
      playType,
      tactic,
      errorChancePct: errorProfile.errorPct,
      isWinner,
      isError,
    },
    playerStartX,
    aiStartX,
    aiGuessedZone,
  };
}

/**
 * Generates a Player groundstroke or serve return when the user has Dictation of Play.
 * Uses true directional geometry, transparent speed/direction/return-depth error probabilities,
 * and allows the computer higher chance to react when aiming Middle.
 */
export function generatePlayerDictatedShot(
  direction: ShotDirection,
  tactic: TacticStyle,
  fromPos: Vec3,
  aiCurrentX: number,
  attackBonus = false,
  shotKind: 'return' | 'groundstroke' | 'volley' = 'groundstroke',
  returnPosition?: ReturnPosition,
  targetAtNet = false,
  surface: CourtSurfaceType = 'hard'
): { flight: ActiveBallFlight; outcome: RandomizedShotOutcome } {
  const surfaceProfile = getSurfaceGameplayProfile(surface);
  const isVolley = shotKind === 'volley';
  const depth: ShotDepth = isVolley ? (Math.random() < 0.65 ? 'short' : 'mid') : pickRandom(DEPTH_OPTIONS);
  const speedBucket: ShotSpeedBucket = tactic === 'fast' ? 'fast' : 'slow';
  const playType: PlayExecutionType = isVolley
    ? 'Net Volley'
    : direction === 'middle'
      ? pickRandom(ALL_PLAY_TYPES.filter((p) => p !== 'Sharp Angle'))
      : pickRandom(ALL_PLAY_TYPES);

  const speedMph = isVolley
    ? tactic === 'fast'
      ? Math.round(86 + (Math.random() * 12 - 6))
      : Math.round(56 + (Math.random() * 10 - 5))
    : tactic === 'fast'
      ? Math.round(104 + (Math.random() * 16 - 8))
      : Math.round(64 + (Math.random() * 12 - 6));

  const geom = resolveShotDirectionGeometry(direction, fromPos.x, false, 'Right-handed');
  const jitter = (Math.random() * 2 - 1) * geom.laneHalfWidth * 0.45;
  const targetX = Math.max(-3.92, Math.min(3.92, geom.targetCenterX + jitter));

  // Inside-Out wide diagonal angle naturally lands slightly wider/sharper than deep central rallies
  const baseShortZ = isVolley ? 4.3 : geom.isWideAngle ? 4.4 : 4.9;
  const baseLongZ = geom.isWideAngle ? 9.1 : 9.7;
  const bounceZ = isVolley
    ? depth === 'short'
      ? 4.2 + Math.random() * 1.8
      : 6.2 + Math.random() * 2.0
    : depth === 'short'
      ? baseShortZ + Math.random() * 2.0
      : depth === 'long'
        ? baseLongZ + Math.random() * 1.8
        : 7.0 + Math.random() * 2.0;

  const aiStretch = Math.abs(targetX - aiCurrentX);
  const errorProfile = getShotErrorChance(shotKind, tactic, direction, returnPosition, surface);
  const isError = Math.random() < errorProfile.errorChance;

  // Aiming Middle lowers error risk, but gives the computer a clear chance to react & stay in the rally
  let winnerChance = isVolley
    ? errorProfile.isMiddle
      ? tactic === 'fast'
        ? 0.14
        : 0.04
      : tactic === 'fast'
        ? 0.42
        : 0.18
    : errorProfile.isMiddle
      ? tactic === 'fast'
        ? 0.1
        : 0.03
      : tactic === 'fast'
        ? 0.34
        : 0.1;

  if (!errorProfile.isMiddle) {
    if (depth === 'long' || depth === 'short') winnerChance += 0.07;
    if (aiStretch > 4.2) winnerChance += 0.16;
    if (attackBonus) winnerChance += 0.15;
  } else if (attackBonus && tactic === 'fast') {
    winnerChance += 0.05;
  }

  // Surface impact on point length: Clay extends groundstroke rallies; Grass rewards winners earlier
  if (!isVolley) {
    winnerChance *= surfaceProfile.groundstrokeWinnerMult;
  }

  // If opponent is waiting at the net, let the volley exchange happen more frequently unless extreme corner
  if (targetAtNet && !isVolley) {
    winnerChance *= 0.55;
  }

  const isWinner = !isError && Math.random() < Math.min(0.82, winnerChance);

  const finalBounceZ = isError ? 12.65 : bounceZ;
  const isAngled =
    direction !== 'middle' &&
    (geom.isWideAngle || direction === 'crosscourt' || playType === 'Sharp Angle' || isVolley);
  const hasTopspinKick = playType === 'Heavy Topspin' || playType === 'Sharp Angle';
  const lateralCarryFactor =
    direction === 'middle' ? 0.12 : isAngled ? (hasTopspinKick ? 0.44 : 0.3) : 0.16;
  const extraTopspinAngle =
    isAngled && hasTopspinKick ? Math.sign(targetX || 1) * (0.45 + Math.random() * 0.45) : 0;
  const defaultEndX = Math.max(
    -6.3,
    Math.min(6.3, targetX + (targetX - geom.strikeX) * lateralCarryFactor + extraTopspinAngle)
  );
  const defaultEndZ = isWinner
    ? 13.6 + Math.max(0, surfaceProfile.stanceDepthOffset) * 0.7
    : computeRealisticContactZ(finalBounceZ, depth, speedBucket, 1, surface);

  const interceptAtNet = targetAtNet && !isError && !isWinner;
  const contactY = Math.max(0.74, Math.min(1.42, 1.0 + surfaceProfile.contactYOffset));
  const start: Vec3 = {
    x: geom.strikeX,
    y: isVolley ? 1.32 : contactY,
    z: isVolley ? Math.max(-4.5, Math.min(-2.1, fromPos.z)) : fromPos.z,
  };
  const bounce: Vec3 = { x: targetX, y: 0, z: finalBounceZ };
  const end: Vec3 = interceptAtNet
    ? { x: Math.max(-3.7, Math.min(3.7, targetX * 0.85)), y: 1.32, z: 2.85 }
    : { x: defaultEndX, y: contactY, z: defaultEndZ };

  const physics = computeShotPhysics(
    start,
    interceptAtNet ? { x: end.x, y: 0, z: end.z } : bounce,
    end,
    speedMph,
    playType,
    false,
    surface
  );
  const durationMs = interceptAtNet ? Math.max(290, physics.bounceTimeMs) : physics.durationMs;

  return {
    flight: {
      actor: 'player',
      start,
      bounce,
      end,
      peakHeight: isVolley ? Math.min(1.62, physics.peakHeight) : physics.peakHeight,
      elapsedMs: 0,
      durationMs,
      bounceTimeMs: interceptAtNet ? durationMs : physics.bounceTimeMs,
      postBounceTimeMs: interceptAtNet ? 0 : physics.postBounceTimeMs,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceHeightMult: physics.postBounceHeightMult,
      dragFactor: physics.dragFactor,
      isServe: false,
      isVolley,
      noBounce: interceptAtNet,
      hasBounced: false,
      speedMph,
      label: isVolley
        ? `You · ${tactic === 'fast' ? 'Fast' : 'Slow'} Volley (${DIRECTION_LABELS[direction]})`
        : `You · ${tactic === 'fast' ? 'Fast' : 'Slow'} ${DIRECTION_LABELS[direction]}`,
    },
    outcome: {
      direction,
      depth,
      speedBucket,
      speedMph,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceTimeMs: physics.postBounceTimeMs,
      playType,
      tactic,
      errorChancePct: errorProfile.errorPct,
      isWinner,
      isError,
    },
  };
}

/**
 * Executes a pre-set auto-play rally move for the user's character from the pre-set move library (zero AI).
 */
export function generateAutoPlayerShot(
  fromPos: Vec3,
  aiCurrentX: number,
  shotKind: 'return' | 'groundstroke' | 'volley' = 'groundstroke',
  returnPosition?: ReturnPosition,
  preferredMoveId?: string,
  targetAtNet = false,
  surface: CourtSurfaceType = 'hard'
): { flight: ActiveBallFlight; outcome: RandomizedShotOutcome; presetName: string } {
  const surfaceProfile = getSurfaceGameplayProfile(surface);
  const isVolley = shotKind === 'volley';
  const preset = selectPresetPlayerAutoMove(shotKind === 'return' ? 'return' : 'groundstroke', preferredMoveId);
  const { direction, tactic, depth: presetDepth, speedBucket: presetSpeedBucket } = preset;
  const depth: ShotDepth = isVolley ? (Math.random() < 0.65 ? 'short' : 'mid') : presetDepth;
  const speedBucket: ShotSpeedBucket = isVolley ? (tactic === 'fast' ? 'fast' : 'slow') : presetSpeedBucket;
  const playType: PlayExecutionType = isVolley ? 'Net Volley' : preset.playType;
  const speedMph = isVolley
    ? tactic === 'fast'
      ? Math.round(82 + (Math.random() * 10 - 5))
      : Math.round(56 + (Math.random() * 8 - 4))
    : preset.speedMph;

  const geom = resolveShotDirectionGeometry(direction, fromPos.x, false, 'Right-handed');
  const targetX = Math.max(-3.92, Math.min(3.92, geom.targetCenterX + preset.laneOffset * geom.laneHalfWidth));

  const baseShortZ = geom.isWideAngle ? 5.2 : 5.6;
  const baseLongZ = geom.isWideAngle ? 9.8 : 10.2;
  const baseBounceZ = depth === 'short' ? baseShortZ : depth === 'long' ? baseLongZ : 7.8;
  const bounceZ = isVolley
    ? 4.4 + Math.random() * 3.0
    : Math.max(4.4, Math.min(11.3, baseBounceZ + preset.bounceZAdjust));

  let errorChance = isVolley
    ? tactic === 'fast'
      ? 0.14
      : 0.05
    : preset.errorRate * surfaceProfile.groundstrokeErrorMult;
  if (shotKind === 'return' && returnPosition === 'up') errorChance += 0.04;
  else if (shotKind === 'return' && returnPosition === 'deep') errorChance = Math.max(0.02, errorChance - 0.02);

  const isError = Math.random() < errorChance;
  const aiStretch = Math.abs(targetX - aiCurrentX);
  const isMiddle = direction === 'middle';
  let winnerChance = isMiddle ? 0.03 : isVolley ? 0.28 : preset.winnerBonus;
  if (!isMiddle && aiStretch > 4.2) winnerChance += 0.1;
  if (!isVolley) winnerChance *= surfaceProfile.groundstrokeWinnerMult;
  if (targetAtNet && !isVolley) winnerChance *= 0.5;
  const isWinner = !isError && Math.random() < Math.min(0.45, winnerChance);

  const finalBounceZ = isError ? 12.65 : bounceZ;
  const isAngled =
    direction !== 'middle' &&
    (geom.isWideAngle || direction === 'crosscourt' || playType === 'Sharp Angle' || isVolley);
  const hasTopspinKick = playType === 'Heavy Topspin' || playType === 'Sharp Angle';
  const lateralCarryFactor =
    direction === 'middle' ? 0.12 : isAngled ? (hasTopspinKick ? 0.42 : 0.28) : 0.16;
  const extraTopspinAngle = isAngled && hasTopspinKick ? Math.sign(targetX || 1) * 0.55 : 0;
  const defaultEndX = Math.max(
    -6.3,
    Math.min(6.3, targetX + (targetX - geom.strikeX) * lateralCarryFactor + extraTopspinAngle)
  );
  const defaultEndZ = isWinner
    ? 13.6 + Math.max(0, surfaceProfile.stanceDepthOffset) * 0.7
    : computeRealisticContactZ(finalBounceZ, depth, speedBucket, 1, surface);

  const interceptAtNet = targetAtNet && !isError && !isWinner;
  const contactY = Math.max(0.74, Math.min(1.42, 1.0 + surfaceProfile.contactYOffset));
  const start: Vec3 = {
    x: geom.strikeX,
    y: isVolley ? 1.32 : contactY,
    z: isVolley ? Math.max(-4.5, Math.min(-2.1, fromPos.z)) : fromPos.z,
  };
  const bounce: Vec3 = { x: targetX, y: 0, z: finalBounceZ };
  const end: Vec3 = interceptAtNet
    ? { x: Math.max(-3.7, Math.min(3.7, targetX * 0.85)), y: 1.32, z: 2.85 }
    : { x: defaultEndX, y: contactY, z: defaultEndZ };

  const physics = computeShotPhysics(
    start,
    interceptAtNet ? { x: end.x, y: 0, z: end.z } : bounce,
    end,
    speedMph,
    playType,
    false,
    surface
  );
  const durationMs = interceptAtNet ? Math.max(290, physics.bounceTimeMs) : physics.durationMs;

  return {
    flight: {
      actor: 'player',
      start,
      bounce,
      end,
      peakHeight: isVolley ? Math.min(1.62, physics.peakHeight) : physics.peakHeight,
      elapsedMs: 0,
      durationMs,
      bounceTimeMs: interceptAtNet ? durationMs : physics.bounceTimeMs,
      postBounceTimeMs: interceptAtNet ? 0 : physics.postBounceTimeMs,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceHeightMult: physics.postBounceHeightMult,
      dragFactor: physics.dragFactor,
      isServe: false,
      isVolley,
      noBounce: interceptAtNet,
      hasBounced: false,
      speedMph,
      label: isVolley ? `Auto · Net Volley` : `Auto · ${preset.name}`,
    },
    outcome: {
      direction,
      depth,
      speedBucket,
      speedMph,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceTimeMs: physics.postBounceTimeMs,
      playType,
      tactic,
      errorChancePct: Math.round(errorChance * 100),
      isWinner,
      isError,
    },
    presetName: isVolley ? 'Net Volley' : preset.name,
  };
}

/**
 * Generates a defensive return when the player reacted poorly/late.
 * Respects chosen Fast vs Slow ball speed and return depth error impact on serve returns.
 */
export function generatePlayerDefensiveBlock(
  fromPos: Vec3,
  tactic: TacticStyle = 'slow',
  returnPosition?: ReturnPosition,
  targetAtNet = false
): {
  flight: ActiveBallFlight;
  outcome: RandomizedShotOutcome;
} {
  const depth = pickRandom(DEPTH_OPTIONS);
  const speedBucket: ShotSpeedBucket = tactic === 'fast' ? 'fast' : 'slow';
  const speedMph =
    tactic === 'fast'
      ? Math.round(88 + (Math.random() * 12 - 6))
      : Math.round(60 + (Math.random() * 10 - 5));
  const targetX = (Math.random() - 0.5) * 2.8;
  let errorChance = tactic === 'fast' ? 0.16 : 0.04;
  if (returnPosition === 'up') errorChance += 0.06;
  else if (returnPosition === 'deep') errorChance = Math.max(0.02, errorChance - 0.02);
  const isError = Math.random() < errorChance;
  const bounceZ = isError
    ? 12.65
    : depth === 'short'
      ? 5.2 + Math.random() * 1.4
      : depth === 'long'
        ? 8.8 + Math.random() * 1.4
        : 7.0 + Math.random() * 1.3;

  const interceptAtNet = targetAtNet && !isError;
  const playType: PlayExecutionType = tactic === 'fast' ? 'Flat Drive' : 'Deep Loop';
  const start: Vec3 = { x: fromPos.x, y: 0.95, z: fromPos.z };
  const bounce: Vec3 = { x: targetX, y: 0, z: bounceZ };
  const endZ = computeRealisticContactZ(bounceZ, depth, speedBucket, 1);
  const end: Vec3 = interceptAtNet
    ? { x: Math.max(-3.2, Math.min(3.2, targetX)), y: 1.32, z: 2.85 }
    : { x: targetX * 1.15, y: 1.05, z: endZ };

  const physics = computeShotPhysics(
    start,
    interceptAtNet ? { x: end.x, y: 0, z: end.z } : bounce,
    end,
    speedMph,
    playType,
    false
  );
  const durationMs = interceptAtNet ? Math.max(300, physics.bounceTimeMs) : physics.durationMs;

  return {
    flight: {
      actor: 'player',
      start,
      bounce,
      end,
      peakHeight: tactic === 'fast' ? physics.peakHeight : Math.max(2.3, physics.peakHeight),
      elapsedMs: 0,
      durationMs,
      bounceTimeMs: interceptAtNet ? durationMs : physics.bounceTimeMs,
      dragFactor: physics.dragFactor,
      isServe: false,
      noBounce: interceptAtNet,
      hasBounced: false,
      speedMph,
      label: tactic === 'fast' ? 'You · Fast Counter Return' : 'You · Slow Defensive Block',
    },
    outcome: {
      direction: 'crosscourt',
      depth,
      speedBucket,
      speedMph,
      playType,
      tactic,
      errorChancePct: Math.round(errorChance * 100),
      isWinner: false,
      isError,
    },
  };
}

/**
 * Executes a pre-set opponent groundstroke or net volley from the move library (zero AI),
 * honoring the opponent's Match Quick Guide tendencies and active rally playbook sequence.
 */
export function generateAIShot(
  opponent: AIOpponentProfile,
  fromPos: Vec3,
  aiHasDictation: boolean,
  favorShortBall = false,
  fromNetVolley = false,
  preferredMoveId?: string,
  targetAtNet = false,
  surface: CourtSurfaceType = 'hard'
): {
  direction: ShotDirection;
  groundstroke: GroundstrokeType;
  flight: ActiveBallFlight;
  outcome: RandomizedShotOutcome;
  reactionWindowMs: number;
  presetName: string;
} {
  const surfaceProfile = getSurfaceGameplayProfile(surface);
  const preset = selectPresetOpponentMove(
    opponent,
    aiHasDictation,
    favorShortBall,
    preferredMoveId
  );
  const { direction, groundstroke, depth: presetDepth, speedBucket: presetSpeedBucket } = preset;
  const depth: ShotDepth = fromNetVolley ? (Math.random() < 0.65 ? 'short' : 'mid') : presetDepth;
  const speedBucket: ShotSpeedBucket = fromNetVolley
    ? preset.tactic === 'fast'
      ? 'fast'
      : 'medium'
    : presetSpeedBucket;
  const playType: PlayExecutionType = fromNetVolley ? 'Net Volley' : preset.playType;
  const speedMph = fromNetVolley
    ? Math.max(66, Math.min(92, Math.round(preset.speedMph * 0.88)))
    : preset.speedMph;

  const geom = resolveShotDirectionGeometry(direction, fromPos.x, true, opponent.handedness);
  const targetX = Math.max(-3.92, Math.min(3.92, geom.targetCenterX + preset.laneOffset * geom.laneHalfWidth));

  const baseShortZ = geom.isWideAngle ? -5.1 : -5.5;
  const baseLongZ = geom.isWideAngle ? -9.6 : -10.1;
  const baseBounceZ = depth === 'short' ? baseShortZ : depth === 'long' ? baseLongZ : -7.8;
  const bounceZ = fromNetVolley
    ? -(4.4 + Math.random() * 3.4)
    : Math.max(-11.3, Math.min(-4.5, baseBounceZ + preset.bounceZAdjust));

  const effectiveErrorRate = fromNetVolley
    ? Math.max(0.06, preset.errorRate)
    : preset.errorRate * surfaceProfile.groundstrokeErrorMult;
  const isError = Math.random() < effectiveErrorRate;
  const finalBounceZ = isError ? -12.6 : bounceZ;
  const isAngled =
    direction !== 'middle' &&
    (geom.isWideAngle || direction === 'crosscourt' || playType === 'Sharp Angle' || fromNetVolley);
  const hasTopspinKick = playType === 'Heavy Topspin' || playType === 'Sharp Angle';
  const lateralCarryFactor =
    direction === 'middle' ? 0.12 : isAngled ? (hasTopspinKick ? 0.42 : 0.28) : 0.16;
  const extraTopspinAngle = isAngled && hasTopspinKick ? Math.sign(targetX || 1) * 0.55 : 0;
  const defaultEndX = Math.max(
    -6.3,
    Math.min(6.3, targetX + (targetX - geom.strikeX) * lateralCarryFactor + extraTopspinAngle)
  );
  const defaultEndZ = fromNetVolley
    ? Math.max(-12.4, Math.min(-7.2, finalBounceZ - 2.35 - surfaceProfile.stanceDepthOffset * 0.45))
    : computeRealisticContactZ(finalBounceZ, depth, speedBucket, -1, surface);

  const interceptAtNet = targetAtNet && !isError;
  const contactY = Math.max(0.74, Math.min(1.42, 1.0 + surfaceProfile.contactYOffset));
  const start: Vec3 = {
    x: geom.strikeX,
    y: fromNetVolley ? 1.32 : contactY,
    z: fromNetVolley ? Math.min(4.4, Math.max(2.1, fromPos.z)) : fromPos.z,
  };
  const bounce: Vec3 = { x: targetX, y: 0, z: finalBounceZ };
  const end: Vec3 = interceptAtNet
    ? { x: Math.max(-3.6, Math.min(3.6, targetX * 0.82)), y: 1.32, z: -2.85 }
    : { x: defaultEndX, y: contactY, z: defaultEndZ };

  const physics = computeShotPhysics(
    start,
    interceptAtNet ? { x: end.x, y: 0, z: end.z } : bounce,
    end,
    speedMph,
    playType,
    false,
    surface
  );
  const durationMs = interceptAtNet ? Math.max(300, physics.bounceTimeMs) : physics.durationMs;

  return {
    direction,
    groundstroke,
    flight: {
      actor: 'ai',
      start,
      bounce,
      end,
      peakHeight: fromNetVolley ? Math.min(1.65, physics.peakHeight) : physics.peakHeight,
      elapsedMs: 0,
      durationMs,
      bounceTimeMs: interceptAtNet ? durationMs : physics.bounceTimeMs,
      postBounceTimeMs: interceptAtNet ? 0 : physics.postBounceTimeMs,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceHeightMult: physics.postBounceHeightMult,
      dragFactor: physics.dragFactor,
      isServe: false,
      isVolley: fromNetVolley,
      noBounce: interceptAtNet,
      hasBounced: false,
      speedMph,
      label: fromNetVolley
        ? `${opponent.name} · Net Volley`
        : `${opponent.name} · ${preset.name} (${GROUNDSTROKE_LABELS[groundstroke]})`,
    },
    outcome: {
      direction,
      depth,
      speedBucket,
      speedMph,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceTimeMs: physics.postBounceTimeMs,
      playType,
      isWinner: false,
      isError,
    },
    reactionWindowMs: interceptAtNet ? durationMs : physics.reactionWindowMs,
    presetName: fromNetVolley ? 'Net Volley' : preset.name,
  };
}

export type AutomaticLobResult = 'winner' | 'deep_in_play' | 'error_long' | 'short_smash';

/**
 * Generates an automatic, occasional defensive Lob in response to a Volley.
 * Completely automatic (no user speed/direction choice) with minimal success probability (22%)
 * equally applied for both the user's character and the opponent.
 */
export function generateAutomaticLob(
  actor: 'player' | 'ai',
  fromPos: Vec3,
  netPlayerX: number,
  forceShortSmash = false
): {
  flight: ActiveBallFlight;
  outcome: RandomizedShotOutcome;
  lobResult: AutomaticLobResult;
  overheadContactPos?: Vec3;
} {
  const isPlayer = actor === 'player';
  const targetSign = isPlayer ? 1 : -1;
  const LOB_SUCCESS_CHANCE = 0.2;
  const LOB_OUT_WHEN_FAILED_CHANCE = 0.1;
  const succeeded = !forceShortSmash && Math.random() < LOB_SUCCESS_CHANCE;

  let lobResult: AutomaticLobResult;
  if (forceShortSmash) {
    lobResult = 'short_smash';
  } else if (succeeded) {
    lobResult = Math.random() < 0.65 ? 'winner' : 'deep_in_play';
  } else {
    lobResult = Math.random() < LOB_OUT_WHEN_FAILED_CHANCE ? 'error_long' : 'short_smash';
  }

  const speedMph = Math.round(45 + Math.random() * 8);
  const aimSign = netPlayerX >= 0 ? -1 : 1;
  const start: Vec3 = { x: fromPos.x, y: 0.88, z: fromPos.z };

  if (lobResult === 'short_smash') {
    // Lob stays in play over the net player and is replied with an automatic Overhead Smash
    const overheadX = Math.max(-3.1, Math.min(3.1, netPlayerX + (Math.random() * 1.1 - 0.55)));
    const overheadZ = targetSign * (3.1 + Math.random() * 2.1);
    const overheadContactPos: Vec3 = { x: overheadX, y: 2.38, z: overheadZ };
    const bounce: Vec3 = { x: overheadX, y: 0, z: targetSign * 5.2 };
    const physics = computeShotPhysics(start, { x: overheadX, y: 0, z: overheadZ }, overheadContactPos, speedMph, 'Lob', false);
    const durationMs = Math.max(760, Math.min(1080, physics.bounceTimeMs + 115));

    return {
      flight: {
        actor,
        start,
        bounce,
        end: overheadContactPos,
        peakHeight: 4.85,
        elapsedMs: 0,
        durationMs,
        bounceTimeMs: durationMs,
        postBounceTimeMs: 0,
        dragFactor: physics.dragFactor,
        isServe: false,
        isLob: true,
        noBounce: true,
        hasBounced: false,
        speedMph,
        label: isPlayer ? 'Auto (You) · Short Lob' : 'Opponent · Short Lob',
      },
      outcome: {
        direction: 'middle',
        depth: 'short',
        speedBucket: 'slow',
        speedMph,
        playType: 'Lob',
        tactic: 'slow',
        isWinner: false,
        isError: false,
      },
      lobResult,
      overheadContactPos,
    };
  }

  const isErrorLong = lobResult === 'error_long';
  const targetX = Math.max(-3.65, Math.min(3.65, aimSign * (1.2 + Math.random() * 2.1)));
  const bounceZ = isErrorLong
    ? targetSign * (12.75 + Math.random() * 0.55)
    : lobResult === 'winner'
      ? targetSign * (10.35 + Math.random() * 1.1)
      : targetSign * (9.5 + Math.random() * 1.1);

  const endX = Math.max(-4.5, Math.min(4.5, targetX + aimSign * 0.35));
  const endZ = isErrorLong
    ? targetSign * 14.3
    : lobResult === 'winner'
      ? targetSign * 13.7
      : targetSign * Math.min(12.6, Math.abs(bounceZ) + 1.9);

  const bounce: Vec3 = { x: targetX, y: 0, z: bounceZ };
  const end: Vec3 = { x: endX, y: 1.0, z: endZ };
  const physics = computeShotPhysics(start, bounce, end, speedMph, 'Lob', false);
  const durationMs = Math.max(980, Math.min(1360, physics.durationMs));
  const bounceTimeMs = Math.round(durationMs * 0.76);

  return {
    flight: {
      actor,
      start,
      bounce,
      end,
      peakHeight: isErrorLong ? 6.75 : 6.45,
      elapsedMs: 0,
      durationMs,
      bounceTimeMs,
      postBounceTimeMs: durationMs - bounceTimeMs,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      dragFactor: physics.dragFactor,
      isServe: false,
      isLob: true,
      hasBounced: false,
      speedMph,
      label: isPlayer ? 'Auto (You) · Defensive Lob' : 'Opponent · Defensive Lob',
    },
    outcome: {
      direction: targetX < -0.7 ? 'crosscourt' : targetX > 0.7 ? 'down_the_line' : 'middle',
      depth: 'long',
      speedBucket: 'slow',
      speedMph,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceTimeMs: durationMs - bounceTimeMs,
      playType: 'Lob',
      tactic: 'slow',
      isWinner: lobResult === 'winner',
      isError: isErrorLong,
    },
    lobResult,
  };
}

/**
 * Generates an explosive automatic Overhead Smash winner when an opponent's lob falls short.
 */
export function generateOverheadSmashFlight(
  actor: 'player' | 'ai',
  fromPos: Vec3,
  defenderCurrentX: number
): {
  flight: ActiveBallFlight;
  openSideLabel: 'Left' | 'Right';
} {
  const isPlayer = actor === 'player';
  const openSign = defenderCurrentX >= 0 ? -1 : 1;
  const targetX = openSign * (2.65 + Math.random() * 0.95);
  const openSideLabel: 'Left' | 'Right' = targetX < 0 ? 'Left' : 'Right';
  const speedMph = Math.round(106 + Math.random() * 12);

  const start: Vec3 = { x: fromPos.x, y: 2.38, z: fromPos.z };
  const bounceZ = isPlayer ? 6.1 + Math.random() * 2.1 : -(6.1 + Math.random() * 2.1);
  const bounce: Vec3 = { x: targetX, y: 0, z: bounceZ };
  const endX = Math.max(-5.8, Math.min(5.8, targetX + openSign * 1.15));
  const endZ = isPlayer ? 13.4 : -13.4;
  const end: Vec3 = { x: endX, y: 1.55, z: endZ };

  const physics = computeShotPhysics(start, bounce, end, speedMph, 'Overhead Smash', false);

  return {
    flight: {
      actor,
      start,
      bounce,
      end,
      peakHeight: 2.4,
      elapsedMs: 0,
      durationMs: Math.max(370, physics.durationMs),
      bounceTimeMs: Math.max(220, physics.bounceTimeMs),
      postBounceTimeMs: physics.postBounceTimeMs,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      dragFactor: physics.dragFactor,
      isServe: false,
      isVolley: true,
      hasBounced: false,
      speedMph,
      label: isPlayer
        ? `You · Overhead Smash (${openSideLabel})`
        : `Opponent · Overhead Smash (${openSideLabel})`,
    },
    openSideLabel,
  };
}

/**
 * Generates an animated Open-Court Volley winner flight directed far away from
 * where the opposing character is standing so they visibly cannot reach it.
 */
export function generateVolleyWinnerFlight(
  actor: 'player' | 'ai',
  fromPos: Vec3,
  opponentCurrentX: number,
  preferredSideSign?: -1 | 1
): {
  flight: ActiveBallFlight;
  openSideLabel: 'Left' | 'Right';
  targetX: number;
} {
  // Aim squarely inside the open side of the opposing singles court (sideline ±4.115m)
  // far away from where the opponent is positioned so the in-court landing is unmistakable.
  const defaultOpenSign: -1 | 1 = opponentCurrentX >= 0 ? -1 : 1;
  const openSign: -1 | 1 =
    preferredSideSign && Math.abs(preferredSideSign * 3.2 - opponentCurrentX) >= 2.8
      ? preferredSideSign
      : defaultOpenSign;
  const targetX = openSign * (2.75 + Math.random() * 0.78);
  const openSideLabel: 'Left' | 'Right' = targetX < 0 ? 'Left' : 'Right';
  const speedMph = Math.round(78 + Math.random() * 12);

  const isPlayer = actor === 'player';
  const targetSign = isPlayer ? 1 : -1;
  const start: Vec3 = {
    x: fromPos.x,
    y: isPlayer ? 1.28 : 1.3,
    z: isPlayer ? Math.max(-4.5, Math.min(-2.1, fromPos.z)) : Math.min(4.5, Math.max(2.1, fromPos.z)),
  };
  const bounceZ = targetSign * (5.2 + Math.random() * 2.5);
  const bounce: Vec3 = { x: targetX, y: 0, z: bounceZ };
  const endX = Math.max(-4.45, Math.min(4.45, targetX + openSign * 0.85));
  const endZ = targetSign * (Math.abs(bounceZ) + 3.1 + Math.random() * 0.9);
  const end: Vec3 = { x: endX, y: 0.72, z: endZ };

  const physics = computeShotPhysics(start, bounce, end, speedMph, 'Sharp Angle', false);
  const durationMs = Math.max(590, physics.durationMs);
  const bounceTimeMs = Math.max(290, Math.round(durationMs * 0.56));

  return {
    flight: {
      actor,
      start,
      bounce,
      end,
      peakHeight: Math.min(1.56, physics.peakHeight),
      elapsedMs: 0,
      durationMs,
      bounceTimeMs,
      postBounceTimeMs: durationMs - bounceTimeMs,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      dragFactor: physics.dragFactor,
      isServe: false,
      isVolley: true,
      noBounce: false,
      hasBounced: false,
      speedMph,
      label: isPlayer
        ? `You · Open-Court Volley (${openSideLabel})`
        : `Opponent · Open-Court Volley (${openSideLabel})`,
    },
    openSideLabel,
    targetX,
  };
}

/**
 * Generates a delicate Drop Volley winner that lands very short right behind the net
 * so the opposing baseline character cannot reach it in time.
 */
export function generateDropVolleyWinnerFlight(
  actor: 'player' | 'ai',
  fromPos: Vec3,
  opponentCurrentX: number,
  preferredSideSign?: -1 | 1
): {
  flight: ActiveBallFlight;
  openSideLabel: 'Left' | 'Right';
  targetX: number;
} {
  const isPlayer = actor === 'player';
  const targetSign = isPlayer ? 1 : -1;
  const openSign: -1 | 1 = preferredSideSign ?? (opponentCurrentX >= 0 ? -1 : 1);
  const targetX = openSign * (1.55 + Math.random() * 1.55);
  const openSideLabel: 'Left' | 'Right' = targetX < 0 ? 'Left' : 'Right';
  const speedMph = Math.round(33 + Math.random() * 8);

  const start: Vec3 = {
    x: fromPos.x,
    y: 1.24,
    z: isPlayer ? Math.max(-4.4, Math.min(-2.1, fromPos.z)) : Math.min(4.4, Math.max(2.1, fromPos.z)),
  };
  const bounceZ = targetSign * (1.95 + Math.random() * 1.05);
  const bounce: Vec3 = { x: targetX, y: 0, z: bounceZ };
  const endX = Math.max(-4.3, Math.min(4.3, targetX + openSign * 0.45));
  const endZ = targetSign * (Math.abs(bounceZ) + 1.25 + Math.random() * 0.45);
  const end: Vec3 = { x: endX, y: 0.28, z: endZ };

  const physics = computeShotPhysics(start, bounce, end, speedMph, 'Drop Volley', false);
  const durationMs = Math.max(600, Math.min(780, physics.durationMs));
  const bounceTimeMs = Math.round(durationMs * 0.62);

  return {
    flight: {
      actor,
      start,
      bounce,
      end,
      peakHeight: 1.44,
      elapsedMs: 0,
      durationMs,
      bounceTimeMs,
      postBounceTimeMs: durationMs - bounceTimeMs,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      dragFactor: physics.dragFactor,
      isServe: false,
      isVolley: true,
      isDropVolley: true,
      hasBounced: false,
      speedMph,
      label: isPlayer
        ? `You · Drop Volley (${openSideLabel})`
        : `Opponent · Drop Volley (${openSideLabel})`,
    },
    openSideLabel,
    targetX,
  };
}

/**
 * Generates a clean Passing Shot winner that streaks past a stationary net defender
 * down the open lane and lands deep inside the court.
 */
export function generatePassingShotWinnerFlight(
  actor: 'player' | 'ai',
  fromPos: Vec3,
  netDefenderX: number,
  preferredSideSign?: -1 | 1,
  surface: CourtSurfaceType = 'hard'
): {
  flight: ActiveBallFlight;
  openSideLabel: 'Left' | 'Right';
  targetX: number;
} {
  const isPlayer = actor === 'player';
  const targetSign = isPlayer ? 1 : -1;
  const openSign: -1 | 1 =
    preferredSideSign && Math.abs(preferredSideSign * 3.55 - netDefenderX) >= 2.2
      ? preferredSideSign
      : netDefenderX >= 0
        ? -1
        : 1;
  const targetX = openSign * (3.25 + Math.random() * 0.6);
  const openSideLabel: 'Left' | 'Right' = targetX < 0 ? 'Left' : 'Right';
  const speedMph = Math.round(92 + Math.random() * 14);

  const start: Vec3 = {
    x: fromPos.x,
    y: 1.0,
    z: fromPos.z,
  };
  const bounceZ = targetSign * (8.4 + Math.random() * 2.0);
  const bounce: Vec3 = { x: targetX, y: 0, z: bounceZ };
  const endX = Math.max(-5.6, Math.min(5.6, targetX + openSign * 0.65));
  const endZ = targetSign * 13.5;
  const end: Vec3 = { x: endX, y: 0.95, z: endZ };

  const physics = computeShotPhysics(start, bounce, end, speedMph, 'Flat Drive', false, surface);

  return {
    flight: {
      actor,
      start,
      bounce,
      end,
      peakHeight: Math.min(1.85, physics.peakHeight),
      elapsedMs: 0,
      durationMs: Math.max(460, physics.durationMs),
      bounceTimeMs: physics.bounceTimeMs,
      postBounceTimeMs: physics.postBounceTimeMs,
      postBounceSpeedMph: physics.postBounceSpeedMph,
      postBounceHeightMult: physics.postBounceHeightMult,
      dragFactor: physics.dragFactor,
      isServe: false,
      isVolley: false,
      isPassingShot: true,
      noBounce: false,
      hasBounced: false,
      speedMph,
      label: isPlayer
        ? `You · Passing Shot (${openSideLabel})`
        : `Opponent · Passing Shot (${openSideLabel})`,
    },
    openSideLabel,
    targetX,
  };
}


