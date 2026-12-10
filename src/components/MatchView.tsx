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
  BookOpen,
  Check,
  Download,
  Eye,
  Focus,
  RotateCcw,
  Share2,
  Square,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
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
  initialGuideMode?: boolean;
  backLabel?: string;
  onBack: () => void;
}

const DECISION_WINDOW_MS = 8000;
const TOSS_DURATION_MS = 360;
const READY_DURATION_MS = 200;
const SECOND_SERVE_DELAY_MS = 1350;
const THUMB_ALIGN_STORAGE_KEY = 'vtennis_thumb_align';
const CAMERA_MODE_STORAGE_KEY = 'vtennis_camera_mode_v2';
type ThumbAlign = 'left' | 'center' | 'right';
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
    title: 'Computer Plays & Reacts Automatically',
    body: 'Between your key shot moments, the computer automatically reacts to opponent serves and groundstrokes and plays rally shots for you at realistic match pace. Watch court positioning until your next dictation moment pauses play.',
    ctaLabel: 'Got it — Continue',
  },
  dictate_decision: {
    stepLabel: 'Guide · Dictating Your Shot',
    title: 'Aim with Direction Lines, Speed & Error %',
    body: 'When play pauses for you to dictate a serve, return, rally shot, or volley, target lines and error % appear on court. Switch between Fast (more power, higher error %) and Slow (safer control), then pick your direction before time runs out — otherwise a random shot is played.',
    ctaLabel: 'Got it — Hit Your Shot',
  },
};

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
  aiStartX: number;
  receiverStartX: number;
  isServeAndVolley: boolean;
}

interface MatchTelemetry {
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
    gamesToWin: 6,
    isTiebreak: false,
  };
}

export function MatchView({
  opponent,
  opponents,
  onSelectOpponent,
  initialGuideMode = false,
  backLabel = 'Home',
  onBack,
}: MatchViewProps) {
  const [score, setScore] = useState<MatchScore>(createInitialScore);
  const [phase, setPhase] = useState<MatchPhase>('POINT_CONFIRM');
  const [serveAttempt, setServeAttempt] = useState<1 | 2>(1);
  const [tactic, setTactic] = useState<TacticStyle>('fast');
  const [returnPosition, setReturnPosition] = useState<ReturnPosition>('standard');
  const [dictateShotKind, setDictateShotKind] = useState<'return' | 'groundstroke' | 'volley'>('groundstroke');
  const [muted, setMuted] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>(() => readSavedCameraMode());
  const [thumbAlign, setThumbAlign] = useState<ThumbAlign>(() => readSavedThumbAlign());
  const [showOpponentPicker, setShowOpponentPicker] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedClip, setRecordedClip] = useState<RecordedGameplayClip | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const [guideMode, setGuideMode] = useState<boolean>(initialGuideMode);
  const [activeGuideTip, setActiveGuideTip] = useState<GuideTipId | null>(null);

  const handleSelectThumbAlign = useCallback((align: ThumbAlign) => {
    setThumbAlign(align);
    try {
      window.localStorage.setItem(THUMB_ALIGN_STORAGE_KEY, align);
    } catch {
      // Ignore storage write failures
    }
  }, []);

  const [countdownMs, setCountdownMs] = useState(0);
  const [countdownTotalMs, setCountdownTotalMs] = useState(DECISION_WINDOW_MS);
  const [incomingSpeedMph, setIncomingSpeedMph] = useState<number | null>(null);
  const [dictationStance, setDictationStance] = useState<PlayerStanceDecision | null>(null);

  const [statusHeadline, setStatusHeadline] = useState('Start match — computer plays & reacts automatically between your shot decisions');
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

  const guideModeRef = useRef<boolean>(initialGuideMode);
  const shownGuideTipsRef = useRef<Set<GuideTipId>>(new Set());
  const isOverlayPausedRef = useRef<boolean>(false);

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
    isOverlayPausedRef.current = activeGuideTip !== null || showOpponentPicker || showShareModal;
  }, [activeGuideTip, showOpponentPicker, showShareModal]);

  const handleToggleGuideMode = useCallback(() => {
    setGuideMode((prev) => {
      const next = !prev;
      guideModeRef.current = next;
      if (next) {
        shownGuideTipsRef.current.clear();
      } else {
        setActiveGuideTip(null);
      }
      return next;
    });
  }, []);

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
    if (!guideMode || showOpponentPicker || showShareModal || activeGuideTip !== null) return;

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
  }, [activeGuideTip, guideMode, phase, showOpponentPicker, showShareModal]);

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

      if (curPhase === 'PLAYER_SERVE_CHOOSE') {
        decisionTitle = `Dictate Serve · ${serveAttemptRef.current === 1 ? '1st Serve' : '2nd Serve'}`;
        const zones = getSpatialServeZones(side, true);
        activeButtons = zones.map((zone) => {
          const info = getServeVisualDirection(zone, side, true);
          const err = getShotErrorChance('serve', curTactic, zone);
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
            shotKind === 'return' ? returnPositionRef.current : undefined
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

  const beginPlayerDictatePhase = useCallback(
    (headline = 'Dictate — choose speed and direction') => {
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
      previewDirectionsRef.current = sortedDirs;
      setHoverDirection(null);
      setHoverServeZone(null);

      beginPlayerDictatePhase(`${contextTitle} — choose speed and direction`);
    },
    [beginPlayerDictatePhase, markUserChoiceTriggered]
  );

  const concludePoint = useCallback(
    (winner: 'player' | 'ai', title: string, detail: string) => {
      clearSecondServeTimeout();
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
      setIncomingSpeedMph(null);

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
          ? ' · Set to You'
          : ` · Set to ${opponent.name}`
        : result.gameEnded
          ? result.nextScore.isTiebreak
            ? ' · Tiebreak at 6–6'
            : winner === 'player'
              ? ' · Game to You'
              : ` · Game to ${opponent.name}`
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
            ? 'Set Complete — You Win'
            : `Set Complete — ${opponent.name} Wins`
        );
        setPhaseSafe('MATCH_OVER');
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
    ]
  );

  useEffect(() => {
    launchAIShotRef.current = launchAIShot;
  }, [launchAIShot]);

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
                const now = performance.now();
                timerStartRef.current = now;
                timerTotalRef.current = DECISION_WINDOW_MS;
                timerDeadlineRef.current = now + DECISION_WINDOW_MS;
                lastTickRef.current = false;
                setCountdownTotalMs(DECISION_WINDOW_MS);
                setCountdownMs(DECISION_WINDOW_MS);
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

        // Computer always handles reacting to opponent serves automatically
        const attemptLabel = serveAttemptRef.current === 1 ? '1st Serve' : '2nd Serve';
        readyElapsedRef.current = 0;
        setStatusHeadline(`Auto-play · ${opponent.name} serving (${attemptLabel})`);
        setLastShotReadout(`Auto-play · ${side === 'deuce' ? 'Deuce Court' : 'Ad Court'}`);
        setPhaseSafe('POINT_READY');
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
          const now = performance.now();
          timerStartRef.current = now;
          timerTotalRef.current = DECISION_WINDOW_MS;
          timerDeadlineRef.current = now + DECISION_WINDOW_MS;
          lastTickRef.current = false;
          setCountdownTotalMs(DECISION_WINDOW_MS);
          setCountdownMs(DECISION_WINDOW_MS);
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
    [clearSecondServeTimeout, firePlayerServe, markUserChoiceTriggered, opponent, setPhaseSafe]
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
    setIncomingSpeedMph(null);
    setPointBanner(null);
    setReactionFeedback(null);
    setHoverDirection(null);
    setHoverServeZone(null);
    setCountdownMs(0);

    setStatusHeadline('Ready to begin set — rallies play automatically between your key moments');
    setLastShotReadout(`vs ${opponent.name} · 1 Set (Tiebreak at 6–6)`);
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

      // Capture exact pressed button snapshot for gameplay video recording
      const orderedDirs = sortDirectionsSpatially(
        availableDirs,
        strikeX,
        false,
        'Right-handed'
      );
      const pressedIdx = Math.max(0, orderedDirs.indexOf(direction));
      const pressedInfo = getShotVisualDirection(direction, strikeX, false, 'Right-handed');
      lastDecisionPressRef.current = {
        title: `Dictate ${currentShotKind === 'return' ? 'Return' : isVolley ? 'Volley' : 'Shot'}`,
        speed: activeTactic,
        buttons: orderedDirs.map((d) => {
          const dInfo = getShotVisualDirection(d, strikeX, false, 'Right-handed');
          const dErr = getShotErrorChance(currentShotKind, activeTactic, d, activeReturnPos);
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

  // 2. User chooses serve speed & direction when dictating a serve
  const handlePlayerServe = useCallback(
    (zoneInput: ServeZone | null, autoChosen = false) => {
      if (phaseRef.current !== 'PLAYER_SERVE_CHOOSE') return;
      const allZones: readonly ServeZone[] = ['down_the_t', 'middle', 'out_wide'];
      const isAuto = autoChosen || zoneInput === null;
      const chosenZone: ServeZone =
        zoneInput ?? allZones[Math.floor(Math.random() * allZones.length)];
      const chosenTactic: TacticStyle = isAuto
        ? Math.random() < 0.5
          ? 'fast'
          : 'slow'
        : tacticRef.current;
      if (isAuto) {
        tacticRef.current = chosenTactic;
        setTactic(chosenTactic);
      }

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
          const zErr = getShotErrorChance('serve', chosenTactic, z);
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

      firePlayerServe(chosenZone, chosenTactic, false);
    },
    [firePlayerServe]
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

      const side = getCourtSideForScore(scoreRef.current);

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
    showOpponentPicker,
    showShareModal,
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

      let aiTossBall: Vec3 | null = null;

      if (isOverlayPausedRef.current) {
        // Freeze physics & shift active countdown deadlines forward so no decision time is lost while reading
        if (timerDeadlineRef.current > 0) {
          timerDeadlineRef.current += dt;
          timerStartRef.current += dt;
        }
      } else {
        const isActiveSprint = curPhase === 'BALL_IN_FLIGHT';
        const resolveMeta = flightResolveMetaRef.current;
        const activeFl = flightRef.current;

        // Snappy, time-synchronized sprint speeds matching the brisker realistic match pace
        let aiMaxSpeedMps = isActiveSprint ? (aiAtNetRef.current ? 9.2 : 7.4) : 5.4;
        let aiAccelMps2 = isActiveSprint ? (aiAtNetRef.current ? 38 : 30) : 22;
        let playerMaxSpeedMps = isActiveSprint ? (playerAtNetRef.current ? 9.2 : 7.4) : 5.4;
        let playerAccelMps2 = isActiveSprint ? (playerAtNetRef.current ? 38 : 30) : 22;

        if (curPhase === 'BALL_IN_FLIGHT' && activeFl) {
          const remainingSec = Math.max(0.07, (activeFl.durationMs - activeFl.elapsedMs) / 1000);
          if (activeFl.actor === 'player') {
            if (resolveMeta?.isWinner || resolveMeta?.aiCouldNotReach) {
              aiMaxSpeedMps = 6.0;
              aiAccelMps2 = 22;
            } else if (resolveMeta?.waitForAI) {
              const distToAI = Math.hypot(
                aiTargetPosRef.current.x - aiPosRef.current.x,
                aiTargetPosRef.current.z - aiPosRef.current.z
              );
              aiMaxSpeedMps = Math.max(8.0, Math.min(15.5, (distToAI / remainingSec) * 1.24));
              aiAccelMps2 = 52;
            }
          } else if (activeFl.actor === 'ai') {
            if (resolveMeta?.isWinner || resolveMeta?.playerCouldNotReach) {
              playerMaxSpeedMps = 6.0;
              playerAccelMps2 = 22;
            } else if (resolveMeta?.waitForPlayer) {
              const distToPlayer = Math.hypot(
                playerTargetPosRef.current.x - playerPosRef.current.x,
                playerTargetPosRef.current.z - playerPosRef.current.z
              );
              playerMaxSpeedMps = Math.max(8.0, Math.min(15.5, (distToPlayer / remainingSec) * 1.24));
              playerAccelMps2 = 52;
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
          aiSwingRef.current = Math.max(0, aiSwingRef.current - dt / 195);
        }
        if (playerSwingRef.current > 0) {
          playerSwingRef.current = Math.max(0, playerSwingRef.current - dt / 195);
        }

        if (bounceMarkRef.current) {
          bounceMarkRef.current.ageMs += dt;
        }

        if (curPhase === 'POINT_READY') {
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
            if (serve.outcome.isError) {
              aiSwingRef.current = 1;
              soundEngine.playHit('serve');
              flightRef.current = serve.flight;
              ballTrailRef.current = [];
              bounceMarkRef.current = null;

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
            } else {
              // Computer always handles reacting to opponent serves automatically
              aiSwingRef.current = 1;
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
                  : 'Auto-play · Computer tracking serve'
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
          const baseY = dictationStanceRef.current?.stance === 'net_volley' ? 1.32 : 1.05;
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
                const winnerDwellMs = fl.isVolley ? 280 : 230;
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
                } else if (meta.chaseElapsedMs >= 300) {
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
                const winnerDwellMs = fl.isVolley ? 280 : 230;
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
                } else if (meta.chaseElapsedMs >= 300) {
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
      }

      // Smooth dynamic camera tracking (First-Person POV, Follow Cam, or Fixed Cam)
      const activeCamMode = cameraModeRef.current;
      const isStaticOverview = curPhase === 'POINT_CONFIRM' || curPhase === 'MATCH_OVER';
      const isReviewingPaths =
        curPhase === 'PLAYER_DICTATE' || curPhase === 'PLAYER_SERVE_CHOOSE';
      const isDictatingPhase = isReviewingPaths;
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
            ? isDictatingPhase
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
            highlightServeZones: curPhase === 'PLAYER_SERVE_CHOOSE',
            previewServeZones: curPhase === 'PLAYER_SERVE_CHOOSE',
            activeServeTarget: hoverServeRef.current,
            highlightDirection: hoverDirRef.current,
            previewDirections:
              curPhase === 'PLAYER_DICTATE' ? previewDirectionsRef.current : undefined,
            highlightMode:
              curPhase === 'PLAYER_DICTATE'
                ? 'dictate'
                : curPhase === 'PLAYER_SERVE_CHOOSE'
                  ? 'serve_player'
                  : null,
          });

          if (recorderRef.current?.isRecording() && !isOverlayPausedRef.current) {
            recorderRef.current.drawFrame(canvas, buildRecorderHud(now));
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    buildRecorderHud,
    concludePoint,
    executeAutoPlayerShot,
    handleDictateShot,
    handlePlayerServe,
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
  const formattedPts = formatPointScore(score.playerPoints, score.aiPoints, Boolean(score.isTiebreak));
  const spatialServeZones = getSpatialServeZones(courtSide, true);
  const dictateStrikeX = dictationStance?.ballStrikeX ?? 0;
  const dictateDirections = sortDirectionsSpatially(
    dictationStance?.availableDirections ?? ['crosscourt', 'middle', 'down_the_line'],
    dictateStrikeX,
    false,
    'Right-handed'
  );
  const countdownRatio =
    countdownTotalMs > 0 ? Math.max(0, Math.min(1, countdownMs / countdownTotalMs)) : 0;

  const isCountdownPhase = phase === 'PLAYER_DICTATE' || phase === 'PLAYER_SERVE_CHOOSE';

  const isAutoPlayingPhase =
    phase === 'BALL_IN_FLIGHT' || phase === 'POINT_READY' || phase === 'AI_SERVE_TOSS';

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
          <div className="flex items-center gap-1.5 sm:gap-4 font-mono text-[11px] sm:text-sm tabular-nums min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowOpponentPicker(true)}
                title="Change opponent"
                className="text-white/75 hover:text-[#DCF218] transition-colors whitespace-nowrap truncate max-w-[74px] sm:max-w-none cursor-pointer"
              >
                {score.server === 'ai' && (
                  <span className="sm:hidden text-[#DCF218] mr-1" aria-label="Serving">
                    •
                  </span>
                )}
                {opponent.name}
                {score.server === 'ai' && <span className="hidden sm:inline"> · Serve</span>}
              </button>
              <span className="font-semibold text-white">{score.aiGames}</span>
              <span className="text-[#DCF218] font-semibold w-5 sm:w-6 text-right">
                {formattedPts.ai}
              </span>
            </div>

            <span className="text-white/25" aria-hidden="true">
              {score.isTiebreak ? 'TB' : '—'}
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

          <div className="flex items-center gap-0.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowOpponentPicker(true)}
              aria-label="Select opponent"
              title="Select opponent"
              className="inline-flex items-center justify-center gap-1 min-h-[36px] min-w-[34px] sm:min-h-0 sm:min-w-0 px-1 sm:px-0 text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded"
            >
              <Users className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden md:inline">Opponents</span>
            </button>
            <button
              type="button"
              onClick={handleToggleGuideMode}
              aria-pressed={guideMode}
              aria-label={guideMode ? 'Turn off interactive guide' : 'Turn on interactive guide'}
              title={guideMode ? 'Guide On — pauses at key moments' : 'Learn the App Guide'}
              className={`inline-flex items-center justify-center gap-1 min-h-[36px] min-w-[34px] sm:min-h-0 sm:min-w-0 px-1 sm:px-0 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded ${
                guideMode ? 'text-[#DCF218]' : 'text-white/65 hover:text-white'
              }`}
            >
              <BookOpen className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden md:inline">{guideMode ? 'Guide On' : 'Guide'}</span>
            </button>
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
              className={`inline-flex items-center justify-center gap-1 min-h-[36px] min-w-[34px] sm:min-h-0 sm:min-w-0 px-1 sm:px-0 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded ${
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
              onClick={() => {
                if (isRecording) {
                  void handleStopRecording();
                } else {
                  setShareFeedback(null);
                  setRecordingError(null);
                  setShowShareModal(true);
                }
              }}
              aria-label={isRecording ? 'Stop recording and share clip' : 'Share and record gameplay'}
              title={isRecording ? 'Stop recording & preview clip' : 'Record & share gameplay'}
              className={`inline-flex items-center justify-center gap-1 min-h-[36px] min-w-[34px] sm:min-h-0 sm:min-w-0 px-1.5 sm:px-0 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded ${
                isRecording ? 'text-rose-400 hover:text-rose-300' : 'text-white/75 hover:text-white'
              }`}
            >
              {isRecording ? (
                <>
                  <span
                    className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[11px] tabular-nums">
                    {Math.floor(recordingSeconds / 60)}:
                    {String(recordingSeconds % 60).padStart(2, '0')}
                  </span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  <span className="hidden md:inline">Share</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex items-center justify-center min-h-[36px] min-w-[32px] sm:min-h-0 sm:min-w-0 text-white/70 hover:text-white transition-colors cursor-pointer rounded"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleRestartMatch}
              aria-label="Restart set"
              className="inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[32px] sm:min-h-0 sm:min-w-0 text-xs font-medium text-white/70 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded"
            >
              <RotateCcw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden lg:inline">Restart</span>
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
          <div className="pointer-events-none absolute top-2 left-2.5 sm:top-2.5 sm:left-3.5 text-[10px] font-mono text-white/60">
            {courtSide === 'deuce' ? 'Deuce' : 'Ad'}
            <span className="hidden sm:inline"> Court</span> ·{' '}
            <span className={serveAttempt === 2 ? 'text-amber-300 font-semibold' : ''}>
              {serveAttempt === 1 ? '1st Serve' : '2nd Serve'}
            </span>
            {' · '}
            {score.isTiebreak ? (
              <span className="text-[#DCF218] font-semibold">Tiebreak</span>
            ) : (
              <span>
                <span className="sm:hidden">Set to 6</span>
                <span className="hidden sm:inline">1 Set · Tiebreak at 6–6</span>
              </span>
            )}
          </div>

          {isCountdownPhase && (
            <div className="hidden sm:block pointer-events-none absolute top-2.5 right-3.5 text-[10px] font-mono text-[#DCF218]">
              Direction Lines &amp; Stats Active · Hover below to isolate
            </div>
          )}

          {/* Initial Match Start Overlay (only at the start of the set) */}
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
                  <span>1 Set · Tiebreak at 6–6</span>
                </div>

                <h2
                  id="match-start-title"
                  className="mt-1 sm:mt-1.5 text-base sm:text-lg font-semibold tracking-tight text-white"
                >
                  {opponent.archetype}
                </h2>

                <div className="mt-1.5 text-[11px] font-mono text-white/65 tabular-nums">
                  {opponent.handedness} · {opponent.avgFirstServeMph} mph 1st serve · T{' '}
                  {opponent.serveTendency.down_the_t}% · Mid {opponent.serveTendency.middle}% · Wide{' '}
                  {opponent.serveTendency.out_wide}%
                </div>

                <p className="mt-2 text-xs text-white/75 leading-relaxed">
                  The computer handles reactions and rallying automatically between your key
                  moments, where you dictate serves, returns, groundstrokes, and volleys.
                </p>

                {guideMode && (
                  <p className="mt-2 text-[11px] font-medium text-[#DCF218]">
                    Interactive Guide is On — play will pause at key moments to explain controls.
                  </p>
                )}

                <div className="mt-3.5 sm:mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => beginActivePoint(false)}
                    className="flex-1 min-h-[44px] px-4 py-2 text-sm font-semibold bg-[#DCF218] text-[#111715] hover:bg-[#cde312] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Start Set
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOpponentPicker(true)}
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
              className="absolute inset-0 z-20 bg-[#0D1311]/45 flex items-start sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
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
            <div className="absolute inset-0 bg-[#0D1311]/85 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
              <div className="max-w-sm w-full bg-[#151D1A] border border-white/15 rounded-lg p-4 sm:p-5">
                <div className="text-xs font-mono text-white/55">
                  Set Complete · vs {opponent.name}
                </div>
                <h2 className="mt-1 text-lg sm:text-xl font-semibold tracking-tight text-white">
                  {matchWinner === 'player'
                    ? 'You won the set'
                    : `${opponent.name} won the set`}
                </h2>
                <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-3 gap-2 sm:gap-3 font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] sm:text-[11px] text-white/55">Set Score</div>
                    <div className="mt-0.5 text-sm sm:text-base font-semibold text-white">
                      {score.playerGames}–{score.aiGames}
                      {score.tiebreakScore && (
                        <span className="text-[11px] text-[#DCF218] ml-1">
                          ({score.tiebreakScore.player}–{score.tiebreakScore.ai})
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] sm:text-[11px] text-white/55">Key Shots</div>
                    <div className="mt-0.5 text-sm sm:text-base font-semibold text-[#DCF218]">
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
                    onClick={() => setShowOpponentPicker(true)}
                    className="min-h-[44px] px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white/85 border border-white/20 hover:bg-white/10 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Opponent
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

          {/* Countdown Header Bar */}
          <div className="space-y-1 sm:space-y-1.5">
            <div className="flex items-center justify-between gap-2 sm:gap-4">
              <div className="flex items-center gap-2 sm:gap-3 text-[11px] sm:text-xs min-w-0">
                <span className="font-semibold text-white truncate">
                  {phase === 'POINT_CONFIRM' && 'Press Start Set Above'}
                  {(phase === 'POINT_READY' || phase === 'AI_SERVE_TOSS') &&
                    `Auto-Play · ${opponent.name} ${serveAttempt === 1 ? '1st' : '2nd'} Serve`}
                  {phase === 'PLAYER_DICTATE' &&
                    `Dictate ${dictateShotKind === 'return' ? 'Return' : dictateShotKind === 'volley' ? 'Volley' : 'Shot'}`}
                  {phase === 'PLAYER_SERVE_CHOOSE' && (
                    <>
                      Dictate Serve ·{' '}
                      <span className={serveAttempt === 2 ? 'text-amber-300' : 'text-[#DCF218]'}>
                        {serveAttempt === 1 ? '1st Serve' : '2nd Serve'}
                      </span>
                    </>
                  )}
                  {phase === 'BALL_IN_FLIGHT' && 'Rally in Progress'}
                  {phase === 'POINT_OVER' && (pointBanner?.title ?? 'Point Complete')}
                  {phase === 'MATCH_OVER' && 'Set Finished'}
                </span>

                {(phase === 'PLAYER_SERVE_CHOOSE' || phase === 'PLAYER_DICTATE') && (
                  <span className="text-white/55 hidden md:inline truncate">
                    Middle lowers error but gives {opponent.name} a chance to react · Random shot if timer runs out
                  </span>
                )}
              </div>

              {isCountdownPhase ? (
                <div
                  className={`font-mono text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap flex items-center gap-1.5 sm:gap-2 shrink-0 ${
                    phase === 'PLAYER_SERVE_CHOOSE' ? 'text-[#DCF218]' : 'text-emerald-300'
                  }`}
                >
                  <span>{(countdownMs / 1000).toFixed(1)}s</span>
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
                  phase === 'PLAYER_SERVE_CHOOSE'
                    ? 'bg-[#DCF218]'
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

          {/* User Serve Dictation Row */}
          {phase === 'PLAYER_SERVE_CHOOSE' && (
            <div className={thumbPadAlignClass}>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2">
                {renderSpeedToggle(activeGuideTip === null)}

                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-1">
                  {spatialServeZones.map((zone, idx) => {
                    const info = getServeVisualDirection(zone, courtSide, true);
                    const err = getShotErrorChance('serve', tactic, zone);
                    return (
                      <button
                        key={zone}
                        type="button"
                        disabled={activeGuideTip !== null}
                        onMouseEnter={() => setHoverServeZone(zone)}
                        onMouseLeave={() => setHoverServeZone(null)}
                        {...makeInstantPress(() => handlePlayerServe(zone), activeGuideTip === null)}
                        className="min-h-[64px] sm:min-h-0 sm:h-11 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border border-white/25 bg-[#1F2C27] hover:bg-[#DCF218] hover:text-[#111715] active:bg-[#DCF218] active:text-[#111715] active:scale-[0.95] hover:border-[#DCF218] disabled:opacity-50 text-white flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-[colors,transform] duration-75 touch-manipulation whitespace-nowrap cursor-pointer"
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
                {renderSpeedToggle(activeGuideTip === null)}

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
                        disabled={activeGuideTip !== null}
                        onMouseEnter={() => setHoverDirection(dir)}
                        onMouseLeave={() => setHoverDirection(null)}
                        {...makeInstantPress(() => handleDictateShot(dir), activeGuideTip === null)}
                        className="min-h-[64px] sm:min-h-0 sm:h-11 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border border-emerald-400/65 bg-[#1D2D27] hover:bg-[#DCF218] hover:text-[#111715] active:bg-[#DCF218] active:text-[#111715] active:scale-[0.95] hover:border-[#DCF218] disabled:opacity-50 text-white flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-[colors,transform] duration-75 touch-manipulation whitespace-nowrap cursor-pointer"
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

          {/* Auto-Play / Match Start Calm Status Strip */}
          {(phase === 'POINT_CONFIRM' || isAutoPlayingPhase) && (
            <div className="min-h-[44px] sm:h-11 flex items-center justify-between px-2.5 sm:px-3.5 rounded-md border border-white/10 bg-white/[0.02] text-[11px] sm:text-xs text-white/60 min-w-0 gap-2">
              <span className="truncate">
                {phase === 'POINT_CONFIRM'
                  ? 'Tap Start Set above or switch opponents'
                  : 'Rally playing automatically'}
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
              <span className="truncate">Set complete — play again or switch opponent</span>
              <div className={`${thumbPadAlignClass} sm:w-auto`}>
                <button
                  type="button"
                  onClick={handleRestartMatch}
                  className="w-full sm:w-auto min-h-[46px] sm:min-h-[40px] px-4 sm:px-2 bg-[#DCF218] sm:bg-transparent text-[#111715] sm:text-[#DCF218] sm:hover:underline font-semibold sm:font-medium rounded-lg sm:rounded-none whitespace-nowrap shrink-0 touch-manipulation cursor-pointer"
                >
                  New Set
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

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
                  Switching opponents starts a fresh set against their scouting tendencies.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOpponentPicker(false)}
                aria-label="Close opponent selector"
                className="p-2 -m-1 text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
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
    </div>
  );
}
