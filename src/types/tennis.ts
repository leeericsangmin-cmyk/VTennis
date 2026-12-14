import type { CreativeRacketSpec } from '../data/champions';

export type ServeZone = 'down_the_t' | 'middle' | 'out_wide';

export type ShotDirection = 'crosscourt' | 'middle' | 'down_the_line' | 'inside_out' | 'inside_in';

export type GroundstrokeType =
  | 'forehand_topspin'
  | 'forehand_flat'
  | 'backhand_drive'
  | 'backhand_slice';

export type TacticStyle = 'fast' | 'slow';

export type ReturnPosition = 'up' | 'standard' | 'deep';

export type ServeStrategy = 'baseline' | 'serve_volley';

export type ShotDepth = 'short' | 'mid' | 'long';

export type ShotSpeedBucket = 'slow' | 'medium' | 'fast';

export type PlayExecutionType =
  | 'Heavy Topspin'
  | 'Flat Drive'
  | 'Skidding Slice'
  | 'Deep Loop'
  | 'Sharp Angle'
  | 'Low Chip'
  | 'Net Volley'
  | 'Drop Volley'
  | 'Lob'
  | 'Overhead Smash';

export type CourtSide = 'deuce' | 'ad';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayShotKeyframe {
  actor: 'ai' | 'player';
  label: string;
  detail: string;
  start: Vec3;
  bounce: Vec3;
  end: Vec3;
  peakHeight: number;
  durationMs: number;
  speedMph: number;
  isServe?: boolean;
}

export interface FavoritePlay {
  id: string;
  title: string;
  summary: string;
  courtSide: CourtSide;
  patternTag: string;
  aiStartX: number;
  playerStartX: number;
  shots: PlayShotKeyframe[];
}

export interface AIOpponentProfile {
  id: string;
  name: string;
  archetype: string;
  handedness: 'Right-handed' | 'Left-handed';
  rankLabel: string;
  surfaceNote: string;
  scoutingSummary: string;
  avgFirstServeMph: number;
  aceFactor: number;
  preferredAceZone?: ServeZone;
  serveTendency: Record<ServeZone, number>;
  groundstrokeLikelihood: Record<GroundstrokeType, number>;
  directionLikelihood: Record<ShotDirection, number>;
  favoritePlays: FavoritePlay[];
}

export type ShotContextKind = 'serve' | 'return' | 'groundstroke' | 'volley';

export interface RandomizedShotOutcome {
  direction: ShotDirection | ServeZone;
  depth: ShotDepth;
  speedBucket: ShotSpeedBucket;
  speedMph: number;
  postBounceSpeedMph?: number;
  postBounceTimeMs?: number;
  playType: PlayExecutionType;
  tactic?: TacticStyle;
  errorChancePct?: number;
  isWinner: boolean;
  isError: boolean;
}

export type MatchPhase =
  | 'POINT_CONFIRM'
  | 'PRE_MATCH_GREETING'
  | 'POINT_READY'
  | 'AI_SERVE_TOSS'
  | 'PLAYER_SERVE_CHOOSE'
  | 'PLAYER_SERVE_TOSS'
  | 'BALL_IN_FLIGHT'
  | 'PLAYER_DICTATE'
  | 'POINT_OVER'
  | 'POST_MATCH_HUG'
  | 'MATCH_OVER';

export type CourtSurfaceType = 'hard' | 'clay' | 'grass';

export interface CourtSurfaceSettings {
  surface: CourtSurfaceType;
  customCourtColor: string | null;
  customApronColor: string | null;
}

export interface SportsmanshipState {
  mode: 'greeting' | 'hug';
  /** Normalized progress in [0, 1] across the sportsmanship animation */
  progress: number;
}

export interface ActiveBallFlight {
  actor: 'ai' | 'player';
  start: Vec3;
  bounce: Vec3;
  end: Vec3;
  peakHeight: number;
  elapsedMs: number;
  durationMs: number;
  bounceTimeMs: number;
  postBounceTimeMs?: number;
  postBounceSpeedMph?: number;
  postBounceHeightMult?: number;
  dragFactor: number;
  isServe: boolean;
  isVolley?: boolean;
  isDropVolley?: boolean;
  isPassingShot?: boolean;
  isLob?: boolean;
  noBounce?: boolean;
  hasBounced: boolean;
  speedMph: number;
  label: string;
}

export type PlayerStrokeStance =
  | 'standard_forehand'
  | 'standard_backhand'
  | 'inside_forehand'
  | 'inside_backhand'
  | 'net_volley';

export interface PlayerStanceDecision {
  stance: PlayerStrokeStance;
  movedAroundBall: boolean;
  isRare: boolean;
  label: string;
  movementNote: string;
  availableDirections: [ShotDirection, ShotDirection, ShotDirection];
  ballStrikeX: number;
  playerPosX: number;
  playerPosZ: number;
}

export type CameraMode = 'follow' | 'first_person' | 'fixed';

export interface CourtZoneLabelInfo {
  id: ServeZone | ShotDirection;
  label: string;
  arrow: string;
  errorPct: number;
  isMiddle: boolean;
  isSafest?: boolean;
  keyHint: string;
}

export interface CourtParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ageMs: number;
  maxAgeMs: number;
  size: number;
  color: string;
}

export interface HitFlashEffect {
  x: number;
  y: number;
  z: number;
  ageMs: number;
  maxAgeMs: number;
  isPlayer: boolean;
}

export interface CourtSkidMark {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  ageMs: number;
  maxAgeMs: number;
}

export interface SlideState {
  intensity: number; // 0..1
  dir: number; // -1 (left) or 1 (right)
}

export interface CourtRenderState {
  ball: Vec3 | null;
  ballTrail: Vec3[];
  ballSpeedMph?: number;
  bounceMark: { x: number; z: number; ageMs: number } | null;
  hitFlash?: HitFlashEffect | null;
  particles?: CourtParticle[];
  skidMarks?: CourtSkidMark[];
  netRippleAgeMs?: number | null;
  aiPos: { x: number; z: number };
  playerPos: { x: number; z: number };
  aiVel?: { vx: number; vz: number };
  playerVel?: { vx: number; vz: number };
  aiSlide?: SlideState;
  playerSlide?: SlideState;
  aiScramble?: number; // 0..1 high-intensity scrambling stretch/sprint
  playerScramble?: number; // 0..1 high-intensity scrambling stretch/sprint
  aiStridePhase?: number; // Continuous integrated stride phase (radians)
  playerStridePhase?: number; // Continuous integrated stride phase (radians)
  playerStrikeX?: number;
  aiSwingProgress: number; // 0..1
  playerSwingProgress: number; // 0..1
  aiServeJump?: number; // 0..1 jump elevation on serve strike
  playerSplitStep?: number; // 0..1 subtle split-step hop
  aiSplitStep?: number; // 0..1 subtle split-step hop
  aiTossBall: Vec3 | null;
  aiServeTossProgress?: number; // 0..1 while tossing serve
  playerTossBall?: Vec3 | null;
  playerServeTossProgress?: number; // 0..1 while user tosses serve
  playerServeJump?: number; // 0..1 user serve launch jump
  surfaceSettings?: CourtSurfaceSettings;
  hoverStandsSurface?: boolean;
  sportsmanshipState?: SportsmanshipState | null;
  boxGuideText?: string | null;
  surfaceGuideText?: string | null;
  opponentId?: string;
  animTimeMs?: number;
  courtSide: CourtSide;
  aiHandedness?: 'Right-handed' | 'Left-handed';
  highlightServeZones?: boolean;
  previewServeZones?: boolean;
  activeServeTarget?: ServeZone | null;
  highlightDirection?: ShotDirection | null;
  previewDirections?: ShotDirection[];
  zoneLabels?: CourtZoneLabelInfo[];
  highlightMode?: 'dictate' | 'anticipate' | 'serve_player' | null;
  serveReturnSide?: CourtSide;
  isDictating?: boolean;
  cameraFocus?: { x: number; z: number };
  followCamera?: boolean;
  cameraMode?: CameraMode;
  cameraLookX?: number;
  cameraLookY?: number;
  cameraEyeBobY?: number;
  cameraRecoilZ?: number;
  cameraRollRad?: number;
  playerRacket?: CreativeRacketSpec | null;
}

export interface PointLogEntry {
  shotNumber: number;
  actor: 'AI' | 'You';
  summary: string;
  meta: string;
}

export interface MatchScore {
  playerGames: number;
  aiGames: number;
  playerPoints: number;
  aiPoints: number;
  server: 'ai' | 'player';
  gamesToWin: number;
  isTiebreak?: boolean;
  tiebreakFirstServer?: 'ai' | 'player';
  tiebreakScore?: { player: number; ai: number };
}
