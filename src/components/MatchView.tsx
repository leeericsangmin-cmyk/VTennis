import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ArrowLeft, Eye, Focus, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type {
  ActiveBallFlight,
  AIOpponentProfile,
  CameraMode,
  CourtSide,
  MatchPhase,
  MatchScore,
  PlayerStanceDecision,
  RandomizedShotOutcome,
  ReturnPosition,
  ServeZone,
  ShotDepth,
  ShotDirection,
  ShotSpeedBucket,
  TacticStyle,
  Vec3,
} from '../types/tennis';
import { prepareHDCanvas, renderCourtFrame } from '../game/courtRenderer';
import { sampleBallFlight } from '../game/projection';
import { soundEngine } from '../game/sound';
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
  generatePlayerDefensiveBlock,
  generatePlayerDictatedShot,
  generatePlayerServe,
  generateVolleyWinnerFlight,
  getCombinedPathLikelihood,
  getCourtSideForScore,
  getServeVisualDirection,
  getShotErrorChance,
  getShotVisualDirection,
  getSpatialServeZones,
  isSameGroundstrokePath,
  isShortServiceBoxApproachBall,
  resolveShotDirectionGeometry,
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

function getServeZoneTargetX(zone: ServeZone, side: CourtSide): number {
  const sign = side === 'deuce' ? 1 : -1;
  if (zone === 'down_the_t') return 0.55 * sign;
  if (zone === 'middle') return 2.15 * sign;
  return 4.05 * sign;
}

interface MatchViewProps {
  opponent: AIOpponentProfile;
  backLabel?: string;
  onBack: () => void;
}

const DICTATE_WINDOW_MS = 500;
const GROUNDSTROKE_REACT_WINDOW_MS = 500;
const DIRECTION_CONFIRM_WINDOW_MS = 30000;
const TOSS_DURATION_MS = 500;
const READY_DURATION_MS = 340;
const READY_COUNTDOWN_MS = 3000;
const SECOND_SERVE_DELAY_MS = 2500;
const THUMB_ALIGN_STORAGE_KEY = 'vtennis_thumb_align';
const CAMERA_MODE_STORAGE_KEY = 'vtennis_camera_mode';
type ThumbAlign = 'left' | 'center' | 'right';
type VolleyWinPattern = 'too_far' | 'drop_volley' | 'lob_smash' | 'counter_pass_far';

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

function readSavedThumbAlign(): ThumbAlign {
  try {
    const raw = window.localStorage.getItem(THUMB_ALIGN_STORAGE_KEY);
    if (raw === 'left' || raw === 'center' || raw === 'right') return raw;
  } catch {
    // Ignore storage access failures
  }
  return 'right';
}

function readSavedCameraMode(): CameraMode {
  try {
    const raw = window.localStorage.getItem(CAMERA_MODE_STORAGE_KEY);
    if (raw === 'follow' || raw === 'first_person' || raw === 'fixed') return raw;
  } catch {
    // Ignore storage access failures
  }
  return 'follow';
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

// Pre-set return depth pool (1st serve never stands inside baseline; 2nd serve may step inside baseline)
function getPresetReturnPosition(cursor: number, serveAttempt: 1 | 2): ReturnPosition {
  const seq =
    serveAttempt === 2
      ? PRESET_SECOND_SERVE_RETURN_DEPTH_SEQUENCE
      : PRESET_RETURN_DEPTH_SEQUENCE;
  return seq[cursor % seq.length];
}

function getReturnZ(pos: ReturnPosition): number {
  if (pos === 'up') return RETURN_Z_UP;
  if (pos === 'deep') return RETURN_Z_DEEP;
  return RETURN_Z_STANDARD;
}

function rollAIReturnZ(serveAttempt: 1 | 2): number {
  if (serveAttempt === 1) {
    // Never inside the far baseline (+11.885m) on a 1st serve
    return Math.random() < 0.55
      ? 11.95 + Math.random() * 0.4
      : 12.85 + Math.random() * 0.9;
  }
  // On 2nd serve, opponent may step inside the baseline
  return Math.random() < 0.58
    ? 10.35 + Math.random() * 0.75
    : 11.95 + Math.random() * 0.45;
}

const ANTICIPATE_DIRECTIONS: ShotDirection[] = ['crosscourt', 'middle', 'down_the_line'];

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

  const desiredSpeed = Math.min(maxSpeedMps, dist * 6.5);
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
  reactionWindowMs: number;
  aiStartX: number;
  receiverStartX: number;
  isServeAndVolley: boolean;
  userHandlesServe: boolean;
}

interface PendingAIAttack {
  direction: ShotDirection;
  flight: ActiveBallFlight;
  outcome: RandomizedShotOutcome;
  reactionWindowMs: number;
  label: string;
}

interface MatchTelemetry {
  serveReturnsTotal: number;
  serveReturnsCorrect: number;
  reactionTimesMs: number[];
  userMomentsPlayed: number;
  rallyShots: number;
}

function createInitialScore(): MatchScore {
  return {
    playerGames: 0,
    aiGames: 0,
    playerPoints: 0,
    aiPoints: 0,
    server: 'ai',
    gamesToWin: 2,
  };
}

export function MatchView({ opponent, backLabel = 'Select Opponents', onBack }: MatchViewProps) {
  const [score, setScore] = useState<MatchScore>(createInitialScore);
  const [phase, setPhase] = useState<MatchPhase>('POINT_CONFIRM');
  const [serveAttempt, setServeAttempt] = useState<1 | 2>(1);
  const [tactic, setTactic] = useState<TacticStyle>('fast');
  const [returnPosition, setReturnPosition] = useState<ReturnPosition>('standard');
  const [dictateShotKind, setDictateShotKind] = useState<'return' | 'groundstroke' | 'volley'>('groundstroke');
  const [muted, setMuted] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>(() => readSavedCameraMode());
  const [thumbAlign, setThumbAlign] = useState<ThumbAlign>(() => readSavedThumbAlign());

  const handleSelectThumbAlign = useCallback((align: ThumbAlign) => {
    setThumbAlign(align);
    try {
      window.localStorage.setItem(THUMB_ALIGN_STORAGE_KEY, align);
    } catch {
      // Ignore storage write failures
    }
  }, []);

  const [countdownMs, setCountdownMs] = useState(0);
  const [countdownTotalMs, setCountdownTotalMs] = useState(700);
  const [incomingSpeedMph, setIncomingSpeedMph] = useState<number | null>(null);
  const [incomingPostBounce, setIncomingPostBounce] = useState<{
    speedMph: number;
    timeMs: number;
  } | null>(null);
  const [directionPrompt, setDirectionPrompt] = useState<{
    kind: 'serve_return' | 'dictate' | 'anticipate';
    title: string;
    question: string;
    ctaLabel: string;
    badgeNote: string;
  } | null>(null);
  const [readyCountdownKind, setReadyCountdownKind] = useState<
    'serve_return' | 'dictate' | 'anticipate' | null
  >(null);
  const [dictationStance, setDictationStance] = useState<PlayerStanceDecision | null>(null);
  const [aiStrikeX, setAiStrikeX] = useState(0);

  const [statusHeadline, setStatusHeadline] = useState('Start match — pre-set rallies play between your tactical moments');
  const [lastShotReadout, setLastShotReadout] = useState<string>(`Game 1 · ${opponent.name} serves first`);
  const [reactionFeedback, setReactionFeedback] = useState<{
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
    serveReturnsTotal: 0,
    serveReturnsCorrect: 0,
    reactionTimesMs: [],
    userMomentsPlayed: 0,
    rallyShots: 0,
  });

  // Mutable animation & state-machine refs for crisp 60fps loop
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<MatchPhase>('POINT_CONFIRM');
  const serveAttemptRef = useRef<1 | 2>(1);
  const scoreRef = useRef<MatchScore>(score);
  const tacticRef = useRef<TacticStyle>(tactic);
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
  const aiTossElapsedRef = useRef(0);
  const readyElapsedRef = useRef(0);

  const flightRef = useRef<ActiveBallFlight | null>(null);
  const ballPosRef = useRef<Vec3 | null>(null);
  const ballTrailRef = useRef<Vec3[]>([]);
  const bounceMarkRef = useRef<{ x: number; z: number; ageMs: number } | null>(null);

  const pendingServeRef = useRef<PendingAIServe | null>(null);
  const pendingAIAttackRef = useRef<PendingAIAttack | null>(null);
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
  const pendingDirectionActionRef = useRef<(() => void) | null>(null);
  const directionPromptKindRef = useRef<'serve_return' | 'dictate' | 'anticipate' | null>(null);
  const readyCountdownActionRef = useRef<(() => void) | null>(null);
  const readyCountdownKindRef = useRef<'serve_return' | 'dictate' | 'anticipate' | null>(null);
  const lastReadySecRef = useRef<number>(3);
  const previewDirectionsRef = useRef<ShotDirection[]>([]);
  const dictationStanceRef = useRef<PlayerStanceDecision | null>(null);
  const aiStrikeXRef = useRef<number>(0);

  const timerDeadlineRef = useRef<number>(0);
  const timerStartRef = useRef<number>(0);
  const timerTotalRef = useRef<number>(700);
  const lastTickRef = useRef<boolean>(false);
  const aggressiveReturnBonusRef = useRef<boolean>(false);

  // Pacing & pre-set playbook refs: zero AI; players execute pre-set moves & sequences between user moments
  const autoShotsSinceChoiceRef = useRef<number>(0);
  const userChoiceThisPointRef = useRef<boolean>(false);
  const pointsWithoutChoiceRef = useRef<number>(0);
  const nextAIServeIsUserChoiceRef = useRef<boolean>(false);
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

  const cycleCameraMode = useCallback(() => {
    setCameraMode((prev) => {
      const next: CameraMode =
        prev === 'follow' ? 'first_person' : prev === 'first_person' ? 'fixed' : 'follow';
      cameraModeRef.current = next;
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
      return next;
    });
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
    tacticRef.current = tactic;
  }, [tactic]);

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

  const openDirectionConfirm = useCallback(
    (
      kind: 'serve_return' | 'dictate' | 'anticipate',
      title: string,
      question: string,
      ctaLabel: string,
      badgeNote: string,
      previewDirs: ShotDirection[],
      onConfirm: () => void
    ) => {
      pendingDirectionActionRef.current = onConfirm;
      directionPromptKindRef.current = kind;
      previewDirectionsRef.current = previewDirs;
      setHoverDirection(null);
      setHoverServeZone(null);

      const now = performance.now();
      timerStartRef.current = now;
      timerTotalRef.current = DIRECTION_CONFIRM_WINDOW_MS;
      timerDeadlineRef.current = now + DIRECTION_CONFIRM_WINDOW_MS;
      lastTickRef.current = false;
      setCountdownTotalMs(DIRECTION_CONFIRM_WINDOW_MS);
      setCountdownMs(DIRECTION_CONFIRM_WINDOW_MS);

      setDirectionPrompt({ kind, title, question, ctaLabel, badgeNote });
      setStatusHeadline(
        kind === 'dictate'
          ? 'Your Tactical Moment — review target lanes & speed'
          : 'Your Tactical Moment — review scouting % & confirm to react'
      );
      setPhaseSafe('DIRECTION_CONFIRM');
    },
    [setPhaseSafe]
  );

  const handleConfirmDirection = useCallback(() => {
    if (phaseRef.current !== 'DIRECTION_CONFIRM') return;
    const action = pendingDirectionActionRef.current;
    const kind = directionPromptKindRef.current;
    pendingDirectionActionRef.current = null;
    directionPromptKindRef.current = null;
    previewDirectionsRef.current = [];
    setHoverDirection(null);
    setHoverServeZone(null);

    if (!action) return;

    readyCountdownActionRef.current = action;
    readyCountdownKindRef.current = kind;
    setReadyCountdownKind(kind);

    const now = performance.now();
    timerStartRef.current = now;
    timerTotalRef.current = READY_COUNTDOWN_MS;
    timerDeadlineRef.current = now + READY_COUNTDOWN_MS;
    lastReadySecRef.current = 3;
    setCountdownTotalMs(READY_COUNTDOWN_MS);
    setCountdownMs(READY_COUNTDOWN_MS);
    soundEngine.playTick(false);
    setStatusHeadline(
      kind === 'dictate'
        ? 'Get ready to dictate — starting in 3s'
        : 'Get ready to react — starting in 3s'
    );
    setPhaseSafe('READY_COUNTDOWN');
  }, [setPhaseSafe]);

  const beginPlayerDictatePhase = useCallback(
    (headline = 'Dictate — choose speed and direction') => {
      const now = performance.now();
      timerStartRef.current = now;
      timerTotalRef.current = DICTATE_WINDOW_MS;
      timerDeadlineRef.current = now + DICTATE_WINDOW_MS;
      setCountdownTotalMs(DICTATE_WINDOW_MS);
      setCountdownMs(DICTATE_WINDOW_MS);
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

      const rawStance =
        shotKind === 'volley'
          ? createPlayerVolleyStance(ballX, ballZ)
          : rollPlayerDictationStance(ballX, ballZ, incomingDepth, incomingSpeed);

      // Anchor stance smoothly to the arrived player & ball contact point so there is no post-popup lag
      const anchoredZ =
        shotKind === 'volley'
          ? Math.max(-5.2, Math.min(-3.2, playerPosRef.current.z))
          : Math.max(-13.4, Math.min(-4.6, playerPosRef.current.z));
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
      ballPosRef.current = {
        x: stance.ballStrikeX,
        y: shotKind === 'volley' ? 1.32 : 1.04,
        z: stance.playerPosZ + 0.35,
      };

      const sortedDirs = sortDirectionsSpatially(
        stance.availableDirections,
        stance.ballStrikeX,
        false,
        'Right-handed'
      );

      openDirectionConfirm(
        'dictate',
        contextTitle,
        shotKind === 'volley'
          ? 'At the net — choose Fast or Slow volley speed, check error %, then confirm for your 0.50s volley.'
          : 'Choose Fast or Slow speed, check each lane’s error %, then confirm for your 0.50s dictation shot.',
        shotKind === 'volley' ? 'Understood — Ready to Volley' : 'Understood — Ready to Dictate',
        `${shotKind === 'return' ? 'Return Dictation' : shotKind === 'volley' ? 'Volley Dictation' : 'Groundstroke Dictation'} · 0.50s`,
        sortedDirs,
        () =>
          beginPlayerDictatePhase(
            `${contextTitle} — choose speed and direction`
          )
      );
    },
    [beginPlayerDictatePhase, markUserChoiceTriggered, openDirectionConfirm]
  );

  const concludePoint = useCallback(
    (winner: 'player' | 'ai', title: string, detail: string) => {
      clearSecondServeTimeout();
      flightRef.current = null;
      pendingPostFlightRef.current = null;
      flightResolveMetaRef.current = null;
      pendingServeRef.current = null;
      pendingAIAttackRef.current = null;
      pendingDirectionActionRef.current = null;
      directionPromptKindRef.current = null;
      readyCountdownActionRef.current = null;
      readyCountdownKindRef.current = null;
      previewDirectionsRef.current = [];
      dictationStanceRef.current = null;
      aggressiveReturnBonusRef.current = false;
      playerAtNetRef.current = false;
      aiAtNetRef.current = false;
      playerApproachingNetRef.current = false;
      aiApproachingNetRef.current = false;
      netExchangeCountRef.current = 0;
      lastShotWasPassingAttemptRef.current = false;
      setReadyCountdownKind(null);
      setDictationStance(null);
      setDirectionPrompt(null);
      setIncomingSpeedMph(null);

      if (!userChoiceThisPointRef.current) {
        pointsWithoutChoiceRef.current += 1;
      }

      soundEngine.playPointResult(winner === 'player');

      const result = applyPointWon(scoreRef.current, winner);
      scoreRef.current = result.nextScore;
      setScore(result.nextScore);

      const suffix = result.gameEnded
        ? winner === 'player'
          ? ' · Game to You'
          : ` · Game to ${opponent.name}`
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
            ? 'Match Complete — You Win'
            : `Match Complete — ${opponent.name} Wins`
        );
        setPhaseSafe('MATCH_OVER');
      } else {
        setStatusHeadline(winner === 'player' ? 'Point won' : `Point to ${opponent.name}`);
        setPhaseSafe('POINT_OVER');
      }
    },
    [opponent.name, setPhaseSafe]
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
      const isPlayerPass = actor === 'player';
      const netDefenderX = isPlayerPass ? aiPosRef.current.x : playerPosRef.current.x;
      const pass = generatePassingShotWinnerFlight(actor, fromPos, netDefenderX, preferredSideSign);
      const passDesc = `${detailPrefix ? `${detailPrefix} · ` : ''}Passing Shot ${pass.openSideLabel} · ${pass.flight.speedMph} mph`;

      setIncomingSpeedMph(null);
      if (isPlayerPass) {
        playerSwingRef.current = 1;
        playerTargetPosRef.current = { x: (Math.random() - 0.5) * 1.8, z: -11.4 };
        // Freeze opponent at the net — passing shot went clean past them with no reach animation
        aiTargetPosRef.current = { x: aiPosRef.current.x, z: aiPosRef.current.z };
        aiVelRef.current = { vx: 0, vz: 0 };
        setLastShotReadout(`You · Passing Shot Winner (${pass.flight.speedMph} mph)`);
        setStatusHeadline(`Clean passing shot past ${opponent.name} at the net!`);
      } else {
        aiSwingRef.current = 1;
        aiTargetPosRef.current = { x: (Math.random() - 0.5) * 1.8, z: 11.4 };
        // Freeze player at the net — passing shot went clean past them with no reach animation
        playerTargetPosRef.current = { x: playerPosRef.current.x, z: playerPosRef.current.z };
        playerVelRef.current = { vx: 0, vz: 0 };
        setLastShotReadout(`${opponent.name} · Passing Shot Winner (${pass.flight.speedMph} mph)`);
        setStatusHeadline(`${opponent.name} rips a passing shot past the net!`);
      }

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
    [concludePoint, opponent.name, setPhaseSafe]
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

      setIncomingSpeedMph(null);
      if (isPlayerLob) {
        playerSwingRef.current = 1;
        playerTargetPosRef.current = { x: (Math.random() - 0.5) * 2.0, z: -11.4 };
      } else {
        aiSwingRef.current = 1;
        aiTargetPosRef.current = { x: (Math.random() - 0.5) * 2.0, z: 11.4 };
      }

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
    [concludePoint, opponent.name, setPhaseSafe]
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

      const auto = generateAutoPlayerShot(
        fromPos,
        aiPosRef.current.x,
        shotKind,
        activeReturnPos,
        preferredMoveId,
        opponentAtNet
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

      setIncomingSpeedMph(null);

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
        const recoveryZ = -11.4 - Math.random() * 0.6;
        playerTargetPosRef.current = { x: recoveryX, z: recoveryZ };
      }

      playerSwingRef.current = 1;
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

      // Check if this groundstroke lands inside opponent's service box / near service line -> opponent comes up for volley
      const triggersOpponentApproach =
        !opponentAtNet &&
        !isVolley &&
        shotKind === 'groundstroke' &&
        !auto.outcome.isError &&
        !resolvedAsWinner &&
        isShortServiceBoxApproachBall(activeFlight.bounce.z, false);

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
              : Math.min(12.85, Math.max(6.1, activeFlight.end.z));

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
    [concludePoint, consumePresetMoveId, launchAutomaticLob, launchPassingShotWinner, opponent.name, setPhaseSafe]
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

      const generated = generateAIShot(
        opponent,
        aiFromPos,
        aiHasDictation,
        favorShortBall,
        fromNetVolley,
        preferredMoveId,
        playerWaitingAtNet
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

      // Decide if this incoming AI groundstroke/volley should trigger an occasional User Reaction
      // Note: launchAIShot is only called AFTER the opponent animation has reached ball contact.
      const canPromptReact =
        !forceUserDictationOnReply &&
        !playerWaitingAtNet &&
        !bothAtNet &&
        !generated.outcome.isError &&
        autoShotsSinceChoiceRef.current >= 2;
      const shouldPromptReact =
        canPromptReact &&
        (pointsWithoutChoiceRef.current >= 1 || Math.random() < 0.28);

      if (shouldPromptReact) {
        markUserChoiceTriggered();
        dictationStanceRef.current = null;
        setDictationStance(null);
        aiStrikeXRef.current = aiPosRef.current.x;
        setAiStrikeX(aiPosRef.current.x);

        // Hold opponent cleanly at ball contact while user reviews clues & prepares to react
        aiTargetPosRef.current = { x: aiPosRef.current.x, z: aiPosRef.current.z };
        aiVelRef.current = { vx: 0, vz: 0 };
        ballPosRef.current = {
          x: aiPosRef.current.x,
          y: fromNetVolley ? 1.32 : 1.04,
          z: aiPosRef.current.z - 0.3,
        };

        const previewAttackDirs = sortDirectionsSpatially(
          ANTICIPATE_DIRECTIONS,
          aiPosRef.current.x,
          true,
          opponent.handedness
        );

        const reactWindowMs = fromNetVolley
          ? Math.min(generated.reactionWindowMs, GROUNDSTROKE_REACT_WINDOW_MS)
          : GROUNDSTROKE_REACT_WINDOW_MS;

        openDirectionConfirm(
          'anticipate',
          fromNetVolley
            ? `Net Volley Read — Guess ${opponent.name}'s Volley`
            : `Key Defensive Read — Guess ${opponent.name}'s Direction`,
          `Use ${opponent.name}’s directional % clues to guess Left, Middle, or Right within 0.50s. Ready to react?`,
          'Understood — Ready to React',
          fromNetVolley ? 'Volley Reaction · ≤0.50s' : 'Groundstroke Reaction · 0.50s',
          previewAttackDirs,
          () => {
            pendingAIAttackRef.current = {
              direction: generated.direction,
              flight: generated.flight,
              outcome: generated.outcome,
              reactionWindowMs: reactWindowMs,
              label: generated.flight.label,
            };

            if (fromNetVolley || aiAtNetRef.current) {
              aiTargetPosRef.current = {
                x: Math.max(-2.1, Math.min(2.1, generated.flight.bounce.x * 0.35)),
                z: NET_Z_AI,
              };
            }
            aiSwingRef.current = 1;
            soundEngine.playHit('aggressive');
            ballTrailRef.current = [];
            bounceMarkRef.current = null;

            flightRef.current = generated.flight;
            setIncomingSpeedMph(generated.outcome.speedMph);
            setIncomingPostBounce(
              generated.outcome.postBounceSpeedMph && generated.outcome.postBounceTimeMs
                ? {
                    speedMph: generated.outcome.postBounceSpeedMph,
                    timeMs: generated.outcome.postBounceTimeMs,
                  }
                : null
            );
            setLastShotReadout(
              `${opponent.name} ${fromNetVolley ? 'Volley' : 'Attacking'} · ${generated.presetName} · ${baseOutcomeDesc}`
            );
            setStatusHeadline(`REACT NOW — guess ${opponent.name}’s direction using stats`);

            const now = performance.now();
            timerStartRef.current = now;
            timerTotalRef.current = reactWindowMs;
            timerDeadlineRef.current = now + reactWindowMs;
            lastTickRef.current = false;
            setCountdownTotalMs(reactWindowMs);
            setCountdownMs(reactWindowMs);
            setPhaseSafe('PLAYER_ANTICIPATE');
          }
        );
        return;
      }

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
        rallyCountRef.current >= 5 &&
        aiHasDictation &&
        generated.outcome.speedBucket === 'fast' &&
        Math.random() < 0.24;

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

      // Position AI post-contact smoothly (no teleport jump)
      if (fromNetVolley || aiAtNetRef.current) {
        aiTargetPosRef.current = {
          x: Math.max(-2.1, Math.min(2.1, activeFlight.bounce.x * 0.35)),
          z: NET_Z_AI,
        };
      } else {
        aiTargetPosRef.current = {
          x: Math.max(-2.2, Math.min(2.2, activeFlight.start.x * 0.45)),
          z: Math.min(12.2, Math.max(10.8, aiPosRef.current.z)),
        };
      }

      // Execute opponent's pre-set groundstroke/volley live cleanly from arrived contact position
      aiSwingRef.current = 1;
      soundEngine.playHit(
        isDropVolleyWinner
          ? 'defensive'
          : aiHasDictation || fromNetVolley
            ? 'aggressive'
            : 'normal'
      );
      ballTrailRef.current = [];
      bounceMarkRef.current = null;

      // Check if opponent's groundstroke lands inside user's service box / near service line -> user approaches net!
      const triggersPlayerApproach =
        !playerWaitingAtNet &&
        !fromNetVolley &&
        !generated.outcome.isError &&
        !isDecisiveAIWinner &&
        isShortServiceBoxApproachBall(activeFlight.bounce.z, false);

      if (triggersPlayerApproach) {
        playerApproachingNetRef.current = true;
      }

      setIncomingSpeedMph(activeFlight.speedMph);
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
              : Math.max(-12.85, Math.min(-6.1, activeFlight.end.z - 0.25));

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
        setIncomingSpeedMph(null);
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

        // Check if this ball gives the user an occasional Groundstroke Dictation moment
        const shouldPromptDictate =
          forceUserDictationOnReply ||
          (autoShotsSinceChoiceRef.current >= 2 &&
            (pointsWithoutChoiceRef.current >= 1 || Math.random() < 0.3));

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
      openDirectionConfirm,
      opponent,
      setPhaseSafe,
    ]
  );

  useEffect(() => {
    launchAIShotRef.current = launchAIShot;
  }, [launchAIShot]);

  const executeDefensiveBlock = useCallback(
    (fromPos: Vec3, preservePlayerTarget = false, isServeReturn = false) => {
      const activeTactic = tacticRef.current;
      const activeReturnPos = isServeReturn ? returnPositionRef.current : undefined;
      const opponentAtNet = aiAtNetRef.current;
      if (opponentAtNet || playerAtNetRef.current) {
        netExchangeCountRef.current += 1;
      }
      lastShotWasPassingAttemptRef.current = opponentAtNet;
      const block = generatePlayerDefensiveBlock(fromPos, activeTactic, activeReturnPos, opponentAtNet);
      const speedTag = activeTactic === 'fast' ? 'Fast' : 'Slow';
      const desc = `${speedTag} · ${depthLabel(block.outcome.depth)} · ${block.outcome.speedMph} mph · ${block.outcome.playType}`;
      setIncomingSpeedMph(null);
      if (!preservePlayerTarget) {
        playerTargetPosRef.current = {
          x: Math.max(-6.3, Math.min(6.3, fromPos.x)),
          z: Math.max(-12.85, Math.min(-6.1, fromPos.z - 0.25)),
        };
      }
      playerSwingRef.current = 1;
      soundEngine.playHit(activeTactic === 'fast' ? 'normal' : 'defensive');
      ballTrailRef.current = [];
      bounceMarkRef.current = null;
      flightRef.current = block.flight;

      aiTargetPosRef.current = {
        x: Math.max(-6.3, Math.min(6.3, block.flight.end.x)),
        z: block.flight.noBounce ? NET_Z_AI : Math.min(12.85, Math.max(6.1, block.flight.end.z)),
      };
      setLastShotReadout(
        `You · ${activeTactic === 'fast' ? 'Fast Counter' : 'Slow Defensive Block'} · ${desc}`
      );
      setStatusHeadline('Defensive return in flight — resuming rally');

      flightResolveMetaRef.current = {
        waitForAI: !block.outcome.isError,
        isWinner: false,
        canBeOutOfReachWinner: false,
        outOfReachDetail: desc,
        chaseElapsedMs: 0,
      };
      pendingPostFlightRef.current = () => {
        if (block.outcome.isError) {
          concludePoint(
            'ai',
            isServeReturn ? 'Return Error' : 'Defensive Error',
            `Missed long (${block.outcome.errorChancePct ?? 12}% risk) · ${desc}`
          );
          return;
        }
        autoShotsSinceChoiceRef.current += 1;
        const aiFromVolley = Boolean(block.flight.noBounce && aiAtNetRef.current);
        launchAIShot(
          {
            x: aiPosRef.current.x,
            y: aiFromVolley ? 1.32 : 1.05,
            z: aiFromVolley ? NET_Z_AI : aiPosRef.current.z,
          },
          true,
          false,
          false,
          aiFromVolley
        );
      };
      setPhaseSafe('BALL_IN_FLIGHT');
    },
    [concludePoint, launchAIShot, setPhaseSafe]
  );

  // Executes a serve for the player's side (either user-chosen or automated by computer)
  const firePlayerServe = useCallback(
    (zone: ServeZone, chosenTactic: TacticStyle, isAutoServe: boolean) => {
      const side = getCourtSideForScore(scoreRef.current);
      const aiReturnZ = aiPosRef.current.z;
      const { flight, outcome, playerStartX, aiGuessedZone } = generatePlayerServe(
        zone,
        chosenTactic,
        side,
        aiReturnZ
      );
      const serveVisual = getServeVisualDirection(zone, side, true);
      const isMiddle = zone === 'middle';
      const isMiddleWrongFootedAce =
        !outcome.isError && isMiddle && outcome.isWinner && aiGuessedZone !== 'middle';
      const aiGuessedVisual = getServeVisualDirection(aiGuessedZone, side, true);
      const serveDesc = `${chosenTactic === 'fast' ? 'Fast' : 'Slow'} ${serveVisual.arrow} ${serveVisual.label} · ${outcome.speedMph} mph`;

      // Occasional Serve & Volley rush after a valid serve
      const doServeAndVolley =
        !outcome.isError && !outcome.isWinner && Math.random() < PLAYER_SERVE_VOLLEY_CHANCE;
      if (doServeAndVolley) {
        playerAtNetRef.current = true;
        playerTargetPosRef.current = { x: playerStartX * 0.4, z: NET_Z_PLAYER };
        setReactionFeedback({ text: 'Serve & Volley — rushing the net!', tone: 'positive' });
      } else if (isMiddleWrongFootedAce) {
        setReactionFeedback({
          text: `${opponent.name} guessed ${aiGuessedVisual.label} — wrong-footed by Middle serve`,
          tone: 'positive',
        });
      }

      setHoverServeZone(null);
      playerSwingRef.current = 1;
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
            const nextAiZ = rollAIReturnZ(2);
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
                setStatusHeadline(
                  `Your 2nd Serve · ${side === 'deuce' ? 'Deuce Court' : 'Ad Court'} — choose speed & direction`
                );
                setPhaseSafe('PLAYER_SERVE_CHOOSE');
              } else {
                // Pre-set auto 2nd serve from the move library
                const presetSecond = selectPresetPlayerAutoServe(2);
                firePlayerServe(presetSecond.zone, presetSecond.tactic, true);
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
    [clearSecondServeTimeout, concludePoint, launchAIShot, opponent.name, setPhaseSafe]
  );

  // Launches the active point cleanly (mostly pre-set auto-play; occasionally pauses for User Serve or User Serve-Return)
  const beginActivePoint = useCallback(
    (isSecondServe = false) => {
      clearSecondServeTimeout();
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
      pendingAIAttackRef.current = null;
      pendingPostFlightRef.current = null;
      flightResolveMetaRef.current = null;
      pendingDirectionActionRef.current = null;
      directionPromptKindRef.current = null;
      readyCountdownActionRef.current = null;
      readyCountdownKindRef.current = null;
      previewDirectionsRef.current = [];
      dictationStanceRef.current = null;
      aggressiveReturnBonusRef.current = false;
      playerAtNetRef.current = false;
      aiAtNetRef.current = false;
      playerApproachingNetRef.current = false;
      aiApproachingNetRef.current = false;
      netExchangeCountRef.current = 0;
      lastShotWasPassingAttemptRef.current = false;

      setReadyCountdownKind(null);
      setDictationStance(null);
      setDirectionPrompt(null);
      setIncomingSpeedMph(null);
      setPointBanner(null);
      if (!isSecondServe) setReactionFeedback(null);
      setHoverDirection(null);
      setHoverServeZone(null);
      setCountdownMs(0);

      if (currentScore.server === 'ai') {
        if (!isSecondServe) {
          const presetDepth = getPresetReturnPosition(returnDepthCursorRef.current, 1);
          returnDepthCursorRef.current += 1;
          returnPositionRef.current = presetDepth;
          setReturnPosition(presetDepth);
        }
        const aiX = side === 'deuce' ? -1.05 : 1.05;
        const plX = side === 'deuce' ? RETURN_START_X_ABS : -RETURN_START_X_ABS;
        const plZ = getReturnZ(returnPositionRef.current);
        aiPosRef.current = { x: aiX, z: 11.75 };
        aiTargetPosRef.current = { x: aiX, z: 11.75 };
        aiVelRef.current = { vx: 0, vz: 0 };
        playerPosRef.current = { x: plX, z: plZ };
        playerTargetPosRef.current = { x: plX, z: plZ };
        playerVelRef.current = { vx: 0, vz: 0 };

        // Occasionally hand this opponent serve return to the user (or guarantee if previous point was fully auto-played)
        const triggerUserReturn = isSecondServe
          ? nextAIServeIsUserChoiceRef.current
          : pointsWithoutChoiceRef.current >= 1 || Math.random() < 0.38;
        nextAIServeIsUserChoiceRef.current = triggerUserReturn;

        const attemptLabel = serveAttemptRef.current === 1 ? '1st Serve' : '2nd Serve';

        if (triggerUserReturn) {
          markUserChoiceTriggered();
          openDirectionConfirm(
            'serve_return',
            `Key Return Moment · ${opponent.name} ${attemptLabel}`,
            'Study the serve % and highlighted lanes. Ready to react?',
            'Understood — Ready to React',
            `Serve Return · ${attemptLabel} · ${side === 'deuce' ? 'Deuce Court' : 'Ad Court'}`,
            [],
            () => {
              readyElapsedRef.current = 0;
              setStatusHeadline(
                `${opponent.name} ${attemptLabel} · ${side === 'deuce' ? 'Deuce Court' : 'Ad Court'} — watch the toss`
              );
              setLastShotReadout(`${opponent.name} stepping to the line (${attemptLabel})`);
              setPhaseSafe('POINT_READY');
            }
          );
        } else {
          readyElapsedRef.current = 0;
          setStatusHeadline(`Pre-set rally · ${opponent.name} serving (${attemptLabel})`);
          setLastShotReadout(`Pre-set auto-play · ${side === 'deuce' ? 'Deuce Court' : 'Ad Court'}`);
          setPhaseSafe('POINT_READY');
        }
      } else {
        const plX = side === 'deuce' ? 1.05 : -1.05;
        const aiX = side === 'deuce' ? -RETURN_START_X_ABS : RETURN_START_X_ABS;
        const aiZ = rollAIReturnZ(1);
        playerPosRef.current = { x: plX, z: -11.75 };
        playerTargetPosRef.current = { x: plX, z: -11.75 };
        playerVelRef.current = { vx: 0, vz: 0 };
        aiPosRef.current = { x: aiX, z: aiZ };
        aiTargetPosRef.current = { x: aiX, z: aiZ };
        aiVelRef.current = { vx: 0, vz: 0 };

        const triggerUserServe =
          pointsWithoutChoiceRef.current >= 1 || Math.random() < 0.42;

        if (triggerUserServe) {
          markUserChoiceTriggered();
          setStatusHeadline(
            `Your Serve Moment · ${side === 'deuce' ? 'Deuce Court' : 'Ad Court'} — choose speed & direction`
          );
          setLastShotReadout('Dictate your serve — check error % for speed & direction');
          setPhaseSafe('PLAYER_SERVE_CHOOSE');
        } else {
          // Execute a pre-set auto-serve for the user's character
          const presetAutoServe = selectPresetPlayerAutoServe(1);
          firePlayerServe(presetAutoServe.zone, presetAutoServe.tactic, true);
        }
      }
    },
    [firePlayerServe, markUserChoiceTriggered, openDirectionConfirm, opponent, setPhaseSafe]
  );

  // Prepares the initial match start screen (only shown at 0-0 start of match)
  const prepareMatchStartScreen = useCallback(() => {
    clearSecondServeTimeout();
    const currentScore = scoreRef.current;
    const side: CourtSide = getCourtSideForScore(currentScore);
    const aiX = side === 'deuce' ? -1.05 : 1.05;
    const plX = side === 'deuce' ? RETURN_START_X_ABS : -RETURN_START_X_ABS;
    const plZ = getReturnZ(returnPositionRef.current);

    flightRef.current = null;
    ballPosRef.current = null;
    ballTrailRef.current = [];
    bounceMarkRef.current = null;
    pendingServeRef.current = null;
    pendingAIAttackRef.current = null;
    pendingPostFlightRef.current = null;
    flightResolveMetaRef.current = null;
    pendingDirectionActionRef.current = null;
    directionPromptKindRef.current = null;
    readyCountdownActionRef.current = null;
    readyCountdownKindRef.current = null;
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
    setReadyCountdownKind(null);
    setDictationStance(null);
    setDirectionPrompt(null);
    setIncomingSpeedMph(null);
    setPointBanner(null);
    setReactionFeedback(null);
    setHoverDirection(null);
    setHoverServeZone(null);
    setCountdownMs(0);

    setStatusHeadline('Ready to begin match — pre-set rallies play, you take key moments');
    setLastShotReadout(`vs ${opponent.name} · First to ${currentScore.gamesToWin} Games`);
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

      const side = getCourtSideForScore(scoreRef.current);
      const aiX = side === 'deuce' ? -1.05 : 1.05;
      const plX = side === 'deuce' ? RETURN_START_X_ABS : -RETURN_START_X_ABS;
      const secondServeDepth = getPresetReturnPosition(returnDepthCursorRef.current, 2);
      returnDepthCursorRef.current += 1;
      returnPositionRef.current = secondServeDepth;
      setReturnPosition(secondServeDepth);
      const plZ = getReturnZ(secondServeDepth);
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
      serveReturnsTotal: 0,
      serveReturnsCorrect: 0,
      reactionTimesMs: [],
      userMomentsPlayed: 0,
      rallyShots: 0,
    });
    prepareMatchStartScreen();
  }, [opponent, prepareMatchStartScreen]);

  const handleRestartMatch = useCallback(() => {
    const fresh = createInitialScore();
    scoreRef.current = fresh;
    setScore(fresh);
    returnPositionRef.current = 'standard';
    setReturnPosition('standard');
    setMatchWinner(null);
    setTelemetry({
      serveReturnsTotal: 0,
      serveReturnsCorrect: 0,
      reactionTimesMs: [],
      userMomentsPlayed: 0,
      rallyShots: 0,
    });
    prepareMatchStartScreen();
  }, [prepareMatchStartScreen]);

  // 1. User reacts to AI Serve (Left / Middle / Right) — keeps exact reaction mechanics
  const handleServeReaction = useCallback(
    (chosenZoneInput: ServeZone | null, autoChosen = false) => {
      if (phaseRef.current !== 'AI_SERVE_REACT' || !pendingServeRef.current) return;

      const serve = pendingServeRef.current;
      const allZones: readonly ServeZone[] = ['down_the_t', 'middle', 'out_wide'];
      const chosenZone: ServeZone =
        chosenZoneInput ?? allZones[Math.floor(Math.random() * allZones.length)];
      const isAuto = autoChosen || chosenZoneInput === null;

      const reactionMs = Math.max(
        60,
        Math.min(serve.reactionWindowMs, Math.round(performance.now() - timerStartRef.current))
      );
      const isCorrect = chosenZone === serve.zone;

      setTelemetry((prev) => ({
        ...prev,
        serveReturnsTotal: prev.serveReturnsTotal + 1,
        serveReturnsCorrect: prev.serveReturnsCorrect + (isCorrect ? 1 : 0),
        reactionTimesMs: isCorrect ? [...prev.reactionTimesMs, reactionMs] : prev.reactionTimesMs,
      }));

      const side = getCourtSideForScore(scoreRef.current);
      const serveVisual = getServeVisualDirection(serve.zone, side, false);
      const chosenVisual = getServeVisualDirection(chosenZone, side, false);
      const serveDesc = `${serveVisual.arrow} ${serveVisual.label} · ${depthLabel(serve.outcome.depth)} · ${speedLabel(serve.outcome.speedBucket)} · ${serve.outcome.speedMph} mph`;
      const autoTag = `Auto-Picked ${chosenVisual.arrow} ${chosenVisual.label}`;

      const activeReturnPos = returnPositionRef.current;

      if (isCorrect) {
        const steppedInPressure = activeReturnPos === 'up';
        aggressiveReturnBonusRef.current = steppedInPressure;

        setReactionFeedback({
          text: isAuto
            ? `${autoTag} · Matched Serve · Dictate Return`
            : `Clean Read (${reactionMs}ms) · Dictate Return`,
          tone: 'positive',
        });
        const targetX = Math.max(-6.3, Math.min(6.3, serve.flight.end.x));
        const targetZ = Math.max(-14.2, Math.min(-9.2, serve.flight.end.z - 0.25));
        playerTargetPosRef.current = { x: targetX, z: targetZ };
        setLastShotReadout(`${opponent.name} Serve · ${serveDesc}`);
        setStatusHeadline('Clean read — stepping into dictated return');

        flightResolveMetaRef.current = {
          waitForPlayer: true,
          isWinner: false,
          outOfReachDetail: serveDesc,
          chaseElapsedMs: 0,
        };
        pendingPostFlightRef.current = () => {
          setIncomingSpeedMph(null);
          openDictationChoice(
            serve.flight.end.x,
            serve.flight.end.z,
            'return',
            'Dictate Return',
            'long',
            serve.outcome.speedBucket
          );
        };
        setPhaseSafe('BALL_IN_FLIGHT');
      } else {
        aggressiveReturnBonusRef.current = false;
        const chosenSide = chosenVisual.targetSide;
        const actualSide = serveVisual.targetSide;
        const isMiddleChoice = chosenSide === 'center';
        const isOpposite =
          (chosenSide === 'left' && actualSide === 'right') ||
          (chosenSide === 'right' && actualSide === 'left');

        const targetZ = Math.max(-14.2, Math.min(-9.2, serve.flight.end.z - 0.25));
        let isAce: boolean;
        let preserveTargetOnBlock = false;

        if (isMiddleChoice) {
          // Return depth impacts chance to reach from Middle: Behind Baseline boosts reach & lowers ace risk
          const middleReturnChance =
            activeReturnPos === 'deep' ? 0.68 : activeReturnPos === 'up' ? 0.4 : 0.54;
          const getsBall = Math.random() < middleReturnChance;
          isAce = !getsBall;
          if (getsBall) {
            playerTargetPosRef.current = {
              x: Math.max(-6.3, Math.min(6.3, serve.flight.end.x)),
              z: targetZ,
            };
            setReactionFeedback({
              text: isAuto
                ? `${autoTag} · Reached ${serveVisual.arrow} ${serveVisual.label}`
                : `Held Middle · Reached ${serveVisual.arrow} ${serveVisual.label} (${serve.outcome.speedMph} mph)`,
              tone: 'neutral',
            });
            setStatusHeadline('Held middle — chasing serve down');
          } else {
            const middleX = Math.max(-5.8, Math.min(5.8, getServeZoneTargetX('middle', side)));
            playerTargetPosRef.current = { x: middleX, z: targetZ };
            setReactionFeedback({
              text: isAuto
                ? `${autoTag} · Couldn't reach ${serveVisual.arrow} ${serveVisual.label}`
                : `Held Middle · Couldn't reach ${serveVisual.arrow} ${serveVisual.label}`,
              tone: 'negative',
            });
            setStatusHeadline('Held middle — serve out of reach');
          }
        } else {
          const rawChosenX = Math.max(-5.8, Math.min(5.8, getServeZoneTargetX(chosenZone, side)));
          const committedX =
            chosenSide === 'left'
              ? Math.min(playerPosRef.current.x, rawChosenX)
              : Math.max(playerPosRef.current.x, rawChosenX);
          playerTargetPosRef.current = { x: committedX, z: targetZ };
          preserveTargetOnBlock = true;

          if (isOpposite) {
            isAce = true;
            setReactionFeedback({
              text: isAuto
                ? `${autoTag} · Wrong-Footed (Serve went ${serveVisual.arrow} ${serveVisual.label})`
                : `Wrong-Footed · Serve went ${serveVisual.arrow} ${serveVisual.label}`,
              tone: 'negative',
            });
            setStatusHeadline('Committed opposite way — unreturned serve');
          } else {
            // Committed Left or Right while the serve went to the Middle — always a missed ball
            isAce = true;
            setReactionFeedback({
              text: isAuto
                ? `${autoTag} · Missed (Serve went ${serveVisual.arrow} ${serveVisual.label})`
                : `Wrong-Footed · Serve went ${serveVisual.arrow} ${serveVisual.label}`,
              tone: 'negative',
            });
            setStatusHeadline('Committed to the side — missed ball down the middle');
          }
        }

        setLastShotReadout(`${opponent.name} Serve · ${serveDesc}`);

        flightResolveMetaRef.current = {
          waitForPlayer: !isAce,
          isWinner: isAce,
          outOfReachDetail: serveDesc,
          chaseElapsedMs: 0,
        };
        pendingPostFlightRef.current = () => {
          setIncomingSpeedMph(null);
          if (isAce) {
            const guessedSideOnMiddle = !isMiddleChoice && actualSide === 'center';
            concludePoint(
              'ai',
              isOpposite || guessedSideOnMiddle ? 'Wrong-Footed Ace' : 'Unreturned Serve',
              guessedSideOnMiddle
                ? `Guessed ${chosenVisual.label} · ${opponent.name} served ${serveDesc}`
                : `${opponent.name} served ${serveDesc}`
            );
          } else {
            executeDefensiveBlock(
              {
                x: playerPosRef.current.x,
                y: 0.95,
                z: serve.flight.end.z,
              },
              preserveTargetOnBlock,
              true
            );
          }
        };
        setPhaseSafe('BALL_IN_FLIGHT');
      }
    },
    [
      concludePoint,
      executeDefensiveBlock,
      openDictationChoice,
      opponent.name,
      setPhaseSafe,
    ]
  );

  // 2. User dictates play (Return, Groundstroke, or Volley — chooses Speed + Direction)
  const handleDictateShot = useCallback(
    (directionInput: ShotDirection | null, autoChosen = false) => {
      if (phaseRef.current !== 'PLAYER_DICTATE') return;

      const currentStance = dictationStanceRef.current;
      const currentShotKind = dictateShotKindRef.current;
      const isVolley = currentShotKind === 'volley';
      setHoverDirection(null);

      const availableDirs: readonly ShotDirection[] = currentStance?.availableDirections ?? [
        'crosscourt',
        'middle',
        'down_the_line',
      ];
      const isAuto = autoChosen || !directionInput;
      const direction: ShotDirection =
        directionInput ?? availableDirs[Math.floor(Math.random() * availableDirs.length)];

      const activeTactic: TacticStyle = isAuto
        ? Math.random() < 0.5
          ? 'fast'
          : 'slow'
        : tacticRef.current;
      if (isAuto) {
        tacticRef.current = activeTactic;
        setTactic(activeTactic);
      }

      const strikeX = currentStance?.ballStrikeX ?? playerPosRef.current.x;
      const strikeZ = currentStance?.playerPosZ ?? (isVolley ? NET_Z_PLAYER : -11.4);
      const steppedInReturnBonus = aggressiveReturnBonusRef.current;
      const isShortPutaway = strikeZ > -9.2;
      const activeReturnPos = currentShotKind === 'return' ? returnPositionRef.current : undefined;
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
        opponentAtNet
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
        const recoveryZ = -11.35 - Math.random() * 0.6;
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
      soundEngine.playHit(
        isDropVolleyWinner ? 'defensive' : activeTactic === 'fast' || isDirectVolleyWinner ? 'aggressive' : 'normal'
      );
      ballTrailRef.current = [];
      bounceMarkRef.current = null;
      flightRef.current = activeFlight;

      // If player's groundstroke lands inside opponent's service box / near service line -> opponent comes up to net
      const triggersOpponentApproach =
        !opponentAtNet &&
        !isVolley &&
        currentShotKind === 'groundstroke' &&
        !outcome.isError &&
        !resolvedAsWinner &&
        isShortServiceBoxApproachBall(activeFlight.bounce.z, false);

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
              : Math.min(12.85, Math.max(6.1, activeFlight.end.z));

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
    [concludePoint, launchAIShot, launchAutomaticLob, launchPassingShotWinner, opponent.name, setPhaseSafe]
  );

  // 3. User anticipates / guesses AI's groundstroke direction from statistics
  const handleAnticipateGuess = useCallback(
    (guessInput: ShotDirection | null, autoChosen = false) => {
      if (phaseRef.current !== 'PLAYER_ANTICIPATE' || !pendingAIAttackRef.current) return;

      const attack = pendingAIAttackRef.current;
      const guess: ShotDirection =
        guessInput ??
        ANTICIPATE_DIRECTIONS[Math.floor(Math.random() * ANTICIPATE_DIRECTIONS.length)];
      const isAuto = autoChosen || guessInput === null;

      const reactionMs = Math.max(
        80,
        Math.min(attack.reactionWindowMs, Math.round(performance.now() - timerStartRef.current))
      );
      const isCorrect = isSameGroundstrokePath(guess, attack.direction);
      setHoverDirection(null);

      const attackVisual = getShotVisualDirection(
        attack.direction,
        attack.flight.start.x,
        true,
        opponent.handedness
      );
      const guessVisual = getShotVisualDirection(
        guess,
        attack.flight.start.x,
        true,
        opponent.handedness
      );
      const shotDesc = `${attackVisual.arrow} ${attackVisual.label} · ${depthLabel(attack.outcome.depth)} · ${speedLabel(attack.outcome.speedBucket)} · ${attack.outcome.speedMph} mph`;
      const autoTag = `Auto-Picked ${guessVisual.arrow} ${guessVisual.label}`;

      if (isCorrect) {
        const targetX = Math.max(-6.3, Math.min(6.3, attack.flight.end.x));
        const targetZ = Math.max(-12.85, Math.min(-6.1, attack.flight.end.z - 0.25));
        playerTargetPosRef.current = { x: targetX, z: targetZ };

        setReactionFeedback({
          text: isAuto
            ? `${autoTag} · Matched Shot · Dictate Reply`
            : `Anticipated (${reactionMs}ms) · Dictate Reply`,
          tone: 'positive',
        });
        setStatusHeadline('Read the pattern — stepping in to dictate');

        flightResolveMetaRef.current = {
          waitForPlayer: !attack.outcome.isError,
          isWinner: false,
          outOfReachDetail: shotDesc,
          chaseElapsedMs: 0,
        };
        pendingPostFlightRef.current = () => {
          setIncomingSpeedMph(null);
          if (attack.outcome.isError) {
            concludePoint('player', `${opponent.name} Unforced Error`, `${opponent.name} missed · ${shotDesc}`);
            return;
          }
          openDictationChoice(
            attack.flight.end.x,
            attack.flight.end.z,
            'groundstroke',
            'Dictate Groundstroke',
            attack.outcome.depth,
            attack.outcome.speedBucket
          );
        };
        setPhaseSafe('BALL_IN_FLIGHT');
      } else {
        const chosenSide = guessVisual.targetSide;
        const actualSide = attackVisual.targetSide;
        const isMiddleChoice = chosenSide === 'center';
        const isOpposite =
          (chosenSide === 'left' && actualSide === 'right') ||
          (chosenSide === 'right' && actualSide === 'left');

        const targetZ = Math.max(-12.85, Math.min(-6.1, attack.flight.end.z - 0.25));
        let aiWins: boolean;
        let preserveTargetOnBlock = false;

        if (isMiddleChoice) {
          // Against a net volley, holding middle is much harder to recover from so net points end quickly
          const middleReachChance = attack.flight.isVolley ? 0.32 : 0.52;
          const getsBall = Math.random() < middleReachChance;
          aiWins = !attack.outcome.isError && !getsBall;
          if (getsBall) {
            playerTargetPosRef.current = {
              x: Math.max(-6.3, Math.min(6.3, attack.flight.end.x)),
              z: targetZ,
            };
            setReactionFeedback({
              text: isAuto
                ? `${autoTag} · Reached ${attackVisual.arrow} ${attackVisual.label}`
                : `Held Middle · Reached ${attackVisual.arrow} ${attackVisual.label}`,
              tone: 'neutral',
            });
            setStatusHeadline('Held middle — chasing ball down');
          } else {
            playerTargetPosRef.current = { x: 0, z: targetZ };
            setReactionFeedback({
              text: isAuto
                ? `${autoTag} · Couldn't reach ${attackVisual.arrow} ${attackVisual.label}`
                : `Held Middle · Couldn't reach ${attackVisual.arrow} ${attackVisual.label}`,
              tone: 'negative',
            });
            setStatusHeadline('Held middle — ball out of reach');
          }
        } else {
          const guessedGeom = resolveShotDirectionGeometry(
            guess,
            attack.flight.start.x,
            true,
            opponent.handedness
          );
          const rawChosenX = Math.max(-5.8, Math.min(5.8, guessedGeom.targetCenterX));
          const committedX =
            chosenSide === 'left'
              ? Math.min(playerPosRef.current.x, rawChosenX)
              : Math.max(playerPosRef.current.x, rawChosenX);
          playerTargetPosRef.current = { x: committedX, z: targetZ };
          preserveTargetOnBlock = true;

          if (isOpposite) {
            aiWins = !attack.outcome.isError;
            setReactionFeedback({
              text: isAuto
                ? `${autoTag} · Wrong-Footed (Ball went ${attackVisual.arrow} ${attackVisual.label})`
                : `Wrong-Footed · Ball went ${attackVisual.arrow} ${attackVisual.label}`,
              tone: 'negative',
            });
            setStatusHeadline('Committed opposite way — out of position');
          } else {
            // Committed Left or Right while the ball went to the Middle — always a missed ball
            aiWins = !attack.outcome.isError;
            setReactionFeedback({
              text: isAuto
                ? `${autoTag} · Missed (Ball went ${attackVisual.arrow} ${attackVisual.label})`
                : `Wrong-Footed · Ball went ${attackVisual.arrow} ${attackVisual.label}`,
              tone: 'negative',
            });
            setStatusHeadline('Committed to the side — missed ball down the middle');
          }
        }

        if (aiWins && attack.flight.isVolley) {
          attack.flight.noBounce = false;
          // Ensure enough remaining flight time to clearly show the volley landing in the near court
          const minRemainingMs = attack.flight.hasBounced ? 220 : 380;
          if (attack.flight.durationMs - attack.flight.elapsedMs < minRemainingMs) {
            attack.flight.durationMs = attack.flight.elapsedMs + minRemainingMs;
            if (!attack.flight.hasBounced) {
              attack.flight.bounceTimeMs = Math.min(
                attack.flight.durationMs - 140,
                Math.max(attack.flight.bounceTimeMs, attack.flight.elapsedMs + 160)
              );
            }
          }
        }

        flightResolveMetaRef.current = {
          waitForPlayer: !attack.outcome.isError,
          isWinner: aiWins,
          isDropVolleyWinner: Boolean(aiWins && attack.flight.isDropVolley),
          outOfReachDetail: shotDesc,
          chaseElapsedMs: 0,
        };
        pendingPostFlightRef.current = () => {
          setIncomingSpeedMph(null);
          if (attack.outcome.isError) {
            concludePoint('player', `${opponent.name} Unforced Error`, `${opponent.name} missed long · ${shotDesc}`);
            return;
          }
          if (aiWins) {
            const volleyDetail = attack.flight.isDropVolley
              ? `Drop volley landed too short near the net · ${shotDesc}`
              : lastShotWasPassingAttemptRef.current
                ? `Answered your passing shot with a volley too far away · ${shotDesc}`
                : `Volley into the open court — too far away to reach · ${shotDesc}`;
            concludePoint(
              'ai',
              attack.flight.isDropVolley
                ? `${opponent.name} Drop Volley Winner`
                : attack.flight.isVolley
                  ? `${opponent.name} Volley Winner`
                  : `${opponent.name} Winner`,
              attack.flight.isVolley ? volleyDetail : shotDesc
            );
          } else if (attack.flight.isVolley && !playerAtNetRef.current && Math.random() < 0.5) {
            // Pattern 3: Automatic lob in response to opponent's volley (usually answered by smash)
            launchAutomaticLob('player', {
              x: playerPosRef.current.x,
              y: 0.88,
              z: playerPosRef.current.z,
            });
          } else {
            executeDefensiveBlock(
              {
                x: playerPosRef.current.x,
                y: 0.9,
                z: attack.flight.end.z,
              },
              preserveTargetOnBlock,
              false
            );
          }
        };
        setPhaseSafe('BALL_IN_FLIGHT');
      }
    },
    [
      concludePoint,
      executeDefensiveBlock,
      launchAutomaticLob,
      openDictationChoice,
      opponent.handedness,
      opponent.name,
      setPhaseSafe,
    ]
  );

  // 4. User chooses serve speed & direction when dictating a serve
  const handlePlayerServe = useCallback(
    (zone: ServeZone) => {
      if (phaseRef.current !== 'PLAYER_SERVE_CHOOSE') return;
      firePlayerServe(zone, tacticRef.current, false);
    },
    [firePlayerServe]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();
      const currentPhase = phaseRef.current;

      if (currentPhase === 'DIRECTION_CONFIRM') {
        if (directionPromptKindRef.current === 'dictate') {
          if (key === 'q') setTactic('fast');
          else if (key === 'e') setTactic('slow');
        }
        return;
      }

      if (currentPhase === 'POINT_CONFIRM' || currentPhase === 'READY_COUNTDOWN') {
        return;
      }

      const side = getCourtSideForScore(scoreRef.current);

      if (currentPhase === 'AI_SERVE_REACT') {
        const zones = getSpatialServeZones(side, false);
        if (key === '1' || key === 'a' || e.key === 'ArrowLeft') {
          e.preventDefault();
          handleServeReaction(zones[0]);
        } else if (key === '2' || key === 's' || e.key === 'ArrowDown') {
          e.preventDefault();
          handleServeReaction(zones[1]);
        } else if (key === '3' || key === 'd' || e.key === 'ArrowRight') {
          e.preventDefault();
          handleServeReaction(zones[2]);
        }
        return;
      }

      if (currentPhase === 'PLAYER_SERVE_CHOOSE') {
        const zones = getSpatialServeZones(side, true);
        if (key === 'q') setTactic('fast');
        else if (key === 'e') setTactic('slow');
        else if (key === '1' || key === 'a' || e.key === 'ArrowLeft') handlePlayerServe(zones[0]);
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
        if (key === 'q') setTactic('fast');
        else if (key === 'e') setTactic('slow');
        else if (key === '1' || key === 'a' || e.key === 'ArrowLeft') {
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

      if (currentPhase === 'PLAYER_ANTICIPATE') {
        const ordered = sortDirectionsSpatially(
          ANTICIPATE_DIRECTIONS,
          aiStrikeXRef.current,
          true,
          opponent.handedness
        );
        if (key === '1' || key === 'a' || e.key === 'ArrowLeft') {
          e.preventDefault();
          handleAnticipateGuess(ordered[0]);
        } else if (key === '2' || key === 's' || e.key === 'ArrowDown') {
          e.preventDefault();
          handleAnticipateGuess(ordered[1]);
        } else if (key === '3' || key === 'd' || e.key === 'ArrowRight') {
          e.preventDefault();
          handleAnticipateGuess(ordered[2]);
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
    beginActivePoint,
    handleAnticipateGuess,
    handleDictateShot,
    handlePlayerServe,
    handleServeReaction,
    opponent.handedness,
  ]);

  // Master Ultra-HD 30fps Game & Physics Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    const TARGET_FRAME_MS = 1000 / 30;

    const loop = (now: number) => {
      const elapsed = now - lastTime;
      if (elapsed < TARGET_FRAME_MS - 1) {
        rafId = requestAnimationFrame(loop);
        return;
      }
      const dt = Math.min(65, elapsed);
      lastTime = now;

      const curPhase = phaseRef.current;
      const side = getCourtSideForScore(scoreRef.current);

      const isActiveSprint =
        curPhase === 'BALL_IN_FLIGHT' ||
        curPhase === 'AI_SERVE_REACT' ||
        curPhase === 'PLAYER_ANTICIPATE';
      const resolveMeta = flightResolveMetaRef.current;
      const activeFl = flightRef.current;

      // Time-synchronized sprint speeds so reachable shots arrive cleanly at contact without visual lag,
      // while winners/wrong-footed shots stay capped so beaten players visibly fail to reach the ball.
      let aiMaxSpeedMps = isActiveSprint ? (aiAtNetRef.current ? 7.8 : 6.2) : 4.6;
      let aiAccelMps2 = isActiveSprint ? (aiAtNetRef.current ? 32 : 24) : 18;
      let playerMaxSpeedMps = isActiveSprint ? (playerAtNetRef.current ? 7.8 : 6.2) : 4.6;
      let playerAccelMps2 = isActiveSprint ? (playerAtNetRef.current ? 32 : 24) : 18;

      if (curPhase === 'BALL_IN_FLIGHT' && activeFl) {
        const remainingSec = Math.max(0.08, (activeFl.durationMs - activeFl.elapsedMs) / 1000);
        if (activeFl.actor === 'player') {
          if (resolveMeta?.isWinner || resolveMeta?.aiCouldNotReach) {
            aiMaxSpeedMps = 5.3;
            aiAccelMps2 = 18;
          } else if (resolveMeta?.waitForAI) {
            const distToAI = Math.hypot(
              aiTargetPosRef.current.x - aiPosRef.current.x,
              aiTargetPosRef.current.z - aiPosRef.current.z
            );
            aiMaxSpeedMps = Math.max(6.8, Math.min(13.0, (distToAI / remainingSec) * 1.22));
            aiAccelMps2 = 44;
          }
        } else if (activeFl.actor === 'ai') {
          if (resolveMeta?.isWinner || resolveMeta?.playerCouldNotReach) {
            playerMaxSpeedMps = 5.3;
            playerAccelMps2 = 18;
          } else if (resolveMeta?.waitForPlayer) {
            const distToPlayer = Math.hypot(
              playerTargetPosRef.current.x - playerPosRef.current.x,
              playerTargetPosRef.current.z - playerPosRef.current.z
            );
            playerMaxSpeedMps = Math.max(6.8, Math.min(13.0, (distToPlayer / remainingSec) * 1.22));
            playerAccelMps2 = 44;
          }
        }
      }

      const freezeAI = curPhase === 'BALL_IN_FLIGHT' && resolveMeta?.freezeDefender === 'ai';
      const freezePlayer = curPhase === 'BALL_IN_FLIGHT' && resolveMeta?.freezeDefender === 'player';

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

      if (aiSwingRef.current > 0) {
        aiSwingRef.current = Math.max(0, aiSwingRef.current - dt / 240);
      }
      if (playerSwingRef.current > 0) {
        playerSwingRef.current = Math.max(0, playerSwingRef.current - dt / 240);
      }

      if (bounceMarkRef.current) {
        bounceMarkRef.current.ageMs += dt;
      }

      let aiTossBall: Vec3 | null = null;

      if (curPhase === 'READY_COUNTDOWN') {
        const remaining = Math.max(0, timerDeadlineRef.current - now);
        setCountdownMs(remaining);

        const sec = Math.ceil(remaining / 1000);
        if (sec > 0 && sec < lastReadySecRef.current) {
          lastReadySecRef.current = sec;
          soundEngine.playTick(sec === 1);
          setStatusHeadline(
            readyCountdownKindRef.current === 'dictate'
              ? `Get ready to dictate — starting in ${sec}s`
              : `Get ready to react — starting in ${sec}s`
          );
        }

        if (dictationStanceRef.current) {
          ballPosRef.current = {
            x: dictationStanceRef.current.ballStrikeX,
            y: dictationStanceRef.current.stance === 'net_volley' ? 1.32 : 1.04,
            z: dictationStanceRef.current.playerPosZ + 0.35,
          };
        } else if (readyCountdownKindRef.current === 'anticipate') {
          ballPosRef.current = {
            x: aiPosRef.current.x,
            y: aiAtNetRef.current ? 1.32 : 1.04,
            z: aiPosRef.current.z - 0.3,
          };
        }

        if (remaining <= 0) {
          const nextAction = readyCountdownActionRef.current;
          readyCountdownActionRef.current = null;
          readyCountdownKindRef.current = null;
          setReadyCountdownKind(null);
          if (nextAction) nextAction();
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
            preferredServeId
          );
          pendingServeRef.current = {
            zone: generatedServe.zone,
            flight: generatedServe.flight,
            outcome: generatedServe.outcome,
            reactionWindowMs: generatedServe.reactionWindowMs,
            aiStartX: generatedServe.aiStartX,
            receiverStartX: generatedServe.receiverStartX,
            isServeAndVolley: generatedServe.isServeAndVolley,
            userHandlesServe: nextAIServeIsUserChoiceRef.current,
          };
          aiTossElapsedRef.current = 0;
          setStatusHeadline(
            nextAIServeIsUserChoiceRef.current
              ? `${opponent.name} tossing (${serveAttemptRef.current === 1 ? '1st' : '2nd'} Serve) — watch trajectory`
              : `Pre-set rally · ${opponent.name} tossing (${serveAttemptRef.current === 1 ? '1st' : '2nd'} Serve)`
          );
          setPhaseSafe('AI_SERVE_TOSS');
        }
      } else if (curPhase === 'AI_SERVE_TOSS' && pendingServeRef.current) {
        aiTossElapsedRef.current += dt;
        const u = Math.min(1, aiTossElapsedRef.current / TOSS_DURATION_MS);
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

        aiTossBall = {
          x: serve.aiStartX + cueOffset * u,
          y: 1.55 + Math.sin(u * Math.PI * 0.72) * 1.45,
          z: 11.75,
        };

        if (aiTossElapsedRef.current >= TOSS_DURATION_MS) {
          aiSwingRef.current = 1;
          soundEngine.playHit('serve');
          flightRef.current = serve.flight;
          ballTrailRef.current = [];
          bounceMarkRef.current = null;

          // Occasional Opponent Serve & Volley rush right after serving
          if (!serve.outcome.isError && serve.isServeAndVolley) {
            aiAtNetRef.current = true;
            aiTargetPosRef.current = { x: serve.aiStartX * 0.45, z: NET_Z_AI };
          }

          if (serve.outcome.isError) {
            const serveVisual = getServeVisualDirection(serve.zone, side, false);
            const faultDesc = `${serveVisual.arrow} ${serveVisual.label} · ${serve.outcome.speedMph} mph`;
            const attemptNum = serveAttemptRef.current;
            setIncomingSpeedMph(null);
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
          } else if (serve.userHandlesServe) {
            // User-controlled reaction moment!
            const windowMs = serve.reactionWindowMs;
            timerStartRef.current = now;
            timerTotalRef.current = windowMs;
            timerDeadlineRef.current = now + windowMs;
            lastTickRef.current = false;
            setIncomingSpeedMph(serve.outcome.speedMph);
            setIncomingPostBounce(
              serve.outcome.postBounceSpeedMph && serve.outcome.postBounceTimeMs
                ? {
                    speedMph: serve.outcome.postBounceSpeedMph,
                    timeMs: serve.outcome.postBounceTimeMs,
                  }
                : null
            );
            setCountdownTotalMs(windowMs);
            setCountdownMs(windowMs);
            setStatusHeadline(
              serve.isServeAndVolley
                ? `REACT NOW — ${opponent.name} Serve & Volley (${serve.outcome.speedMph} mph)`
                : `REACT NOW — ${serve.outcome.speedMph} mph (${serveAttemptRef.current === 1 ? '1st' : '2nd'} Serve)`
            );
            setPhaseSafe('AI_SERVE_REACT');
          } else {
            // Execute pre-set return automatically!
            const serveVisual = getServeVisualDirection(serve.zone, side, false);
            const serveDesc = `${serveVisual.arrow} ${serveVisual.label} · ${serve.outcome.speedMph} mph`;
            const activePos = returnPositionRef.current;
            // Small chance of an outright ace on fast corner auto-played serves.
            // Middle serves NEVER produce an ace unless the returner intentionally guessed Left or Right.
            const autoAceChance =
              serve.zone === 'middle'
                ? 0
                : serve.outcome.speedBucket === 'fast'
                  ? activePos === 'deep'
                    ? 0.08
                    : activePos === 'up'
                      ? 0.2
                      : 0.14
                  : 0.03;
            const isAutoAce = Math.random() < autoAceChance;

            playerTargetPosRef.current = {
              x: isAutoAce
                ? playerPosRef.current.x + (serve.flight.end.x - playerPosRef.current.x) * 0.4
                : Math.max(-6.3, Math.min(6.3, serve.flight.end.x)),
              z: Math.max(-14.2, Math.min(-9.2, serve.flight.end.z - 0.2)),
            };
            setIncomingSpeedMph(serve.outcome.speedMph);
            setLastShotReadout(
              `${opponent.name} Serve${serve.isServeAndVolley ? ' & Volley' : ''} · ${serveDesc}`
            );
            setStatusHeadline(
              serve.isServeAndVolley
                ? `${opponent.name} Serve & Volley — rushing the net!`
                : 'Pre-set auto-play · Tracking serve'
            );

            flightResolveMetaRef.current = {
              waitForPlayer: !isAutoAce,
              isWinner: isAutoAce,
              outOfReachDetail: serveDesc,
              chaseElapsedMs: 0,
            };
            pendingPostFlightRef.current = () => {
              setIncomingSpeedMph(null);
              if (isAutoAce) {
                concludePoint('ai', `${opponent.name} Service Ace`, `${opponent.name} served ${serveDesc}`);
                return;
              }
              // Occasionally hand a clean return dictation opportunity on a softer 2nd serve
              if (serveAttemptRef.current === 2 && Math.random() < 0.35) {
                openDictationChoice(
                  serve.flight.end.x,
                  serve.flight.end.z,
                  'return',
                  'Dictate 2nd-Serve Return',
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
      } else if (curPhase === 'AI_SERVE_REACT') {
        const elapsedMs = now - timerStartRef.current;
        const remaining = Math.max(0, timerDeadlineRef.current - now);
        setCountdownMs(remaining);

        if (remaining < timerTotalRef.current * 0.45 && !lastTickRef.current) {
          lastTickRef.current = true;
          soundEngine.playTick(true);
        }

        if (flightRef.current) {
          const fl = flightRef.current;
          fl.elapsedMs = elapsedMs;
          const frac = Math.min(0.98, elapsedMs / fl.durationMs);
          const bounceFrac = fl.bounceTimeMs / fl.durationMs;

          const sampled = sampleBallFlight(
            fl.start,
            fl.bounce,
            fl.end,
            fl.peakHeight,
            frac,
            bounceFrac,
            0.26,
            Boolean(fl.noBounce)
          );
          ballPosRef.current = sampled.pos;
          ballTrailRef.current = [...ballTrailRef.current.slice(-11), sampled.pos];
          if (sampled.bounced && !fl.hasBounced) {
            fl.hasBounced = true;
            bounceMarkRef.current = { x: fl.bounce.x, z: fl.bounce.z, ageMs: 0 };
            soundEngine.playBounce();
          }
        }

        if (remaining <= 0) {
          handleServeReaction(null, true);
        }
      } else if (curPhase === 'PLAYER_DICTATE') {
        const remaining = Math.max(0, timerDeadlineRef.current - now);
        setCountdownMs(remaining);

        const strikeX = dictationStanceRef.current?.ballStrikeX ?? playerPosRef.current.x;
        const strikeZ = (dictationStanceRef.current?.playerPosZ ?? -11.35) + 0.35;
        const baseY = dictationStanceRef.current?.stance === 'net_volley' ? 1.32 : 1.05;
        ballPosRef.current = {
          x: strikeX,
          y: baseY + Math.sin(now * 0.008) * 0.04,
          z: strikeZ,
        };

        if (remaining <= 0) {
          handleDictateShot(null, true);
        }
      } else if (curPhase === 'DIRECTION_CONFIRM') {
        const remaining = Math.max(0, timerDeadlineRef.current - now);
        setCountdownMs(remaining);

        if (remaining < 5000 && !lastTickRef.current) {
          lastTickRef.current = true;
          soundEngine.playTick(false);
        }

        if (dictationStanceRef.current) {
          ballPosRef.current = {
            x: dictationStanceRef.current.ballStrikeX,
            y: dictationStanceRef.current.stance === 'net_volley' ? 1.32 : 1.04,
            z: dictationStanceRef.current.playerPosZ + 0.35,
          };
        } else if (directionPromptKindRef.current === 'anticipate') {
          ballPosRef.current = {
            x: aiPosRef.current.x,
            y: aiAtNetRef.current ? 1.32 : 1.04,
            z: aiPosRef.current.z - 0.3,
          };
        }

        if (remaining <= 0) {
          handleConfirmDirection();
        }
      } else if (curPhase === 'PLAYER_ANTICIPATE') {
        const elapsedMs = now - timerStartRef.current;
        const remaining = Math.max(0, timerDeadlineRef.current - now);
        setCountdownMs(remaining);

        if (remaining < timerTotalRef.current * 0.45 && !lastTickRef.current) {
          lastTickRef.current = true;
          soundEngine.playTick(true);
        }

        if (flightRef.current) {
          const fl = flightRef.current;
          fl.elapsedMs = elapsedMs;
          const frac = Math.min(0.98, elapsedMs / fl.durationMs);
          const bounceFrac = fl.bounceTimeMs / fl.durationMs;

          const sampled = sampleBallFlight(
            fl.start,
            fl.bounce,
            fl.end,
            fl.peakHeight,
            frac,
            bounceFrac,
            0.24,
            Boolean(fl.noBounce)
          );
          ballPosRef.current = sampled.pos;
          ballTrailRef.current = [...ballTrailRef.current.slice(-11), sampled.pos];
          if (sampled.bounced && !fl.hasBounced) {
            fl.hasBounced = true;
            bounceMarkRef.current = { x: fl.bounce.x, z: fl.bounce.z, ageMs: 0 };
            soundEngine.playBounce();
          }
        }

        if (remaining <= 0) {
          handleAnticipateGuess(null, true);
        }
      } else if (curPhase === 'BALL_IN_FLIGHT' && flightRef.current) {
        const fl = flightRef.current;
        const prevFrac = Math.min(1, fl.elapsedMs / fl.durationMs);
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
          Boolean(fl.noBounce)
        );
        ballPosRef.current = sampled.pos;
        if (prevFrac < 1) {
          ballTrailRef.current = [...ballTrailRef.current.slice(-12), sampled.pos];
        }

        if (sampled.bounced && !fl.hasBounced) {
          fl.hasBounced = true;
          bounceMarkRef.current = { x: fl.bounce.x, z: fl.bounce.z, ageMs: 0 };
          soundEngine.playBounce();
        }

        if (frac >= 1) {
          const meta = flightResolveMetaRef.current;
          if (fl.actor === 'player' && meta?.waitForAI) {
            const distToTarget = Math.hypot(
              aiPosRef.current.x - aiTargetPosRef.current.x,
              aiPosRef.current.z - aiTargetPosRef.current.z
            );

            if (meta.chaseElapsedMs === 0) {
              if (!meta.isWinner && meta.canBeOutOfReachWinner && distToTarget > 2.2) {
                meta.aiCouldNotReach = true;
              }
            }
            meta.chaseElapsedMs += dt;

            if (meta.isWinner || meta.aiCouldNotReach) {
              if (!fl.hasBounced && !fl.noBounce) {
                fl.hasBounced = true;
                bounceMarkRef.current = { x: fl.bounce.x, z: fl.bounce.z, ageMs: 0 };
                soundEngine.playBounce();
              }
              const winnerDwellMs = fl.isVolley ? 360 : 300;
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
              } else if (meta.chaseElapsedMs >= 380) {
                const callback = pendingPostFlightRef.current;
                const stillFar = distToTarget > 1.35 && Boolean(meta.canBeOutOfReachWinner);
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

            if (meta.chaseElapsedMs === 0) {
              if (!meta.isWinner && meta.canPlayerMissOutOfReach && distToTarget > 2.3) {
                meta.playerCouldNotReach = true;
              }
            }
            meta.chaseElapsedMs += dt;

            if (meta.isWinner || meta.playerCouldNotReach) {
              if (!fl.hasBounced && !fl.noBounce) {
                fl.hasBounced = true;
                bounceMarkRef.current = { x: fl.bounce.x, z: fl.bounce.z, ageMs: 0 };
                soundEngine.playBounce();
              }
              const winnerDwellMs = fl.isVolley ? 360 : 300;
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
              // Hold at contact until the player character physically reaches the ball before hitting or popping up Dictation
              ballPosRef.current = { ...fl.end };
              if (distToTarget <= 0.42) {
                const callback = pendingPostFlightRef.current;
                pendingPostFlightRef.current = null;
                flightResolveMetaRef.current = null;
                flightRef.current = null;
                if (callback) callback();
              } else if (meta.chaseElapsedMs >= 380) {
                const callback = pendingPostFlightRef.current;
                const stillFar = distToTarget > 1.45 && Boolean(meta.canPlayerMissOutOfReach);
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

      // Smooth dynamic camera tracking (Follow Cam, First-Person POV, or Fixed Cam)
      const activeCamMode = cameraModeRef.current;
      const isStaticOverview = curPhase === 'POINT_CONFIRM' || curPhase === 'MATCH_OVER';
      const isReviewingPaths = curPhase === 'DIRECTION_CONFIRM';
      const activeBall = ballPosRef.current;

      if (activeCamMode === 'first_person') {
        const targetEyeX = playerPosRef.current.x;
        const targetEyeZ = playerPosRef.current.z;
        const eyeLerp = 1 - Math.exp((-9.5 * dt) / 1000);
        cameraFocusRef.current.x += (targetEyeX - cameraFocusRef.current.x) * eyeLerp;
        cameraFocusRef.current.z += (targetEyeZ - cameraFocusRef.current.z) * eyeLerp;

        const targetLookX = isStaticOverview
          ? aiPosRef.current.x * 0.25
          : isReviewingPaths
            ? directionPromptKindRef.current === 'dictate'
              ? 0
              : aiPosRef.current.x * 0.35
            : Math.max(
                -3.0,
                Math.min(
                  3.0,
                  aiPosRef.current.x * 0.34 + (activeBall ? activeBall.x * 0.28 : 0)
                )
              );
        const lookLerp = 1 - Math.exp((-6.5 * dt) / 1000);
        cameraLookXRef.current += (targetLookX - cameraLookXRef.current) * lookLerp;
      } else {
        const isFollow = activeCamMode === 'follow';
        const targetCamX =
          isFollow && !isStaticOverview
            ? isReviewingPaths
              ? directionPromptKindRef.current === 'dictate'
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
        const camLerp = 1 - Math.exp((-4.8 * dt) / 1000);
        cameraFocusRef.current.x += (targetCamX - cameraFocusRef.current.x) * camLerp;
        cameraFocusRef.current.z += (targetCamZ - cameraFocusRef.current.z) * camLerp;
        cameraLookXRef.current = 0;
      }

      // Render ultra-HD 30fps court canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const prepared = prepareHDCanvas(canvas);
        if (prepared) {
          const { ctx, width: w, height: h } = prepared;
          renderCourtFrame(ctx, w, h, {
            ball: ballPosRef.current,
            ballTrail: ballTrailRef.current,
            bounceMark: bounceMarkRef.current,
            aiPos: aiPosRef.current,
            playerPos: playerPosRef.current,
            playerStrikeX: dictationStanceRef.current?.ballStrikeX,
            aiSwingProgress: aiSwingRef.current,
            playerSwingProgress: playerSwingRef.current,
            aiTossBall,
            courtSide: side,
            aiHandedness: opponent.handedness,
            cameraFocus: cameraFocusRef.current,
            followCamera: activeCamMode === 'follow',
            cameraMode: activeCamMode,
            cameraLookX: cameraLookXRef.current,
            highlightServeZones:
              (curPhase === 'READY_COUNTDOWN' &&
                readyCountdownKindRef.current === 'serve_return') ||
              (curPhase === 'POINT_READY' && nextAIServeIsUserChoiceRef.current) ||
              (curPhase === 'AI_SERVE_TOSS' && nextAIServeIsUserChoiceRef.current) ||
              curPhase === 'AI_SERVE_REACT' ||
              curPhase === 'PLAYER_SERVE_CHOOSE',
            previewServeZones:
              curPhase === 'DIRECTION_CONFIRM' &&
              directionPromptKindRef.current === 'serve_return',
            activeServeTarget: hoverServeRef.current,
            highlightDirection: hoverDirRef.current,
            previewDirections:
              curPhase === 'DIRECTION_CONFIRM' && directionPromptKindRef.current !== 'serve_return'
                ? previewDirectionsRef.current
                : undefined,
            highlightMode:
              curPhase === 'DIRECTION_CONFIRM'
                ? directionPromptKindRef.current === 'dictate'
                  ? 'dictate'
                  : directionPromptKindRef.current === 'anticipate'
                    ? 'anticipate'
                    : null
                : curPhase === 'PLAYER_DICTATE'
                  ? 'dictate'
                  : curPhase === 'PLAYER_ANTICIPATE'
                    ? 'anticipate'
                    : curPhase === 'PLAYER_SERVE_CHOOSE'
                      ? 'serve_player'
                      : null,
          });
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    concludePoint,
    executeAutoPlayerShot,
    handleAnticipateGuess,
    handleConfirmDirection,
    handleDictateShot,
    handleServeReaction,
    openDictationChoice,
    opponent,
    prepareAISecondServe,
    setPhaseSafe,
  ]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const courtSide = getCourtSideForScore(score);
  const formattedPts = formatPointScore(score.playerPoints, score.aiPoints);
  const spatialServeZones = getSpatialServeZones(courtSide, phase === 'PLAYER_SERVE_CHOOSE');
  const dictateStrikeX = dictationStance?.ballStrikeX ?? 0;
  const dictateDirections = sortDirectionsSpatially(
    dictationStance?.availableDirections ?? ['crosscourt', 'middle', 'down_the_line'],
    dictateStrikeX,
    false,
    'Right-handed'
  );
  const anticipateDirections = sortDirectionsSpatially(
    ANTICIPATE_DIRECTIONS,
    aiStrikeX,
    true,
    opponent.handedness
  );
  const countdownRatio =
    countdownTotalMs > 0 ? Math.max(0, Math.min(1, countdownMs / countdownTotalMs)) : 0;

  const avgReactionMs =
    telemetry.reactionTimesMs.length > 0
      ? Math.round(
          telemetry.reactionTimesMs.reduce((a, b) => a + b, 0) / telemetry.reactionTimesMs.length
        )
      : null;

  const returnAccuracy =
    telemetry.serveReturnsTotal > 0
      ? Math.round((telemetry.serveReturnsCorrect / telemetry.serveReturnsTotal) * 100)
      : 0;

  const isCountdownPhase =
    phase === 'DIRECTION_CONFIRM' ||
    phase === 'READY_COUNTDOWN' ||
    phase === 'AI_SERVE_REACT' ||
    phase === 'PLAYER_DICTATE' ||
    phase === 'PLAYER_ANTICIPATE';

  const isAutoPlayingPhase =
    phase === 'BALL_IN_FLIGHT' ||
    ((phase === 'POINT_READY' || phase === 'AI_SERVE_TOSS') && !nextAIServeIsUserChoiceRef.current);

  const thumbPadAlignClass =
    thumbAlign === 'left'
      ? 'w-[264px] max-w-full mr-auto sm:w-full sm:mx-0'
      : thumbAlign === 'center'
        ? 'w-[264px] max-w-full mx-auto sm:w-full sm:mx-0'
        : 'w-[264px] max-w-full ml-auto sm:w-full sm:mx-0';

  const renderSpeedToggle = (enabled: boolean) => (
    <div className="grid grid-cols-2 sm:flex items-center gap-1 bg-black/35 p-1 rounded-lg sm:rounded-md shrink-0 w-full sm:w-auto h-11">
      <button
        type="button"
        disabled={!enabled}
        {...makeInstantPress(() => setTactic('fast'), enabled)}
        className={`h-full px-2 sm:px-2.5 rounded-md sm:rounded transition-[colors,transform] duration-75 active:scale-[0.97] touch-manipulation whitespace-nowrap flex flex-col justify-center leading-tight text-center sm:text-left ${
          !enabled
            ? tactic === 'fast'
              ? 'bg-white/10 text-white/40 cursor-not-allowed'
              : 'text-white/25 cursor-not-allowed'
            : tactic === 'fast'
              ? 'bg-[#DCF218] text-[#111715] cursor-pointer'
              : 'text-white/70 hover:text-white cursor-pointer'
        }`}
      >
        <span className="text-xs font-semibold">
          Fast <span className="hidden sm:inline">[Q]</span>
        </span>
        <span
          className={`font-mono text-[9.5px] sm:text-[9px] ${
            !enabled ? 'opacity-60' : tactic === 'fast' ? 'text-[#111715]/75' : 'text-amber-300/75'
          }`}
        >
          Higher err<span className="hidden sm:inline"> · Power</span>
        </span>
      </button>
      <button
        type="button"
        disabled={!enabled}
        {...makeInstantPress(() => setTactic('slow'), enabled)}
        className={`h-full px-2 sm:px-2.5 rounded-md sm:rounded transition-[colors,transform] duration-75 active:scale-[0.97] touch-manipulation whitespace-nowrap flex flex-col justify-center leading-tight text-center sm:text-left ${
          !enabled
            ? tactic === 'slow'
              ? 'bg-white/10 text-white/40 cursor-not-allowed'
              : 'text-white/25 cursor-not-allowed'
            : tactic === 'slow'
              ? 'bg-white text-[#111715] cursor-pointer'
              : 'text-white/70 hover:text-white cursor-pointer'
        }`}
      >
        <span className="text-xs font-semibold">
          Slow <span className="hidden sm:inline">[E]</span>
        </span>
        <span
          className={`font-mono text-[9.5px] sm:text-[9px] ${
            !enabled ? 'opacity-60' : tactic === 'slow' ? 'text-[#111715]/70' : 'text-white/45'
          }`}
        >
          Lower err<span className="hidden sm:inline"> · Control</span>
        </span>
      </button>
    </div>
  );

  return (
    <div
      className="min-h-dvh desktop-viewport-lock bg-[#111715] text-[#F4F6F4] flex flex-col select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Compact Top Match Scoreboard Bar */}
      <header className="w-full shrink-0 border-b border-white/10 bg-[#111715] pt-safe">
        <div className="max-w-[1000px] mx-auto px-2.5 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onBack}
              aria-label={`Back to ${backLabel}`}
              className="inline-flex items-center justify-center sm:justify-start gap-1.5 min-h-[36px] min-w-[36px] sm:min-w-0 sm:min-h-0 px-1.5 sm:px-0 text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded"
            >
              <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">{backLabel}</span>
            </button>
            <span className="hidden md:inline text-white/20" aria-hidden="true">
              /
            </span>
            <span className="hidden md:inline text-sm font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
              VTennis
            </span>
          </div>

          {/* Clean Tabular Tennis Scoreboard */}
          <div className="flex items-center gap-2 sm:gap-5 font-mono text-[11px] sm:text-sm tabular-nums min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="text-white/70 whitespace-nowrap truncate max-w-[78px] sm:max-w-none">
                {score.server === 'ai' && (
                  <span className="sm:hidden text-[#DCF218] mr-1" aria-label="Serving">
                    •
                  </span>
                )}
                {opponent.name}
                {score.server === 'ai' && <span className="hidden sm:inline"> · Serve</span>}
              </span>
              <span className="font-semibold text-white">{score.aiGames}</span>
              <span className="text-[#DCF218] font-semibold w-5 sm:w-6 text-right">
                {formattedPts.ai}
              </span>
            </div>

            <span className="text-white/25" aria-hidden="true">
              —
            </span>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="text-[#DCF218] font-semibold w-5 sm:w-6 text-left">
                {formattedPts.player}
              </span>
              <span className="font-semibold text-white">{score.playerGames}</span>
              <span className="text-white/90 whitespace-nowrap">
                You
                {score.server === 'player' && <span className="hidden sm:inline"> · Serve</span>}
                {score.server === 'player' && (
                  <span className="sm:hidden text-[#DCF218] ml-1" aria-label="Serving">
                    •
                  </span>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={cycleCameraMode}
              aria-label={
                cameraMode === 'first_person'
                  ? 'Camera angle: First Person. Switch to Fixed Camera'
                  : cameraMode === 'follow'
                    ? 'Camera angle: Follow Camera. Switch to First Person'
                    : 'Camera angle: Fixed Camera. Switch to Follow Camera'
              }
              title={
                cameraMode === 'first_person'
                  ? 'Camera: 1st Person (click for Fixed)'
                  : cameraMode === 'follow'
                    ? 'Camera: Follow (click for 1st Person)'
                    : 'Camera: Fixed (click for Follow)'
              }
              className={`inline-flex items-center justify-center gap-1 min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 px-1.5 sm:px-0 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded ${
                cameraMode === 'first_person' || cameraMode === 'follow'
                  ? 'text-[#DCF218]'
                  : 'text-white/55 hover:text-white'
              }`}
            >
              {cameraMode === 'first_person' ? (
                <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              ) : (
                <Focus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              )}
              <span className="sm:hidden font-mono text-[10px]">
                {cameraMode === 'first_person' ? '1P' : cameraMode === 'follow' ? 'FLW' : 'FIX'}
              </span>
              <span className="hidden sm:inline">
                {cameraMode === 'first_person'
                  ? '1st Person'
                  : cameraMode === 'follow'
                    ? 'Follow Cam'
                    : 'Fixed Cam'}
              </span>
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 text-white/70 hover:text-white transition-colors cursor-pointer rounded"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleRestartMatch}
              aria-label="Restart match"
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 text-xs font-medium text-white/70 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded"
            >
              <RotateCcw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Restart</span>
            </button>
          </div>
        </div>
      </header>

      {/* Responsive Arena (Scrollable on Mobile Portrait & Landscape, Locked on Desktop) */}
      <main className="flex-1 min-h-0 max-w-[1000px] w-full mx-auto px-2.5 sm:px-5 pt-1.5 sm:py-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pb-3 flex flex-col gap-1.5 sm:gap-2">
        {/* Single-Line Shot Readout Strip Above Court */}
        <div className="shrink-0 flex items-center justify-between gap-2 sm:gap-3 text-[11px] leading-tight">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span className="font-medium text-white truncate">{statusHeadline}</span>
            {reactionFeedback && (
              <>
                <span className="text-white/30 shrink-0" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`font-mono whitespace-nowrap truncate ${
                    reactionFeedback.tone === 'positive'
                      ? 'text-[#DCF218]'
                      : reactionFeedback.tone === 'negative'
                        ? 'text-rose-300'
                        : 'text-white/75'
                  }`}
                >
                  {reactionFeedback.text}
                </span>
              </>
            )}
          </div>

          <div className="hidden sm:block font-mono text-[11px] text-white/55 tabular-nums truncate shrink-0 max-w-[44%]">
            {lastShotReadout}
          </div>
        </div>

        {/* Centered Court-Level 3D Perspective Viewport (Balanced height on mobile portrait, full height on desktop) */}
        <div className="flex-1 min-h-0 w-full flex items-center justify-center py-1 sm:py-0">
          <div className="relative w-full h-[41dvh] min-h-[245px] max-h-[370px] sm:h-full sm:max-h-none lg:min-h-[300px] bg-[#101514] rounded-lg overflow-hidden border border-white/10">
            <canvas ref={canvasRef} className="w-full h-full block" />

          {/* Minimal Corner Court Orientation Label */}
          <div className="pointer-events-none absolute top-2 left-2.5 sm:top-2.5 sm:left-3.5 text-[10px] font-mono text-white/55">
            {courtSide === 'deuce' ? 'Deuce' : 'Ad'}
            <span className="hidden sm:inline"> Court</span> ·{' '}
            <span className={serveAttempt === 2 ? 'text-amber-300 font-semibold' : ''}>
              {serveAttempt === 1 ? '1st Serve' : '2nd Serve'}
            </span>
            <span className="hidden sm:inline"> · First to {score.gamesToWin} Games</span>
          </div>

          {phase === 'DIRECTION_CONFIRM' && (
            <div className="hidden sm:block pointer-events-none absolute top-2.5 right-3.5 text-[10px] font-mono text-[#DCF218]">
              Possible Ball Paths Shown · Hover below to isolate
            </div>
          )}

          {/* Initial Match Start Overlay (only at the start of the match) */}
          {phase === 'POINT_CONFIRM' && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="match-start-title"
              className="absolute inset-0 bg-[#0D1311]/72 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
            >
              <div className="max-w-sm w-full bg-[#151E1B] border border-white/15 rounded-lg p-4 sm:p-5 shadow-xl">
                <div className="flex items-center justify-between gap-3 text-[11px] font-mono text-white/60 tabular-nums">
                  <span>vs {opponent.name}</span>
                  <span>First to {score.gamesToWin} Games</span>
                </div>

                <h2
                  id="match-start-title"
                  className="mt-1 sm:mt-1.5 text-base sm:text-lg font-semibold tracking-tight text-white"
                >
                  Ready to Play
                </h2>

                <p className="mt-1.5 text-xs text-white/75 leading-relaxed">
                  Pre-set rallies play automatically between your key moments, where you guess
                  incoming directions from stats or dictate speed and direction.
                </p>

                <button
                  type="button"
                  onClick={() => beginActivePoint(false)}
                  className="mt-3.5 sm:mt-4 w-full min-h-[44px] px-4 py-2 text-sm font-semibold bg-[#DCF218] text-[#111715] hover:bg-[#cde312] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  Start Match
                </button>
              </div>
            </div>
          )}

          {/* 3-Second Get-Ready Countdown Overlay */}
          {phase === 'READY_COUNTDOWN' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="bg-[#111715]/82 backdrop-blur-[2px] border border-white/15 rounded-lg px-6 py-3.5 sm:px-7 sm:py-4 text-center shadow-xl">
                <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-white/60">
                  {readyCountdownKind === 'dictate' ? 'Get Ready to Dictate' : 'Get Ready to React'}
                </div>
                <div className="mt-1 text-4xl sm:text-5xl font-mono font-bold text-[#DCF218] tabular-nums leading-none">
                  {Math.max(1, Math.ceil(countdownMs / 1000))}
                </div>
              </div>
            </div>
          )}

          {/* Match Over Overlay inside Viewport */}
          {phase === 'MATCH_OVER' && (
            <div className="absolute inset-0 bg-[#0D1311]/85 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
              <div className="max-w-sm w-full bg-[#151D1A] border border-white/15 rounded-lg p-4 sm:p-5">
                <div className="text-xs font-mono text-white/55">
                  Match Complete · vs {opponent.name}
                </div>
                <h2 className="mt-1 text-lg sm:text-xl font-semibold tracking-tight text-white">
                  {matchWinner === 'player'
                    ? 'You won the match'
                    : `${opponent.name} won the match`}
                </h2>
                <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-3 gap-2 sm:gap-3 font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] sm:text-[11px] text-white/55">Games</div>
                    <div className="mt-0.5 text-sm sm:text-base font-semibold text-white">
                      {score.playerGames} – {score.aiGames}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] sm:text-[11px] text-white/55">Return Read</div>
                    <div className="mt-0.5 text-sm sm:text-base font-semibold text-[#DCF218]">
                      {returnAccuracy}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] sm:text-[11px] text-white/55">Avg React</div>
                    <div className="mt-0.5 text-sm sm:text-base font-semibold text-white">
                      {avgReactionMs ? `${avgReactionMs}ms` : '—'}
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
                    onClick={onBack}
                    className="min-h-[44px] px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white/85 border border-white/20 hover:bg-white/10 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {backLabel}
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Compact Bottom Tactical Control Dock (One-Handed Thumb Pad on Mobile, Full-Width on Desktop) */}
        <section
          aria-label="Match Controls"
          className="w-full shrink-0 bg-[#161E1B] border border-white/10 rounded-xl sm:rounded-lg px-2.5 sm:px-3.5 py-2 sm:py-2.5 flex flex-col justify-between gap-2"
        >
          {/* Mobile-Only One-Hand Grip Alignment Selector */}
          <div className="flex sm:hidden items-center justify-between gap-2 pb-1.5 border-b border-white/[0.06]">
            <span className="text-[10px] font-medium text-white/50">One-Hand Pad</span>
            <div
              role="group"
              aria-label="One-hand thumb pad alignment"
              className="flex items-center gap-0.5 bg-black/35 p-0.5 rounded-md"
            >
              {(
                [
                  { id: 'left' as const, label: 'L' },
                  { id: 'center' as const, label: 'C' },
                  { id: 'right' as const, label: 'R' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={thumbAlign === opt.id}
                  aria-label={`Align thumb pad ${opt.id}`}
                  onClick={() => handleSelectThumbAlign(opt.id)}
                  className={`min-w-[30px] min-h-[26px] px-2 rounded text-[10px] font-mono font-semibold transition-colors touch-manipulation cursor-pointer ${
                    thumbAlign === opt.id
                      ? 'bg-[#DCF218] text-[#111715]'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Desktop Readiness Confirmation Row */}
          <div
            className={`hidden sm:flex items-center justify-between gap-3 pb-2 border-b transition-colors ${
              phase === 'DIRECTION_CONFIRM' ? 'border-white/15' : 'border-white/[0.06]'
            }`}
          >
            <p
              className={`text-[11px] leading-snug truncate transition-colors ${
                phase === 'DIRECTION_CONFIRM' ? 'text-white/90' : 'text-white/35'
              }`}
            >
              {phase === 'DIRECTION_CONFIRM' && directionPrompt
                ? directionPrompt.question
                : isAutoPlayingPhase
                  ? 'Pre-set rally playing automatically — your next tactical decision will pause here.'
                  : phase === 'PLAYER_SERVE_CHOOSE'
                    ? 'Your serve moment — choose Fast or Slow speed and pick Left, Middle, or Right.'
                    : directionPrompt?.question ??
                      'When a key tactical moment arrives, review the highlighted court paths here.'}
            </p>
            <button
              type="button"
              disabled={phase !== 'DIRECTION_CONFIRM'}
              onClick={handleConfirmDirection}
              className={`px-4 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                phase === 'DIRECTION_CONFIRM'
                  ? 'bg-[#DCF218] text-[#111715] hover:bg-[#cde312] cursor-pointer'
                  : 'bg-white/[0.06] text-white/30 border border-white/10 cursor-not-allowed'
              }`}
            >
              {directionPrompt?.ctaLabel ?? 'Understood — Ready'}
              {phase === 'DIRECTION_CONFIRM' &&
                ` (${Math.max(1, Math.ceil(countdownMs / 1000))}s)`}
            </button>
          </div>

          {/* Countdown Header Bar */}
          <div className="space-y-1 sm:space-y-1.5">
            <div className="flex items-center justify-between gap-2 sm:gap-4">
              <div className="flex items-center gap-2 sm:gap-3 text-[11px] sm:text-xs min-w-0">
                <span className="font-semibold text-white truncate">
                  {phase === 'POINT_CONFIRM' && 'Press Start Match Above'}
                  {phase === 'DIRECTION_CONFIRM' &&
                    (directionPrompt?.title ?? 'Review Directions — Confirm Readiness')}
                  {phase === 'READY_COUNTDOWN' &&
                    `Get Ready — Starting in ${Math.max(1, Math.ceil(countdownMs / 1000))}s`}
                  {phase === 'AI_SERVE_REACT' &&
                    `React to Serve (${serveAttempt === 1 ? '1st' : '2nd'})`}
                  {(phase === 'POINT_READY' || phase === 'AI_SERVE_TOSS') &&
                    (nextAIServeIsUserChoiceRef.current
                      ? `Incoming ${opponent.name} ${serveAttempt === 1 ? '1st' : '2nd'} Serve`
                      : `Pre-set Auto-Play · ${opponent.name} ${serveAttempt === 1 ? '1st' : '2nd'} Serve`)}
                  {phase === 'PLAYER_DICTATE' &&
                    `Dictate ${dictateShotKind === 'return' ? 'Return' : dictateShotKind === 'volley' ? 'Volley' : 'Shot'}`}
                  {phase === 'PLAYER_ANTICIPATE' && `Guess ${opponent.name}'s Shot`}
                  {phase === 'PLAYER_SERVE_CHOOSE' && (
                    <>
                      Dictate Serve ·{' '}
                      <span className={serveAttempt === 2 ? 'text-amber-300' : 'text-[#DCF218]'}>
                        {serveAttempt === 1 ? '1st Serve' : '2nd Serve'}
                      </span>
                    </>
                  )}
                  {phase === 'BALL_IN_FLIGHT' && 'Pre-set Rally in Progress'}
                  {phase === 'POINT_OVER' && (pointBanner?.title ?? 'Point Complete')}
                  {phase === 'MATCH_OVER' && 'Match Finished'}
                </span>

                {(phase === 'PLAYER_SERVE_CHOOSE' || phase === 'PLAYER_DICTATE') && (
                  <span className="text-white/55 hidden md:inline truncate">
                    Middle lowers error but gives {opponent.name} a chance to react
                  </span>
                )}
              </div>

              {isCountdownPhase ? (
                <div
                  className={`font-mono text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap flex items-center gap-1.5 sm:gap-2 shrink-0 ${
                    phase === 'DIRECTION_CONFIRM' ||
                    phase === 'AI_SERVE_REACT' ||
                    phase === 'READY_COUNTDOWN'
                      ? 'text-[#DCF218]'
                      : phase === 'PLAYER_ANTICIPATE'
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}
                >
                  {incomingSpeedMph &&
                    phase !== 'PLAYER_DICTATE' &&
                    phase !== 'READY_COUNTDOWN' &&
                    phase !== 'DIRECTION_CONFIRM' && (
                      <span className="text-[10px] sm:text-xs font-normal text-white/65">
                        {incomingSpeedMph} mph
                        {incomingPostBounce ? (
                          <span className="hidden sm:inline">
                            {` → ${incomingPostBounce.speedMph} mph`}
                          </span>
                        ) : null}{' '}
                        ·
                      </span>
                    )}
                  <span>
                    {phase === 'DIRECTION_CONFIRM'
                      ? `${Math.max(1, Math.ceil(countdownMs / 1000))}s`
                      : `${(countdownMs / 1000).toFixed(2)}s`}
                  </span>
                </div>
              ) : (
                <div className="hidden sm:block font-mono text-[11px] text-white/45 whitespace-nowrap shrink-0">
                  {phase === 'POINT_OVER' ? 'Space for next point' : 'Keys 1–3 · Q/E speed'}
                </div>
              )}
            </div>

            {/* Razor-Thin Depleting Timer Bar */}
            <div className="h-[3px] w-full bg-white/10 overflow-hidden rounded-xs">
              <div
                className={`h-full origin-left ${
                  phase === 'DIRECTION_CONFIRM' ||
                  phase === 'AI_SERVE_REACT' ||
                  phase === 'READY_COUNTDOWN'
                    ? 'bg-[#DCF218]'
                    : phase === 'PLAYER_ANTICIPATE'
                      ? 'bg-amber-300'
                      : phase === 'PLAYER_DICTATE'
                        ? 'bg-emerald-400'
                        : 'bg-white/25'
                }`}
                style={{
                  transform: `scaleX(${isCountdownPhase ? countdownRatio : 0})`,
                }}
              />
            </div>
          </div>

          {/* Interactive Action Row by Phase — Aligned to One-Hand Thumb Pad on Mobile */}

          {/* Serve Return Active Reaction / Countdown (only when user is handling the return) */}
          {(((phase === 'READY_COUNTDOWN' && readyCountdownKind === 'serve_return') ||
            ((phase === 'POINT_READY' || phase === 'AI_SERVE_TOSS') &&
              nextAIServeIsUserChoiceRef.current) ||
            phase === 'AI_SERVE_REACT') && (
            <div className={thumbPadAlignClass}>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {spatialServeZones.map((zone, idx) => {
                  const enabled = phase === 'AI_SERVE_REACT';
                  const info = getServeVisualDirection(zone, courtSide, false);
                  return (
                    <button
                      key={zone}
                      type="button"
                      disabled={!enabled}
                      onMouseEnter={() => enabled && setHoverServeZone(zone)}
                      onMouseLeave={() => setHoverServeZone(null)}
                      {...makeInstantPress(() => handleServeReaction(zone), enabled)}
                      className={`min-h-[64px] sm:min-h-0 sm:h-11 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border text-center sm:text-left flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-[colors,transform] duration-75 touch-manipulation whitespace-nowrap ${
                        enabled
                          ? 'bg-[#1F2C27] border-[#DCF218]/75 text-white hover:bg-[#DCF218] hover:text-[#111715] active:bg-[#DCF218] active:text-[#111715] active:scale-[0.95] cursor-pointer'
                          : 'bg-white/[0.03] border-white/10 text-white/35 cursor-not-allowed'
                      }`}
                    >
                      <span className="sm:hidden text-lg leading-none" aria-hidden="true">
                        {info.arrow}
                      </span>
                      <div className="text-center sm:text-left min-w-0">
                        <div className="text-[11px] sm:text-sm font-semibold truncate">
                          <span className="hidden sm:inline">{info.arrow} </span>
                          {info.label === 'Middle' ? (
                            <>
                              <span className="sm:hidden">Mid</span>
                              <span className="hidden sm:inline">Middle</span>
                            </>
                          ) : (
                            info.label
                          )}
                        </div>
                        <div className="font-mono text-[10px] opacity-80 tabular-nums truncate">
                          {opponent.serveTendency[zone]}%
                          <span className="hidden sm:inline">
                            {' '}
                            · {zone === 'middle' ? 'Can react both sides' : info.sublabel}
                          </span>
                        </div>
                      </div>
                      <span className="hidden sm:inline font-mono text-[11px] opacity-60">
                        [{idx + 1}]
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Preview Row during DIRECTION_CONFIRM (Mobile puts Understood cleanly above pinned thumb keys) */}
          {phase === 'DIRECTION_CONFIRM' && directionPrompt && (
            <div className={`${thumbPadAlignClass} space-y-2 sm:space-y-0`}>
              {/* Mobile Understood CTA inside the same one-hand thumb pad */}
              <button
                type="button"
                {...makeInstantPress(handleConfirmDirection, true)}
                className="sm:hidden w-full min-h-[46px] px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#DCF218] text-[#111715] active:scale-[0.97] transition-transform touch-manipulation whitespace-nowrap tabular-nums cursor-pointer"
              >
                {directionPrompt.ctaLabel} ({Math.max(1, Math.ceil(countdownMs / 1000))}s)
              </button>

              {directionPrompt.kind === 'serve_return' ? (
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {spatialServeZones.map((zone, idx) => {
                    const info = getServeVisualDirection(zone, courtSide, false);
                    const isHovered = hoverServeZone === zone;
                    return (
                      <div
                        key={zone}
                        onMouseEnter={() => setHoverServeZone(zone)}
                        onMouseLeave={() => setHoverServeZone(null)}
                        onPointerDown={() => setHoverServeZone(zone)}
                        className={`min-h-[64px] sm:min-h-0 sm:h-11 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-colors touch-manipulation cursor-default ${
                          isHovered
                            ? 'bg-[#22322C] border-[#DCF218] text-white'
                            : 'bg-white/[0.04] border-[#DCF218]/35 text-white/90'
                        }`}
                      >
                        <span className="sm:hidden text-lg leading-none" aria-hidden="true">
                          {info.arrow}
                        </span>
                        <div className="text-center sm:text-left min-w-0">
                          <div className="text-[11px] sm:text-sm font-semibold truncate">
                            <span className="hidden sm:inline">{info.arrow} </span>
                            {info.label === 'Middle' ? (
                              <>
                                <span className="sm:hidden">Mid</span>
                                <span className="hidden sm:inline">Middle</span>
                              </>
                            ) : (
                              info.label
                            )}
                          </div>
                          <div className="font-mono text-[10px] opacity-80 tabular-nums truncate">
                            {opponent.serveTendency[zone]}%
                            <span className="hidden sm:inline">
                              {' '}
                              · {zone === 'middle' ? 'Safer middle' : info.sublabel}
                            </span>
                          </div>
                        </div>
                        <span className="hidden sm:inline font-mono text-[11px] opacity-55">
                          [{idx + 1}]
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col md:flex-row items-stretch md:items-center gap-1.5 sm:gap-2">
                  {directionPrompt.kind === 'dictate' && renderSpeedToggle(true)}

                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-1">
                    {(directionPrompt.kind === 'dictate'
                      ? dictateDirections
                      : anticipateDirections
                    ).map((dir, idx) => {
                      const isDictate = directionPrompt.kind === 'dictate';
                      const info = isDictate
                        ? getShotVisualDirection(dir, dictateStrikeX, false, 'Right-handed')
                        : getShotVisualDirection(dir, aiStrikeX, true, opponent.handedness);
                      const err = isDictate
                        ? getShotErrorChance(
                            dictateShotKind,
                            tactic,
                            dir,
                            dictateShotKind === 'return' ? returnPosition : undefined
                          )
                        : null;
                      const isHovered = hoverDirection === dir;
                      return (
                        <div
                          key={dir}
                          onMouseEnter={() => setHoverDirection(dir)}
                          onMouseLeave={() => setHoverDirection(null)}
                          onPointerDown={() => setHoverDirection(dir)}
                          className={`min-h-[64px] sm:min-h-0 sm:h-11 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-colors touch-manipulation cursor-default ${
                            isHovered
                              ? isDictate
                                ? 'bg-[#22322C] border-[#DCF218] text-white'
                                : 'bg-[#2E2A1E] border-amber-300 text-white'
                              : isDictate
                                ? 'bg-white/[0.04] border-emerald-400/35 text-white/90'
                                : 'bg-white/[0.04] border-amber-300/35 text-white/90'
                          }`}
                        >
                          <span className="sm:hidden text-lg leading-none" aria-hidden="true">
                            {info.arrow}
                          </span>
                          <div className="text-center sm:text-left min-w-0">
                            <div className="text-[11px] sm:text-sm font-semibold truncate">
                              <span className="hidden sm:inline">{info.arrow} </span>
                              {info.label === 'Middle' ? (
                                <>
                                  <span className="sm:hidden">Mid</span>
                                  <span className="hidden sm:inline">Middle</span>
                                </>
                              ) : (
                                info.label
                              )}
                            </div>
                            <div className="font-mono text-[10px] opacity-80 tabular-nums truncate">
                              {isDictate && err ? (
                                <>
                                  {err.errorPct}% err
                                  <span className="hidden sm:inline">
                                    {' '}
                                    · {err.isMiddle ? 'Opponent can react' : 'Corner'}
                                  </span>
                                </>
                              ) : (
                                <>
                                  {getCombinedPathLikelihood(opponent.directionLikelihood, dir)}%
                                  <span className="hidden sm:inline"> · {info.sublabel}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <span className="hidden sm:inline font-mono text-[11px] opacity-55">
                            [{idx + 1}]
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Locked Row during 3s Ready Countdown for Dictate / Anticipate */}
          {phase === 'READY_COUNTDOWN' &&
            (readyCountdownKind === 'dictate' || readyCountdownKind === 'anticipate') && (
              <div className={thumbPadAlignClass}>
                <div className="flex flex-col md:flex-row items-stretch md:items-center gap-1.5 sm:gap-2">
                  {readyCountdownKind === 'dictate' && renderSpeedToggle(false)}

                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-1">
                    {(readyCountdownKind === 'dictate'
                      ? dictateDirections
                      : anticipateDirections
                    ).map((dir, idx) => {
                      const isDictate = readyCountdownKind === 'dictate';
                      const info = isDictate
                        ? getShotVisualDirection(dir, dictateStrikeX, false, 'Right-handed')
                        : getShotVisualDirection(dir, aiStrikeX, true, opponent.handedness);
                      const err = isDictate
                        ? getShotErrorChance(
                            dictateShotKind,
                            tactic,
                            dir,
                            dictateShotKind === 'return' ? returnPosition : undefined
                          )
                        : null;
                      return (
                        <button
                          key={dir}
                          type="button"
                          disabled
                          className="min-h-[64px] sm:min-h-0 sm:h-11 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border border-white/10 bg-white/[0.03] text-white/35 flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 whitespace-nowrap cursor-not-allowed"
                        >
                          <span className="sm:hidden text-lg leading-none" aria-hidden="true">
                            {info.arrow}
                          </span>
                          <div className="text-center sm:text-left min-w-0">
                            <div className="text-[11px] sm:text-sm font-semibold truncate">
                              <span className="hidden sm:inline">{info.arrow} </span>
                              {info.label === 'Middle' ? (
                                <>
                                  <span className="sm:hidden">Mid</span>
                                  <span className="hidden sm:inline">Middle</span>
                                </>
                              ) : (
                                info.label
                              )}
                            </div>
                            <div className="font-mono text-[10px] opacity-65 tabular-nums truncate">
                              {isDictate && err ? (
                                <>
                                  {err.errorPct}% err
                                  <span className="hidden sm:inline">
                                    {' '}
                                    · {err.isMiddle ? 'Opponent can react' : 'Corner'}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="hidden sm:inline">Opp </span>
                                  {getCombinedPathLikelihood(opponent.directionLikelihood, dir)}%
                                </>
                              )}
                            </div>
                          </div>
                          <span className="hidden sm:inline font-mono text-[11px] opacity-50">
                            [{idx + 1}]
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

          {/* User Serve Dictation Row */}
          {phase === 'PLAYER_SERVE_CHOOSE' && (
            <div className={thumbPadAlignClass}>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2">
                {renderSpeedToggle(true)}

                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-1">
                  {spatialServeZones.map((zone, idx) => {
                    const info = getServeVisualDirection(zone, courtSide, true);
                    const err = getShotErrorChance('serve', tactic, zone);
                    return (
                      <button
                        key={zone}
                        type="button"
                        onMouseEnter={() => setHoverServeZone(zone)}
                        onMouseLeave={() => setHoverServeZone(null)}
                        {...makeInstantPress(() => handlePlayerServe(zone), true)}
                        className="min-h-[64px] sm:min-h-0 sm:h-11 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border border-white/25 bg-[#1F2C27] hover:bg-[#DCF218] hover:text-[#111715] active:bg-[#DCF218] active:text-[#111715] active:scale-[0.95] hover:border-[#DCF218] text-white flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-[colors,transform] duration-75 touch-manipulation whitespace-nowrap cursor-pointer"
                      >
                        <span className="sm:hidden text-lg leading-none" aria-hidden="true">
                          {info.arrow}
                        </span>
                        <div className="text-center sm:text-left min-w-0">
                          <div className="text-[11px] sm:text-sm font-semibold truncate">
                            <span className="hidden sm:inline">{info.arrow} </span>
                            {info.label === 'Middle' ? (
                              <>
                                <span className="sm:hidden">Mid</span>
                                <span className="hidden sm:inline">Middle</span>
                              </>
                            ) : (
                              info.label
                            )}
                          </div>
                          <div className="font-mono text-[10px] opacity-80 tabular-nums truncate">
                            {err.errorPct}% fault
                            <span className="hidden sm:inline">
                              {' '}
                              · {err.isMiddle ? 'Opponent can react' : 'Corner'}
                            </span>
                          </div>
                        </div>
                        <span className="hidden sm:inline font-mono text-[11px] opacity-60">
                          [{idx + 1}]
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* User Groundstroke / Return / Volley Dictation Active Row */}
          {phase === 'PLAYER_DICTATE' && (
            <div className={thumbPadAlignClass}>
              <div className="flex flex-col md:flex-row items-stretch md:items-center gap-1.5 sm:gap-2">
                {renderSpeedToggle(true)}

                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-1">
                  {dictateDirections.map((dir, idx) => {
                    const info = getShotVisualDirection(dir, dictateStrikeX, false, 'Right-handed');
                    const err = getShotErrorChance(
                      dictateShotKind,
                      tactic,
                      dir,
                      dictateShotKind === 'return' ? returnPosition : undefined
                    );
                    return (
                      <button
                        key={dir}
                        type="button"
                        onMouseEnter={() => setHoverDirection(dir)}
                        onMouseLeave={() => setHoverDirection(null)}
                        {...makeInstantPress(() => handleDictateShot(dir), true)}
                        className="min-h-[64px] sm:min-h-0 sm:h-11 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border border-emerald-400/65 bg-[#1D2D27] hover:bg-[#DCF218] hover:text-[#111715] active:bg-[#DCF218] active:text-[#111715] active:scale-[0.95] hover:border-[#DCF218] text-white flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-[colors,transform] duration-75 touch-manipulation whitespace-nowrap cursor-pointer"
                      >
                        <span className="sm:hidden text-lg leading-none" aria-hidden="true">
                          {info.arrow}
                        </span>
                        <div className="text-center sm:text-left min-w-0">
                          <div className="text-[11px] sm:text-sm font-semibold truncate">
                            <span className="hidden sm:inline">{info.arrow} </span>
                            {info.label === 'Middle' ? (
                              <>
                                <span className="sm:hidden">Mid</span>
                                <span className="hidden sm:inline">Middle</span>
                              </>
                            ) : (
                              info.label
                            )}
                          </div>
                          <div className="font-mono text-[10px] opacity-80 tabular-nums truncate">
                            {err.errorPct}% err
                            <span className="hidden sm:inline">
                              {' '}
                              · {err.isMiddle ? 'Opponent can react' : 'Corner'}
                            </span>
                          </div>
                        </div>
                        <span className="hidden sm:inline font-mono text-[11px] opacity-60">
                          [{idx + 1}]
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* User Rally Reaction Active Row */}
          {phase === 'PLAYER_ANTICIPATE' && (
            <div className={thumbPadAlignClass}>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {anticipateDirections.map((dir, idx) => {
                  const info = getShotVisualDirection(dir, aiStrikeX, true, opponent.handedness);
                  return (
                    <button
                      key={dir}
                      type="button"
                      onMouseEnter={() => setHoverDirection(dir)}
                      onMouseLeave={() => setHoverDirection(null)}
                      {...makeInstantPress(() => handleAnticipateGuess(dir), true)}
                      className="min-h-[64px] sm:min-h-0 sm:h-11 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border border-amber-300/75 bg-[#25241D] hover:bg-amber-300 hover:text-[#111715] active:bg-amber-300 active:text-[#111715] active:scale-[0.95] text-white flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-[colors,transform] duration-75 touch-manipulation whitespace-nowrap cursor-pointer"
                    >
                      <span className="sm:hidden text-lg leading-none" aria-hidden="true">
                        {info.arrow}
                      </span>
                      <div className="text-center sm:text-left min-w-0">
                        <div className="text-[11px] sm:text-sm font-semibold truncate">
                          <span className="hidden sm:inline">{info.arrow} </span>
                          {info.label === 'Middle' ? (
                            <>
                              <span className="sm:hidden">Mid</span>
                              <span className="hidden sm:inline">Middle</span>
                            </>
                          ) : (
                            info.label
                          )}
                        </div>
                        <div className="font-mono text-[10px] opacity-80 tabular-nums truncate">
                          {getCombinedPathLikelihood(opponent.directionLikelihood, dir)}%
                          <span className="hidden sm:inline">
                            {' '}
                            · {dir === 'middle' ? 'Can react both sides' : info.sublabel}
                          </span>
                        </div>
                      </div>
                      <span className="hidden sm:inline font-mono text-[11px] opacity-60">
                        [{idx + 1}]
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Auto-Play / Match Start Calm Status Strip */}
          {(phase === 'POINT_CONFIRM' || isAutoPlayingPhase) && (
            <div className="min-h-[44px] sm:h-11 flex items-center justify-between px-2.5 sm:px-3.5 rounded-md border border-white/10 bg-white/[0.02] text-[11px] sm:text-xs text-white/60 min-w-0 gap-2">
              <span className="truncate">
                {phase === 'POINT_CONFIRM'
                  ? 'Tap Start Match above'
                  : 'Pre-set rally playing'}
              </span>
              <span className="font-mono text-[10px] sm:text-xs tabular-nums truncate max-w-[58%] sm:max-w-[52%] text-white/75">
                {lastShotReadout}
              </span>
            </div>
          )}

          {/* Point Over Row (Next Point button docked inside one-hand thumb pad on mobile) */}
          {phase === 'POINT_OVER' && pointBanner && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-2.5">
              <div className="min-w-0 flex-1">
                <div
                  className={`text-xs sm:text-sm font-semibold truncate ${
                    pointBanner.winner === 'player' ? 'text-[#DCF218]' : 'text-white'
                  }`}
                >
                  {pointBanner.winner === 'player' ? 'Point · You' : `Point · ${opponent.name}`} —{' '}
                  {pointBanner.title}
                </div>
                <div className="mt-0.5 text-[10px] sm:text-[11px] font-mono text-white/65 tabular-nums truncate">
                  {pointBanner.detail}
                </div>
              </div>

              <div className={`${thumbPadAlignClass} sm:w-auto`}>
                <button
                  type="button"
                  {...makeInstantPress(() => beginActivePoint(false), true)}
                  className="w-full sm:w-auto min-h-[48px] sm:min-h-0 sm:h-11 px-4 text-xs sm:text-sm font-semibold bg-[#DCF218] text-[#111715] hover:bg-[#cde312] active:scale-[0.97] rounded-lg sm:rounded-md transition-[colors,transform] duration-75 touch-manipulation whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Next Point
                </button>
              </div>
            </div>
          )}

          {phase === 'MATCH_OVER' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-white/60">
              <span className="truncate">Match complete — start a new match</span>
              <div className={`${thumbPadAlignClass} sm:w-auto`}>
                <button
                  type="button"
                  onClick={handleRestartMatch}
                  className="w-full sm:w-auto min-h-[46px] sm:min-h-[40px] px-4 sm:px-2 bg-[#DCF218] sm:bg-transparent text-[#111715] sm:text-[#DCF218] sm:hover:underline font-semibold sm:font-medium rounded-lg sm:rounded-none whitespace-nowrap shrink-0 touch-manipulation cursor-pointer"
                >
                  New Match
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
