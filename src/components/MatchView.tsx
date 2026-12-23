import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Download,
  Eye,
  Focus,
  MoreHorizontal,
  Palette,
  RotateCcw,
  Share2,
  Square,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { HallRacquet } from '../data/racquets';
import type {
  ActiveBallFlight,
  AIOpponentProfile,
  CameraMode,
  CourtParticle,
  CourtRenderState,
  CourtSide,
  CourtSkidMark,
  CourtSurfaceSettings,
  CourtSurfaceType,
  CourtZoneLabelInfo,
  HitFlashEffect,
  MatchPhase,
  MatchScore,
  PlayerStanceDecision,
  RandomizedShotOutcome,
  ReturnPosition,
  ServeZone,
  ShotDepth,
  ShotDirection,
  ShotSpeedBucket,
  SportsmanshipState,
  TacticStyle,
  Vec3,
} from '../types/tennis';
import {
  APRON_COLOR_SWATCHES,
  COURT_COLOR_SWATCHES,
  COURT_SURFACE_PRESETS,
  getSurfaceGameplayProfile,
  loadCourtSurfaceSettings,
  saveCourtSurfaceSettings,
} from '../data/courtSurfaces';
import {
  computeInteractiveCourtZones,
  hitTestInteractiveCourtZone,
  hitTestStandsSurfaceBoard,
  prepareHDCanvas,
  renderCourtFrame,
} from '../game/courtRenderer';
import { sampleBallFlight } from '../game/projection';
import { soundEngine } from '../game/sound';
import {
  isRecordingSupported,
  MatchVideoRecorder,
  type RecordedDecisionPress,
  type RecordedGameplayClip,
  type RecorderDecisionButton,
  type RecorderFrameHUD,
} from '../game/matchRecorder';
import {
  applyPointWon,
  createPlayerVolleyStance,
  depthLabel,
  formatPointScore,
  generateAIServe,
  generateAIShot,
  generateAutomaticLob,
  generateAutoPlayerShot,
  generateDropVolleyWinnerFlight,
  generateOverheadSmashFlight,
  generatePassingShotWinnerFlight,
  generatePlayerDictatedShot,
  generatePlayerServe,
  generateVolleyWinnerFlight,
  getCourtSideForScore,
  getOpponentServeAceChance,
  getServeVisualDirection,
  getShotErrorChance,
  getShotVisualDirection,
  getSpatialServeZones,
  isShortServiceBoxApproachBall,
  rollPlayerDictationStance,
  sortDirectionsSpatially,
  speedLabel,
} from '../game/engine';
import {
  PRESET_RETURN_DEPTH_SEQUENCE,
  PRESET_SECOND_SERVE_RETURN_DEPTH_SEQUENCE,
  selectPresetPlayerAutoServe,
  selectPresetSequence,
  type PresetRallySequence,
} from '../data/presetMoves';

interface MatchViewProps {
  opponent: AIOpponentProfile;
  opponents: AIOpponentProfile[];
  onSelectOpponent: (opponent: AIOpponentProfile) => void;
  selectedRacquet?: HallRacquet | null;
  isNewcomer?: boolean;
  autoStart?: boolean;
  initialGuideMode?: boolean;
  backLabel?: string;
  onBack: () => void;
  onOpenHallway?: () => void;
  onOpenHallOfRacquets?: () => void;
}

const DECISION_WINDOW_MS = 8000;
const TOSS_DURATION_MS = 760;
const PLAYER_SERVE_TOSS_DURATION_MS = 780;
const PRE_MATCH_GREETING_MS = 2350;
const POST_MATCH_HUG_MS = 2650;
const READY_DURATION_MS = 180;
const SECOND_SERVE_DELAY_MS = 900;
const CAMERA_MODE_STORAGE_KEY = 'vtennis_camera_mode_v2';
const MAX_COURT_PARTICLES = 22;
const MAX_SKID_MARKS = 6;
type VolleyWinPattern = 'too_far' | 'drop_volley' | 'lob_smash' | 'counter_pass_far';
type GuideTipId = 'auto_play' | 'dictate_decision';

const GUIDE_TIPS: Record<
  GuideTipId,
  {
    stepLabel: string;
    title: string;
    body: string;
    ctaLabel: string;
    nextTip?: GuideTipId;
  }
> = {
  auto_play: {
    stepLabel: 'Guide · Automatic Play',
    title: 'Computer Moves & Rallies Automatically',
    body: 'Between your shot dictation moments, both characters sprint, slide, scramble, and rally automatically at full match speed.',
    ctaLabel: 'Got it — Continue',
  },
  dictate_decision: {
    stepLabel: 'Guide · Tap Highlighted Court Sections',
    title: 'Tap Directly on Highlighted Court Sections',
    body: 'When play pauses to dictate a serve, return, groundstroke, or volley, tap any highlighted court section. The brightest glowing lime section marks the lowest-error option. Ball speed is chosen automatically.',
    ctaLabel: 'Got it — Tap a Court Section',
  },
};

function rollComputerBallSpeed(
  context: 'serve_1' | 'serve_2' | 'return' | 'groundstroke' | 'volley',
  incomingSpeed?: ShotSpeedBucket
): TacticStyle {
  if (context === 'serve_1') return Math.random() < 0.68 ? 'fast' : 'slow';
  if (context === 'serve_2') return Math.random() < 0.24 ? 'fast' : 'slow';
  if (context === 'volley') return Math.random() < 0.6 ? 'fast' : 'slow';
  if (context === 'return') {
    return Math.random() < (incomingSpeed === 'fast' ? 0.42 : 0.54) ? 'fast' : 'slow';
  }
  return Math.random() < 0.52 ? 'fast' : 'slow';
}

function pickVolleyWinPattern(
  isSlow: boolean,
  answeringPassingAttempt: boolean,
  allowLobSmash: boolean
): VolleyWinPattern {
  if (answeringPassingAttempt) {
    const r = Math.random();
    if (r < (isSlow ? 0.44 : 0.62)) return 'counter_pass_far';
    if (r < (isSlow ? 0.84 : 0.84)) return 'drop_volley';
    return 'too_far';
  }
  const r = Math.random();
  if (allowLobSmash) {
    if (isSlow) {
      if (r < 0.48) return 'drop_volley';
      if (r < 0.76) return 'too_far';
      return 'lob_smash';
    }
    if (r < 0.46) return 'too_far';
    if (r < 0.72) return 'drop_volley';
    return 'lob_smash';
  }
  return r < (isSlow ? 0.56 : 0.34) ? 'drop_volley' : 'too_far';
}


function readSavedCameraMode(): CameraMode {
  try {
    const raw = window.localStorage.getItem(CAMERA_MODE_STORAGE_KEY);
    if (raw === 'follow' || raw === 'first_person' || raw === 'fixed') return raw;
  } catch {
    // Ignore storage access failures
  }
  return 'first_person';
}

function makeInstantPress(handler: () => void, enabled = true) {
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (!enabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      handler();
    },
    onClick: (e: ReactMouseEvent<HTMLButtonElement>) => {
      // Allow keyboard activation (Enter/Space have detail === 0) without double-firing on pointerdown
      if (!enabled || e.detail !== 0) return;
      handler();
    },
  };
}

const RETURN_START_X_ABS = 3.15;
const RETURN_Z_UP = -10.35; // Inside baseline
const RETURN_Z_STANDARD = -11.95; // At baseline (regulation baseline is -11.885m)
const RETURN_Z_DEEP = -13.75; // Behind baseline
const NET_Z_PLAYER = -2.85;
const NET_Z_AI = 2.85;
const PLAYER_SERVE_VOLLEY_CHANCE = 0.24;
const LOB_RESPONSE_CHANCE = 0.28;

// Return depth adapts to surface: Clay stands deep behind baseline, Grass hugs/steps inside baseline
function getPresetReturnPosition(
  cursor: number,
  serveAttempt: 1 | 2,
  surface: CourtSurfaceType = 'hard'
): ReturnPosition {
  if (surface === 'clay') {
    if (serveAttempt === 1) {
      return cursor % 5 === 0 ? 'standard' : 'deep';
    }
    return cursor % 3 === 0 ? 'deep' : 'standard';
  }
  if (surface === 'grass') {
    if (serveAttempt === 1) {
      return cursor % 6 === 0 ? 'deep' : 'standard';
    }
    return cursor % 4 === 0 ? 'standard' : 'up';
  }
  const seq =
    serveAttempt === 2
      ? PRESET_SECOND_SERVE_RETURN_DEPTH_SEQUENCE
      : PRESET_RETURN_DEPTH_SEQUENCE;
  return seq[cursor % seq.length];
}

function getReturnZ(pos: ReturnPosition, surface: CourtSurfaceType = 'hard'): number {
  const offset = getSurfaceGameplayProfile(surface).stanceDepthOffset;
  const baseZ = pos === 'up' ? RETURN_Z_UP : pos === 'deep' ? RETURN_Z_DEEP : RETURN_Z_STANDARD;
  return Math.max(-15.35, Math.min(-9.4, baseZ - offset));
}

function rollAIReturnZ(serveAttempt: 1 | 2, surface: CourtSurfaceType = 'hard'): number {
  const profile = getSurfaceGameplayProfile(surface);
  const offset = profile.stanceDepthOffset;
  if (serveAttempt === 1) {
    // Clay: stands deep behind far baseline (~13.6..15.3m); Grass: hugs baseline (~10.9..12.1m)
    const standDeep = Math.random() < profile.deepReturnBias;
    const baseZ = standDeep
      ? 12.85 + Math.random() * 0.85
      : 11.95 + Math.random() * 0.4;
    return Math.max(10.8, Math.min(15.35, baseZ + offset));
  }
  // On 2nd serve: Grass steps well inside baseline, Clay stays back behind baseline
  const stepInChance = surface === 'clay' ? 0.16 : surface === 'grass' ? 0.78 : 0.58;
  const baseZ =
    Math.random() < stepInChance
      ? 10.35 + Math.random() * 0.75
      : 11.95 + Math.random() * 0.45;
  return Math.max(9.4, Math.min(14.5, baseZ + offset));
}

function stepPlayerMovement(
  pos: { x: number; z: number },
  vel: { vx: number; vz: number },
  target: { x: number; z: number },
  dtMs: number,
  maxSpeedMps: number,
  accelMps2: number
) {
  const dtSec = dtMs / 1000;
  if (dtSec <= 0) return;

  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const dist = Math.hypot(dx, dz);

  if (dist < 0.015) {
    pos.x = target.x;
    pos.z = target.z;
    vel.vx = 0;
    vel.vz = 0;
    return;
  }

  const desiredSpeed = Math.min(maxSpeedMps, dist * 7.8);
  const desiredVx = (dx / dist) * desiredSpeed;
  const desiredVz = (dz / dist) * desiredSpeed;

  const maxDeltaV = accelMps2 * dtSec;
  const dvx = desiredVx - vel.vx;
  const dvz = desiredVz - vel.vz;
  const dvMag = Math.hypot(dvx, dvz);

  if (dvMag <= maxDeltaV) {
    vel.vx = desiredVx;
    vel.vz = desiredVz;
  } else {
    vel.vx += (dvx / dvMag) * maxDeltaV;
    vel.vz += (dvz / dvMag) * maxDeltaV;
  }

  const stepX = vel.vx * dtSec;
  const stepZ = vel.vz * dtSec;
  const stepDist = Math.hypot(stepX, stepZ);

  if (stepDist >= dist && dx * stepX + dz * stepZ > 0) {
    pos.x = target.x;
    pos.z = target.z;
    vel.vx = 0;
    vel.vz = 0;
  } else {
    pos.x += stepX;
    pos.z += stepZ;
  }
}

interface PendingAIServe {
  zone: ServeZone;
  flight: ActiveBallFlight;
  outcome: RandomizedShotOutcome;
  aiStartX: number;
  receiverStartX: number;
  isServeAndVolley: boolean;
}

interface MatchTelemetry {
  userMomentsPlayed: number;
  rallyShots: number;
}

function createInitialScore(firstServer: 'ai' | 'player' = 'ai'): MatchScore {
  return {
    playerGames: 0,
    aiGames: 0,
    playerPoints: 0,
    aiPoints: 0,
    server: firstServer,
    gamesToWin: 1,
    isTiebreak: true,
    tiebreakFirstServer: firstServer,
  };
}

export function MatchView({
  opponent,
  opponents,
  onSelectOpponent,
  selectedRacquet = null,
  isNewcomer = false,
  autoStart = false,
  initialGuideMode = false,
  backLabel = 'Home',
  onBack,
  onOpenHallway,
  onOpenHallOfRacquets,
}: MatchViewProps) {
  const [score, setScore] = useState<MatchScore>(createInitialScore);
  const [phase, setPhase] = useState<MatchPhase>('POINT_CONFIRM');
  const [serveAttempt, setServeAttempt] = useState<1 | 2>(1);
  const [returnPosition, setReturnPosition] = useState<ReturnPosition>('standard');
  const [dictateShotKind, setDictateShotKind] = useState<'return' | 'groundstroke' | 'volley'>('groundstroke');
  const [muted, setMuted] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>(() => readSavedCameraMode());
  const [surfaceSettings, setSurfaceSettings] = useState<CourtSurfaceSettings>(() =>
    loadCourtSurfaceSettings()
  );
  const [showCompactMenu, setShowCompactMenu] = useState(false);
  const [showSurfaceModal, setShowSurfaceModal] = useState(false);
  const [showOpponentPicker, setShowOpponentPicker] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showNewcomerExitModal, setShowNewcomerExitModal] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedClip, setRecordedClip] = useState<RecordedGameplayClip | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [guideMode, setGuideMode] = useState<boolean>(initialGuideMode);
  const [activeGuideTip, setActiveGuideTip] = useState<GuideTipId | null>(null);
  const [canvasCursorPointer, setCanvasCursorPointer] = useState(false);
  const [surfaceGuideDismissedAtPoint, setSurfaceGuideDismissedAtPoint] = useState<number | null>(
    null
  );
  const [hasTriedOpponentPicker, setHasTriedOpponentPicker] = useState(false);
  const hasShownNewcomerExitRef = useRef(false);
  const hasFinishedFirstGameRef = useRef(false);
  const autoStartedRef = useRef(false);

  const [countdownMs, setCountdownMs] = useState(0);
  const [countdownTotalMs, setCountdownTotalMs] = useState(DECISION_WINDOW_MS);
  const [dictationStance, setDictationStance] = useState<PlayerStanceDecision | null>(null);

  const [, setStatusHeadline] = useState('Start tiebreaker');
  const [lastShotReadout, setLastShotReadout] = useState<string>(`Tiebreaker · ${opponent.name} serves first`);
  const [, setReactionFeedback] = useState<{
    text: string;
    tone: 'positive' | 'negative' | 'neutral';
  } | null>(null);

  const [pointBanner, setPointBanner] = useState<{
    winner: 'player' | 'ai';
    title: string;
    detail: string;
  } | null>(null);

  const [matchWinner, setMatchWinner] = useState<'player' | 'ai' | null>(null);
  const [hoverDirection, setHoverDirection] = useState<ShotDirection | null>(null);
  const [hoverServeZone, setHoverServeZone] = useState<ServeZone | null>(null);

  const [telemetry, setTelemetry] = useState<MatchTelemetry>({
    userMomentsPlayed: 0,
    rallyShots: 0,
  });

  // Mutable animation & state-machine refs for crisp 60fps loop
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<MatchPhase>('POINT_CONFIRM');
  const serveAttemptRef = useRef<1 | 2>(1);
  const scoreRef = useRef<MatchScore>(score);
  const tacticRef = useRef<TacticStyle>('fast');
  const returnPositionRef = useRef<ReturnPosition>(returnPosition);
  const dictateShotKindRef = useRef<'return' | 'groundstroke' | 'volley'>('groundstroke');
  const hoverDirRef = useRef<ShotDirection | null>(null);
  const hoverServeRef = useRef<ServeZone | null>(null);

  const aiPosRef = useRef({ x: -1.05, z: 11.75 });
  const aiTargetPosRef = useRef({ x: -1.05, z: 11.75 });
  const aiVelRef = useRef({ vx: 0, vz: 0 });
  const playerPosRef = useRef({ x: RETURN_START_X_ABS, z: RETURN_Z_STANDARD });
  const playerTargetPosRef = useRef({ x: RETURN_START_X_ABS, z: RETURN_Z_STANDARD });
  const playerVelRef = useRef({ vx: 0, vz: 0 });

  const aiSwingRef = useRef(0);
  const playerSwingRef = useRef(0);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const cameraFocusRef = useRef({
    x: cameraMode === 'first_person' ? RETURN_START_X_ABS : 0,
    z: cameraMode === 'first_person' ? RETURN_Z_STANDARD : 0,
  });
  const cameraLookXRef = useRef(0);
  const cameraLookYRef = useRef(0.72);
  const cameraRollRef = useRef(0);
  const selectedRacquetRef = useRef<HallRacquet | null>(selectedRacquet);
  const surfaceSettingsRef = useRef<CourtSurfaceSettings>(surfaceSettings);
  const aiTossElapsedRef = useRef(0);
  const playerTossElapsedRef = useRef(0);
  const sportsmanshipElapsedRef = useRef(0);
  const readyElapsedRef = useRef(0);

  const flightRef = useRef<ActiveBallFlight | null>(null);
  const ballPosRef = useRef<Vec3 | null>(null);
  const ballTrailRef = useRef<Vec3[]>([]);
  const bounceMarkRef = useRef<{ x: number; z: number; ageMs: number } | null>(null);

  // Crash-safe vector animation effect refs (60fps, capped particles/skids, zero shadowBlur)
  const hitFlashRef = useRef<HitFlashEffect | null>(null);
  const particlesRef = useRef<CourtParticle[]>([]);
  const skidMarksRef = useRef<CourtSkidMark[]>([]);
  const playerSlideRef = useRef<{ intensity: number; dir: number; dustCooldownMs: number }>({
    intensity: 0,
    dir: 0,
    dustCooldownMs: 0,
  });
  const aiSlideRef = useRef<{ intensity: number; dir: number; dustCooldownMs: number }>({
    intensity: 0,
    dir: 0,
    dustCooldownMs: 0,
  });
  const playerScrambleRef = useRef(0);
  const aiScrambleRef = useRef(0);
  const playerStridePhaseRef = useRef(0);
  const aiStridePhaseRef = useRef(1.8);
  const cameraEyeBobYRef = useRef(0);
  const netRippleAgeRef = useRef<number | null>(null);
  const aiServeJumpRef = useRef(0);
  const playerServeJumpRef = useRef(0);
  const playerSplitStepRef = useRef(0);
  const aiSplitStepRef = useRef(0);
  const cameraRecoilRef = useRef(0);
  const lastRenderStateRef = useRef<CourtRenderState | null>(null);
  const lastRecordFrameMsRef = useRef(0);
  const prefersReducedMotionRef = useRef(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const pendingServeRef = useRef<PendingAIServe | null>(null);
  const pendingPlayerServeRef = useRef<{
    zone: ServeZone;
    tactic: TacticStyle;
    isAuto: boolean;
  } | null>(null);
  const pendingPostFlightRef = useRef<(() => void) | null>(null);
  const flightResolveMetaRef = useRef<{
    waitForAI?: boolean;
    waitForPlayer?: boolean;
    isWinner: boolean;
    freezeDefender?: 'player' | 'ai';
    isDropVolleyWinner?: boolean;
    canBeOutOfReachWinner?: boolean;
    canPlayerMissOutOfReach?: boolean;
    aiCouldNotReach?: boolean;
    playerCouldNotReach?: boolean;
    outOfReachDetail?: string;
    chaseElapsedMs: number;
  } | null>(null);
  const previewDirectionsRef = useRef<ShotDirection[]>([]);
  const dictationStanceRef = useRef<PlayerStanceDecision | null>(null);

  const spawnHitEffects = useCallback((pos: Vec3, isPlayer: boolean, isServe = false) => {
    hitFlashRef.current = {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      ageMs: 0,
      maxAgeMs: isServe ? 240 : 195,
      isPlayer,
    };
    if (isPlayer) {
      cameraRecoilRef.current = isServe ? 1.0 : 0.72;
      aiSplitStepRef.current = 0.85;
      if (isServe) {
        playerServeJumpRef.current = 1.0;
      }
    } else {
      playerSplitStepRef.current = 0.85;
      if (isServe) {
        aiServeJumpRef.current = 1.0;
      }
    }
    if (!prefersReducedMotionRef.current) {
      const next = particlesRef.current;
      const color = isPlayer ? '#DCF218' : '#FFFFFF';
      for (let i = 0; i < 4; i += 1) {
        const angle = (Math.PI * 2 * i) / 4 + Math.random() * 0.6;
        const speed = 1.4 + Math.random() * 1.9;
        next.push({
          x: pos.x,
          y: pos.y,
          z: pos.z,
          vx: Math.cos(angle) * speed,
          vy: 0.8 + Math.random() * 1.4,
          vz: Math.sin(angle) * speed,
          ageMs: 0,
          maxAgeMs: 260 + Math.random() * 140,
          size: 1.8 + Math.random() * 1.3,
          color,
        });
      }
      if (next.length > MAX_COURT_PARTICLES) {
        next.splice(0, next.length - MAX_COURT_PARTICLES);
      }
    }
  }, []);

  const spawnBounceDust = useCallback((x: number, z: number, speedMph: number) => {
    if (prefersReducedMotionRef.current) return;
    const next = particlesRef.current;
    const profile = getSurfaceGameplayProfile(surfaceSettingsRef.current.surface);
    const boost = Math.min(1.5, Math.max(0.75, speedMph / 85));
    const puffCount = surfaceSettingsRef.current.surface === 'clay' ? 7 : 5;
    for (let i = 0; i < puffCount; i += 1) {
      const angle = (Math.PI * 2 * i) / puffCount + Math.random() * 0.5;
      const spd = (0.85 + Math.random() * 1.35) * boost;
      next.push({
        x,
        y: 0.04,
        z,
        vx: Math.cos(angle) * spd,
        vy: (1.05 + Math.random() * 1.15) * boost * (surfaceSettingsRef.current.surface === 'clay' ? 1.15 : 1),
        vz: Math.sin(angle) * spd,
        ageMs: 0,
        maxAgeMs: 320 + Math.random() * 160,
        size: 1.7 + Math.random() * 1.5,
        color: i % 2 === 0 ? profile.bounceDustColors[0] : profile.bounceDustColors[1],
      });
    }
    if (next.length > MAX_COURT_PARTICLES) {
      next.splice(0, next.length - MAX_COURT_PARTICLES);
    }
  }, []);

  const spawnSlideEffects = useCallback((x: number, z: number, slideDir: number) => {
    const dir = slideDir >= 0 ? 1 : -1;
    const profile = getSurfaceGameplayProfile(surfaceSettingsRef.current.surface);
    const skids = skidMarksRef.current;
    skids.push({
      x1: x - dir * 0.18,
      z1: z - 0.02,
      x2: x + dir * 0.1,
      z2: z + 0.02,
      ageMs: 0,
      maxAgeMs: profile.skidMarkMaxAgeMs,
    });
    if (skids.length > MAX_SKID_MARKS) {
      skids.splice(0, skids.length - MAX_SKID_MARKS);
    }

    if (prefersReducedMotionRef.current) return;
    const next = particlesRef.current;
    const count = surfaceSettingsRef.current.surface === 'clay' ? 3 : 2;
    for (let i = 0; i < count; i += 1) {
      next.push({
        x: x + dir * (0.08 + Math.random() * 0.1),
        y: 0.04,
        z: z + (Math.random() - 0.5) * 0.12,
        vx: -dir * (1.0 + Math.random() * 1.1),
        vy: 0.65 + Math.random() * 0.7,
        vz: (Math.random() - 0.5) * 0.7,
        ageMs: 0,
        maxAgeMs: 210 + Math.random() * 90,
        size: 1.5 + Math.random() * 1.1,
        color: i === 0 ? profile.slideDustColors[0] : profile.slideDustColors[1],
      });
    }
    if (next.length > MAX_COURT_PARTICLES) {
      next.splice(0, next.length - MAX_COURT_PARTICLES);
    }
  }, []);

  const guideModeRef = useRef<boolean>(initialGuideMode);
  const shownGuideTipsRef = useRef<Set<GuideTipId>>(new Set());
  const isOverlayPausedRef = useRef<boolean>(false);
  const hoverStandsSurfaceRef = useRef<boolean>(false);
  const hasTriedSurfaceToggleRef = useRef<boolean>(false);

  const timerDeadlineRef = useRef<number>(0);
  const timerStartRef = useRef<number>(0);
  const timerTotalRef = useRef<number>(DECISION_WINDOW_MS);
  const lastTickRef = useRef<boolean>(false);
  const aggressiveReturnBonusRef = useRef<boolean>(false);

  // Pacing & pre-set playbook refs: computer handles reactions & rallying between user dictation moments
  const autoShotsSinceChoiceRef = useRef<number>(0);
  const userChoiceThisPointRef = useRef<boolean>(false);
  const pointsWithoutChoiceRef = useRef<number>(0);
  const rallyCountRef = useRef<number>(0);
  const activeSequenceRef = useRef<PresetRallySequence | null>(null);
  const sequenceStepIdxRef = useRef<number>(0);
  const returnDepthCursorRef = useRef<number>(0);
  const secondServeTimeoutRef = useRef<number | null>(null);
  const playerAtNetRef = useRef<boolean>(false);
  const aiAtNetRef = useRef<boolean>(false);
  const playerApproachingNetRef = useRef<boolean>(false);
  const aiApproachingNetRef = useRef<boolean>(false);
  const netExchangeCountRef = useRef<number>(0);
  const lastShotWasPassingAttemptRef = useRef<boolean>(false);

  const recorderRef = useRef<MatchVideoRecorder | null>(null);
  const lastDecisionPressRef = useRef<RecordedDecisionPress | null>(null);
  const lastShotReadoutRef = useRef<string>(lastShotReadout);
  const pointBannerRef = useRef<{
    winner: 'player' | 'ai';
    title: string;
    detail: string;
  } | null>(null);

  useEffect(() => {
    lastShotReadoutRef.current = lastShotReadout;
  }, [lastShotReadout]);

  useEffect(() => {
    pointBannerRef.current = pointBanner;
  }, [pointBanner]);

  useEffect(() => {
    guideModeRef.current = guideMode;
  }, [guideMode]);

  useEffect(() => {
    selectedRacquetRef.current = selectedRacquet;
  }, [selectedRacquet]);

  useEffect(() => {
    surfaceSettingsRef.current = surfaceSettings;
  }, [surfaceSettings]);

  const updateSurfaceSettings = useCallback(
    (updater: (prev: CourtSurfaceSettings) => CourtSurfaceSettings) => {
      setSurfaceSettings((prev) => {
        const next = updater(prev);
        surfaceSettingsRef.current = next;
        saveCourtSurfaceSettings(next);
        // Immediately reflect new standing depth when switching surfaces between points
        if (next.surface !== prev.surface) {
          const curPhase = phaseRef.current;
          if (curPhase === 'POINT_CONFIRM' || curPhase === 'POINT_READY' || curPhase === 'POINT_OVER') {
            if (scoreRef.current.server === 'ai') {
              const plZ = getReturnZ(returnPositionRef.current, next.surface);
              playerTargetPosRef.current = { x: playerTargetPosRef.current.x, z: plZ };
              if (curPhase === 'POINT_CONFIRM') {
                playerPosRef.current = { x: playerPosRef.current.x, z: plZ };
                if (cameraModeRef.current === 'first_person') {
                  cameraFocusRef.current = { x: playerPosRef.current.x, z: plZ };
                }
              }
            } else {
              const aiZ = rollAIReturnZ(serveAttemptRef.current, next.surface);
              aiTargetPosRef.current = { x: aiTargetPosRef.current.x, z: aiZ };
              if (curPhase === 'POINT_CONFIRM') {
                aiPosRef.current = { x: aiPosRef.current.x, z: aiZ };
              }
            }
          }
        }
        return next;
      });
    },
    []
  );

  useEffect(() => {
    isOverlayPausedRef.current =
      activeGuideTip !== null ||
      showOpponentPicker ||
      showShareModal ||
      showSurfaceModal ||
      showNewcomerExitModal;
  }, [activeGuideTip, showNewcomerExitModal, showOpponentPicker, showShareModal, showSurfaceModal]);

  useEffect(() => {
    if (phase === 'MATCH_OVER') {
      hasFinishedFirstGameRef.current = true;
    }
  }, [phase]);

  const handleAttemptBack = useCallback(() => {
    setShowCompactMenu(false);
    if (
      isNewcomer &&
      !hasFinishedFirstGameRef.current &&
      !hasShownNewcomerExitRef.current &&
      (onOpenHallOfRacquets || onOpenHallway)
    ) {
      hasShownNewcomerExitRef.current = true;
      setShowNewcomerExitModal(true);
      return;
    }
    onBack();
  }, [isNewcomer, onBack, onOpenHallOfRacquets, onOpenHallway]);

  const handleAdvanceGuideTip = useCallback(() => {
    setActiveGuideTip((prev) => {
      if (!prev) return null;
      const next = GUIDE_TIPS[prev].nextTip ?? null;
      if (next) {
        shownGuideTipsRef.current.add(next);
      }
      return next;
    });
  }, []);

  const handleDisableGuideFromModal = useCallback(() => {
    guideModeRef.current = false;
    setGuideMode(false);
    setActiveGuideTip(null);
  }, []);

  // Automatically trigger contextual Guide pause cards at live moments during gameplay
  useEffect(() => {
    if (
      !guideMode ||
      showOpponentPicker ||
      showShareModal ||
      showNewcomerExitModal ||
      activeGuideTip !== null
    ) {
      return;
    }

    if (phase === 'PLAYER_DICTATE' || phase === 'PLAYER_SERVE_CHOOSE') {
      if (!shownGuideTipsRef.current.has('dictate_decision')) {
        shownGuideTipsRef.current.add('dictate_decision');
        isOverlayPausedRef.current = true;
        setActiveGuideTip('dictate_decision');
      }
      return;
    }

    if (phase === 'BALL_IN_FLIGHT' && !shownGuideTipsRef.current.has('auto_play')) {
      const timer = window.setTimeout(() => {
        if (
          guideModeRef.current &&
          phaseRef.current === 'BALL_IN_FLIGHT' &&
          !shownGuideTipsRef.current.has('auto_play')
        ) {
          shownGuideTipsRef.current.add('auto_play');
          isOverlayPausedRef.current = true;
          setActiveGuideTip('auto_play');
        }
      }, 220);
      return () => window.clearTimeout(timer);
    }
  }, [activeGuideTip, guideMode, phase, showNewcomerExitModal, showOpponentPicker, showShareModal]);

  const selectCameraMode = useCallback((next: CameraMode) => {
    cameraModeRef.current = next;
    setCameraMode(next);
    if (next === 'first_person') {
      cameraFocusRef.current.x = playerPosRef.current.x;
      cameraFocusRef.current.z = playerPosRef.current.z;
      cameraLookXRef.current = aiPosRef.current.x * 0.3;
    } else if (next === 'fixed') {
      cameraFocusRef.current.x = 0;
      cameraFocusRef.current.z = 0;
      cameraLookXRef.current = 0;
    } else {
      cameraFocusRef.current.x = playerPosRef.current.x * 0.5;
      cameraFocusRef.current.z = Math.max(-1.0, Math.min(4.2, (playerPosRef.current.z + 11.6) * 0.42));
    }
    try {
      window.localStorage.setItem(CAMERA_MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage write failures
    }
  }, []);

  const cycleCameraMode = useCallback(() => {
    const cur = cameraModeRef.current;
    const next: CameraMode =
      cur === 'first_person' ? 'follow' : cur === 'follow' ? 'fixed' : 'first_person';
    selectCameraMode(next);
  }, [selectCameraMode]);

  const buildRecorderHud = useCallback(
    (nowMs: number): RecorderFrameHUD => {
      const curScore = scoreRef.current;
      const curPhase = phaseRef.current;
      const curTactic = tacticRef.current;
      const side = getCourtSideForScore(curScore);
      const pts = formatPointScore(curScore.playerPoints, curScore.aiPoints, Boolean(curScore.isTiebreak));

      let activeButtons: RecorderDecisionButton[] = [];
      let decisionTitle = '';

      const activeSurface = surfaceSettingsRef.current.surface;
      if (curPhase === 'PLAYER_SERVE_CHOOSE') {
        decisionTitle = `Dictate Serve · ${serveAttemptRef.current === 1 ? '1st Serve' : '2nd Serve'}`;
        const zones = getSpatialServeZones(side, true);
        activeButtons = zones.map((zone) => {
          const info = getServeVisualDirection(zone, side, true);
          const err = getShotErrorChance('serve', curTactic, zone, undefined, activeSurface);
          return {
            arrow: info.arrow,
            label: info.label,
            sublabel: `${err.errorPct}% fault`,
            hovered: hoverServeRef.current === zone,
          };
        });
      } else if (curPhase === 'PLAYER_DICTATE') {
        const shotKind = dictateShotKindRef.current;
        decisionTitle = `Dictate ${shotKind === 'return' ? 'Return' : shotKind === 'volley' ? 'Volley' : 'Shot'}`;
        const strikeX = dictationStanceRef.current?.ballStrikeX ?? playerPosRef.current.x;
        const dirs = sortDirectionsSpatially(
          dictationStanceRef.current?.availableDirections ?? ['crosscourt', 'middle', 'down_the_line'],
          strikeX,
          false,
          'Right-handed'
        );
        activeButtons = dirs.map((dir) => {
          const info = getShotVisualDirection(dir, strikeX, false, 'Right-handed');
          const err = getShotErrorChance(
            shotKind,
            curTactic,
            dir,
            shotKind === 'return' ? returnPositionRef.current : undefined,
            activeSurface
          );
          return {
            arrow: info.arrow,
            label: info.label,
            sublabel: `${err.errorPct}% err`,
            hovered: hoverDirRef.current === dir,
          };
        });
      }

      const remainingMs =
        curPhase === 'PLAYER_SERVE_CHOOSE' || curPhase === 'PLAYER_DICTATE'
          ? Math.max(0, timerDeadlineRef.current - nowMs)
          : 0;
      const totalMs = Math.max(1, timerTotalRef.current);

      return {
        opponentName: opponent.name,
        playerGames: curScore.playerGames,
        aiGames: curScore.aiGames,
        playerPoints: pts.player,
        aiPoints: pts.ai,
        server: curScore.server,
        isTiebreak: Boolean(curScore.isTiebreak),
        cameraMode: cameraModeRef.current,
        phase: curPhase,
        decisionTitle,
        tactic: curTactic,
        activeButtons,
        countdownRatio: remainingMs / totalMs,
        countdownSeconds: remainingMs / 1000,
        lastShotReadout: lastShotReadoutRef.current,
        pointBanner: pointBannerRef.current,
        lastDecisionPress: lastDecisionPressRef.current,
        nowMs,
      };
    },
    [opponent.name]
  );

  // Update recording timer display while actively recording
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      if (recorderRef.current?.isRecording()) {
        setRecordingSeconds(recorderRef.current.getElapsedSec());
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Clean up recorder and object URL on unmount
  useEffect(() => {
    return () => {
      recorderRef.current?.dispose();
      recorderRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recordedClip?.url) {
        URL.revokeObjectURL(recordedClip.url);
      }
    };
  }, [recordedClip]);

  const handleStartRecording = useCallback(() => {
    setRecordingError(null);
    setShareFeedback(null);

    if (!isRecordingSupported()) {
      setRecordingError(
        'In-app video recording is not supported in this browser. Try Chrome, Safari 14.5+, or Edge.'
      );
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      setRecordingError('Court canvas is not ready yet. Please try again.');
      return;
    }

    try {
      recorderRef.current?.dispose();
      const isPortraitViewport = window.innerHeight > window.innerWidth * 1.05;
      const recorder = new MatchVideoRecorder(isPortraitViewport);
      const audioTrack = soundEngine.getRecordingAudioTrack();
      recorder.start(canvas, buildRecorderHud(performance.now()), audioTrack);
      recorderRef.current = recorder;
      setRecordedClip(null);
      setRecordingSeconds(0);
      setIsRecording(true);
      setShowShareModal(false);
    } catch {
      setRecordingError('Could not start gameplay recording on this device.');
    }
  }, [buildRecorderHud]);

  const handleStopRecording = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder || !recorder.isRecording()) {
      setIsRecording(false);
      return;
    }

    setIsRecording(false);
    const clip = await recorder.stop();
    recorderRef.current = null;

    if (clip) {
      setRecordedClip(clip);
      setShareFeedback(null);
      setShowShareModal(true);
    } else {
      setRecordingError('Recording was too short to save. Try recording a few seconds of play.');
      setShowShareModal(true);
    }
  }, []);

  const handleDownloadClip = useCallback((clip: RecordedGameplayClip) => {
    const link = document.createElement('a');
    link.href = clip.url;
    link.download = clip.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShareFeedback(
      'Clip downloaded! Ready to upload to Instagram Reels, TikTok, YouTube Shorts, or X.'
    );
  }, []);

  const handleShareClip = useCallback(
    async (clip: RecordedGameplayClip) => {
      setShareFeedback(null);
      try {
        const videoFile = new File([clip.blob], clip.filename, {
          type: clip.mimeType || (clip.extension === 'mp4' ? 'video/mp4' : 'video/webm'),
        });
        const shareData: ShareData = {
          title: 'VTennis Gameplay Clip',
          text: `Watch my VTennis match against ${opponent.name}!`,
          files: [videoFile],
        };

        if (
          typeof navigator !== 'undefined' &&
          typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare(shareData)
        ) {
          await navigator.share(shareData);
          setShareFeedback('Shared from your device!');
          return;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }

      // Clean fallback for desktop or browsers without native file share: download ready for social upload
      handleDownloadClip(clip);
    },
    [handleDownloadClip, opponent.name]
  );

  const handleDiscardClip = useCallback(() => {
    setRecordedClip(null);
    setShareFeedback(null);
    setRecordingError(null);
  }, []);

  const clearSecondServeTimeout = useCallback(() => {
    if (secondServeTimeoutRef.current !== null) {
      window.clearTimeout(secondServeTimeoutRef.current);
      secondServeTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearSecondServeTimeout();
  }, [clearSecondServeTimeout]);

  const consumePresetMoveId = useCallback((actor: 'opponent' | 'player'): string | undefined => {
    const seq = activeSequenceRef.current;
    if (!seq) return undefined;
    const step = seq.steps[sequenceStepIdxRef.current];
    if (!step) {
      activeSequenceRef.current = null;
      return undefined;
    }
    if (step.actor === actor) {
      sequenceStepIdxRef.current += 1;
      return step.moveId;
    }
    return undefined;
  }, []);

  useEffect(() => {
    scoreRef.current = score;
  }, [score]);

  useEffect(() => {
    returnPositionRef.current = returnPosition;
  }, [returnPosition]);

  useEffect(() => {
    hoverDirRef.current = hoverDirection;
  }, [hoverDirection]);

  useEffect(() => {
    hoverServeRef.current = hoverServeZone;
  }, [hoverServeZone]);

  const setPhaseSafe = useCallback((next: MatchPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const markUserChoiceTriggered = useCallback(() => {
    userChoiceThisPointRef.current = true;
    autoShotsSinceChoiceRef.current = 0;
    pointsWithoutChoiceRef.current = 0;
    setTelemetry((prev) => ({ ...prev, userMomentsPlayed: prev.userMomentsPlayed + 1 }));
  }, []);

  const beginPlayerDictatePhase = useCallback(
    (headline = 'Dictate — choose your shot direction') => {
      const now = performance.now();
      timerStartRef.current = now;
      timerTotalRef.current = DECISION_WINDOW_MS;
      timerDeadlineRef.current = now + DECISION_WINDOW_MS;
      lastTickRef.current = false;
      setCountdownTotalMs(DECISION_WINDOW_MS);
      setCountdownMs(DECISION_WINDOW_MS);
      setStatusHeadline(headline);
      setPhaseSafe('PLAYER_DICTATE');
    },
    [setPhaseSafe]
  );

  const openDictationChoice = useCallback(
    (
      ballX: number,
      ballZ: number,
      shotKind: 'return' | 'groundstroke' | 'volley',
      contextTitle: string,
      incomingDepth?: ShotDepth,
      incomingSpeed?: ShotSpeedBucket
    ) => {
      markUserChoiceTriggered();
      dictateShotKindRef.current = shotKind;
      setDictateShotKind(shotKind);

      const computerSpeed = rollComputerBallSpeed(shotKind, incomingSpeed);
      tacticRef.current = computerSpeed;

      const activeSurface = surfaceSettingsRef.current.surface;
      const surfaceProfile = getSurfaceGameplayProfile(activeSurface);
      const rawStance =
        shotKind === 'volley'
          ? createPlayerVolleyStance(ballX, ballZ)
          : rollPlayerDictationStance(ballX, ballZ, incomingDepth, incomingSpeed, activeSurface);

      // Anchor stance smoothly to the arrived player & ball contact point (allow deep clay baseline stances)
      const anchoredZ =
        shotKind === 'volley'
          ? Math.max(-5.2, Math.min(-3.2, playerPosRef.current.z))
          : Math.max(-15.3, Math.min(-4.6, playerPosRef.current.z));
      const anchoredX = Math.max(
        -6.3,
        Math.min(
          6.3,
          Math.abs(rawStance.playerPosX - playerPosRef.current.x) <= 0.45
            ? rawStance.playerPosX
            : playerPosRef.current.x
        )
      );
      const stance: PlayerStanceDecision = {
        ...rawStance,
        ballStrikeX: ballX,
        playerPosX: anchoredX,
        playerPosZ: anchoredZ,
      };
      dictationStanceRef.current = stance;
      setDictationStance(stance);

      playerTargetPosRef.current = {
        x: stance.playerPosX,
        z: stance.playerPosZ,
      };
      playerVelRef.current = { vx: 0, vz: 0 };
      const strikeY =
        shotKind === 'volley'
          ? 1.32
          : Math.max(0.76, Math.min(1.42, 1.04 + surfaceProfile.contactYOffset));
      ballPosRef.current = {
        x: stance.ballStrikeX,
        y: strikeY,
        z: stance.playerPosZ + 0.35,
      };

      const sortedDirs = sortDirectionsSpatially(
        stance.availableDirections,
        stance.ballStrikeX,
        false,
        'Right-handed'
      );
      previewDirectionsRef.current = sortedDirs;
      setHoverDirection(null);
      setHoverServeZone(null);

      beginPlayerDictatePhase(`${contextTitle} — choose direction`);
    },
    [beginPlayerDictatePhase, markUserChoiceTriggered]
  );

  const concludePoint = useCallback(
    (winner: 'player' | 'ai', title: string, detail: string) => {
      clearSecondServeTimeout();
      playerScrambleRef.current = 0;
      aiScrambleRef.current = 0;
      flightRef.current = null;
      pendingPostFlightRef.current = null;
      flightResolveMetaRef.current = null;
      pendingServeRef.current = null;
      previewDirectionsRef.current = [];
      dictationStanceRef.current = null;
      aggressiveReturnBonusRef.current = false;
      playerAtNetRef.current = false;
      aiAtNetRef.current = false;
      playerApproachingNetRef.current = false;
      aiApproachingNetRef.current = false;
      netExchangeCountRef.current = 0;
      lastShotWasPassingAttemptRef.current = false;
      setDictationStance(null);

      if (!userChoiceThisPointRef.current) {
        pointsWithoutChoiceRef.current += 1;
      }

      soundEngine.playPointResult(winner === 'player');

      const wasTiebreak = Boolean(scoreRef.current.isTiebreak);
      const result = applyPointWon(scoreRef.current, winner);
      scoreRef.current = result.nextScore;
      setScore(result.nextScore);

      const suffix = result.matchEnded
        ? winner === 'player'
          ? ` · Tiebreak to You (${result.nextScore.playerPoints}–${result.nextScore.aiPoints})`
          : ` · Tiebreak to ${opponent.name} (${result.nextScore.playerPoints}–${result.nextScore.aiPoints})`
        : wasTiebreak
          ? ` · Tiebreak ${result.nextScore.playerPoints}–${result.nextScore.aiPoints}`
          : '';

      setPointBanner({
        winner,
        title: `${title}${suffix}`,
        detail,
      });

      if (result.matchEnded) {
        setMatchWinner(result.matchWinner);
        setStatusHeadline(
          result.matchWinner === 'player'
            ? 'Tiebreak Complete — You Win'
            : `Tiebreak Complete — ${opponent.name} Wins`
        );
        // Sportsmanship: players walk up to the net and hug to congratulate each other in First-Person POV
        ballPosRef.current = null;
        ballTrailRef.current = [];
        bounceMarkRef.current = null;
        pendingPlayerServeRef.current = null;
        playerPosRef.current = { x: 0, z: -1.65 };
        playerTargetPosRef.current = { x: 0, z: -0.56 };
        playerVelRef.current = { vx: 0, vz: 0 };
        aiPosRef.current = { x: 0, z: 1.65 };
        aiTargetPosRef.current = { x: 0, z: 0.56 };
        aiVelRef.current = { vx: 0, vz: 0 };
        if (cameraModeRef.current === 'first_person') {
          cameraFocusRef.current = { x: 0, z: -1.65 };
          cameraLookXRef.current = 0;
          cameraLookYRef.current = 1.46;
        }
        sportsmanshipElapsedRef.current = 0;
        setPhaseSafe('POST_MATCH_HUG');
      } else {
        setStatusHeadline(winner === 'player' ? 'Point won' : `Point to ${opponent.name}`);
        setPhaseSafe('POINT_OVER');
      }
    },
    [clearSecondServeTimeout, opponent.name, setPhaseSafe]
  );

  // Forward refs to break circular dependencies between automated shots, AI shots, and automatic lobs
  const launchAIShotRef = useRef<
    (
      aiFromPos: Vec3,
      aiHasDictation: boolean,
      forceUserDictationOnReply?: boolean,
      favorShortBall?: boolean,
      fromNetVolley?: boolean
    ) => void
  >(() => {});

  const executeAutoPlayerShotRef = useRef<
    (fromPos: Vec3, shotKind?: 'return' | 'groundstroke' | 'volley') => void
  >(() => {});

  // Launches a clean Passing Shot Winner past a stationary net defender (net defender is NOT animated)
  const launchPassingShotWinner = useCallback(
    (
      actor: 'player' | 'ai',
      fromPos: Vec3,
      preferredSideSign?: -1 | 1,
      detailPrefix?: string
    ) => {
      rallyCountRef.current += 1;
      netExchangeCountRef.current += 1;
      lastShotWasPassingAttemptRef.current = false;
      const activeSurface = surfaceSettingsRef.current.surface;
      const surfaceOffset = getSurfaceGameplayProfile(activeSurface).stanceDepthOffset;
      const isPlayerPass = actor === 'player';
      const netDefenderX = isPlayerPass ? aiPosRef.current.x : playerPosRef.current.x;
      const pass = generatePassingShotWinnerFlight(
        actor,
        fromPos,
        netDefenderX,
        preferredSideSign,
        activeSurface
      );
      const passDesc = `${detailPrefix ? `${detailPrefix} · ` : ''}Passing Shot ${pass.openSideLabel} · ${pass.flight.speedMph} mph`;

      if (isPlayerPass) {
        playerSwingRef.current = 1;
        playerTargetPosRef.current = {
          x: (Math.random() - 0.5) * 1.8,
          z: Math.max(-14.6, Math.min(-10.2, -11.4 - surfaceOffset)),
        };
        // Freeze opponent at the net — passing shot went clean past them with no reach animation
        aiTargetPosRef.current = { x: aiPosRef.current.x, z: aiPosRef.current.z };
        aiVelRef.current = { vx: 0, vz: 0 };
        setLastShotReadout(`You · Passing Shot Winner (${pass.flight.speedMph} mph)`);
        setStatusHeadline(`Clean passing shot past ${opponent.name} at the net!`);
      } else {
        aiSwingRef.current = 1;
        aiTargetPosRef.current = {
          x: (Math.random() - 0.5) * 1.8,
          z: Math.min(14.6, Math.max(10.2, 11.4 + surfaceOffset)),
        };
        // Freeze player at the net — passing shot went clean past them with no reach animation
        playerTargetPosRef.current = { x: playerPosRef.current.x, z: playerPosRef.current.z };
        playerVelRef.current = { vx: 0, vz: 0 };
        setLastShotReadout(`${opponent.name} · Passing Shot Winner (${pass.flight.speedMph} mph)`);
        setStatusHeadline(`${opponent.name} rips a passing shot past the net!`);
      }

      spawnHitEffects(pass.flight.start, isPlayerPass, false);
      soundEngine.playHit('aggressive');
      ballTrailRef.current = [];
      bounceMarkRef.current = null;
      flightRef.current = pass.flight;
      setTelemetry((prev) => ({ ...prev, rallyShots: prev.rallyShots + 1 }));

      flightResolveMetaRef.current = {
        waitForAI: false,
        waitForPlayer: false,
        isWinner: true,
        freezeDefender: isPlayerPass ? 'ai' : 'player',
        outOfReachDetail: passDesc,
        chaseElapsedMs: 0,
      };
      pendingPostFlightRef.current = () => {
        concludePoint(
          actor,
          isPlayerPass ? 'Passing Shot Winner' : `${opponent.name} Passing Shot Winner`,
          `Passed cleanly past the net player · ${passDesc}`
        );
      };
      setPhaseSafe('BALL_IN_FLIGHT');
    },
    [concludePoint, opponent.name, setPhaseSafe, spawnHitEffects]
  );

  // Totally automatic occasional Lob in response to a Volley (zero user input, minimal success rate for both sides)
  const launchAutomaticLob = useCallback(
    (actor: 'player' | 'ai', fromPos: Vec3, forceShortSmash = false) => {
      rallyCountRef.current += 1;
      netExchangeCountRef.current += 1;
      lastShotWasPassingAttemptRef.current = false;
      const isPlayerLob = actor === 'player';
      const netPlayerX = isPlayerLob ? aiPosRef.current.x : playerPosRef.current.x;
      const lob = generateAutomaticLob(actor, fromPos, netPlayerX, forceShortSmash);
      const lobDesc = `Automatic Lob · ${lob.outcome.speedMph} mph`;

      if (isPlayerLob) {
        playerSwingRef.current = 1;
        playerTargetPosRef.current = { x: (Math.random() - 0.5) * 2.0, z: -11.4 };
      } else {
        aiSwingRef.current = 1;
        aiTargetPosRef.current = { x: (Math.random() - 0.5) * 2.0, z: 11.4 };
      }

      spawnHitEffects(lob.flight.start, isPlayerLob, false);
      soundEngine.playHit('defensive');
      ballTrailRef.current = [];
      bounceMarkRef.current = null;
      flightRef.current = lob.flight;
      setTelemetry((prev) => ({ ...prev, rallyShots: prev.rallyShots + 1 }));

      if (isPlayerLob) {
        setLastShotReadout(`Auto (You) · ${lobDesc}`);
        setStatusHeadline('Automatic lob in response to the volley');
        setReactionFeedback({ text: 'Automatic Lob!', tone: 'neutral' });
      } else {
        setLastShotReadout(`${opponent.name} · ${lobDesc}`);
        setStatusHeadline(`${opponent.name} responds with an automatic lob`);
        setReactionFeedback({ text: `${opponent.name} Lobbed!`, tone: 'neutral' });
      }

      // Position the net player reacting to the incoming lob
      if (lob.lobResult === 'short_smash' && lob.overheadContactPos) {
        if (isPlayerLob) {
          aiTargetPosRef.current = { x: lob.overheadContactPos.x, z: lob.overheadContactPos.z };
        } else {
          playerTargetPosRef.current = { x: lob.overheadContactPos.x, z: lob.overheadContactPos.z };
        }
      } else if (lob.lobResult === 'error_long') {
        if (isPlayerLob) {
          aiTargetPosRef.current = { x: aiPosRef.current.x, z: 4.4 };
        } else {
          playerTargetPosRef.current = { x: playerPosRef.current.x, z: -4.4 };
        }
      } else {
        // Successful deep lob forces the net player back off the net
        if (isPlayerLob) {
          aiAtNetRef.current = false;
          aiTargetPosRef.current = {
            x: Math.max(-5.8, Math.min(5.8, lob.flight.end.x)),
            z: lob.lobResult === 'winner' ? 10.2 : Math.min(12.6, lob.flight.end.z),
          };
        } else {
          playerAtNetRef.current = false;
          playerTargetPosRef.current = {
            x: Math.max(-5.8, Math.min(5.8, lob.flight.end.x)),
            z: lob.lobResult === 'winner' ? -10.2 : Math.max(-12.6, lob.flight.end.z),
          };
        }
      }

      const receiverMustReach = lob.lobResult === 'short_smash' || lob.lobResult === 'deep_in_play';
      flightResolveMetaRef.current = {
        waitForAI: isPlayerLob && receiverMustReach,
        waitForPlayer: !isPlayerLob && receiverMustReach,
        isWinner: lob.lobResult === 'winner',
        canBeOutOfReachWinner: false,
        outOfReachDetail: lobDesc,
        chaseElapsedMs: 0,
      };
      pendingPostFlightRef.current = () => {
        if (lob.lobResult === 'error_long') {
          concludePoint(
            isPlayerLob ? 'ai' : 'player',
            isPlayerLob ? 'Lob Missed Long' : `${opponent.name} Lob Out`,
            `${isPlayerLob ? 'Automatic lob' : `${opponent.name}'s lob`} sailed past the baseline`
          );
          return;
        }

        if (lob.lobResult === 'winner') {
          concludePoint(
            isPlayerLob ? 'player' : 'ai',
            isPlayerLob ? 'Lob Winner!' : `${opponent.name} Lob Winner`,
            `Cleared the net cleanly and landed deep · ${lobDesc}`
          );
          return;
        }

        if (lob.lobResult === 'short_smash' && lob.overheadContactPos) {
          const smashActor: 'player' | 'ai' = isPlayerLob ? 'ai' : 'player';
          const defenderX = isPlayerLob ? playerPosRef.current.x : aiPosRef.current.x;
          const smash = generateOverheadSmashFlight(smashActor, lob.overheadContactPos, defenderX);

          if (smashActor === 'player') {
            playerSwingRef.current = 1;
            aiTargetPosRef.current = {
              x: Math.max(-5.8, Math.min(5.8, aiPosRef.current.x + (smash.flight.bounce.x - aiPosRef.current.x) * 0.45)),
              z: 11.4,
            };
            setLastShotReadout(`You · Overhead Smash (${smash.flight.speedMph} mph)`);
            setStatusHeadline('Lob fell short — crushing the Overhead Smash!');
          } else {
            aiSwingRef.current = 1;
            playerTargetPosRef.current = {
              x: Math.max(-5.8, Math.min(5.8, playerPosRef.current.x + (smash.flight.bounce.x - playerPosRef.current.x) * 0.45)),
              z: -11.4,
            };
            setLastShotReadout(`${opponent.name} · Overhead Smash (${smash.flight.speedMph} mph)`);
            setStatusHeadline(`Lob fell short — ${opponent.name} crushes the Overhead Smash!`);
          }
          spawnHitEffects(smash.flight.start, smashActor === 'player', true);
          soundEngine.playHit('aggressive');
          ballTrailRef.current = [];
          bounceMarkRef.current = null;
          flightRef.current = smash.flight;
          flightResolveMetaRef.current = {
            waitForAI: false,
            waitForPlayer: false,
            isWinner: true,
            chaseElapsedMs: 0,
          };
          pendingPostFlightRef.current = () => {
            concludePoint(
              smashActor,
              smashActor === 'player' ? 'Overhead Smash Winner' : `${opponent.name} Smash Winner`,
              `Lob answered by overhead smash ${smash.openSideLabel.toLowerCase()} · ${smash.flight.speedMph} mph`
            );
          };
          setPhaseSafe('BALL_IN_FLIGHT');
          return;
        }

        // If lob happened late in a net exchange, end decisively instead of restarting a long rally
        if (netExchangeCountRef.current >= 2) {
          concludePoint(
            isPlayerLob ? 'player' : 'ai',
            isPlayerLob ? 'Deep Lob Winner!' : `${opponent.name} Deep Lob Winner`,
            `Forced error off the deep lob · ${lobDesc}`
          );
          return;
        }

        // Lob succeeded & stayed in play — net player chased it down deep and resumes rally
        if (isPlayerLob) {
          launchAIShotRef.current(
            { x: aiPosRef.current.x, y: 1.0, z: aiPosRef.current.z },
            false,
            false,
            false,
            false
          );
        } else {
          executeAutoPlayerShotRef.current(
            { x: playerPosRef.current.x, y: 1.0, z: playerPosRef.current.z },
            'groundstroke'
          );
        }
      };

      setPhaseSafe('BALL_IN_FLIGHT');
    },
    [concludePoint, opponent.name, setPhaseSafe, spawnHitEffects]
  );

  const executeAutoPlayerShot = useCallback(
    (fromPos: Vec3, shotKind: 'return' | 'groundstroke' | 'volley' = 'groundstroke') => {
      autoShotsSinceChoiceRef.current += 1;
      rallyCountRef.current += 1;
      const isVolley = shotKind === 'volley';
      const activeReturnPos = shotKind === 'return' ? returnPositionRef.current : undefined;
      const preferredMoveId = isVolley ? undefined : consumePresetMoveId('player');
      const opponentAtNet = aiAtNetRef.current;
      const answeringPassAttempt = isVolley && lastShotWasPassingAttemptRef.current;
      const netPlayActive =
        isVolley ||
        playerAtNetRef.current ||
        opponentAtNet ||
        playerApproachingNetRef.current ||
        Math.abs(fromPos.z) <= 6.8;
      if (netPlayActive) {
        netExchangeCountRef.current += 1;
      }

      const activeSurface = surfaceSettingsRef.current.surface;
      const surfaceProfile = getSurfaceGameplayProfile(activeSurface);
      const auto = generateAutoPlayerShot(
        fromPos,
        aiPosRef.current.x,
        shotKind,
        activeReturnPos,
        preferredMoveId,
        opponentAtNet,
        activeSurface
      );
      const isMiddle = auto.outcome.direction === 'middle';
      const shotVisual = getShotVisualDirection(
        auto.outcome.direction as ShotDirection,
        fromPos.x,
        false,
        'Right-handed'
      );
      const speedTag = auto.outcome.tactic === 'fast' ? 'Fast' : 'Slow';
      const baseDesc = `${speedTag} ${isVolley ? 'Volley ' : ''}${shotVisual.arrow} ${shotVisual.label} · ${auto.outcome.speedMph} mph · ${auto.outcome.playType}`;

      const bothAtNet = (isVolley || playerAtNetRef.current) && opponentAtNet;

      // Baseline Passing Shot Winner against opponent at the net -> freeze opponent at the net (no animation)!
      const isPassingShotWinner =
        !auto.outcome.isError &&
        !isVolley &&
        opponentAtNet &&
        (auto.outcome.isWinner || (netExchangeCountRef.current >= 2 && Math.random() < 0.45));

      if (isPassingShotWinner) {
        const prefSign: -1 | 1 | undefined =
          shotVisual.targetSide === 'left' ? -1 : shotVisual.targetSide === 'right' ? 1 : undefined;
        launchPassingShotWinner('player', fromPos, prefSign, `Auto · ${speedTag}`);
        return;
      }

      // Track whether this shot is a baseline passing-shot attempt intercepted by the opponent at the net
      lastShotWasPassingAttemptRef.current = !isVolley && opponentAtNet && !auto.outcome.isError;

      const forceDecisiveVolleyWin =
        !auto.outcome.isError &&
        isVolley &&
        (auto.outcome.isWinner ||
          bothAtNet ||
          netExchangeCountRef.current >= 2 ||
          Math.random() < 0.68);

      // Select one of the 4 realistic Volley Point-Won patterns when this volley wins the point
      let volleyWinPattern: VolleyWinPattern | null = null;
      if (forceDecisiveVolleyWin) {
        if (bothAtNet) {
          volleyWinPattern = Math.random() < 0.58 ? 'too_far' : null;
        } else {
          volleyWinPattern = pickVolleyWinPattern(
            auto.outcome.tactic === 'slow',
            answeringPassAttempt,
            !opponentAtNet
          );
        }
      }

      // Pattern 3 (lob answered by smash) OR occasional natural automatic lob after a non-winning volley
      const willTriggerOpponentLob =
        !auto.outcome.isError &&
        isVolley &&
        !opponentAtNet &&
        (volleyWinPattern === 'lob_smash' ||
          (!volleyWinPattern && Math.random() < LOB_RESPONSE_CHANCE));
      const forceLobShortSmash = volleyWinPattern === 'lob_smash';

      const isDirectVolleyWinner =
        volleyWinPattern === 'too_far' ||
        volleyWinPattern === 'drop_volley' ||
        volleyWinPattern === 'counter_pass_far';
      const resolvedAsWinner =
        isDirectVolleyWinner || (!isVolley && auto.outcome.isWinner);

      // If approaching off a short service-box/service-line groundstroke, follow it straight up to the net!
      if (playerApproachingNetRef.current) {
        playerApproachingNetRef.current = false;
        playerAtNetRef.current = true;
      }

      // Build the actual visual ball flight matching the selected volley pattern
      let activeFlight = auto.flight;
      let desc = baseDesc;
      let isDropVolleyWinner = false;
      let volleyWinTitle = 'Volley Winner';
      let volleyWinDetail = baseDesc;

      if (isDirectVolleyWinner) {
        const prefSign: -1 | 1 | undefined =
          shotVisual.targetSide === 'left' ? -1 : shotVisual.targetSide === 'right' ? 1 : undefined;
        if (volleyWinPattern === 'drop_volley') {
          const drop = generateDropVolleyWinnerFlight('player', fromPos, aiPosRef.current.x, prefSign);
          activeFlight = drop.flight;
          isDropVolleyWinner = true;
          desc = `Drop Volley ${drop.openSideLabel} · ${drop.flight.speedMph} mph`;
          volleyWinTitle = 'Drop Volley Winner';
          volleyWinDetail = `Short drop volley died near the net — ${opponent.name} couldn't get there · ${desc}`;
        } else {
          const vWin = generateVolleyWinnerFlight('player', fromPos, aiPosRef.current.x, prefSign);
          activeFlight = vWin.flight;
          desc = `Open-Court Volley ${vWin.openSideLabel} · ${vWin.flight.speedMph} mph`;
          volleyWinTitle = 'Volley Winner';
          volleyWinDetail =
            volleyWinPattern === 'counter_pass_far'
              ? `Answered ${opponent.name}'s passing shot with a volley too far away · ${desc}`
              : `Volley into the open court — too far away for ${opponent.name} · ${desc}`;
        }
      }

      if (isVolley || playerAtNetRef.current) {
        const netX = Math.max(-2.1, Math.min(2.1, activeFlight.bounce.x * 0.35));
        playerTargetPosRef.current = { x: netX, z: NET_Z_PLAYER };
      } else {
        const recoveryX = (Math.random() - 0.5) * 2.0;
        const recoveryZ = Math.max(
          -14.6,
          Math.min(-10.1, -11.4 - surfaceProfile.stanceDepthOffset - Math.random() * 0.6)
        );
        playerTargetPosRef.current = { x: recoveryX, z: recoveryZ };
      }

      playerSwingRef.current = 1;
      spawnHitEffects(activeFlight.start, true, false);
      soundEngine.playHit(
        isDropVolleyWinner
          ? 'defensive'
          : auto.outcome.tactic === 'fast' || isDirectVolleyWinner
            ? 'aggressive'
            : 'normal'
      );
      ballTrailRef.current = [];
      bounceMarkRef.current = null;
      flightRef.current = activeFlight;

      // Check if this groundstroke lands inside opponent's service box -> opponent approaches net (rarer on clay)
      const triggersOpponentApproach =
        !opponentAtNet &&
        !isVolley &&
        shotKind === 'groundstroke' &&
        !auto.outcome.isError &&
        !resolvedAsWinner &&
        isShortServiceBoxApproachBall(activeFlight.bounce.z, false) &&
        Math.random() < surfaceProfile.netApproachChance;

      if (triggersOpponentApproach) {
        aiApproachingNetRef.current = true;
      }

      const freezeOpponentAtNetVolley = bothAtNet && isDirectVolleyWinner;
      if (freezeOpponentAtNetVolley) {
        aiTargetPosRef.current = { x: aiPosRef.current.x, z: aiPosRef.current.z };
        aiVelRef.current = { vx: 0, vz: 0 };
      } else {
        const aiTargetZ = activeFlight.noBounce
          ? NET_Z_AI
          : isDropVolleyWinner
            ? Math.max(6.4, aiPosRef.current.z - 3.6)
            : triggersOpponentApproach
              ? Math.min(7.2, Math.max(4.8, activeFlight.bounce.z + 0.95))
              : Math.min(15.2, Math.max(6.1, activeFlight.end.z));

        aiTargetPosRef.current = {
          x: isDropVolleyWinner
            ? Math.max(-4.5, Math.min(4.5, aiPosRef.current.x + (activeFlight.bounce.x - aiPosRef.current.x) * 0.5))
            : resolvedAsWinner
              ? Math.max(
                  -6.3,
                  Math.min(6.3, aiPosRef.current.x + (activeFlight.end.x - aiPosRef.current.x) * 0.52)
                )
              : Math.max(-6.3, Math.min(6.3, activeFlight.end.x)),
          z: aiTargetZ,
        };
      }

      setTelemetry((prev) => ({ ...prev, rallyShots: prev.rallyShots + 1 }));
      setLastShotReadout(`Auto (You) · ${isDropVolleyWinner ? 'Drop Volley' : auto.presetName} · ${desc}`);
      setStatusHeadline(
        isDropVolleyWinner
          ? 'Soft drop volley right behind the net!'
          : isVolley
            ? 'Net volley in flight'
            : lastShotWasPassingAttemptRef.current
              ? 'Passing shot attempt — opponent steps in at the net'
              : playerAtNetRef.current
                ? 'Approaching the net for a volley'
                : 'Pre-set rally — watching exchange'
      );

      flightResolveMetaRef.current = {
        waitForAI: !auto.outcome.isError,
        isWinner: resolvedAsWinner,
        isDropVolleyWinner,
        freezeDefender: freezeOpponentAtNetVolley ? 'ai' : undefined,
        canBeOutOfReachWinner: !isMiddle && !activeFlight.noBounce,
        outOfReachDetail: desc,
        chaseElapsedMs: 0,
      };

      pendingPostFlightRef.current = () => {
        if (auto.outcome.isError) {
          concludePoint(
            'ai',
            isVolley ? 'Volley Error' : shotKind === 'return' ? 'Return Unforced Error' : 'Unforced Error',
            `Auto shot missed long · ${desc}`
          );
          return;
        }
        if (resolvedAsWinner) {
          concludePoint(
            'player',
            isVolley ? volleyWinTitle : 'Clean Winner',
            isVolley ? volleyWinDetail : `Auto-play winner · ${desc}`
          );
          return;
        }

        // Pattern 3: Opponent tries an automatic lob (which gets answered by an overhead smash!)
        if (willTriggerOpponentLob) {
          launchAutomaticLob(
            'ai',
            { x: aiPosRef.current.x, y: 0.88, z: aiPosRef.current.z },
            forceLobShortSmash
          );
          return;
        }

        const aiFromVolley = Boolean(activeFlight.noBounce && aiAtNetRef.current);
        launchAIShotRef.current(
          {
            x: aiPosRef.current.x,
            y: aiFromVolley ? 1.32 : 1.05,
            z: aiFromVolley ? NET_Z_AI : aiPosRef.current.z,
          },
          Math.random() < 0.45,
          false,
          false,
          aiFromVolley
        );
      };
      setPhaseSafe('BALL_IN_FLIGHT');
    },
    [
      concludePoint,
      consumePresetMoveId,
      launchAutomaticLob,
      launchPassingShotWinner,
      opponent.name,
      setPhaseSafe,
      spawnHitEffects,
    ]
  );

  useEffect(() => {
    executeAutoPlayerShotRef.current = executeAutoPlayerShot;
  }, [executeAutoPlayerShot]);

  const launchAIShot = useCallback(
    (
      aiFromPos: Vec3,
      aiHasDictation: boolean,
      forceUserDictationOnReply = false,
      favorShortBall = false,
      fromNetVolley = false
    ) => {
      rallyCountRef.current += 1;
      const preferredMoveId = fromNetVolley ? undefined : consumePresetMoveId('opponent');
      const playerWaitingAtNet = playerAtNetRef.current;
      const answeringPassAttempt = fromNetVolley && lastShotWasPassingAttemptRef.current;
      const netPlayActive =
        fromNetVolley ||
        aiAtNetRef.current ||
        playerWaitingAtNet ||
        aiApproachingNetRef.current ||
        Math.abs(aiFromPos.z) <= 6.8;
      if (netPlayActive) {
        netExchangeCountRef.current += 1;
      }

      const activeSurface = surfaceSettingsRef.current.surface;
      const surfaceProfile = getSurfaceGameplayProfile(activeSurface);
      const generated = generateAIShot(
        opponent,
        aiFromPos,
        aiHasDictation,
        favorShortBall,
        fromNetVolley,
        preferredMoveId,
        playerWaitingAtNet,
        activeSurface
      );
      const baseOutcomeDesc = `${depthLabel(generated.outcome.depth)} · ${speedLabel(generated.outcome.speedBucket)} · ${generated.outcome.speedMph} mph · ${generated.outcome.playType}`;

      setTelemetry((prev) => ({ ...prev, rallyShots: prev.rallyShots + 1 }));

      // If opponent was approaching on a short ball, move them up to the net right after striking
      if (aiApproachingNetRef.current) {
        aiApproachingNetRef.current = false;
        aiAtNetRef.current = true;
      }

      const bothAtNet = (fromNetVolley || aiAtNetRef.current) && playerWaitingAtNet;

      // Opponent Passing Shot Winner against User at the net -> freeze User at the net (no animation)!
      const isOpponentPassingWinner =
        !generated.outcome.isError &&
        !forceUserDictationOnReply &&
        playerWaitingAtNet &&
        !fromNetVolley &&
        (netExchangeCountRef.current >= 2 ? Math.random() < 0.34 : Math.random() < 0.18);

      if (isOpponentPassingWinner) {
        launchPassingShotWinner('ai', aiFromPos, undefined, opponent.name);
        return;
      }

      // Computer always handles reacting to incoming opponent shots automatically (no user reaction pause)

      // Track whether opponent is hitting a baseline passing-shot attempt toward User at the net
      lastShotWasPassingAttemptRef.current = !fromNetVolley && playerWaitingAtNet && !generated.outcome.isError;

      // Determine decisive net-play / 4-pattern volley winner outcomes upfront
      const aiWinsVolleyPoint =
        !generated.outcome.isError &&
        !forceUserDictationOnReply &&
        fromNetVolley &&
        (bothAtNet
          ? Math.random() < 0.55
          : netExchangeCountRef.current >= 2
            ? Math.random() < 0.8
            : Math.random() < 0.65);

      let aiVolleyPattern: VolleyWinPattern | null = null;
      if (aiWinsVolleyPoint) {
        if (bothAtNet) {
          aiVolleyPattern = 'too_far';
        } else {
          aiVolleyPattern = pickVolleyWinPattern(
            generated.outcome.speedBucket !== 'fast',
            answeringPassAttempt,
            !playerWaitingAtNet
          );
        }
      }

      // Pattern 3 (player attempts automatic lob -> opponent smashes it) OR natural occasional lob
      const willPlayerAutoLob =
        !generated.outcome.isError &&
        fromNetVolley &&
        !playerWaitingAtNet &&
        (aiVolleyPattern === 'lob_smash' ||
          (!aiVolleyPattern && Math.random() < LOB_RESPONSE_CHANCE));
      const forceLobShortSmash = aiVolleyPattern === 'lob_smash';

      const isDirectAIVolleyWinner =
        aiVolleyPattern === 'too_far' ||
        aiVolleyPattern === 'drop_volley' ||
        aiVolleyPattern === 'counter_pass_far';

      const isLongRallyAIWinner =
        !generated.outcome.isError &&
        !forceUserDictationOnReply &&
        !playerWaitingAtNet &&
        !fromNetVolley &&
        rallyCountRef.current >= surfaceProfile.longRallyAIWinnerMinShots &&
        aiHasDictation &&
        generated.outcome.speedBucket === 'fast' &&
        Math.random() < surfaceProfile.longRallyAIWinnerChance;

      const isDecisiveAIWinner = isDirectAIVolleyWinner || isLongRallyAIWinner;

      // Build the visual flight matching the selected volley pattern
      let activeFlight = generated.flight;
      let outcomeDesc = baseOutcomeDesc;
      let isDropVolleyWinner = false;
      let aiVolleyWinTitle = `${opponent.name} Volley Winner`;
      let aiVolleyWinDetail = baseOutcomeDesc;

      if (isDirectAIVolleyWinner) {
        if (aiVolleyPattern === 'drop_volley') {
          const drop = generateDropVolleyWinnerFlight('ai', aiFromPos, playerPosRef.current.x);
          activeFlight = drop.flight;
          isDropVolleyWinner = true;
          outcomeDesc = `Drop Volley ${drop.openSideLabel} · ${drop.flight.speedMph} mph`;
          aiVolleyWinTitle = `${opponent.name} Drop Volley Winner`;
          aiVolleyWinDetail = `Drop volley landed too short near the net — couldn't get there · ${outcomeDesc}`;
        } else {
          const vWin = generateVolleyWinnerFlight('ai', aiFromPos, playerPosRef.current.x);
          activeFlight = vWin.flight;
          outcomeDesc = `Open-Court Volley ${vWin.openSideLabel} · ${vWin.flight.speedMph} mph`;
          aiVolleyWinTitle = `${opponent.name} Volley Winner`;
          aiVolleyWinDetail =
            aiVolleyPattern === 'counter_pass_far'
              ? `Answered your passing shot with an open-court volley too far away · ${outcomeDesc}`
              : `Volley into the open court — too far away to reach · ${outcomeDesc}`;
        }
      }

      // Position AI post-contact smoothly (respects surface baseline depth)
      if (fromNetVolley || aiAtNetRef.current) {
        aiTargetPosRef.current = {
          x: Math.max(-2.1, Math.min(2.1, activeFlight.bounce.x * 0.35)),
          z: NET_Z_AI,
        };
      } else {
        const aiHomeMin = Math.max(9.8, 10.8 + surfaceProfile.stanceDepthOffset);
        const aiHomeMax = Math.min(14.8, 12.2 + surfaceProfile.stanceDepthOffset);
        aiTargetPosRef.current = {
          x: Math.max(-2.2, Math.min(2.2, activeFlight.start.x * 0.45)),
          z: Math.min(aiHomeMax, Math.max(aiHomeMin, aiPosRef.current.z)),
        };
      }

      // Execute opponent's pre-set groundstroke/volley live cleanly from arrived contact position
      aiSwingRef.current = 1;
      spawnHitEffects(activeFlight.start, false, false);
      soundEngine.playHit(
        isDropVolleyWinner
          ? 'defensive'
          : aiHasDictation || fromNetVolley
            ? 'aggressive'
            : 'normal'
      );
      ballTrailRef.current = [];
      bounceMarkRef.current = null;

      // Check if opponent's groundstroke lands inside user's service box -> user approaches net (rarer on clay)
      const triggersPlayerApproach =
        !playerWaitingAtNet &&
        !fromNetVolley &&
        !generated.outcome.isError &&
        !isDecisiveAIWinner &&
        isShortServiceBoxApproachBall(activeFlight.bounce.z, false) &&
        Math.random() < surfaceProfile.netApproachChance;

      if (triggersPlayerApproach) {
        playerApproachingNetRef.current = true;
      }

      setLastShotReadout(
        `${opponent.name} · ${isDropVolleyWinner ? 'Drop Volley' : generated.presetName} · ${outcomeDesc}`
      );
      setStatusHeadline(
        isDropVolleyWinner
          ? `${opponent.name} cushions a short drop volley!`
          : playerWaitingAtNet
            ? lastShotWasPassingAttemptRef.current
              ? `${opponent.name} tries a passing shot — stepping in to volley!`
              : `${opponent.name} reply — stepping into net volley`
            : fromNetVolley
              ? `${opponent.name} punches a net volley`
              : triggersPlayerApproach
                ? 'Short ball near service line — moving up to the net!'
                : forceUserDictationOnReply
                  ? `${opponent.name} defensive reply — setting up your dictation shot`
                  : 'Pre-set rally — watching exchange'
      );
      flightRef.current = activeFlight;

      const freezePlayerAtNetVolley = bothAtNet && isDirectAIVolleyWinner;
      if (freezePlayerAtNetVolley) {
        playerTargetPosRef.current = { x: playerPosRef.current.x, z: playerPosRef.current.z };
        playerVelRef.current = { vx: 0, vz: 0 };
      } else {
        const playerTargetZ = activeFlight.noBounce
          ? NET_Z_PLAYER
          : isDropVolleyWinner
            ? Math.min(-6.4, playerPosRef.current.z + 3.6)
            : triggersPlayerApproach
              ? Math.max(-7.2, Math.min(-4.8, activeFlight.bounce.z - 0.95))
              : Math.max(-15.2, Math.min(-6.1, activeFlight.end.z - 0.25));

        playerTargetPosRef.current = {
          x: isDropVolleyWinner
            ? Math.max(-4.5, Math.min(4.5, playerPosRef.current.x + (activeFlight.bounce.x - playerPosRef.current.x) * 0.5))
            : isDecisiveAIWinner
              ? Math.max(
                  -6.3,
                  Math.min(
                    6.3,
                    playerPosRef.current.x + (activeFlight.end.x - playerPosRef.current.x) * 0.52
                  )
                )
              : Math.max(-6.3, Math.min(6.3, activeFlight.end.x)),
          z: playerTargetZ,
        };
      }

      flightResolveMetaRef.current = {
        waitForPlayer: !generated.outcome.isError,
        isWinner: isDecisiveAIWinner,
        isDropVolleyWinner,
        freezeDefender: freezePlayerAtNetVolley ? 'player' : undefined,
        canPlayerMissOutOfReach:
          !forceUserDictationOnReply &&
          !playerWaitingAtNet &&
          !willPlayerAutoLob &&
          generated.outcome.speedBucket === 'fast',
        outOfReachDetail: outcomeDesc,
        chaseElapsedMs: 0,
      };

      pendingPostFlightRef.current = () => {
        if (generated.outcome.isError) {
          concludePoint(
            'player',
            fromNetVolley ? `${opponent.name} Volley Error` : `${opponent.name} Unforced Error`,
            `${opponent.name} missed long · ${outcomeDesc}`
          );
          return;
        }

        if (isDirectAIVolleyWinner) {
          concludePoint('ai', aiVolleyWinTitle, aiVolleyWinDetail);
          return;
        }

        if (isLongRallyAIWinner) {
          concludePoint('ai', `${opponent.name} Winner`, outcomeDesc);
          return;
        }

        // If user's character is at the net, handle the Volley AFTER reaching contact!
        if (playerWaitingAtNet && activeFlight.noBounce) {
          const promptVolley =
            forceUserDictationOnReply ||
            pointsWithoutChoiceRef.current >= 1 ||
            Math.random() < 0.78;
          if (promptVolley) {
            openDictationChoice(
              activeFlight.end.x,
              NET_Z_PLAYER,
              'volley',
              'Dictate Volley',
              'short',
              generated.outcome.speedBucket
            );
          } else {
            executeAutoPlayerShot(
              { x: playerPosRef.current.x, y: 1.32, z: NET_Z_PLAYER },
              'volley'
            );
          }
          return;
        }

        // Pattern 3: Player tries an automatic lob (which opponent answers with an overhead smash!)
        if (willPlayerAutoLob) {
          launchAutomaticLob(
            'player',
            {
              x: playerPosRef.current.x,
              y: 0.88,
              z: playerPosRef.current.z,
            },
            forceLobShortSmash
          );
          return;
        }

        // If opponent is at the net and exchange is already at 2+ shots, finish cleanly with a real Passing Shot Winner (opponent frozen at net)!
        if (fromNetVolley && !playerWaitingAtNet && netExchangeCountRef.current >= 2) {
          launchPassingShotWinner(
            'player',
            { x: playerPosRef.current.x, y: 1.0, z: playerPosRef.current.z },
            undefined,
            'Counter'
          );
          return;
        }

        // Check if this ball gives the user a Groundstroke Dictation moment
        const shouldPromptDictate =
          forceUserDictationOnReply ||
          (autoShotsSinceChoiceRef.current >= 1 &&
            (pointsWithoutChoiceRef.current >= 1 || Math.random() < 0.42));

        if (shouldPromptDictate) {
          openDictationChoice(
            activeFlight.end.x,
            triggersPlayerApproach
              ? Math.max(-7.2, Math.min(-4.8, activeFlight.bounce.z - 0.95))
              : activeFlight.end.z,
            'groundstroke',
            triggersPlayerApproach ? 'Approach Shot (Going to Net)' : 'Dictate Groundstroke',
            generated.outcome.depth,
            generated.outcome.speedBucket
          );
          return;
        }

        // Otherwise, computer automatically plays the player's groundstroke reply from arrived position
        executeAutoPlayerShot(
          {
            x: playerPosRef.current.x,
            y: 1.0,
            z: triggersPlayerApproach
              ? Math.max(-7.2, Math.min(-4.8, activeFlight.bounce.z - 0.95))
              : playerPosRef.current.z,
          },
          'groundstroke'
        );
      };
      setPhaseSafe('BALL_IN_FLIGHT');
    },
    [
      concludePoint,
      consumePresetMoveId,
      executeAutoPlayerShot,
      launchAutomaticLob,
      launchPassingShotWinner,
      markUserChoiceTriggered,
      openDictationChoice,
      opponent,
      setPhaseSafe,
      spawnHitEffects,
    ]
  );

  useEffect(() => {
    launchAIShotRef.current = launchAIShot;
  }, [launchAIShot]);

  // Executes a serve for the player's side (either user-chosen or automated by computer)
  const firePlayerServe = useCallback(
    (zone: ServeZone, chosenTactic: TacticStyle, isAutoServe: boolean) => {
      const activeSurface = surfaceSettingsRef.current.surface;
      const surfaceProfile = getSurfaceGameplayProfile(activeSurface);
      const side = getCourtSideForScore(scoreRef.current);
      const aiReturnZ = aiPosRef.current.z;
      const { flight, outcome, playerStartX, aiGuessedZone } = generatePlayerServe(
        zone,
        chosenTactic,
        side,
        aiReturnZ,
        activeSurface
      );
      const serveVisual = getServeVisualDirection(zone, side, true);
      const isMiddle = zone === 'middle';
      const isMiddleWrongFootedAce =
        !outcome.isError && isMiddle && outcome.isWinner && aiGuessedZone !== 'middle';
      const aiGuessedVisual = getServeVisualDirection(aiGuessedZone, side, true);
      const serveDesc = `${chosenTactic === 'fast' ? 'Fast' : 'Slow'} ${serveVisual.arrow} ${serveVisual.label} · ${outcome.speedMph} mph`;

      // Serve & Volley frequency scales strongly with surface (rare on clay, frequent on grass)
      const svChance = Math.min(0.62, PLAYER_SERVE_VOLLEY_CHANCE * surfaceProfile.serveAndVolleyMult);
      const doServeAndVolley =
        !outcome.isError && !outcome.isWinner && Math.random() < svChance;
      if (doServeAndVolley) {
        playerAtNetRef.current = true;
        playerTargetPosRef.current = { x: playerStartX * 0.4, z: NET_Z_PLAYER };
        setReactionFeedback({ text: 'Serve & Volley — rushing the net!', tone: 'positive' });
      } else {
        // Recover to surface-appropriate baseline depth after serving
        playerTargetPosRef.current = {
          x: playerStartX * 0.45,
          z: Math.max(-14.4, Math.min(-10.5, -11.55 - surfaceProfile.stanceDepthOffset * 0.7)),
        };
        if (isMiddleWrongFootedAce) {
          setReactionFeedback({
            text: `${opponent.name} guessed ${aiGuessedVisual.label} — wrong-footed by Middle serve`,
            tone: 'positive',
          });
        }
      }

      setHoverServeZone(null);
      playerSwingRef.current = 1;
      spawnHitEffects(flight.start, true, true);
      soundEngine.playHit('serve');
      ballTrailRef.current = [];
      bounceMarkRef.current = null;
      flightRef.current = flight;

      const farSign = side === 'deuce' ? -1 : 1;
      const aiGuessedX = aiGuessedZone === 'down_the_t' ? 0.45 * farSign : 4.55 * farSign;
      aiTargetPosRef.current = {
        x: isMiddleWrongFootedAce
          ? aiGuessedX
          : outcome.isWinner
            ? aiPosRef.current.x + (flight.end.x - aiPosRef.current.x) * 0.45
            : Math.max(-6.2, Math.min(6.2, flight.end.x)),
        z: aiReturnZ,
      };

      const attemptNum = serveAttemptRef.current;
      const attemptLabel = attemptNum === 1 ? '1st Serve' : '2nd Serve';
      setLastShotReadout(
        `${isAutoServe ? 'Auto (You)' : 'Your'} ${attemptLabel}${doServeAndVolley ? ' (S&V)' : ''} · ${serveDesc}`
      );
      setStatusHeadline(
        doServeAndVolley
          ? 'Serve & Volley — charging the net!'
          : isAutoServe
            ? `Pre-set auto-play · ${attemptLabel} in flight`
            : `Your ${attemptLabel} in flight`
      );

      flightResolveMetaRef.current = {
        waitForAI: !outcome.isError,
        isWinner: outcome.isWinner,
        canBeOutOfReachWinner: !isMiddle,
        outOfReachDetail: serveDesc,
        chaseElapsedMs: 0,
      };

      pendingPostFlightRef.current = () => {
        if (outcome.isError) {
          playerAtNetRef.current = false;
          aiAtNetRef.current = false;
          playerApproachingNetRef.current = false;
          aiApproachingNetRef.current = false;
          netExchangeCountRef.current = 0;
          lastShotWasPassingAttemptRef.current = false;
          if (serveAttemptRef.current === 1) {
            clearSecondServeTimeout();
            serveAttemptRef.current = 2;
            setServeAttempt(2);
            ballPosRef.current = null;
            ballTrailRef.current = [];
            const plX = side === 'deuce' ? 1.05 : -1.05;
            const aiX = side === 'deuce' ? -RETURN_START_X_ABS : RETURN_START_X_ABS;
            const nextAiZ = rollAIReturnZ(2, surfaceSettingsRef.current.surface);
            playerTargetPosRef.current = { x: plX, z: -11.75 };
            aiTargetPosRef.current = { x: aiX, z: nextAiZ };
            soundEngine.playTick(true);
            setReactionFeedback({
              text: '1st Serve Fault — 2nd Serve',
              tone: 'negative',
            });
            setLastShotReadout(`Fault · 1st serve missed (${serveDesc}) — 2nd Serve`);
            setStatusHeadline('1st Serve Fault — preparing 2nd serve...');

            secondServeTimeoutRef.current = window.setTimeout(() => {
              secondServeTimeoutRef.current = null;
              bounceMarkRef.current = null;
              playerPosRef.current = { x: plX, z: -11.75 };
              playerTargetPosRef.current = { x: plX, z: -11.75 };
              playerVelRef.current = { vx: 0, vz: 0 };
              aiPosRef.current = { x: aiX, z: nextAiZ };
              aiTargetPosRef.current = { x: aiX, z: nextAiZ };
              aiVelRef.current = { vx: 0, vz: 0 };

              if (!isAutoServe) {
                const computerSpeed = rollComputerBallSpeed('serve_2');
                tacticRef.current = computerSpeed;
                const now = performance.now();
                timerStartRef.current = now;
                timerTotalRef.current = DECISION_WINDOW_MS;
                timerDeadlineRef.current = now + DECISION_WINDOW_MS;
                lastTickRef.current = false;
                setCountdownTotalMs(DECISION_WINDOW_MS);
                setCountdownMs(DECISION_WINDOW_MS);
                setStatusHeadline(
                  `Your 2nd Serve · ${side === 'deuce' ? 'Deuce Court' : 'Ad Court'} — choose direction`
                );
                setPhaseSafe('PLAYER_SERVE_CHOOSE');
              } else {
                // Pre-set auto 2nd serve with realistic Trophy Position toss mechanics
                const presetSecond = selectPresetPlayerAutoServe(2);
                pendingPlayerServeRef.current = {
                  zone: presetSecond.zone,
                  tactic: presetSecond.tactic,
                  isAuto: true,
                };
                playerTossElapsedRef.current = 0;
                setPhaseSafe('PLAYER_SERVE_TOSS');
              }
            }, SECOND_SERVE_DELAY_MS);
            return;
          }
          concludePoint(
            'ai',
            'Double Fault',
            `2nd serve fault (${outcome.errorChancePct ?? 5}% risk) · ${serveDesc}`
          );
          return;
        }
        if (outcome.isWinner) {
          if (isMiddleWrongFootedAce) {
            concludePoint(
              'player',
              'Wrong-Footed Ace',
              `${opponent.name} guessed ${aiGuessedVisual.label} · ${serveDesc}`
            );
          } else {
            concludePoint('player', 'Service Ace', serveDesc);
          }
          return;
        }

        if (isAutoServe) {
          autoShotsSinceChoiceRef.current += 1;
        }

        // Aiming Middle gives computer strong chance to react & neutralize; corner fast serve keeps edge
        const aiReactedWell = isMiddle ? Math.random() < 0.72 : Math.random() < 0.42;
        if (!isAutoServe && isMiddle && !doServeAndVolley) {
          setReactionFeedback({
            text: `${opponent.name} reacted cleanly to your Middle serve`,
            tone: 'neutral',
          });
        }
        launchAIShot(
          { x: aiPosRef.current.x, y: 1.05, z: aiPosRef.current.z },
          aiReactedWell,
          false,
          !isMiddle && chosenTactic === 'fast',
          false
        );
      };

      setPhaseSafe('BALL_IN_FLIGHT');
    },
    [clearSecondServeTimeout, concludePoint, launchAIShot, opponent.name, setPhaseSafe, spawnHitEffects]
  );

  // Launches the active point cleanly (mostly pre-set auto-play; occasionally pauses for User Serve or User Serve-Return)
  const beginActivePoint = useCallback(
    (isSecondServe = false) => {
      clearSecondServeTimeout();
      playerScrambleRef.current = 0;
      aiScrambleRef.current = 0;
      hitFlashRef.current = null;
      particlesRef.current = [];
      netRippleAgeRef.current = null;
      const currentScore = scoreRef.current;
      const side: CourtSide = getCourtSideForScore(currentScore);

      if (!isSecondServe) {
        serveAttemptRef.current = 1;
        setServeAttempt(1);
        userChoiceThisPointRef.current = false;
        rallyCountRef.current = 0;
        autoShotsSinceChoiceRef.current = 1;
        activeSequenceRef.current = selectPresetSequence(opponent);
        sequenceStepIdxRef.current = 0;
      }

      flightRef.current = null;
      ballPosRef.current = null;
      ballTrailRef.current = [];
      bounceMarkRef.current = null;
      pendingServeRef.current = null;
      pendingPostFlightRef.current = null;
      flightResolveMetaRef.current = null;
      previewDirectionsRef.current = [];
      dictationStanceRef.current = null;
      aggressiveReturnBonusRef.current = false;
      playerAtNetRef.current = false;
      aiAtNetRef.current = false;
      playerApproachingNetRef.current = false;
      aiApproachingNetRef.current = false;
      netExchangeCountRef.current = 0;
      lastShotWasPassingAttemptRef.current = false;

      setDictationStance(null);
      setPointBanner(null);
      if (!isSecondServe) setReactionFeedback(null);
      setHoverDirection(null);
      setHoverServeZone(null);
      setCountdownMs(0);

      const activeSurface = surfaceSettingsRef.current.surface;
      if (currentScore.server === 'ai') {
        if (!isSecondServe) {
          const presetDepth = getPresetReturnPosition(returnDepthCursorRef.current, 1, activeSurface);
          returnDepthCursorRef.current += 1;
          returnPositionRef.current = presetDepth;
          setReturnPosition(presetDepth);
        }
        const aiX = side === 'deuce' ? -1.05 : 1.05;
        const plX = side === 'deuce' ? RETURN_START_X_ABS : -RETURN_START_X_ABS;
        const plZ = getReturnZ(returnPositionRef.current, activeSurface);
        aiPosRef.current = { x: aiX, z: 11.75 };
        aiTargetPosRef.current = { x: aiX, z: 11.75 };
        aiVelRef.current = { vx: 0, vz: 0 };
        playerPosRef.current = { x: plX, z: plZ };
        playerTargetPosRef.current = { x: plX, z: plZ };
        playerVelRef.current = { vx: 0, vz: 0 };
        if (cameraModeRef.current === 'first_person') {
          cameraFocusRef.current = { x: plX, z: plZ };
          cameraLookXRef.current = 0;
          cameraLookYRef.current = 0.72;
        }

        // Computer always handles reacting to opponent serves automatically
        const attemptLabel = serveAttemptRef.current === 1 ? '1st Serve' : '2nd Serve';
        readyElapsedRef.current = 0;
        setStatusHeadline(`Auto-play · ${opponent.name} serving (${attemptLabel})`);
        setLastShotReadout(`Auto-play · ${side === 'deuce' ? 'Deuce Court' : 'Ad Court'}`);
        setPhaseSafe('POINT_READY');
      } else {
        const plX = side === 'deuce' ? 1.05 : -1.05;
        const aiX = side === 'deuce' ? -RETURN_START_X_ABS : RETURN_START_X_ABS;
        const aiZ = rollAIReturnZ(1, activeSurface);
        playerPosRef.current = { x: plX, z: -11.75 };
        playerTargetPosRef.current = { x: plX, z: -11.75 };
        playerVelRef.current = { vx: 0, vz: 0 };
        aiPosRef.current = { x: aiX, z: aiZ };
        aiTargetPosRef.current = { x: aiX, z: aiZ };
        aiVelRef.current = { vx: 0, vz: 0 };
        if (cameraModeRef.current === 'first_person') {
          cameraFocusRef.current = { x: plX, z: -11.75 };
          cameraLookXRef.current = 0;
          cameraLookYRef.current = 0.72;
        }

        const triggerUserServe =
          pointsWithoutChoiceRef.current >= 1 || Math.random() < 0.42;

        if (triggerUserServe) {
          markUserChoiceTriggered();
          const computerSpeed = rollComputerBallSpeed('serve_1');
          tacticRef.current = computerSpeed;
          const now = performance.now();
          timerStartRef.current = now;
          timerTotalRef.current = DECISION_WINDOW_MS;
          timerDeadlineRef.current = now + DECISION_WINDOW_MS;
          lastTickRef.current = false;
          setCountdownTotalMs(DECISION_WINDOW_MS);
          setCountdownMs(DECISION_WINDOW_MS);
          setStatusHeadline(
            `Your Serve Moment · ${side === 'deuce' ? 'Deuce Court' : 'Ad Court'} — choose direction`
          );
          setLastShotReadout('Dictate your serve');
          setPhaseSafe('PLAYER_SERVE_CHOOSE');
        } else {
          // Execute a pre-set auto-serve with realistic Trophy Position toss mechanics
          const presetAutoServe = selectPresetPlayerAutoServe(1);
          pendingPlayerServeRef.current = {
            zone: presetAutoServe.zone,
            tactic: presetAutoServe.tactic,
            isAuto: true,
          };
          playerTossElapsedRef.current = 0;
          setPhaseSafe('PLAYER_SERVE_TOSS');
        }
      }
    },
    [clearSecondServeTimeout, markUserChoiceTriggered, opponent, setPhaseSafe]
  );

  // Pre-match sportsmanship scene: both players meet at the net and wish each other good luck (First-Person POV)
  const beginPreMatchGreeting = useCallback(() => {
    soundEngine.unlock();
    clearSecondServeTimeout();
    flightRef.current = null;
    ballPosRef.current = null;
    ballTrailRef.current = [];
    bounceMarkRef.current = null;
    pendingServeRef.current = null;
    pendingPlayerServeRef.current = null;
    pendingPostFlightRef.current = null;
    flightResolveMetaRef.current = null;
    previewDirectionsRef.current = [];
    dictationStanceRef.current = null;
    setDictationStance(null);
    setPointBanner(null);

    playerPosRef.current = { x: 0, z: -1.18 };
    playerTargetPosRef.current = { x: 0, z: -1.18 };
    playerVelRef.current = { vx: 0, vz: 0 };
    aiPosRef.current = { x: 0, z: 1.18 };
    aiTargetPosRef.current = { x: 0, z: 1.18 };
    aiVelRef.current = { vx: 0, vz: 0 };
    if (cameraModeRef.current === 'first_person') {
      cameraFocusRef.current = { x: 0, z: -1.18 };
      cameraLookXRef.current = 0;
      cameraLookYRef.current = 1.44;
    }
    sportsmanshipElapsedRef.current = 0;
    setStatusHeadline(`Good luck vs ${opponent.name}`);
    setPhaseSafe('PRE_MATCH_GREETING');
  }, [clearSecondServeTimeout, opponent.name, setPhaseSafe]);

  // Prepares the initial match start screen (only shown at 0-0 start of match)
  const prepareMatchStartScreen = useCallback(() => {
    clearSecondServeTimeout();
    playerScrambleRef.current = 0;
    aiScrambleRef.current = 0;
    hitFlashRef.current = null;
    particlesRef.current = [];
    netRippleAgeRef.current = null;
    const currentScore = scoreRef.current;
    const side: CourtSide = getCourtSideForScore(currentScore);
    const aiX = side === 'deuce' ? -1.05 : 1.05;
    const plX = side === 'deuce' ? RETURN_START_X_ABS : -RETURN_START_X_ABS;
    const plZ = getReturnZ(returnPositionRef.current, surfaceSettingsRef.current.surface);

    flightRef.current = null;
    ballPosRef.current = null;
    ballTrailRef.current = [];
    bounceMarkRef.current = null;
    pendingServeRef.current = null;
    pendingPostFlightRef.current = null;
    flightResolveMetaRef.current = null;
    previewDirectionsRef.current = [];
    dictationStanceRef.current = null;
    aggressiveReturnBonusRef.current = false;
    playerAtNetRef.current = false;
    aiAtNetRef.current = false;
    playerApproachingNetRef.current = false;
    aiApproachingNetRef.current = false;
    netExchangeCountRef.current = 0;
    lastShotWasPassingAttemptRef.current = false;
    autoShotsSinceChoiceRef.current = 0;
    pointsWithoutChoiceRef.current = 0;
    userChoiceThisPointRef.current = false;
    rallyCountRef.current = 0;

    aiPosRef.current = { x: aiX, z: 11.75 };
    aiTargetPosRef.current = { x: aiX, z: 11.75 };
    aiVelRef.current = { vx: 0, vz: 0 };
    playerPosRef.current = { x: plX, z: plZ };
    playerTargetPosRef.current = { x: plX, z: plZ };
    playerVelRef.current = { vx: 0, vz: 0 };

    setServeAttempt(1);
    serveAttemptRef.current = 1;
    setDictationStance(null);
    setPointBanner(null);
    setReactionFeedback(null);
    setHoverDirection(null);
    setHoverServeZone(null);
    setCountdownMs(0);

    setStatusHeadline('Ready to begin match');
    setLastShotReadout(`vs ${opponent.name}`);
    setPhaseSafe('POINT_CONFIRM');
  }, [clearSecondServeTimeout, opponent.name, setPhaseSafe]);

  const prepareAISecondServe = useCallback(
    (faultDesc: string) => {
      clearSecondServeTimeout();
      serveAttemptRef.current = 2;
      setServeAttempt(2);
      flightRef.current = null;
      ballPosRef.current = null;
      ballTrailRef.current = [];
      playerAtNetRef.current = false;
      aiAtNetRef.current = false;
      playerApproachingNetRef.current = false;
      aiApproachingNetRef.current = false;
      netExchangeCountRef.current = 0;
      lastShotWasPassingAttemptRef.current = false;

      const activeSurface = surfaceSettingsRef.current.surface;
      const side = getCourtSideForScore(scoreRef.current);
      const aiX = side === 'deuce' ? -1.05 : 1.05;
      const plX = side === 'deuce' ? RETURN_START_X_ABS : -RETURN_START_X_ABS;
      const secondServeDepth = getPresetReturnPosition(returnDepthCursorRef.current, 2, activeSurface);
      returnDepthCursorRef.current += 1;
      returnPositionRef.current = secondServeDepth;
      setReturnPosition(secondServeDepth);
      const plZ = getReturnZ(secondServeDepth, activeSurface);
      aiTargetPosRef.current = { x: aiX, z: 11.75 };
      playerTargetPosRef.current = { x: plX, z: plZ };

      soundEngine.playTick(false);
      setReactionFeedback({
        text: `${opponent.name} 1st Serve Fault — 2nd Serve`,
        tone: 'neutral',
      });
      setLastShotReadout(`${opponent.name} 1st Serve Fault (${faultDesc}) — 2nd Serve`);
      setStatusHeadline(`${opponent.name} 1st Serve Fault — preparing 2nd serve...`);

      secondServeTimeoutRef.current = window.setTimeout(() => {
        secondServeTimeoutRef.current = null;
        beginActivePoint(true);
      }, SECOND_SERVE_DELAY_MS);
    },
    [beginActivePoint, clearSecondServeTimeout, opponent.name]
  );

  // Initialize match on mount / opponent change
  useEffect(() => {
    const fresh = createInitialScore();
    scoreRef.current = fresh;
    setScore(fresh);
    returnPositionRef.current = 'standard';
    setReturnPosition('standard');
    setMatchWinner(null);
    setTelemetry({
      userMomentsPlayed: 0,
      rallyShots: 0,
    });
    prepareMatchStartScreen();
    if (autoStart && !autoStartedRef.current) {
      autoStartedRef.current = true;
      beginPreMatchGreeting();
    }
  }, [autoStart, beginPreMatchGreeting, opponent, prepareMatchStartScreen]);

  const handleRestartMatch = useCallback(() => {
    const fresh = createInitialScore();
    scoreRef.current = fresh;
    setScore(fresh);
    returnPositionRef.current = 'standard';
    setReturnPosition('standard');
    setMatchWinner(null);
    setTelemetry({
      userMomentsPlayed: 0,
      rallyShots: 0,
    });
    prepareMatchStartScreen();
  }, [prepareMatchStartScreen]);

  // 1. User dictates play (Return, Groundstroke, or Volley — chooses Speed + Direction)
  const handleDictateShot = useCallback(
    (directionInput: ShotDirection | null, autoChosen = false) => {
      if (phaseRef.current !== 'PLAYER_DICTATE') return;

      const currentStance = dictationStanceRef.current;
      const currentShotKind = dictateShotKindRef.current;
      const isVolley = currentShotKind === 'volley';
      previewDirectionsRef.current = [];
      setHoverDirection(null);

      const availableDirs: readonly ShotDirection[] = currentStance?.availableDirections ?? [
        'crosscourt',
        'middle',
        'down_the_line',
      ];
      const isAuto = autoChosen || !directionInput;
      const direction: ShotDirection =
        directionInput ?? availableDirs[Math.floor(Math.random() * availableDirs.length)];

      const activeTactic: TacticStyle = tacticRef.current;

      const strikeX = currentStance?.ballStrikeX ?? playerPosRef.current.x;
      const strikeZ = currentStance?.playerPosZ ?? (isVolley ? NET_Z_PLAYER : -11.4);
      const steppedInReturnBonus = aggressiveReturnBonusRef.current;
      const isShortPutaway = strikeZ > -9.2;
      const activeReturnPos = currentShotKind === 'return' ? returnPositionRef.current : undefined;

      // Capture exact pressed button snapshot for gameplay video recording
      const orderedDirs = sortDirectionsSpatially(
        availableDirs,
        strikeX,
        false,
        'Right-handed'
      );
      const pressedIdx = Math.max(0, orderedDirs.indexOf(direction));
      const pressedInfo = getShotVisualDirection(direction, strikeX, false, 'Right-handed');
      const activeSurface = surfaceSettingsRef.current.surface;
      const surfaceProfile = getSurfaceGameplayProfile(activeSurface);
      lastDecisionPressRef.current = {
        title: `Dictate ${currentShotKind === 'return' ? 'Return' : isVolley ? 'Volley' : 'Shot'}`,
        speed: activeTactic,
        buttons: orderedDirs.map((d) => {
          const dInfo = getShotVisualDirection(d, strikeX, false, 'Right-handed');
          const dErr = getShotErrorChance(
            currentShotKind,
            activeTactic,
            d,
            activeReturnPos,
            activeSurface
          );
          return {
            arrow: dInfo.arrow,
            label: dInfo.label,
            sublabel: `${dErr.errorPct}% err`,
          };
        }),
        pressedIndex: pressedIdx,
        pressedLabel: `${pressedInfo.arrow} ${pressedInfo.label}`,
        isAuto,
        pressedAtMs: performance.now(),
      };
      const opponentAtNet = aiAtNetRef.current;
      const answeringPassAttempt = isVolley && lastShotWasPassingAttemptRef.current;
      const netPlayActive =
        isVolley ||
        playerAtNetRef.current ||
        opponentAtNet ||
        playerApproachingNetRef.current ||
        Math.abs(strikeZ) <= 6.8;
      if (netPlayActive) {
        netExchangeCountRef.current += 1;
      }

      const { flight, outcome } = generatePlayerDictatedShot(
        direction,
        activeTactic,
        { x: strikeX, y: isVolley ? 1.32 : 1.02, z: strikeZ },
        aiPosRef.current.x,
        steppedInReturnBonus || isShortPutaway || isVolley,
        currentShotKind,
        activeReturnPos,
        opponentAtNet,
        activeSurface
      );

      const isMiddle = direction === 'middle';
      const shotVisual = getShotVisualDirection(direction, strikeX, false, 'Right-handed');
      const baseShotDesc = `${activeTactic === 'fast' ? 'Fast' : 'Slow'} ${isVolley ? 'Volley ' : ''}${shotVisual.arrow} ${shotVisual.label} · ${outcome.speedMph} mph · ${outcome.playType}`;

      const bothAtNet = (isVolley || playerAtNetRef.current) && opponentAtNet;

      // Baseline Passing Shot Winner against opponent at the net -> freeze opponent at the net (no animation)!
      const isPassingShotWinner =
        !outcome.isError &&
        !isVolley &&
        opponentAtNet &&
        (outcome.isWinner ||
          (!isMiddle && netExchangeCountRef.current >= 2 && Math.random() < 0.58));

      if (isPassingShotWinner) {
        dictationStanceRef.current = null;
        setDictationStance(null);
        aggressiveReturnBonusRef.current = false;
        const prefSign: -1 | 1 | undefined =
          shotVisual.targetSide === 'left' ? -1 : shotVisual.targetSide === 'right' ? 1 : undefined;
        launchPassingShotWinner(
          'player',
          { x: strikeX, y: 1.02, z: strikeZ },
          prefSign,
          activeTactic === 'fast' ? 'Fast' : 'Slow'
        );
        return;
      }

      // Track whether user fired a passing-shot attempt intercepted by opponent at the net
      lastShotWasPassingAttemptRef.current = !isVolley && opponentAtNet && !outcome.isError;

      const boostedVolleyWinnerChance = isMiddle
        ? activeTactic === 'fast'
          ? 0.45
          : 0.34
        : activeTactic === 'fast'
          ? 0.78
          : 0.66;

      const forceDecisiveVolleyWin =
        !outcome.isError &&
        isVolley &&
        (outcome.isWinner ||
          (bothAtNet
            ? Math.random() < (activeTactic === 'fast' ? 0.72 : 0.62)
            : netExchangeCountRef.current >= 2
              ? Math.random() < 0.84
              : Math.random() < boostedVolleyWinnerChance));

      let volleyWinPattern: VolleyWinPattern | null = null;
      if (forceDecisiveVolleyWin) {
        if (bothAtNet) {
          volleyWinPattern = 'too_far';
        } else {
          volleyWinPattern = pickVolleyWinPattern(
            activeTactic === 'slow',
            answeringPassAttempt,
            !opponentAtNet
          );
        }
      }

      // Pattern 3 (lob answered by smash) OR occasional natural automatic lob after a non-winning volley
      const willTriggerOpponentLob =
        !outcome.isError &&
        isVolley &&
        !opponentAtNet &&
        (volleyWinPattern === 'lob_smash' ||
          (!volleyWinPattern && Math.random() < LOB_RESPONSE_CHANCE));
      const forceLobShortSmash = volleyWinPattern === 'lob_smash';

      const isDirectVolleyWinner =
        volleyWinPattern === 'too_far' ||
        volleyWinPattern === 'drop_volley' ||
        volleyWinPattern === 'counter_pass_far';
      const resolvedAsWinner = isDirectVolleyWinner || (!isVolley && outcome.isWinner);

      const resolvedAsOpponentPassingCounter =
        !outcome.isError &&
        !resolvedAsWinner &&
        !willTriggerOpponentLob &&
        !bothAtNet &&
        isVolley &&
        netExchangeCountRef.current >= 2;

      // Build the visual ball flight matching the selected volley pattern
      let activeFlight = flight;
      let shotDesc = baseShotDesc;
      let isDropVolleyWinner = false;
      let volleyWinTitle = 'Volley Winner';
      let volleyWinDetail = baseShotDesc;

      if (isDirectVolleyWinner) {
        const prefSign: -1 | 1 | undefined =
          shotVisual.targetSide === 'left' ? -1 : shotVisual.targetSide === 'right' ? 1 : undefined;
        if (volleyWinPattern === 'drop_volley') {
          const drop = generateDropVolleyWinnerFlight(
            'player',
            { x: strikeX, y: 1.24, z: strikeZ },
            aiPosRef.current.x,
            prefSign
          );
          activeFlight = drop.flight;
          isDropVolleyWinner = true;
          shotDesc = `Drop Volley ${drop.openSideLabel} · ${drop.flight.speedMph} mph`;
          volleyWinTitle = 'Drop Volley Winner';
          volleyWinDetail = `Short drop volley died near the net — ${opponent.name} couldn't reach it · ${shotDesc}`;
        } else {
          const vWin = generateVolleyWinnerFlight(
            'player',
            { x: strikeX, y: 1.28, z: strikeZ },
            aiPosRef.current.x,
            prefSign
          );
          activeFlight = vWin.flight;
          shotDesc = `Open-Court Volley ${vWin.openSideLabel} · ${vWin.flight.speedMph} mph`;
          volleyWinTitle = 'Volley Winner';
          volleyWinDetail =
            volleyWinPattern === 'counter_pass_far'
              ? `Answered ${opponent.name}'s passing shot with an open-court volley too far away · ${shotDesc}`
              : `Volley into the open court — too far away for ${opponent.name} · ${shotDesc}`;
        }
      }

      // If dictating an approach shot from a short service-box ball, follow it up to the net!
      if (playerApproachingNetRef.current) {
        playerApproachingNetRef.current = false;
        playerAtNetRef.current = true;
      }

      if (isVolley || playerAtNetRef.current) {
        playerTargetPosRef.current = {
          x: Math.max(-2.1, Math.min(2.1, activeFlight.bounce.x * 0.35)),
          z: NET_Z_PLAYER,
        };
      } else {
        const recoveryX = (Math.random() - 0.5) * 2.1;
        const recoveryZ = Math.max(
          -14.6,
          Math.min(-10.1, -11.35 - surfaceProfile.stanceDepthOffset - Math.random() * 0.6)
        );
        playerTargetPosRef.current = { x: recoveryX, z: recoveryZ };
      }

      if (isAuto) {
        setReactionFeedback({
          text: `Time Up · Auto-Picked ${activeTactic === 'fast' ? 'Fast' : 'Slow'} ${isVolley ? 'Volley ' : ''}${shotVisual.arrow} ${shotVisual.label}`,
          tone: 'neutral',
        });
      } else if (isMiddle && !isDirectVolleyWinner) {
        setReactionFeedback({
          text: `Aimed Middle (${outcome.errorChancePct}% err) — safer, giving ${opponent.name} a chance to react`,
          tone: 'neutral',
        });
      }

      dictationStanceRef.current = null;
      setDictationStance(null);
      setTelemetry((prev) => ({ ...prev, rallyShots: prev.rallyShots + 1 }));
      playerSwingRef.current = 1;
      spawnHitEffects(activeFlight.start, true, false);
      soundEngine.playHit(
        isDropVolleyWinner ? 'defensive' : activeTactic === 'fast' || isDirectVolleyWinner ? 'aggressive' : 'normal'
      );
      ballTrailRef.current = [];
      bounceMarkRef.current = null;
      flightRef.current = activeFlight;

      // If player's groundstroke lands inside opponent's service box -> opponent approaches net (rarer on clay)
      const triggersOpponentApproach =
        !opponentAtNet &&
        !isVolley &&
        currentShotKind === 'groundstroke' &&
        !outcome.isError &&
        !resolvedAsWinner &&
        isShortServiceBoxApproachBall(activeFlight.bounce.z, false) &&
        Math.random() < surfaceProfile.netApproachChance;

      if (triggersOpponentApproach) {
        aiApproachingNetRef.current = true;
      }

      const freezeOpponentAtNetVolley = bothAtNet && isDirectVolleyWinner;
      if (freezeOpponentAtNetVolley) {
        aiTargetPosRef.current = { x: aiPosRef.current.x, z: aiPosRef.current.z };
        aiVelRef.current = { vx: 0, vz: 0 };
      } else {
        const aiTargetZ = activeFlight.noBounce
          ? NET_Z_AI
          : isDropVolleyWinner
            ? Math.max(6.4, aiPosRef.current.z - 3.6)
            : triggersOpponentApproach
              ? Math.min(7.2, Math.max(4.8, activeFlight.bounce.z + 0.95))
              : Math.min(15.2, Math.max(6.1, activeFlight.end.z));

        aiTargetPosRef.current = {
          x: isDropVolleyWinner
            ? Math.max(-4.5, Math.min(4.5, aiPosRef.current.x + (activeFlight.bounce.x - aiPosRef.current.x) * 0.5))
            : resolvedAsWinner
              ? Math.max(
                  -6.35,
                  Math.min(6.35, aiPosRef.current.x + (activeFlight.end.x - aiPosRef.current.x) * 0.52)
                )
              : Math.max(-6.3, Math.min(6.3, activeFlight.end.x)),
          z: aiTargetZ,
        };
      }

      setLastShotReadout(`You · ${shotDesc}`);
      setStatusHeadline(
        isDropVolleyWinner
          ? 'Soft drop volley right behind the net!'
          : isVolley
            ? activeTactic === 'fast'
              ? 'Fast volley punched across'
              : 'Touch volley in flight'
            : lastShotWasPassingAttemptRef.current
              ? 'Passing shot attempt — opponent steps in at the net'
              : playerAtNetRef.current
                ? 'Approach shot — rushing up to the net!'
                : activeTactic === 'fast'
                  ? 'Fast strike in flight'
                  : 'Controlled slow strike in flight'
      );

      flightResolveMetaRef.current = {
        waitForAI: !outcome.isError,
        isWinner: resolvedAsWinner,
        isDropVolleyWinner,
        freezeDefender: freezeOpponentAtNetVolley ? 'ai' : undefined,
        canBeOutOfReachWinner: !isMiddle && !activeFlight.noBounce,
        outOfReachDetail: shotDesc,
        chaseElapsedMs: 0,
      };
      pendingPostFlightRef.current = () => {
        const favorShortReply = aggressiveReturnBonusRef.current;
        aggressiveReturnBonusRef.current = false;

        if (outcome.isError) {
          concludePoint(
            'ai',
            isVolley
              ? 'Volley Unforced Error'
              : currentShotKind === 'return'
                ? 'Return Unforced Error'
                : 'Unforced Error',
            `Missed long (${outcome.errorChancePct}% error chance) · ${shotDesc}`
          );
          return;
        }

        if (resolvedAsWinner) {
          concludePoint(
            'player',
            isVolley ? volleyWinTitle : 'Clean Winner',
            isVolley ? volleyWinDetail : shotDesc
          );
          return;
        }

        // Pattern 3: Opponent tries an automatic lob (which user crushes with an Overhead Smash!)
        if (willTriggerOpponentLob) {
          launchAutomaticLob(
            'ai',
            { x: aiPosRef.current.x, y: 0.88, z: aiPosRef.current.z },
            forceLobShortSmash
          );
          return;
        }

        // Opponent fires a clean passing shot past the frozen user at the net!
        if (resolvedAsOpponentPassingCounter) {
          launchPassingShotWinner(
            'ai',
            { x: aiPosRef.current.x, y: 1.0, z: aiPosRef.current.z },
            undefined,
            opponent.name
          );
          return;
        }

        const aiFromVolley = Boolean(activeFlight.noBounce && aiAtNetRef.current);
        // Aiming Middle allows the computer to react and continue the rally smoothly
        const aiHasInitiative = isMiddle
          ? Math.random() < 0.62
          : Math.random() < (activeTactic === 'fast' ? 0.25 : 0.45);
        launchAIShot(
          {
            x: aiPosRef.current.x,
            y: aiFromVolley ? 1.32 : 1.05,
            z: aiFromVolley ? NET_Z_AI : aiPosRef.current.z,
          },
          aiHasInitiative,
          false,
          favorShortReply && !isMiddle,
          aiFromVolley
        );
      };

      setPhaseSafe('BALL_IN_FLIGHT');
    },
    [
      concludePoint,
      launchAIShot,
      launchAutomaticLob,
      launchPassingShotWinner,
      opponent.name,
      setPhaseSafe,
      spawnHitEffects,
    ]
  );

  // 2. User chooses serve speed & direction when dictating a serve
  const handlePlayerServe = useCallback(
    (zoneInput: ServeZone | null, autoChosen = false) => {
      if (phaseRef.current !== 'PLAYER_SERVE_CHOOSE') return;
      const allZones: readonly ServeZone[] = ['down_the_t', 'middle', 'out_wide'];
      const isAuto = autoChosen || zoneInput === null;
      const chosenZone: ServeZone =
        zoneInput ?? allZones[Math.floor(Math.random() * allZones.length)];
      const chosenTactic: TacticStyle = tacticRef.current;

      // Capture exact pressed serve button snapshot for gameplay video recording
      const side = getCourtSideForScore(scoreRef.current);
      const orderedZones = getSpatialServeZones(side, true);
      const pressedIdx = Math.max(0, orderedZones.indexOf(chosenZone));
      const pressedInfo = getServeVisualDirection(chosenZone, side, true);
      lastDecisionPressRef.current = {
        title: `Dictate Serve · ${serveAttemptRef.current === 1 ? '1st Serve' : '2nd Serve'}`,
        speed: chosenTactic,
        buttons: orderedZones.map((z) => {
          const zInfo = getServeVisualDirection(z, side, true);
          const zErr = getShotErrorChance(
            'serve',
            chosenTactic,
            z,
            undefined,
            surfaceSettingsRef.current.surface
          );
          return {
            arrow: zInfo.arrow,
            label: zInfo.label,
            sublabel: `${zErr.errorPct}% fault`,
          };
        }),
        pressedIndex: pressedIdx,
        pressedLabel: `${pressedInfo.arrow} ${pressedInfo.label}`,
        isAuto,
        pressedAtMs: performance.now(),
      };

      setHoverServeZone(null);
      pendingPlayerServeRef.current = {
        zone: chosenZone,
        tactic: chosenTactic,
        isAuto: false,
      };
      playerTossElapsedRef.current = 0;
      setPhaseSafe('PLAYER_SERVE_TOSS');
    },
    [setPhaseSafe]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();

      if (showShareModal) {
        if (e.key === 'Escape') {
          setShowShareModal(false);
        }
        return;
      }

      if (showNewcomerExitModal) {
        if (e.key === 'Escape') {
          setShowNewcomerExitModal(false);
        }
        return;
      }

      if (showSurfaceModal) {
        if (e.key === 'Escape') {
          setShowSurfaceModal(false);
        }
        return;
      }

      if (showOpponentPicker) {
        if (e.key === 'Escape') {
          setShowOpponentPicker(false);
        }
        return;
      }

      if (activeGuideTip !== null) {
        if (key === ' ' || key === 'enter' || e.key === 'Escape') {
          e.preventDefault();
          handleAdvanceGuideTip();
        }
        return;
      }

      const currentPhase = phaseRef.current;

      if (currentPhase === 'POINT_CONFIRM') {
        return;
      }

      if (currentPhase === 'PRE_MATCH_GREETING' && (key === ' ' || key === 'enter')) {
        e.preventDefault();
        beginActivePoint(false);
        return;
      }

      if (currentPhase === 'POST_MATCH_HUG' && (key === ' ' || key === 'enter')) {
        e.preventDefault();
        setPhaseSafe('MATCH_OVER');
        return;
      }

      const side = getCourtSideForScore(scoreRef.current);

      if (currentPhase === 'PLAYER_SERVE_CHOOSE') {
        const zones = getSpatialServeZones(side, true);
        if (key === '1' || key === 'a' || e.key === 'ArrowLeft') handlePlayerServe(zones[0]);
        else if (key === '2' || key === 's' || e.key === 'ArrowDown') handlePlayerServe(zones[1]);
        else if (key === '3' || key === 'd' || e.key === 'ArrowRight') handlePlayerServe(zones[2]);
        return;
      }

      if (currentPhase === 'PLAYER_DICTATE') {
        const strikeX = dictationStanceRef.current?.ballStrikeX ?? playerPosRef.current.x;
        const allowed = sortDirectionsSpatially(
          dictationStanceRef.current?.availableDirections ?? ['crosscourt', 'middle', 'down_the_line'],
          strikeX,
          false,
          'Right-handed'
        );
        if (key === '1' || key === 'a' || e.key === 'ArrowLeft') {
          e.preventDefault();
          handleDictateShot(allowed[0]);
        } else if (key === '2' || key === 's' || e.key === 'ArrowDown') {
          e.preventDefault();
          handleDictateShot(allowed[1]);
        } else if (key === '3' || key === 'd' || e.key === 'ArrowRight') {
          e.preventDefault();
          handleDictateShot(allowed[2]);
        }
        return;
      }

      if (currentPhase === 'POINT_OVER' && (key === ' ' || key === 'enter')) {
        e.preventDefault();
        beginActivePoint(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeGuideTip,
    beginActivePoint,
    handleAdvanceGuideTip,
    handleDictateShot,
    handlePlayerServe,
    setPhaseSafe,
    showNewcomerExitModal,
    showOpponentPicker,
    showShareModal,
    showSurfaceModal,
  ]);

  // Master Native-VSync Game & Physics Loop (video capture throttled to 30fps for crash safety)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const elapsed = now - lastTime;
      const dt = Math.min(34, Math.max(0.5, elapsed));
      lastTime = now;

      const curPhase = phaseRef.current;
      const side = getCourtSideForScore(scoreRef.current);

      let aiTossBall: Vec3 | null = null;
      let aiServeTossProgress = 0;
      let playerTossBall: Vec3 | null = null;
      let playerServeTossProgress = 0;
      let sportsmanshipState: SportsmanshipState | null = null;

      if (isOverlayPausedRef.current) {
        // Freeze physics & shift active countdown deadlines forward so no decision time is lost while reading
        if (timerDeadlineRef.current > 0) {
          timerDeadlineRef.current += dt;
          timerStartRef.current += dt;
        }
      } else {
        const isActiveSprint = curPhase === 'BALL_IN_FLIGHT';
        const isSportsmanshipWalk = curPhase === 'POST_MATCH_HUG';
        const resolveMeta = flightResolveMetaRef.current;
        const activeFl = flightRef.current;

        // Snappy, electric pro court speeds synchronized with faster ball pace (calm walk speed during post-match hug)
        let aiMaxSpeedMps = isSportsmanshipWalk
          ? 2.2
          : isActiveSprint
            ? aiAtNetRef.current
              ? 15.2
              : 13.8
            : 9.6;
        let aiAccelMps2 = isSportsmanshipWalk ? 10 : isActiveSprint ? (aiAtNetRef.current ? 82 : 70) : 48;
        let playerMaxSpeedMps = isSportsmanshipWalk
          ? 2.2
          : isActiveSprint
            ? playerAtNetRef.current
              ? 15.2
              : 13.8
            : 9.6;
        let playerAccelMps2 = isSportsmanshipWalk
          ? 10
          : isActiveSprint
            ? playerAtNetRef.current
              ? 82
              : 70
            : 48;

        if (curPhase === 'BALL_IN_FLIGHT' && activeFl) {
          const remainingSec = Math.max(0.05, (activeFl.durationMs - activeFl.elapsedMs) / 1000);
          if (activeFl.actor === 'player') {
            if (resolveMeta?.isWinner || resolveMeta?.aiCouldNotReach) {
              aiMaxSpeedMps = 9.2;
              aiAccelMps2 = 40;
            } else if (resolveMeta?.waitForAI) {
              const distToAI = Math.hypot(
                aiTargetPosRef.current.x - aiPosRef.current.x,
                aiTargetPosRef.current.z - aiPosRef.current.z
              );
              aiMaxSpeedMps = Math.max(13.4, Math.min(23.5, (distToAI / remainingSec) * 1.38));
              aiAccelMps2 = 96;
            }
          } else if (activeFl.actor === 'ai') {
            if (resolveMeta?.isWinner || resolveMeta?.playerCouldNotReach) {
              playerMaxSpeedMps = 9.2;
              playerAccelMps2 = 40;
            } else if (resolveMeta?.waitForPlayer) {
              const distToPlayer = Math.hypot(
                playerTargetPosRef.current.x - playerPosRef.current.x,
                playerTargetPosRef.current.z - playerPosRef.current.z
              );
              playerMaxSpeedMps = Math.max(13.4, Math.min(23.5, (distToPlayer / remainingSec) * 1.38));
              playerAccelMps2 = 96;
            }
          }
        }

        const freezeAI = curPhase === 'BALL_IN_FLIGHT' && resolveMeta?.freezeDefender === 'ai';
        const freezePlayer = curPhase === 'BALL_IN_FLIGHT' && resolveMeta?.freezeDefender === 'player';

        const prevAiVx = aiVelRef.current.vx;
        if (freezeAI) {
          aiVelRef.current = { vx: 0, vz: 0 };
        } else {
          stepPlayerMovement(
            aiPosRef.current,
            aiVelRef.current,
            aiTargetPosRef.current,
            dt,
            aiMaxSpeedMps,
            aiAccelMps2
          );
        }

        const prevPlayerVx = playerVelRef.current.vx;
        if (freezePlayer) {
          playerVelRef.current = { vx: 0, vz: 0 };
        } else {
          stepPlayerMovement(
            playerPosRef.current,
            playerVelRef.current,
            playerTargetPosRef.current,
            dt,
            playerMaxSpeedMps,
            playerAccelMps2
          );
        }

        // Crisp, zero-lag hard-court sliding physics (fast clean recovery once braking ends)
        const updateSlideState = (
          slideObj: { intensity: number; dir: number; dustCooldownMs: number },
          pos: { x: number; z: number },
          target: { x: number; z: number },
          vel: { vx: number; vz: number },
          prevVx: number
        ) => {
          slideObj.dustCooldownMs = Math.max(0, slideObj.dustCooldownMs - dt);
          const distToTarget = Math.hypot(target.x - pos.x, target.z - pos.z);
          const speedX = Math.abs(prevVx);
          const curSpeedX = Math.abs(vel.vx);
          const brakingWide =
            isActiveSprint &&
            speedX > 4.2 &&
            curSpeedX > 2.2 &&
            Math.abs(target.x) > 1.75 &&
            distToTarget < 2.6 &&
            distToTarget > 0.08;
          const sharpCut =
            isActiveSprint &&
            speedX > 4.8 &&
            curSpeedX > 2.0 &&
            (curSpeedX < speedX * 0.68 || prevVx * vel.vx < 0);

          const desiredIntensity =
            brakingWide || sharpCut ? Math.min(1, 0.55 + (speedX - 4.0) / 6.2) : 0;

          if (desiredIntensity > 0.05 && slideObj.intensity < 0.16) {
            slideObj.dir = Math.sign(prevVx) || slideObj.dir || 1;
          }

          const rate = desiredIntensity > slideObj.intensity ? 13.0 : 11.5;
          const nextIntensity =
            slideObj.intensity +
            (desiredIntensity - slideObj.intensity) * (1 - Math.exp((-rate * dt) / 1000));
          slideObj.intensity = nextIntensity < 0.01 ? 0 : nextIntensity;

          if (
            desiredIntensity > 0.35 &&
            slideObj.dustCooldownMs <= 0 &&
            slideObj.intensity > 0.45
          ) {
            spawnSlideEffects(pos.x, pos.z, slideObj.dir);
            slideObj.dustCooldownMs = 135;
          }
        };

        updateSlideState(aiSlideRef.current, aiPosRef.current, aiTargetPosRef.current, aiVelRef.current, prevAiVx);
        updateSlideState(
          playerSlideRef.current,
          playerPosRef.current,
          playerTargetPosRef.current,
          playerVelRef.current,
          prevPlayerVx
        );

        // Continuous integrated athletic stride phase (calm, realistic footwork cadence; zero phase jumps)
        const stepStridePhase = (
          phase: number,
          vel: { vx: number; vz: number },
          slideIntensity: number
        ) => {
          const speed = Math.hypot(vel.vx, vel.vz);
          if (speed < 0.35) return phase;
          // ~1.1 to 1.85 full cycles/sec (2.2 to 3.7 steps/sec) scaled gently by speed and damped during slides
          const omega = (4.6 + Math.min(6.4, speed * 0.45)) * (1 - slideIntensity * 0.88);
          return (phase + omega * (dt / 1000)) % (Math.PI * 200);
        };

        aiStridePhaseRef.current = stepStridePhase(
          aiStridePhaseRef.current,
          aiVelRef.current,
          aiSlideRef.current.intensity
        );
        playerStridePhaseRef.current = stepStridePhase(
          playerStridePhaseRef.current,
          playerVelRef.current,
          playerSlideRef.current.intensity
        );

        // Dynamic high-intensity scrambling kinematics for both user and opponent on wide/fast chases
        const updateScrambleIntensity = (
          current: number,
          pos: { x: number; z: number },
          target: { x: number; z: number },
          vel: { vx: number; vz: number }
        ) => {
          const speedMag = Math.hypot(vel.vx, vel.vz);
          const distToTarget = Math.hypot(target.x - pos.x, target.z - pos.z);
          let desired = 0;
          if (isActiveSprint && (speedMag > 5.4 || (distToTarget > 1.35 && speedMag > 3.6))) {
            const speedFactor = Math.max(0, (speedMag - 5.0) / 6.5);
            const chaseFactor = distToTarget > 1.45 ? Math.min(0.85, (distToTarget - 1.1) / 3.2) : 0;
            desired = Math.min(1, Math.max(speedFactor, chaseFactor));
          }
          const rate = desired > current ? 11.0 : 8.5;
          const nextVal = current + (desired - current) * (1 - Math.exp((-rate * dt) / 1000));
          return nextVal < 0.015 ? 0 : nextVal;
        };

        aiScrambleRef.current = updateScrambleIntensity(
          aiScrambleRef.current,
          aiPosRef.current,
          aiTargetPosRef.current,
          aiVelRef.current
        );
        playerScrambleRef.current = updateScrambleIntensity(
          playerScrambleRef.current,
          playerPosRef.current,
          playerTargetPosRef.current,
          playerVelRef.current
        );

        if (aiSwingRef.current > 0) {
          aiSwingRef.current = Math.max(0, aiSwingRef.current - dt / 185);
        }
        if (playerSwingRef.current > 0) {
          playerSwingRef.current = Math.max(0, playerSwingRef.current - dt / 185);
        }
        if (aiServeJumpRef.current > 0) {
          aiServeJumpRef.current = Math.max(0, aiServeJumpRef.current - dt / 320);
        }
        if (playerServeJumpRef.current > 0) {
          playerServeJumpRef.current = Math.max(0, playerServeJumpRef.current - dt / 380);
        }
        if (playerSplitStepRef.current > 0) {
          playerSplitStepRef.current = Math.max(0, playerSplitStepRef.current - dt / 180);
        }
        if (aiSplitStepRef.current > 0) {
          aiSplitStepRef.current = Math.max(0, aiSplitStepRef.current - dt / 180);
        }
        if (cameraRecoilRef.current > 0) {
          cameraRecoilRef.current = Math.max(0, cameraRecoilRef.current - dt / 145);
        }

        if (bounceMarkRef.current) {
          bounceMarkRef.current.ageMs += dt;
        }
        if (hitFlashRef.current) {
          hitFlashRef.current.ageMs += dt;
          if (hitFlashRef.current.ageMs >= hitFlashRef.current.maxAgeMs) {
            hitFlashRef.current = null;
          }
        }
        if (netRippleAgeRef.current !== null) {
          netRippleAgeRef.current += dt;
          if (netRippleAgeRef.current >= 420) {
            netRippleAgeRef.current = null;
          }
        }
        if (skidMarksRef.current.length > 0) {
          const activeSkids: CourtSkidMark[] = [];
          for (let i = 0; i < skidMarksRef.current.length; i += 1) {
            const m = skidMarksRef.current[i];
            m.ageMs += dt;
            if (m.ageMs < m.maxAgeMs) {
              activeSkids.push(m);
            }
          }
          skidMarksRef.current = activeSkids;
        }
        if (particlesRef.current.length > 0) {
          const pDtSec = dt / 1000;
          const activeParticles: CourtParticle[] = [];
          for (let i = 0; i < particlesRef.current.length; i += 1) {
            const p = particlesRef.current[i];
            p.ageMs += dt;
            if (p.ageMs >= p.maxAgeMs) continue;
            p.x += p.vx * pDtSec;
            p.y = Math.max(0.02, p.y + p.vy * pDtSec);
            p.z += p.vz * pDtSec;
            p.vy -= 8.5 * pDtSec;
            activeParticles.push(p);
          }
          particlesRef.current = activeParticles;
        }

        if (curPhase === 'PRE_MATCH_GREETING') {
          sportsmanshipElapsedRef.current += dt;
          const prog = Math.min(1, sportsmanshipElapsedRef.current / PRE_MATCH_GREETING_MS);
          sportsmanshipState = { mode: 'greeting', progress: prog };
          if (sportsmanshipElapsedRef.current >= PRE_MATCH_GREETING_MS) {
            beginActivePoint(false);
          }
        } else if (curPhase === 'POST_MATCH_HUG') {
          sportsmanshipElapsedRef.current += dt;
          const prog = Math.min(1, sportsmanshipElapsedRef.current / POST_MATCH_HUG_MS);
          sportsmanshipState = { mode: 'hug', progress: prog };
          if (sportsmanshipElapsedRef.current >= POST_MATCH_HUG_MS) {
            setPhaseSafe('MATCH_OVER');
          }
        } else if (curPhase === 'PLAYER_SERVE_TOSS' && pendingPlayerServeRef.current) {
          playerTossElapsedRef.current += dt;
          const u = Math.min(1, playerTossElapsedRef.current / PLAYER_SERVE_TOSS_DURATION_MS);
          playerServeTossProgress = u;
          // Realistic forward-leaning pro serve toss (~1.05m into the court so ball rises clearly in front of eyes)
          const tossFlightU = Math.max(0, Math.min(1, (u - 0.1) / 0.9));
          const startY = 1.48;
          const contactY = 2.58;
          const ballY =
            u < 0.1
              ? 1.18 + (u / 0.1) * (startY - 1.18)
              : (1 - tossFlightU) * (1 - tossFlightU) * startY +
                2 * (1 - tossFlightU) * tossFlightU * 3.58 +
                tossFlightU * tossFlightU * contactY;
          playerTossBall = {
            x: playerPosRef.current.x - 0.16 * (1 - tossFlightU) + 0.08 * tossFlightU,
            y: Math.min(3.12, ballY),
            z: playerPosRef.current.z + 0.9 + 0.22 * tossFlightU,
          };

          if (playerTossElapsedRef.current >= PLAYER_SERVE_TOSS_DURATION_MS) {
            const queued = pendingPlayerServeRef.current;
            pendingPlayerServeRef.current = null;
            firePlayerServe(queued.zone, queued.tactic, queued.isAuto);
          }
        } else if (curPhase === 'POINT_READY') {
          readyElapsedRef.current += dt;
          if (readyElapsedRef.current >= READY_DURATION_MS) {
            const preferredServeId =
              serveAttemptRef.current === 1 ? activeSequenceRef.current?.openingServeId : undefined;
            const effectiveReturnPos: ReturnPosition =
              serveAttemptRef.current === 1 && returnPositionRef.current === 'up'
                ? 'standard'
                : returnPositionRef.current;
            const generatedServe = generateAIServe(
              opponent,
              side,
              serveAttemptRef.current,
              effectiveReturnPos,
              preferredServeId,
              surfaceSettingsRef.current.surface
            );
            pendingServeRef.current = {
              zone: generatedServe.zone,
              flight: generatedServe.flight,
              outcome: generatedServe.outcome,
              aiStartX: generatedServe.aiStartX,
              receiverStartX: generatedServe.receiverStartX,
              isServeAndVolley: generatedServe.isServeAndVolley,
            };
            aiTossElapsedRef.current = 0;
            setStatusHeadline(
              `Auto-play · ${opponent.name} tossing (${serveAttemptRef.current === 1 ? '1st' : '2nd'} Serve)`
            );
            setPhaseSafe('AI_SERVE_TOSS');
          }
        } else if (curPhase === 'AI_SERVE_TOSS' && pendingServeRef.current) {
          aiTossElapsedRef.current += dt;
          const u = Math.min(1, aiTossElapsedRef.current / TOSS_DURATION_MS);
          aiServeTossProgress = u;
          const serve = pendingServeRef.current;

          const cueOffset =
            serve.zone === 'out_wide'
              ? side === 'deuce'
                ? 0.22
                : -0.22
              : serve.zone === 'down_the_t'
                ? side === 'deuce'
                  ? -0.14
                  : 0.14
                : 0;

          // Realistic high toss synced with Trophy Position (apex ~3.18m at u=0.64) dropping into overhead strike (2.62m)
          const tossFlightU = Math.max(0, Math.min(1, (u - 0.12) / 0.88));
          const startY = 1.44;
          const contactY = 2.64;
          const ballY =
            u < 0.12
              ? 1.12 + (u / 0.12) * (startY - 1.12)
              : (1 - tossFlightU) * (1 - tossFlightU) * startY +
                2 * (1 - tossFlightU) * tossFlightU * 3.72 +
                tossFlightU * tossFlightU * contactY;
          aiTossBall = {
            x: serve.aiStartX + cueOffset * tossFlightU,
            y: Math.min(3.26, ballY),
            z: 11.75 - 0.25 * tossFlightU,
          };

          if (aiTossElapsedRef.current >= TOSS_DURATION_MS) {
            if (serve.outcome.isError) {
              aiSwingRef.current = 1;
              spawnHitEffects(serve.flight.start, false, true);
              soundEngine.playHit('serve');
              flightRef.current = serve.flight;
              ballTrailRef.current = [];
              bounceMarkRef.current = null;

              const serveVisual = getServeVisualDirection(serve.zone, side, false);
              const faultDesc = `${serveVisual.arrow} ${serveVisual.label} · ${serve.outcome.speedMph} mph`;
              const attemptNum = serveAttemptRef.current;
              setLastShotReadout(
                `${opponent.name} ${attemptNum === 1 ? '1st' : '2nd'} Serve Fault · ${faultDesc}`
              );
              setStatusHeadline(
                attemptNum === 1
                  ? `${opponent.name} 1st Serve Fault — 2nd Serve coming`
                  : `${opponent.name} Double Fault!`
              );
              flightResolveMetaRef.current = null;
              pendingPostFlightRef.current = () => {
                if (attemptNum === 1) {
                  prepareAISecondServe(faultDesc);
                } else {
                  concludePoint(
                    'player',
                    `${opponent.name} Double Fault`,
                    `${opponent.name} missed 2nd serve long · ${faultDesc}`
                  );
                }
              };
              setPhaseSafe('BALL_IN_FLIGHT');
            } else {
              aiSwingRef.current = 1;
              spawnHitEffects(serve.flight.start, false, true);
              soundEngine.playHit('serve');
              flightRef.current = serve.flight;
              ballTrailRef.current = [];
              bounceMarkRef.current = null;

              if (serve.isServeAndVolley) {
                aiAtNetRef.current = true;
                aiTargetPosRef.current = { x: serve.aiStartX * 0.45, z: NET_Z_AI };
              }

              const serveVisual = getServeVisualDirection(serve.zone, side, false);
              const serveDesc = `${serveVisual.arrow} ${serveVisual.label} · ${serve.outcome.speedMph} mph`;
              const activePos = returnPositionRef.current;
              const autoAceChance = getOpponentServeAceChance(
                opponent,
                serve.zone,
                serve.outcome.speedBucket,
                serve.outcome.speedMph,
                serveAttemptRef.current,
                activePos,
                surfaceSettingsRef.current.surface
              );
              const isAutoAce = Math.random() < autoAceChance;

              playerTargetPosRef.current = {
                x: isAutoAce
                  ? playerPosRef.current.x + (serve.flight.end.x - playerPosRef.current.x) * 0.4
                  : Math.max(-6.3, Math.min(6.3, serve.flight.end.x)),
                z: Math.max(-15.5, Math.min(-9.2, serve.flight.end.z - 0.2)),
              };
              setLastShotReadout(
                `${opponent.name} Serve${serve.isServeAndVolley ? ' & Volley' : ''} · ${serveDesc}`
              );
              setStatusHeadline(
                serve.isServeAndVolley
                  ? `${opponent.name} Serve & Volley`
                  : 'Incoming serve'
              );

              flightResolveMetaRef.current = {
                waitForPlayer: !isAutoAce,
                isWinner: isAutoAce,
                outOfReachDetail: serveDesc,
                chaseElapsedMs: 0,
              };
              pendingPostFlightRef.current = () => {
                if (isAutoAce) {
                  concludePoint('ai', `${opponent.name} Service Ace`, `${opponent.name} served ${serveDesc}`);
                  return;
                }
                // Offer a clean return dictation opportunity on softer 2nd serves or when due for a decision
                if (
                  (serveAttemptRef.current === 2 && Math.random() < 0.45) ||
                  (pointsWithoutChoiceRef.current >= 1 && Math.random() < 0.55)
                ) {
                  openDictationChoice(
                    serve.flight.end.x,
                    serve.flight.end.z,
                    'return',
                    serveAttemptRef.current === 2 ? 'Dictate 2nd-Serve Return' : 'Dictate Return',
                    'long',
                    serve.outcome.speedBucket
                  );
                  return;
                }
                executeAutoPlayerShot(
                  { x: playerPosRef.current.x, y: 1.0, z: serve.flight.end.z },
                  'return'
                );
              };
              setPhaseSafe('BALL_IN_FLIGHT');
            }
          }
        } else if (curPhase === 'PLAYER_SERVE_CHOOSE') {
          const remaining = Math.max(0, timerDeadlineRef.current - now);
          setCountdownMs(remaining);

          if (remaining < 2500 && !lastTickRef.current) {
            lastTickRef.current = true;
            soundEngine.playTick(true);
          }

          if (remaining <= 0) {
            handlePlayerServe(null, true);
          }
        } else if (curPhase === 'PLAYER_DICTATE') {
          const remaining = Math.max(0, timerDeadlineRef.current - now);
          setCountdownMs(remaining);

          if (remaining < 2500 && !lastTickRef.current) {
            lastTickRef.current = true;
            soundEngine.playTick(true);
          }

          const strikeX = dictationStanceRef.current?.ballStrikeX ?? playerPosRef.current.x;
          const strikeZ = (dictationStanceRef.current?.playerPosZ ?? -11.35) + 0.35;
          const surfaceContactOffset = getSurfaceGameplayProfile(
            surfaceSettingsRef.current.surface
          ).contactYOffset;
          const baseY =
            dictationStanceRef.current?.stance === 'net_volley'
              ? 1.32
              : Math.max(0.76, Math.min(1.42, 1.05 + surfaceContactOffset));
          ballPosRef.current = {
            x: strikeX,
            y: baseY + Math.sin(now * 0.008) * 0.04,
            z: strikeZ,
          };

          if (remaining <= 0) {
            handleDictateShot(null, true);
          }
        } else if (curPhase === 'BALL_IN_FLIGHT' && flightRef.current) {
          const fl = flightRef.current;
          const meta = flightResolveMetaRef.current;
          const prevFrac = Math.min(1, fl.elapsedMs / fl.durationMs);
          const prevBallZ = ballPosRef.current?.z ?? null;

          fl.elapsedMs += dt;
          const frac = Math.min(1, fl.elapsedMs / fl.durationMs);
          const bounceFrac = fl.bounceTimeMs / fl.durationMs;
          const sampled = sampleBallFlight(
            fl.start,
            fl.bounce,
            fl.end,
            fl.peakHeight,
            frac,
            bounceFrac,
            0.25,
            Boolean(fl.noBounce),
            fl.postBounceHeightMult ?? 1.0
          );
          ballPosRef.current = sampled.pos;
          if (prevFrac < 1) {
            ballTrailRef.current = [...ballTrailRef.current.slice(-14), sampled.pos];
          }

          // Subtle net cord vibration ripple when a low shot skims close over the net
          if (prevBallZ !== null && prevBallZ * sampled.pos.z <= 0 && sampled.pos.y < 1.38) {
            netRippleAgeRef.current = 0;
          }

          if (sampled.bounced && !fl.hasBounced) {
            fl.hasBounced = true;
            bounceMarkRef.current = { x: fl.bounce.x, z: fl.bounce.z, ageMs: 0 };
            spawnBounceDust(fl.bounce.x, fl.bounce.z, fl.speedMph);
            soundEngine.playBounce();
          }

          if (frac >= 1) {
            if (fl.actor === 'player' && meta?.waitForAI) {
              const distToTarget = Math.hypot(
                aiPosRef.current.x - aiTargetPosRef.current.x,
                aiPosRef.current.z - aiTargetPosRef.current.z
              );

              const surfaceOutOfReachBonus = getSurfaceGameplayProfile(
                surfaceSettingsRef.current.surface
              ).outOfReachDistBonus;
              if (meta.chaseElapsedMs === 0) {
                if (
                  !meta.isWinner &&
                  meta.canBeOutOfReachWinner &&
                  distToTarget > 2.2 + surfaceOutOfReachBonus
                ) {
                  meta.aiCouldNotReach = true;
                }
              }
              meta.chaseElapsedMs += dt;

              if (meta.isWinner || meta.aiCouldNotReach) {
                if (!fl.hasBounced && !fl.noBounce) {
                  fl.hasBounced = true;
                  bounceMarkRef.current = { x: fl.bounce.x, z: fl.bounce.z, ageMs: 0 };
                  spawnBounceDust(fl.bounce.x, fl.bounce.z, fl.speedMph);
                  soundEngine.playBounce();
                }
                const winnerDwellMs = fl.isVolley ? 260 : 210;
                const carryT = Math.min(1, meta.chaseElapsedMs / winnerDwellMs);
                const dirX = fl.end.x - fl.bounce.x;
                const dirZ = fl.end.z - fl.bounce.z;
                const dirLen = Math.hypot(dirX, dirZ) || 1;
                if (meta.isDropVolleyWinner || fl.isDropVolley) {
                  ballPosRef.current = {
                    x: fl.end.x + (dirX / dirLen) * carryT * 0.26,
                    y: Math.max(0.08, 0.26 - carryT * 0.18),
                    z: fl.end.z + (dirZ / dirLen) * carryT * 0.26,
                  };
                } else {
                  const carryDist = fl.isVolley ? 0.78 : 1.4;
                  ballPosRef.current = {
                    x: fl.end.x + (dirX / dirLen) * carryT * carryDist,
                    y: Math.max(0.22, fl.end.y - carryT * 0.48),
                    z: fl.end.z + (dirZ / dirLen) * carryT * carryDist,
                  };
                }

                const doneWinnerDwell = meta.isWinner
                  ? meta.chaseElapsedMs >= winnerDwellMs
                  : distToTarget <= 0.35 || meta.chaseElapsedMs >= winnerDwellMs;
                if (doneWinnerDwell) {
                  const callback = pendingPostFlightRef.current;
                  const unreached = meta.aiCouldNotReach;
                  const detail = meta.outOfReachDetail ?? fl.label;
                  pendingPostFlightRef.current = null;
                  flightResolveMetaRef.current = null;
                  flightRef.current = null;

                  if (unreached) {
                    concludePoint(
                      'player',
                      'Clean Winner',
                      `${opponent.name} couldn't reach the ball · ${detail}`
                    );
                  } else if (callback) {
                    callback();
                  }
                }
              } else {
                // Keep ball at strike contact until AI physically reaches the ball — never phantom-hit from afar
                ballPosRef.current = { ...fl.end };
                if (distToTarget <= 0.42) {
                  const callback = pendingPostFlightRef.current;
                  pendingPostFlightRef.current = null;
                  flightResolveMetaRef.current = null;
                  flightRef.current = null;
                  if (callback) callback();
                } else if (meta.chaseElapsedMs >= 280) {
                  const callback = pendingPostFlightRef.current;
                  const stillFar =
                    distToTarget > 1.35 + surfaceOutOfReachBonus * 0.7 &&
                    Boolean(meta.canBeOutOfReachWinner);
                  const detail = meta.outOfReachDetail ?? fl.label;
                  pendingPostFlightRef.current = null;
                  flightResolveMetaRef.current = null;
                  flightRef.current = null;

                  if (stillFar) {
                    concludePoint(
                      'player',
                      'Clean Winner',
                      `${opponent.name} couldn't catch up to the ball · ${detail}`
                    );
                  } else {
                    aiPosRef.current.x = aiTargetPosRef.current.x;
                    aiPosRef.current.z = aiTargetPosRef.current.z;
                    aiVelRef.current = { vx: 0, vz: 0 };
                    if (callback) callback();
                  }
                }
              }
            } else if (fl.actor === 'ai' && meta?.waitForPlayer) {
              const distToTarget = Math.hypot(
                playerPosRef.current.x - playerTargetPosRef.current.x,
                playerPosRef.current.z - playerTargetPosRef.current.z
              );
              const surfaceOutOfReachBonus = getSurfaceGameplayProfile(
                surfaceSettingsRef.current.surface
              ).outOfReachDistBonus;

              if (meta.chaseElapsedMs === 0) {
                if (
                  !meta.isWinner &&
                  meta.canPlayerMissOutOfReach &&
                  distToTarget > 2.3 + surfaceOutOfReachBonus
                ) {
                  meta.playerCouldNotReach = true;
                }
              }
              meta.chaseElapsedMs += dt;

              if (meta.isWinner || meta.playerCouldNotReach) {
                if (!fl.hasBounced && !fl.noBounce) {
                  fl.hasBounced = true;
                  bounceMarkRef.current = { x: fl.bounce.x, z: fl.bounce.z, ageMs: 0 };
                  spawnBounceDust(fl.bounce.x, fl.bounce.z, fl.speedMph);
                  soundEngine.playBounce();
                }
                const winnerDwellMs = fl.isVolley ? 260 : 210;
                const carryT = Math.min(1, meta.chaseElapsedMs / winnerDwellMs);
                const dirX = fl.end.x - fl.bounce.x;
                const dirZ = fl.end.z - fl.bounce.z;
                const dirLen = Math.hypot(dirX, dirZ) || 1;
                if (meta.isDropVolleyWinner || fl.isDropVolley) {
                  ballPosRef.current = {
                    x: fl.end.x + (dirX / dirLen) * carryT * 0.26,
                    y: Math.max(0.08, 0.26 - carryT * 0.18),
                    z: fl.end.z + (dirZ / dirLen) * carryT * 0.26,
                  };
                } else {
                  const carryDist = fl.isVolley ? 0.78 : 1.4;
                  ballPosRef.current = {
                    x: fl.end.x + (dirX / dirLen) * carryT * carryDist,
                    y: Math.max(0.22, fl.end.y - carryT * 0.48),
                    z: fl.end.z + (dirZ / dirLen) * carryT * carryDist,
                  };
                }

                const doneWinnerDwell = meta.isWinner
                  ? meta.chaseElapsedMs >= winnerDwellMs
                  : distToTarget <= 0.35 || meta.chaseElapsedMs >= winnerDwellMs;
                if (doneWinnerDwell) {
                  const callback = pendingPostFlightRef.current;
                  const unreached = meta.playerCouldNotReach;
                  const detail = meta.outOfReachDetail ?? fl.label;
                  pendingPostFlightRef.current = null;
                  flightResolveMetaRef.current = null;
                  flightRef.current = null;

                  if (unreached) {
                    concludePoint(
                      'ai',
                      `${opponent.name} Clean Winner`,
                      `Out of reach · ${detail}`
                    );
                  } else if (callback) {
                    callback();
                  }
                }
              } else {
                // Hold at contact until the player character physically reaches the ball before hitting or dictating
                ballPosRef.current = { ...fl.end };
                if (distToTarget <= 0.42) {
                  const callback = pendingPostFlightRef.current;
                  pendingPostFlightRef.current = null;
                  flightResolveMetaRef.current = null;
                  flightRef.current = null;
                  if (callback) callback();
                } else if (meta.chaseElapsedMs >= 280) {
                  const callback = pendingPostFlightRef.current;
                  const stillFar =
                    distToTarget > 1.45 + surfaceOutOfReachBonus * 0.7 &&
                    Boolean(meta.canPlayerMissOutOfReach);
                  const detail = meta.outOfReachDetail ?? fl.label;
                  pendingPostFlightRef.current = null;
                  flightResolveMetaRef.current = null;
                  flightRef.current = null;

                  if (stillFar) {
                    concludePoint(
                      'ai',
                      `${opponent.name} Clean Winner`,
                      `Couldn't reach the ball in time · ${detail}`
                    );
                  } else {
                    playerPosRef.current.x = playerTargetPosRef.current.x;
                    playerPosRef.current.z = playerTargetPosRef.current.z;
                    playerVelRef.current = { vx: 0, vz: 0 };
                    if (callback) callback();
                  }
                }
              }
            } else {
              const callback = pendingPostFlightRef.current;
              pendingPostFlightRef.current = null;
              flightResolveMetaRef.current = null;
              flightRef.current = null;
              if (callback) callback();
            }
          }
        }
      }

      // Smooth dynamic camera tracking (First-Person POV, Follow Cam, or Fixed Cam)
      const activeCamMode = cameraModeRef.current;
      const isStaticOverview = curPhase === 'POINT_CONFIRM' || curPhase === 'MATCH_OVER';
      const isReviewingPaths =
        curPhase === 'PLAYER_DICTATE' || curPhase === 'PLAYER_SERVE_CHOOSE';
      const isDictatingPhase = isReviewingPaths;
      const activeBall = ballPosRef.current;

      if (activeCamMode === 'first_person') {
        // Gimbal-stabilized eye tracking: smooth glide across court without jarring snaps
        const targetEyeX = playerPosRef.current.x;
        const targetEyeZ = playerPosRef.current.z;
        const eyeLerp = 1 - Math.exp((-6.5 * dt) / 1000);
        cameraFocusRef.current.x += (targetEyeX - cameraFocusRef.current.x) * eyeLerp;
        cameraFocusRef.current.z += (targetEyeZ - cameraFocusRef.current.z) * eyeLerp;

        const isIncomingBall =
          curPhase === 'BALL_IN_FLIGHT' && flightRef.current?.actor === 'ai' && activeBall !== null;
        const isOutgoingBall =
          curPhase === 'BALL_IN_FLIGHT' && flightRef.current?.actor === 'player' && activeBall !== null;

        // Gentle, horizon-locked gaze lead: tracks the ball subtly while keeping court center anchored
        let targetLookX = 0;
        let targetLookY = 0.72;
        let gazeSpeed = 4.2;

        if (curPhase === 'PRE_MATCH_GREETING' || curPhase === 'POST_MATCH_HUG') {
          // Warm, rock-steady eye-level First-Person framing right across the net
          targetLookX = 0;
          targetLookY = curPhase === 'POST_MATCH_HUG' ? 1.48 : 1.44;
          gazeSpeed = 4.5;
        } else if (curPhase === 'PLAYER_SERVE_TOSS' && playerTossBall) {
          // Realistic server gaze: smoothly tilts head UP to track the rising ball toss into the sky,
          // holds intently on the descending apex through Trophy Position & overhead contact (zero horizon roll)
          const eyeZ = cameraFocusRef.current.z - 0.08;
          const lookDz = Math.max(14.0, 11.8 - eyeZ);
          const ballDz = Math.max(0.65, playerTossBall.z - eyeZ);
          const ballDy = Math.max(0, playerTossBall.y - 1.75);
          // Scale actual sightline gently (~55% pitch) so the ball stays centered-high while keeping court edge grounded
          const projectedUpY = 1.75 + (ballDy / ballDz) * lookDz * 0.52;
          targetLookX = Math.max(-1.6, Math.min(1.6, playerTossBall.x * 0.55));
          targetLookY = Math.max(0.85, Math.min(12.2, projectedUpY));
          gazeSpeed = 6.2;
        } else if (isOutgoingBall && playerServeJumpRef.current > 0.02) {
          // Authentic post-contact serve gaze: brief chin-up hold right at strike, then smooth descent back down to the court
          const strikeFade = Math.max(0, Math.min(1, playerServeJumpRef.current));
          const strikeCurve = strikeFade * strikeFade;
          targetLookX = Math.max(
            -2.1,
            Math.min(2.1, activeBall ? activeBall.x * 0.28 + aiPosRef.current.x * 0.14 : 0)
          );
          targetLookY = 0.72 + strikeCurve * 7.4;
          gazeSpeed = 7.4;
        } else if (isStaticOverview) {
          targetLookX = aiPosRef.current.x * 0.14;
          targetLookY = 0.74;
          gazeSpeed = 3.6;
        } else if (isReviewingPaths) {
          // Center cleanly so all highlighted court sections are framed symmetrically
          targetLookX = isDictatingPhase ? 0 : aiPosRef.current.x * 0.16;
          targetLookY = 0.7;
          gazeSpeed = 4.4;
        } else if (curPhase === 'AI_SERVE_TOSS' && aiTossBall) {
          // Subtle upward glance toward serve toss without tilting horizon wildly
          targetLookX = Math.max(-1.8, Math.min(1.8, aiTossBall.x * 0.34));
          targetLookY = Math.max(0.72, Math.min(1.06, 0.72 + (aiTossBall.y - 1.2) * 0.16));
          gazeSpeed = 4.2;
        } else if (isIncomingBall && activeBall) {
          // Smooth, comfortable focus shift toward the incoming ball (never whips sidelines out of view)
          const approach = Math.max(0, Math.min(1, (12 - activeBall.z) / 22));
          targetLookX = Math.max(
            -2.4,
            Math.min(2.4, activeBall.x * (0.34 + approach * 0.1) + aiPosRef.current.x * 0.06 * (1 - approach))
          );
          targetLookY = Math.max(0.64, Math.min(1.04, 0.72 + (activeBall.y - 1.0) * 0.12));
          gazeSpeed = 5.0;
        } else if (isOutgoingBall && activeBall) {
          targetLookX = Math.max(
            -2.1,
            Math.min(2.1, activeBall.x * 0.28 + aiPosRef.current.x * 0.14)
          );
          targetLookY = Math.max(0.66, Math.min(1.02, 0.72 + (activeBall.y - 1.0) * 0.1));
          gazeSpeed = 5.4;
        } else {
          targetLookX = Math.max(-1.8, Math.min(1.8, aiPosRef.current.x * 0.22));
          targetLookY = 0.72;
          gazeSpeed = 4.2;
        }

        const lookLerp = 1 - Math.exp((-gazeSpeed * dt) / 1000);
        cameraLookXRef.current += (targetLookX - cameraLookXRef.current) * lookLerp;
        cameraLookYRef.current += (targetLookY - cameraLookYRef.current) * lookLerp;

        // Keep horizon strictly level (zero roll) for comfortable, dizziness-free first-person play
        cameraRollRef.current = 0;
      } else {
        const isFollow = activeCamMode === 'follow';
        const targetCamX =
          isFollow && !isStaticOverview
            ? isReviewingPaths
              ? isDictatingPhase
                ? playerPosRef.current.x * 0.42
                : playerPosRef.current.x * 0.22
              : Math.max(
                  -3.4,
                  Math.min(
                    3.4,
                    playerPosRef.current.x * 0.68 + (activeBall ? activeBall.x * 0.14 : 0)
                  )
                )
            : 0;
        const targetCamZ =
          isFollow && !isStaticOverview
            ? Math.max(-1.0, Math.min(4.2, (playerPosRef.current.z + 11.6) * 0.42))
            : 0;
        const camLerp = 1 - Math.exp((-5.2 * dt) / 1000);
        cameraFocusRef.current.x += (targetCamX - cameraFocusRef.current.x) * camLerp;
        cameraFocusRef.current.z += (targetCamZ - cameraFocusRef.current.z) * camLerp;
        cameraLookXRef.current = 0;
        cameraLookYRef.current = 0.72;
        cameraRollRef.current = 0;
      }

      // Vestibulo-ocular stabilized eye height: zero running head-bob or split-step jolt,
      // only an ultra-gentle slide dip and whisper-soft strike weight
      const pSlideInt = playerSlideRef.current.intensity;
      const pSlideEase = pSlideInt * pSlideInt * (3 - 2 * pSlideInt);
      const slideDipY =
        activeCamMode === 'first_person' && !prefersReducedMotionRef.current && !isReviewingPaths
          ? -pSlideEase * 0.045
          : 0;
      const targetEyeBobY =
        activeCamMode === 'first_person'
          ? isReviewingPaths
            ? 0.04
            : slideDipY
          : 0;
      const bobLerp = 1 - Math.exp((-5.5 * dt) / 1000);
      cameraEyeBobYRef.current += (targetEyeBobY - cameraEyeBobYRef.current) * bobLerp;
      const cameraEyeBobY = cameraEyeBobYRef.current;
      const cameraRecoilZ =
        activeCamMode === 'first_person' && !prefersReducedMotionRef.current
          ? cameraRecoilRef.current * 0.04
          : 0;

      // Build on-court interactive zone metadata and mark minimal-error option(s) with isSafest
      const activeSurfaceForZones = surfaceSettingsRef.current.surface;
      let zoneLabels: CourtZoneLabelInfo[] | undefined;
      if (curPhase === 'PLAYER_SERVE_CHOOSE') {
        const curTactic = tacticRef.current;
        const zones = getSpatialServeZones(side, true);
        const rawZones = zones.map((zone, idx) => {
          const info = getServeVisualDirection(zone, side, true);
          const err = getShotErrorChance('serve', curTactic, zone, undefined, activeSurfaceForZones);
          return {
            id: zone,
            label: info.label,
            arrow: info.arrow,
            errorPct: err.errorPct,
            isMiddle: err.isMiddle,
            keyHint: `[${idx + 1}]`,
          };
        });
        const minErr = Math.min(...rawZones.map((item) => item.errorPct));
        zoneLabels = rawZones.map((item) => ({
          ...item,
          isSafest: item.errorPct === minErr,
        }));
      } else if (curPhase === 'PLAYER_DICTATE') {
        const curTactic = tacticRef.current;
        const shotKind = dictateShotKindRef.current;
        const strikeX = dictationStanceRef.current?.ballStrikeX ?? playerPosRef.current.x;
        const dirs = sortDirectionsSpatially(
          dictationStanceRef.current?.availableDirections ?? ['crosscourt', 'middle', 'down_the_line'],
          strikeX,
          false,
          'Right-handed'
        );
        const rawDirs = dirs.map((dir, idx) => {
          const info = getShotVisualDirection(dir, strikeX, false, 'Right-handed');
          const err = getShotErrorChance(
            shotKind,
            curTactic,
            dir,
            shotKind === 'return' ? returnPositionRef.current : undefined,
            activeSurfaceForZones
          );
          return {
            id: dir,
            label: info.label,
            arrow: info.arrow,
            errorPct: err.errorPct,
            isMiddle: err.isMiddle,
            keyHint: `[${idx + 1}]`,
          };
        });
        const minErr = Math.min(...rawDirs.map((item) => item.errorPct));
        zoneLabels = rawDirs.map((item) => ({
          ...item,
          isSafest: item.errorPct === minErr,
        }));
      }

      // Render ultra-HD 60fps court canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const prepared = prepareHDCanvas(canvas);
        if (prepared) {
          const { ctx, width: w, height: h } = prepared;
          const renderState: CourtRenderState = {
            ball: ballPosRef.current,
            ballTrail: ballTrailRef.current,
            ballSpeedMph: flightRef.current?.speedMph,
            bounceMark: bounceMarkRef.current,
            hitFlash: hitFlashRef.current,
            particles: particlesRef.current,
            skidMarks: skidMarksRef.current,
            netRippleAgeMs: netRippleAgeRef.current,
            aiPos: aiPosRef.current,
            playerPos: playerPosRef.current,
            aiVel: aiVelRef.current,
            playerVel: playerVelRef.current,
            aiSlide: aiSlideRef.current,
            playerSlide: playerSlideRef.current,
            aiScramble: aiScrambleRef.current,
            playerScramble: playerScrambleRef.current,
            aiStridePhase: aiStridePhaseRef.current,
            playerStridePhase: playerStridePhaseRef.current,
            playerStrikeX: dictationStanceRef.current?.ballStrikeX,
            aiSwingProgress: aiSwingRef.current,
            playerSwingProgress: playerSwingRef.current,
            aiServeJump: aiServeJumpRef.current,
            playerServeJump: playerServeJumpRef.current,
            playerSplitStep: playerSplitStepRef.current,
            aiSplitStep: aiSplitStepRef.current,
            aiTossBall,
            aiServeTossProgress,
            playerTossBall,
            playerServeTossProgress,
            surfaceSettings: surfaceSettingsRef.current,
            hoverStandsSurface: hoverStandsSurfaceRef.current,
            sportsmanshipState,
            boxGuideText:
              (curPhase === 'PLAYER_SERVE_CHOOSE' || curPhase === 'PLAYER_DICTATE') &&
              scoreRef.current.playerPoints + scoreRef.current.aiPoints < 5 &&
              !isOverlayPausedRef.current
                ? curPhase === 'PLAYER_SERVE_CHOOSE'
                  ? 'Tap a highlighted box to aim your serve'
                  : 'Tap a highlighted box to direct the ball'
                : null,
            surfaceGuideText:
              !hasTriedSurfaceToggleRef.current &&
              !isOverlayPausedRef.current &&
              scoreRef.current.playerPoints + scoreRef.current.aiPoints >= 1 &&
              scoreRef.current.playerPoints + scoreRef.current.aiPoints <= 3 &&
              curPhase !== 'POINT_CONFIRM' &&
              curPhase !== 'PRE_MATCH_GREETING' &&
              curPhase !== 'POST_MATCH_HUG' &&
              curPhase !== 'MATCH_OVER'
                ? 'Try switching courts to change game dynamics'
                : null,
            opponentId: opponent.id,
            animTimeMs: now,
            courtSide: side,
            aiHandedness: opponent.handedness,
            cameraFocus: cameraFocusRef.current,
            followCamera: activeCamMode === 'follow',
            cameraMode: activeCamMode,
            cameraLookX: cameraLookXRef.current,
            cameraLookY: cameraLookYRef.current,
            cameraEyeBobY,
            cameraRecoilZ,
            cameraRollRad: cameraRollRef.current,
            highlightServeZones: curPhase === 'PLAYER_SERVE_CHOOSE',
            previewServeZones: curPhase === 'PLAYER_SERVE_CHOOSE',
            activeServeTarget: hoverServeRef.current,
            highlightDirection: hoverDirRef.current,
            previewDirections:
              curPhase === 'PLAYER_DICTATE' ? previewDirectionsRef.current : undefined,
            zoneLabels,
            highlightMode:
              curPhase === 'PLAYER_DICTATE'
                ? 'dictate'
                : curPhase === 'PLAYER_SERVE_CHOOSE'
                  ? 'serve_player'
                  : null,
            playerRacket: selectedRacquetRef.current?.spec ?? null,
          };

          lastRenderStateRef.current = renderState;
          renderCourtFrame(ctx, w, h, renderState);

          // Throttle gameplay video capture to 30fps so encoding stays light and crash-free on mobile
          if (
            recorderRef.current?.isRecording() &&
            !isOverlayPausedRef.current &&
            now - lastRecordFrameMsRef.current >= 32
          ) {
            lastRecordFrameMsRef.current = now;
            recorderRef.current.drawFrame(canvas, buildRecorderHud(now));
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    beginActivePoint,
    buildRecorderHud,
    concludePoint,
    executeAutoPlayerShot,
    firePlayerServe,
    handleDictateShot,
    handlePlayerServe,
    openDictationChoice,
    opponent,
    prepareAISecondServe,
    setPhaseSafe,
    spawnBounceDust,
    spawnHitEffects,
    spawnSlideEffects,
  ]);

  // Direct Canvas Pointer Interactions: Spectator-Stands Court Switcher + Tap-on-Court Dictation + Tap-to-Continue
  const handleCanvasPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'touch') return;
      const canvas = canvasRef.current;
      const renderState = lastRenderStateRef.current;
      if (!canvas || !renderState || isOverlayPausedRef.current) {
        hoverStandsSurfaceRef.current = false;
        if (canvasCursorPointer) setCanvasCursorPointer(false);
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      // 1. Check hover over the Court Surface switcher mounted in the spectator stands above the court
      const overStandsSurface = hitTestStandsSurfaceBoard(px, py, rect.width, rect.height, renderState);
      hoverStandsSurfaceRef.current = overStandsSurface;
      if (overStandsSurface) {
        if (hoverServeRef.current !== null) {
          hoverServeRef.current = null;
          setHoverServeZone(null);
        }
        if (hoverDirRef.current !== null) {
          hoverDirRef.current = null;
          setHoverDirection(null);
        }
        if (!canvasCursorPointer) setCanvasCursorPointer(true);
        return;
      }

      // 2. Check hover over interactive highlighted court boxes during Serve / Dictation
      const curPhase = phaseRef.current;
      if (curPhase !== 'PLAYER_SERVE_CHOOSE' && curPhase !== 'PLAYER_DICTATE') {
        if (canvasCursorPointer) setCanvasCursorPointer(false);
        return;
      }

      const zones = computeInteractiveCourtZones(rect.width, rect.height, renderState);
      const hit = hitTestInteractiveCourtZone(px, py, zones, rect.width);

      if (curPhase === 'PLAYER_SERVE_CHOOSE') {
        const nextZone = hit?.kind === 'serve' ? (hit.id as ServeZone) : null;
        if (hoverServeRef.current !== nextZone) {
          hoverServeRef.current = nextZone;
          setHoverServeZone(nextZone);
        }
        setCanvasCursorPointer(nextZone !== null);
      } else {
        const nextDir = hit?.kind === 'dictate' ? (hit.id as ShotDirection) : null;
        if (hoverDirRef.current !== nextDir) {
          hoverDirRef.current = nextDir;
          setHoverDirection(nextDir);
        }
        setCanvasCursorPointer(nextDir !== null);
      }
    },
    [canvasCursorPointer]
  );

  const handleCanvasPointerLeave = useCallback(() => {
    hoverStandsSurfaceRef.current = false;
    setCanvasCursorPointer(false);
    if (hoverServeRef.current !== null) {
      hoverServeRef.current = null;
      setHoverServeZone(null);
    }
    if (hoverDirRef.current !== null) {
      hoverDirRef.current = null;
      setHoverDirection(null);
    }
  }, []);

  const handleCanvasPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      soundEngine.unlock();
      if (
        activeGuideTip !== null ||
        showOpponentPicker ||
        showShareModal ||
        showSurfaceModal ||
        showNewcomerExitModal
      ) {
        return;
      }

      if (showCompactMenu) {
        setShowCompactMenu(false);
        return;
      }

      const curPhase = phaseRef.current;

      // Tap to skip sportsmanship greeting or post-match hug smoothly
      if (curPhase === 'PRE_MATCH_GREETING') {
        e.preventDefault();
        beginActivePoint(false);
        return;
      }

      if (curPhase === 'POST_MATCH_HUG') {
        e.preventDefault();
        setPhaseSafe('MATCH_OVER');
        return;
      }

      // 1. Tap on the Court Surface switcher mounted in the spectator stands above the court
      const canvas = canvasRef.current;
      const renderState = lastRenderStateRef.current;
      if (canvas && renderState) {
        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        if (hitTestStandsSurfaceBoard(px, py, rect.width, rect.height, renderState)) {
          e.preventDefault();
          hoverStandsSurfaceRef.current = false;
          if (!hasTriedSurfaceToggleRef.current) {
            hasTriedSurfaceToggleRef.current = true;
            setSurfaceGuideDismissedAtPoint(
              scoreRef.current.playerPoints + scoreRef.current.aiPoints
            );
          }
          setShowCompactMenu(false);
          setShowSurfaceModal(true);
          return;
        }

        // 2. Direct tap on highlighted court sections during Serve / Shot Dictation
        if (curPhase === 'PLAYER_SERVE_CHOOSE' || curPhase === 'PLAYER_DICTATE') {
          const zones = computeInteractiveCourtZones(rect.width, rect.height, renderState);
          const hit = hitTestInteractiveCourtZone(px, py, zones, rect.width);
          if (!hit) return;

          e.preventDefault();
          setCanvasCursorPointer(false);
          if (hit.kind === 'serve') {
            handlePlayerServe(hit.id as ServeZone);
          } else {
            handleDictateShot(hit.id as ShotDirection);
          }
          return;
        }
      }

      // 3. Tap anywhere on court to start next point cleanly
      if (curPhase === 'POINT_OVER') {
        e.preventDefault();
        beginActivePoint(false);
      }
    },
    [
      activeGuideTip,
      beginActivePoint,
      handleDictateShot,
      handlePlayerServe,
      setPhaseSafe,
      showCompactMenu,
      showNewcomerExitModal,
      showOpponentPicker,
      showShareModal,
      showSurfaceModal,
    ]
  );

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const courtSide = getCourtSideForScore(score);
  const formattedPts = formatPointScore(score.playerPoints, score.aiPoints, Boolean(score.isTiebreak));
  const countdownRatio =
    countdownTotalMs > 0 ? Math.max(0, Math.min(1, countdownMs / countdownTotalMs)) : 0;

  const isCountdownPhase = phase === 'PLAYER_DICTATE' || phase === 'PLAYER_SERVE_CHOOSE';
  const totalPoints = score.playerPoints + score.aiPoints;
  const opponentGuideStartPoint =
    surfaceGuideDismissedAtPoint !== null ? Math.min(4, surfaceGuideDismissedAtPoint + 1) : 4;
  const showOpponentGuide =
    !hasTriedOpponentPicker &&
    activeGuideTip === null &&
    !showOpponentPicker &&
    !showShareModal &&
    !showSurfaceModal &&
    !showNewcomerExitModal &&
    !showCompactMenu &&
    totalPoints >= opponentGuideStartPoint &&
    totalPoints < opponentGuideStartPoint + 3 &&
    phase !== 'POINT_CONFIRM' &&
    phase !== 'PRE_MATCH_GREETING' &&
    phase !== 'POST_MATCH_HUG' &&
    phase !== 'MATCH_OVER';

  const openOpponentPicker = () => {
    setHasTriedOpponentPicker(true);
    setShowCompactMenu(false);
    setShowOpponentPicker(true);
  };

  const activeSurfacePreset = COURT_SURFACE_PRESETS[surfaceSettings.surface];
  const activeCourtColorHex = surfaceSettings.customCourtColor ?? activeSurfacePreset.courtColor;
  const activeApronColorHex = surfaceSettings.customApronColor ?? activeSurfacePreset.apronColor;

  return (
    <div
      className="fixed inset-0 h-dvh w-screen overflow-hidden bg-[#0C1211] text-[#F4F6F4] select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Full-Viewport Dominating First-Person / Court Canvas (Mobile, Tablet, Desktop Edge-to-Edge) */}
      <canvas
        ref={canvasRef}
        onPointerMove={handleCanvasPointerMove}
        onPointerLeave={handleCanvasPointerLeave}
        onPointerDown={handleCanvasPointerDown}
        className={`absolute inset-0 w-full h-full block touch-none ${
          canvasCursorPointer ||
          phase === 'POINT_OVER' ||
          phase === 'PRE_MATCH_GREETING' ||
          phase === 'POST_MATCH_HUG'
            ? 'cursor-pointer'
            : 'cursor-default'
        }`}
      />

      {/* Ultra-Compact Floating Top HUD (Non-Interfering Edge Anchors) */}
      <header className="pointer-events-none absolute top-0 inset-x-0 z-20 pt-safe px-2 sm:px-3.5 py-1.5 sm:py-2 flex items-start justify-between gap-1.5 sm:gap-2">
        {/* Left/Center Compact Scoreboard Cluster */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2.5 bg-[#0D1412]/72 backdrop-blur-md border border-white/12 rounded-lg px-2 sm:px-3 py-1 shadow-lg min-w-0 max-w-[68vw] sm:max-w-none">
          <button
            type="button"
            onClick={handleAttemptBack}
            aria-label={`Back to ${backLabel}`}
            className="inline-flex items-center justify-center min-h-[30px] min-w-[30px] sm:min-h-[28px] sm:min-w-0 sm:gap-1 text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded"
          >
            <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span className="hidden lg:inline">{backLabel}</span>
          </button>

          <span className="w-px h-3.5 bg-white/15 shrink-0" aria-hidden="true" />

          {/* Clean Tabular Tennis Tiebreak Scoreboard */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 font-mono text-[11px] sm:text-xs tabular-nums min-w-0">
            <div className="relative flex items-center gap-1 sm:gap-1.5 min-w-0">
              <button
                type="button"
                onClick={openOpponentPicker}
                title="Change opponent"
                className={`transition-colors whitespace-nowrap truncate max-w-[74px] sm:max-w-[125px] cursor-pointer rounded px-1 -mx-1 py-0.5 ${
                  showOpponentGuide
                    ? 'text-[#DCF218] ring-1 ring-[#DCF218]/85 bg-[#DCF218]/12'
                    : 'text-white/80 hover:text-[#DCF218]'
                }`}
              >
                {score.server === 'ai' && (
                  <span className="text-[#DCF218] mr-1" aria-label="Serving">
                    •
                  </span>
                )}
                {opponent.name}
              </button>

              {/* In-Game Pointer Callout Right Below Opponent's Name (appears after Court Surface guide finishes) */}
              {showOpponentGuide && (
                <div className="pointer-events-auto absolute top-full left-0 mt-1.5 z-30 flex flex-col items-start">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 18 18"
                    aria-hidden="true"
                    className="ml-5 -mb-0.5 overflow-visible guide-arrow-bob"
                  >
                    <line
                      x1="9"
                      y1="17"
                      x2="9"
                      y2="5"
                      stroke="rgba(6, 12, 10, 0.65)"
                      strokeWidth="4.8"
                      strokeLinecap="round"
                    />
                    <line
                      x1="9"
                      y1="17"
                      x2="9"
                      y2="5"
                      stroke="#DCF218"
                      strokeWidth="2.4"
                      strokeDasharray="6 4"
                      strokeLinecap="round"
                      className="guide-arrow-dash"
                    />
                    <polygon points="9,0.5 3.5,8.5 14.5,8.5" fill="#DCF218" />
                  </svg>
                  <button
                    type="button"
                    onClick={openOpponentPicker}
                    className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-[9px] bg-[#0D1512]/94 border-[1.6px] border-[#DCF218]/90 text-[12px] sm:text-[13px] font-sans font-semibold text-white whitespace-nowrap shadow-[0_4px_16px_rgba(5,11,9,0.65)] hover:bg-[#14221D] transition-colors cursor-pointer"
                  >
                    Tap here to change opponent
                  </button>
                </div>
              )}

              <span className="text-[#DCF218] font-semibold w-5 text-right">
                {formattedPts.ai}
              </span>
            </div>

            <span className="text-white/40 text-[10px] font-semibold" aria-hidden="true">
              TB
            </span>

            <div className="flex items-center gap-1 sm:gap-1.5">
              <span className="text-[#DCF218] font-semibold w-5 text-left">
                {formattedPts.player}
              </span>
              <span className="text-white/90 whitespace-nowrap">
                You
                {score.server === 'player' && (
                  <span className="text-[#DCF218] ml-1" aria-label="Serving">
                    •
                  </span>
                )}
              </span>
            </div>
          </div>

          <span className="hidden md:inline w-px h-3.5 bg-white/15 shrink-0" aria-hidden="true" />
          <span className="hidden md:inline font-mono text-[10px] text-white/60 whitespace-nowrap">
            {courtSide === 'deuce' ? 'Deuce' : 'Ad'} ·{' '}
            <span className={serveAttempt === 2 ? 'text-amber-300 font-semibold' : ''}>
              {serveAttempt === 1 ? '1st' : '2nd'}
            </span>
          </span>
        </div>

        {/* Right Compact Utility Bar (Streamlined: Camera, Opponents, Audio, Restart) */}
        <div className="pointer-events-auto relative flex items-center gap-0.5 sm:gap-1 bg-[#0D1412]/72 backdrop-blur-md border border-white/12 rounded-lg px-1.5 sm:px-2 py-1 shadow-lg shrink-0">
          {/* Always-Accessible Compact Camera Toggle */}
          <button
            type="button"
            onClick={cycleCameraMode}
            aria-label={
              cameraMode === 'first_person'
                ? 'Camera angle: First Person. Switch to Follow Camera'
                : cameraMode === 'follow'
                  ? 'Camera angle: Follow Camera. Switch to Fixed Camera'
                  : 'Camera angle: Fixed Camera. Switch to First Person'
            }
            title={
              cameraMode === 'first_person'
                ? 'Camera: 1st Person (click for Follow)'
                : cameraMode === 'follow'
                  ? 'Camera: Follow (click for Fixed)'
                  : 'Camera: Fixed (click for 1st Person)'
            }
            className={`inline-flex items-center justify-center gap-1 min-h-[30px] px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded ${
              cameraMode === 'first_person' || cameraMode === 'follow'
                ? 'text-[#DCF218]'
                : 'text-white/65 hover:text-white'
            }`}
          >
            {cameraMode === 'first_person' ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <Focus className="w-3.5 h-3.5" />
            )}
            <span className="font-mono text-[10px] sm:text-[11px]">
              {cameraMode === 'first_person' ? '1P' : cameraMode === 'follow' ? 'FLW' : 'FIX'}
            </span>
          </button>

          {/* Tablet/Desktop Compact Utility Buttons */}
          <div className="hidden sm:flex items-center gap-0.5">
            <button
              type="button"
              onClick={openOpponentPicker}
              aria-label="Select opponent"
              title="Select opponent"
              className="inline-flex items-center justify-center gap-1 min-h-[30px] px-1.5 text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Opponents</span>
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title={muted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex items-center justify-center min-h-[30px] min-w-[28px] text-white/70 hover:text-white transition-colors cursor-pointer rounded"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleRestartMatch}
              aria-label="Restart tiebreaker"
              title="Restart tiebreaker"
              className="inline-flex items-center justify-center min-h-[30px] min-w-[28px] text-white/70 hover:text-white transition-colors cursor-pointer rounded"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Mobile Single Overflow Menu Button (keeps screen clean & unobstructed) */}
          <button
            type="button"
            onClick={() => setShowCompactMenu((prev) => !prev)}
            aria-expanded={showCompactMenu}
            aria-label="Match menu"
            className={`sm:hidden inline-flex items-center justify-center min-h-[30px] min-w-[30px] rounded transition-colors cursor-pointer ${
              showCompactMenu ? 'text-[#DCF218]' : 'text-white/80 hover:text-white'
            }`}
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {/* Compact Mobile Utility Dropdown */}
          {showCompactMenu && (
            <div
              role="menu"
              className="sm:hidden absolute top-full right-0 mt-1.5 w-44 rounded-lg bg-[#121B18]/96 backdrop-blur-md border border-white/15 shadow-2xl py-1 z-40"
            >
              <button
                type="button"
                role="menuitem"
                onClick={openOpponentPicker}
                className="w-full px-3 py-2.5 text-left text-xs font-medium text-white/90 hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-white/70" />
                <span>Opponents</span>
              </button>
              {onOpenHallway && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowCompactMenu(false);
                    onOpenHallway();
                  }}
                  className="w-full px-3 py-2.5 text-left text-xs font-medium text-white/90 hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-[#D8C284]" />
                  <span>Hall of Champions</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowCompactMenu(false);
                  toggleMute();
                }}
                className="w-full px-3 py-2.5 text-left text-xs font-medium text-white/90 hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                {muted ? (
                  <VolumeX className="w-3.5 h-3.5 text-white/70" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-white/70" />
                )}
                <span>{muted ? 'Unmute Audio' : 'Mute Audio'}</span>
              </button>
              <div className="my-1 border-t border-white/10" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowCompactMenu(false);
                  handleRestartMatch();
                }}
                className="w-full px-3 py-2.5 text-left text-xs font-medium text-white/80 hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-white/65" />
                <span>Restart Tiebreak</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Minimal Visual Countdown Bar During Court-Zone Selection (Zero Text/Stats Clutter) */}
      {isCountdownPhase && (
        <div
          className={`pointer-events-none absolute inset-x-4 z-20 flex justify-center ${
            showOpponentGuide
              ? 'top-[calc(env(safe-area-inset-top,0px)+6.75rem)] md:top-[calc(env(safe-area-inset-top,0px)+3.35rem)]'
              : 'top-[calc(env(safe-area-inset-top,0px)+3.2rem)] sm:top-[calc(env(safe-area-inset-top,0px)+3.35rem)]'
          }`}
        >
          <div className="w-full max-w-[260px] flex items-center bg-[#0D1412]/72 backdrop-blur-md border border-white/12 rounded-md px-2.5 py-1.5 shadow-lg">
            <div className="h-[3px] flex-1 bg-white/15 overflow-hidden rounded-xs">
              <div
                className="h-full origin-left bg-[#DCF218]"
                style={{
                  transform: `scaleX(${countdownRatio})`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Sportsmanship First-Person Net Greeting & Post-Match Congratulatory Hug Dialogue */}
      {(phase === 'PRE_MATCH_GREETING' || phase === 'POST_MATCH_HUG') && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-between py-16 sm:py-20 px-4">
          <div className="max-w-xs sm:max-w-sm bg-[#101816]/88 backdrop-blur-md border border-white/18 rounded-xl px-4 py-2.5 shadow-2xl text-center">
            <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#DCF218]">
              {opponent.name}
            </div>
            <p className="mt-0.5 text-xs sm:text-sm font-medium text-white">
              {phase === 'PRE_MATCH_GREETING'
                ? '“Good luck out there! Let’s have a great match.”'
                : matchWinner === 'player'
                  ? '“Great match! Congrats — you played awesome!”'
                  : '“Great match! Well played out there!”'}
            </p>
          </div>

          <div className="flex flex-col items-center gap-2">
            <div className="max-w-xs sm:max-w-sm bg-[#101816]/88 backdrop-blur-md border border-[#DCF218]/40 rounded-xl px-4 py-2 shadow-2xl text-center">
              <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-white/60">
                You
              </div>
              <p className="mt-0.5 text-xs sm:text-sm font-medium text-white">
                {phase === 'PRE_MATCH_GREETING'
                  ? '“Good luck! Have fun!”'
                  : matchWinner === 'player'
                    ? '“Thanks! What a battle — great match!”'
                    : '“Congrats! Great match!”'}
              </p>
            </div>
            <span className="text-[11px] font-medium text-white/55">
              Tap anywhere to continue
            </span>
          </div>
        </div>
      )}

      {/* Minimal Floating Bottom Edge Action Only on Point Over */}
      <footer className="pointer-events-none absolute bottom-0 inset-x-0 z-20 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] sm:pb-4 px-2.5 sm:px-4">
        {phase === 'POINT_OVER' && pointBanner && (
          <div className="pointer-events-auto max-w-md mx-auto w-full bg-[#0D1412]/86 backdrop-blur-md border border-white/15 rounded-lg px-3.5 py-2 flex items-center justify-between gap-3 shadow-2xl">
            <div className="min-w-0 flex-1">
              <div
                className={`text-xs sm:text-sm font-semibold truncate ${
                  pointBanner.winner === 'player' ? 'text-[#DCF218]' : 'text-white'
                }`}
              >
                {pointBanner.winner === 'player' ? 'Point · You' : `Point · ${opponent.name}`} —{' '}
                {pointBanner.title}
              </div>
            </div>

            <button
              type="button"
              {...makeInstantPress(() => beginActivePoint(false), true)}
              className="min-h-[40px] px-4 text-xs sm:text-sm font-semibold bg-[#DCF218] text-[#111715] hover:bg-[#cde312] active:scale-[0.97] rounded-md transition-[colors,transform] duration-75 touch-manipulation whitespace-nowrap shrink-0 cursor-pointer"
            >
              Next Point
            </button>
          </div>
        )}
      </footer>

      {/* Initial Match Start Overlay (only at the start of the set) */}
      {phase === 'POINT_CONFIRM' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="match-start-title"
          className="absolute inset-0 z-30 bg-[#0D1311]/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
        >
          <div className="max-w-sm w-full bg-[#151E1B]/95 border border-white/15 rounded-lg p-4 sm:p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3 text-[11px] font-mono text-white/60 tabular-nums">
              <span>vs {opponent.name}</span>
              <span>Tiebreaker</span>
            </div>

            <h2
              id="match-start-title"
              className="mt-1 sm:mt-1.5 text-base sm:text-lg font-semibold tracking-tight text-white"
            >
              {opponent.archetype}
            </h2>

            <p className="mt-2 text-xs text-white/75 leading-relaxed">
              Tap any highlighted box on the court to direct the ball.
            </p>

            {selectedRacquet && (
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-white/65">
                <span className="truncate">
                  Equipped racquet:{' '}
                  <strong className="font-semibold text-[#DCF218]">{selectedRacquet.name}</strong>
                </span>
                {onOpenHallOfRacquets && (
                  <button
                    type="button"
                    onClick={onOpenHallOfRacquets}
                    className="text-[#D8C284] hover:text-[#F5E4AE] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                )}
              </div>
            )}

            {guideMode && (
              <p className="mt-2 text-[11px] font-medium text-[#DCF218]">
                Interactive Guide is On — play will pause at key moments to explain controls.
              </p>
            )}

            <div className="mt-3.5 sm:mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={beginPreMatchGreeting}
                className="flex-1 min-h-[44px] px-4 py-2 text-sm font-semibold bg-[#DCF218] text-[#111715] hover:bg-[#cde312] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Ready to Try
              </button>
              <button
                type="button"
                onClick={openOpponentPicker}
                className="min-h-[44px] px-3 py-2 text-xs sm:text-sm font-medium text-white/90 border border-white/20 hover:bg-white/10 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Opponent
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive In-Game Guide Pause Overlay */}
      {activeGuideTip !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guide-tip-title"
          className="absolute inset-0 z-40 bg-[#0D1311]/45 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div className="max-w-md w-full bg-[#151E1B]/95 border border-[#DCF218]/45 rounded-lg p-3.5 sm:p-4 shadow-2xl my-auto">
            <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.08em] text-[#DCF218]">
              <span>{GUIDE_TIPS[activeGuideTip].stepLabel}</span>
              <button
                type="button"
                onClick={handleDisableGuideFromModal}
                className="text-white/55 hover:text-white normal-case tracking-normal font-sans text-[11px] cursor-pointer"
              >
                Turn Off Guide
              </button>
            </div>
            <h2
              id="guide-tip-title"
              className="mt-1 text-sm sm:text-base font-semibold tracking-tight text-white"
            >
              {GUIDE_TIPS[activeGuideTip].title}
            </h2>
            <p className="mt-1.5 text-xs sm:text-[13px] text-white/80 leading-relaxed">
              {GUIDE_TIPS[activeGuideTip].body}
            </p>
            <button
              type="button"
              onClick={handleAdvanceGuideTip}
              className="mt-3 w-full min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold bg-[#DCF218] text-[#111715] hover:bg-[#cde312] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {GUIDE_TIPS[activeGuideTip].ctaLabel}
            </button>
          </div>
        </div>
      )}

      {/* Match Over Overlay inside Viewport */}
      {phase === 'MATCH_OVER' && (
        <div className="absolute inset-0 z-30 bg-[#0D1311]/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
          <div className="max-w-sm w-full bg-[#151D1A]/95 border border-white/15 rounded-lg p-4 sm:p-5 shadow-2xl">
            <div className="text-xs font-mono text-white/55">
              Tiebreaker Complete · vs {opponent.name}
            </div>
            <h2 className="mt-1 text-lg sm:text-xl font-semibold tracking-tight text-white">
              {matchWinner === 'player'
                ? 'You won the tiebreaker'
                : `${opponent.name} won the tiebreaker`}
            </h2>
            <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-3 gap-2 sm:gap-3 font-mono tabular-nums">
              <div>
                <div className="text-[10px] sm:text-[11px] text-white/55">Tiebreak</div>
                <div className="mt-0.5 text-sm sm:text-base font-semibold text-[#DCF218]">
                  {score.tiebreakScore
                    ? `${score.tiebreakScore.player}–${score.tiebreakScore.ai}`
                    : `${score.playerPoints}–${score.aiPoints}`}
                </div>
              </div>
              <div>
                <div className="text-[10px] sm:text-[11px] text-white/55">Key Shots</div>
                <div className="mt-0.5 text-sm sm:text-base font-semibold text-white">
                  {telemetry.userMomentsPlayed}
                </div>
              </div>
              <div>
                <div className="text-[10px] sm:text-[11px] text-white/55">Rally Shots</div>
                <div className="mt-0.5 text-sm sm:text-base font-semibold text-white">
                  {telemetry.rallyShots}
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={handleRestartMatch}
                className="flex-1 min-h-[44px] px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold bg-[#DCF218] text-[#111715] hover:bg-[#cde312] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={openOpponentPicker}
                className="min-h-[44px] px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white/85 border border-white/20 hover:bg-white/10 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Opponent
              </button>
            </div>

            {/* Post-Match Gallery Exploration Section (highlights Racquet Personalization + Hall of Champions for Newcomers) */}
            {(onOpenHallway || onOpenHallOfRacquets) && (
              <div className="mt-4 pt-3.5 border-t border-white/12">
                <div className="text-xs font-semibold tracking-tight text-white">
                  {isNewcomer ? 'Curious to Explore More?' : 'Explore the Galleries'}
                </div>
                <p className="mt-0.5 text-[11px] sm:text-xs text-white/65 leading-relaxed">
                  {isNewcomer
                    ? 'You can personalize your racquet colors in the Hall of Racquets, or walk the Hall of Champions to discover 200 legendary players.'
                    : 'Walk the Hall of Champions to explore 200 legendary players, or personalize a custom frame in the Hall of Racquets.'}
                </p>
                <div className="mt-2.5 flex flex-col gap-2">
                  {onOpenHallOfRacquets && (
                    <button
                      type="button"
                      onClick={onOpenHallOfRacquets}
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-[#1E4D3B] hover:bg-[#25604A] text-white text-xs sm:text-sm font-semibold transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        <Palette className="w-4 h-4 text-[#DCF218] shrink-0" />
                        <span className="truncate">
                          {selectedRacquet
                            ? `Personalize Racquet · ${selectedRacquet.name}`
                            : 'Personalize Racquets · Hall of Racquets'}
                        </span>
                      </span>
                      <ArrowRight className="w-4 h-4 text-[#DCF218] shrink-0" />
                    </button>
                  )}
                  {onOpenHallway && (
                    <button
                      type="button"
                      onClick={onOpenHallway}
                      className="w-full min-h-[40px] px-3.5 py-2 rounded-md border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] text-white/90 text-xs sm:text-sm font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        <Compass className="w-4 h-4 text-[#D8C284] shrink-0" />
                        <span className="truncate">Explore Hall of Champions</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-white/55 shrink-0" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Newcomer First-Game Exit Discovery Modal */}
      {showNewcomerExitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="newcomer-exit-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => setShowNewcomerExitModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-[#151E1B] border border-white/15 text-[#F4F6F4] p-4 sm:p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="newcomer-exit-title"
                  className="text-base sm:text-lg font-semibold tracking-tight text-white"
                >
                  Curious Before You Go?
                </h2>
                <p className="mt-1 text-xs text-white/70 leading-relaxed">
                  You can personalize and customize your racquet colors in the Hall of Racquets, or
                  walk through the Hall of Champions to explore 200 tennis legends.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewcomerExitModal(false)}
                aria-label="Stay in match"
                className="p-2 -m-1 text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              {onOpenHallOfRacquets && (
                <button
                  type="button"
                  onClick={() => {
                    setShowNewcomerExitModal(false);
                    onOpenHallOfRacquets();
                  }}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-lg bg-[#DCF218] hover:bg-[#cde312] text-[#111715] text-xs sm:text-sm font-semibold transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Palette className="w-4 h-4 shrink-0" />
                    <span className="truncate">Personalize Racquets</span>
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}

              {onOpenHallway && (
                <button
                  type="button"
                  onClick={() => {
                    setShowNewcomerExitModal(false);
                    onOpenHallway();
                  }}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-lg bg-[#1E4D3B] hover:bg-[#25604A] text-white text-xs sm:text-sm font-semibold transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Compass className="w-4 h-4 text-[#DCF218] shrink-0" />
                    <span className="truncate">Explore Hall of Champions</span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#DCF218] shrink-0" />
                </button>
              )}
            </div>

            <div className="mt-3.5 pt-3 border-t border-white/10 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowNewcomerExitModal(false)}
                className="min-h-[40px] px-3 py-2 rounded-lg border border-white/20 text-white/90 hover:bg-white/10 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                Keep Playing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowNewcomerExitModal(false);
                  onBack();
                }}
                className="min-h-[40px] px-3 py-2 rounded-lg border border-white/15 text-white/70 hover:text-white hover:bg-white/10 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                Exit to Home
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-Game Opponent Picker Modal */}
      {showOpponentPicker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="opponent-picker-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4"
          onClick={() => setShowOpponentPicker(false)}
        >
          <div
            className="w-full max-w-lg max-h-[86dvh] flex flex-col rounded-lg bg-[#151E1B] border border-white/15 text-[#F4F6F4] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-white/10">
              <div>
                <h2
                  id="opponent-picker-title"
                  className="text-base font-semibold tracking-tight text-white"
                >
                  Select Opponent
                </h2>
                <p className="mt-0.5 text-xs text-white/60">
                  Switching opponents starts a fresh tiebreaker against their scouting tendencies.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {onOpenHallway && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowOpponentPicker(false);
                      onOpenHallway();
                    }}
                    className="min-h-[34px] px-2.5 py-1.5 text-xs font-semibold text-[#DCF218] border border-[#DCF218]/35 hover:bg-[#DCF218]/10 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Hallway of Champions
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowOpponentPicker(false)}
                  aria-label="Close opponent selector"
                  className="p-2 -m-1 text-white/60 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/10">
              {opponents.map((opp) => {
                const isSelected = opp.id === opponent.id;
                const crossPct = opp.directionLikelihood.crosscourt + opp.directionLikelihood.inside_out;
                const linePct = opp.directionLikelihood.down_the_line + opp.directionLikelihood.inside_in;
                return (
                  <button
                    key={opp.id}
                    type="button"
                    onClick={() => {
                      setShowOpponentPicker(false);
                      if (opp.id !== opponent.id) {
                        onSelectOpponent(opp);
                      }
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#1E4D3B]/35' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white truncate">
                            {opp.name}
                          </span>
                          <span className="text-xs text-white/55 truncate">
                            {opp.archetype}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-white/50">
                          {opp.handedness} · {opp.avgFirstServeMph} mph avg 1st serve
                        </div>
                      </div>
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[#DCF218] shrink-0">
                          <Check className="w-3.5 h-3.5" />
                          Active
                        </span>
                      )}
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px] text-white/70 tabular-nums">
                      <div>
                        <span className="text-white/45">Serve:</span> T {opp.serveTendency.down_the_t}% · Mid{' '}
                        {opp.serveTendency.middle}% · Wide {opp.serveTendency.out_wide}%
                      </div>
                      <div>
                        <span className="text-white/45">Rally:</span> Diag {crossPct}% · Mid{' '}
                        {opp.directionLikelihood.middle}% · Line {linePct}%
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Share & Record Gameplay Modal */}
      {showShareModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-record-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="w-full max-w-md max-h-[88dvh] flex flex-col rounded-lg bg-[#151E1B] border border-white/15 text-[#F4F6F4] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-white/10">
              <div>
                <h2
                  id="share-record-title"
                  className="text-base font-semibold tracking-tight text-white"
                >
                  Share &amp; Record Gameplay
                </h2>
                <p className="mt-0.5 text-xs text-white/60">
                  Record your match with live decision buttons shown on screen to share on social media.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                aria-label="Close share and record modal"
                className="p-2 -m-1 text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Camera View Picker for Recording */}
              <div>
                <div className="flex items-center justify-between text-[11px] font-mono text-white/60">
                  <span>Camera View</span>
                  <span className="text-[#DCF218]">Switchable anytime</span>
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1 p-1 rounded-md bg-black/35">
                  {(
                    [
                      { id: 'first_person' as const, label: '1st Person' },
                      { id: 'follow' as const, label: 'Follow Cam' },
                      { id: 'fixed' as const, label: 'Fixed Cam' },
                    ] as const
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => selectCameraMode(cam.id)}
                      className={`min-h-[36px] px-2 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        cameraMode === cam.id
                          ? 'bg-[#DCF218] text-[#111715] font-semibold'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>

              {recordingError && (
                <div className="px-3 py-2.5 rounded-md bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200 leading-relaxed">
                  {recordingError}
                </div>
              )}

              {/* Active Recording State */}
              {isRecording ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-3 py-2.5 rounded-md bg-rose-500/10 border border-rose-400/30">
                    <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                      <span
                        className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"
                        aria-hidden="true"
                      />
                      <span>Recording Live Gameplay</span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-white tabular-nums">
                      {Math.floor(recordingSeconds / 60)}:
                      {String(recordingSeconds % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleStopRecording()}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-md bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>Stop &amp; Preview Clip</span>
                  </button>
                </div>
              ) : recordedClip ? (
                /* Recorded Clip Preview & Social Media Share Controls */
                <div className="space-y-3">
                  <div className="rounded-md overflow-hidden border border-white/15 bg-black">
                    <video
                      src={recordedClip.url}
                      controls
                      playsInline
                      className="w-full max-h-[240px] object-contain bg-black"
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono text-white/60 tabular-nums">
                    <span>
                      {recordedClip.cameraLabel} · {recordedClip.durationSec}s clip
                    </span>
                    <span className="uppercase">{recordedClip.extension}</span>
                  </div>

                  {shareFeedback && (
                    <div className="px-3 py-2 rounded-md bg-[#1E4D3B]/45 border border-[#DCF218]/35 text-xs text-[#DCF218] leading-relaxed">
                      {shareFeedback}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleShareClip(recordedClip)}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-md bg-[#DCF218] hover:bg-[#cde312] text-[#111715] text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share to Social Media</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadClip(recordedClip)}
                      className="min-h-[42px] px-3 py-2 rounded-md border border-white/20 hover:bg-white/10 text-white text-xs sm:text-sm font-medium transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscardClip}
                      className="min-h-[42px] px-3 py-2 rounded-md border border-white/20 hover:bg-white/10 text-white/80 hover:text-white text-xs sm:text-sm font-medium transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Record New</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Ready to Record State */
                <div className="space-y-3">
                  <div className="p-3 rounded-md bg-white/[0.03] border border-white/10 space-y-1.5 text-xs text-white/75 leading-relaxed">
                    <p>
                      <strong className="text-white font-semibold">What gets recorded:</strong>{' '}
                      Full court gameplay from your chosen camera angle, live scoreboard, and the
                      exact decision buttons you press during each serve or rally shot.
                    </p>
                    <p className="text-white/60">
                      Tap the red timer in the top bar whenever you want to stop and share your clip
                      to Instagram Reels, TikTok, YouTube Shorts, or X.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleStartRecording}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-md bg-[#DCF218] hover:bg-[#cde312] text-[#111715] text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    <span>Start Recording</span>
                  </button>

                  <p className="text-[11px] text-white/45 text-center leading-snug">
                    Recorded 100% locally on your device — nothing is uploaded until you choose to share.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Court Surface & Custom Color Modal (Hard / Clay / Grass + Custom Court & Surround Colors) */}
      {showSurfaceModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="surface-modal-title"
          className="absolute inset-0 z-40 bg-[#0D1311]/72 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowSurfaceModal(false)}
        >
          <div
            className="max-w-md w-full bg-[#131C19] border border-white/15 rounded-xl shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#DCF218]" />
                <div>
                  <h2 id="surface-modal-title" className="text-sm font-semibold text-white">
                    Court Surface &amp; Colors
                  </h2>
                  <p className="text-[11px] text-white/55">
                    Switch between Clay, Grass, Hard, or paint your own custom court.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSurfaceModal(false)}
                aria-label="Close surface selector"
                className="w-8 h-8 rounded-md flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {/* Surface Selector: Hard, Clay, Grass */}
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-white/55 mb-2">
                  Surface
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['hard', 'clay', 'grass'] as CourtSurfaceType[]).map((surf) => {
                    const preset = COURT_SURFACE_PRESETS[surf];
                    const isActive = surfaceSettings.surface === surf;
                    return (
                      <button
                        key={surf}
                        type="button"
                        onClick={() =>
                          updateSurfaceSettings(() => ({
                            surface: surf,
                            customCourtColor: null,
                            customApronColor: null,
                          }))
                        }
                        className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#DCF218]/14 border-[#DCF218] text-white'
                            : 'bg-white/[0.03] border-white/12 text-white/75 hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className="w-4 h-4 rounded-full border border-white/35 shrink-0"
                            style={{ backgroundColor: preset.courtColor }}
                            aria-hidden="true"
                          />
                          {isActive && <Check className="w-3.5 h-3.5 text-[#DCF218]" />}
                        </div>
                        <div className="mt-2 text-xs font-semibold text-white">{preset.label}</div>
                        <div className="text-[10px] text-white/55 truncate">{preset.subtitle}</div>
                        <div className="mt-1 text-[9.5px] leading-snug text-[#DCF218]/85">
                          {preset.playTrait}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Inner Court Color Customization */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-mono uppercase tracking-[0.08em] text-white/55">
                    Court Color
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-white/75 hover:text-white cursor-pointer">
                    <span>Custom</span>
                    <input
                      type="color"
                      value={activeCourtColorHex}
                      onChange={(e) =>
                        updateSurfaceSettings((prev) => ({
                          ...prev,
                          customCourtColor: e.target.value,
                        }))
                      }
                      aria-label="Pick custom inner court color"
                      className="w-6 h-6 rounded border border-white/25 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {COURT_COLOR_SWATCHES.map((sw) => {
                    const selected = activeCourtColorHex.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        aria-label={`Court color: ${sw.label}`}
                        onClick={() =>
                          updateSurfaceSettings((prev) => ({
                            ...prev,
                            customCourtColor: sw.hex,
                          }))
                        }
                        className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                          selected
                            ? 'border-[#DCF218] scale-110'
                            : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Outer Surround Color Customization */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-mono uppercase tracking-[0.08em] text-white/55">
                    Outer Surround Color
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-white/75 hover:text-white cursor-pointer">
                    <span>Custom</span>
                    <input
                      type="color"
                      value={activeApronColorHex}
                      onChange={(e) =>
                        updateSurfaceSettings((prev) => ({
                          ...prev,
                          customApronColor: e.target.value,
                        }))
                      }
                      aria-label="Pick custom outer surround color"
                      className="w-6 h-6 rounded border border-white/25 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  {APRON_COLOR_SWATCHES.map((sw) => {
                    const selected = activeApronColorHex.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        aria-label={`Outer surround color: ${sw.label}`}
                        onClick={() =>
                          updateSurfaceSettings((prev) => ({
                            ...prev,
                            customApronColor: sw.hex,
                          }))
                        }
                        className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                          selected
                            ? 'border-[#DCF218] scale-110'
                            : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="pt-1 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSurfaceSettings((prev) => ({
                      surface: prev.surface,
                      customCourtColor: null,
                      customApronColor: null,
                    }))
                  }
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-white/70 hover:text-white border border-white/15 hover:bg-white/10 rounded-md transition-colors cursor-pointer"
                >
                  Reset Colors
                </button>
                <button
                  type="button"
                  onClick={() => setShowSurfaceModal(false)}
                  className="min-h-[38px] px-5 py-1.5 text-xs sm:text-sm font-semibold bg-[#DCF218] text-[#111715] hover:bg-[#cde312] rounded-md transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
