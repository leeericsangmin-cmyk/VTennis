import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Play, RotateCcw } from 'lucide-react';
import { prepareHDCanvas, renderCourtFrame } from '../game/courtRenderer';
import { getShotErrorChance } from '../game/engine';
import { sampleBallFlight } from '../game/projection';
import { soundEngine } from '../game/sound';
import type {
  ServeZone,
  ShotContextKind,
  ShotDirection,
  TacticStyle,
  Vec3,
} from '../types/tennis';

interface LearnToPlayViewProps {
  isNewcomer?: boolean;
  onBackToWelcome: () => void;
  onFinish: () => void;
}

type LessonId = 'auto_flow' | 'react_stats' | 'dictate_speed_dir';

interface LessonDefinition {
  id: LessonId;
  number: string;
  shortTitle: string;
  title: string;
  keyPoints: string[];
}

const LESSONS: LessonDefinition[] = [
  {
    id: 'auto_flow',
    number: '01',
    shortTitle: 'How Play Flows',
    title: 'How Play Flows',
    keyPoints: [
      'Rallies play automatically, then pause for your turn.',
      'Defense: choose Left, Middle, or Right.',
      'Offense: choose Fast or Slow + direction.',
      'If time runs out on Understood or a direction choice, a random pick is made with a higher chance of losing the point.',
      'Scoring: 0 · 15 · 30 · 40 · First to 2 games.',
    ],
  },
  {
    id: 'react_stats',
    number: '02',
    shortTitle: 'React',
    title: 'React (Defense)',
    keyPoints: [
      'Higher % shows the opponent’s favorite target.',
      'Match their direction to take control.',
      'Wrong side misses. Middle can reach both sides.',
      'After Understood, groundstroke reactions give 0.5s (serves scale with speed).',
    ],
  },
  {
    id: 'dictate_speed_dir',
    number: '03',
    shortTitle: 'Dictate',
    title: 'Dictate (Offense)',
    keyPoints: [
      'After Understood, you have 0.5s to pick your shot.',
      'Fast = more power, higher error %. Slow = safer, lower error %.',
      'Left or Right stretches the opponent. Middle is safer, but they can react.',
      'Volley at the net on serve-and-volley or short balls (auto lobs may reply).',
    ],
  },
];

interface SimFlight {
  actor: 'ai' | 'player';
  start: Vec3;
  bounce: Vec3;
  end: Vec3;
  peakHeight: number;
  durationMs: number;
  bounceFrac: number;
  elapsedMs: number;
  hasBounced: boolean;
  onComplete?: () => void;
}

type ThumbAlign = 'left' | 'center' | 'right';
const THUMB_ALIGN_STORAGE_KEY = 'vtennis_thumb_align';

function readSavedThumbAlign(): ThumbAlign {
  try {
    const raw = window.localStorage.getItem(THUMB_ALIGN_STORAGE_KEY);
    if (raw === 'left' || raw === 'center' || raw === 'right') return raw;
  } catch {
    // Ignore storage access failures
  }
  return 'right';
}

export function LearnToPlayView({
  isNewcomer = false,
  onBackToWelcome,
  onFinish,
}: LearnToPlayViewProps) {
  const [lessonIndex, setLessonIndex] = useState(0);
  const [completedIndices, setCompletedIndices] = useState<number[]>([]);
  const [repeatVersion, setRepeatVersion] = useState(0);
  const [thumbAlign, setThumbAlign] = useState<ThumbAlign>(() => readSavedThumbAlign());

  const handleSelectThumbAlign = useCallback((align: ThumbAlign) => {
    setThumbAlign(align);
    try {
      window.localStorage.setItem(THUMB_ALIGN_STORAGE_KEY, align);
    } catch {
      // Ignore storage write failures
    }
  }, []);

  const thumbPadAlignClass =
    thumbAlign === 'left'
      ? 'w-[264px] max-w-full mr-auto sm:w-full sm:mx-0'
      : thumbAlign === 'center'
        ? 'w-[264px] max-w-full mx-auto sm:w-full sm:mx-0'
        : 'w-[264px] max-w-full ml-auto sm:w-full sm:mx-0';

  // Interactive states across the 3 lessons
  const [demoPhaseLabel, setDemoPhaseLabel] = useState('Friendly simulation ready');
  const [demoFeedback, setDemoFeedback] = useState<string | null>(null);
  const [autoFlowStage, setAutoFlowStage] = useState<'idle' | 'rallying' | 'paused_for_user'>('idle');

  const [dictateKind, setDictateKind] = useState<ShotContextKind>('groundstroke');
  const [demoSpeed, setDemoSpeed] = useState<TacticStyle>('fast');

  const [hoverZone, setHoverZone] = useState<ServeZone | null>(null);
  const [hoverDir, setHoverDir] = useState<ShotDirection | null>(null);

  // Canvas & simulation refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const flightRef = useRef<SimFlight | null>(null);
  const ballPosRef = useRef<Vec3 | null>(null);
  const ballTrailRef = useRef<Vec3[]>([]);
  const bounceMarkRef = useRef<{ x: number; z: number; ageMs: number } | null>(null);
  const aiPosRef = useRef({ x: -1.05, z: 11.75 });
  const aiTargetRef = useRef({ x: -1.05, z: 11.75 });
  const playerPosRef = useRef({ x: 3.15, z: -11.95 });
  const playerTargetRef = useRef({ x: 3.15, z: -11.95 });
  const aiSwingRef = useRef(0);
  const playerSwingRef = useRef(0);
  const cameraFocusRef = useRef({ x: 0, z: 0 });
  const hoverZoneRef = useRef<ServeZone | null>(null);
  const hoverDirRef = useRef<ShotDirection | null>(null);
  const lessonIdRef = useRef<LessonId>(LESSONS[0].id);
  const dictateKindRef = useRef<ShotContextKind>('groundstroke');
  const timeoutIdsRef = useRef<number[]>([]);

  const lesson = LESSONS[lessonIndex];
  const isLastLesson = lessonIndex === LESSONS.length - 1;

  useEffect(() => {
    hoverZoneRef.current = hoverZone;
  }, [hoverZone]);

  useEffect(() => {
    hoverDirRef.current = hoverDir;
  }, [hoverDir]);

  useEffect(() => {
    lessonIdRef.current = lesson.id;
  }, [lesson.id]);

  useEffect(() => {
    dictateKindRef.current = dictateKind;
  }, [dictateKind]);

  const clearScheduled = useCallback(() => {
    for (const id of timeoutIdsRef.current) {
      window.clearTimeout(id);
    }
    timeoutIdsRef.current = [];
  }, []);

  const launchFriendlyShot = useCallback(
    (
      actor: 'ai' | 'player',
      start: Vec3,
      bounce: Vec3,
      end: Vec3,
      durationMs: number,
      onComplete?: () => void,
      peakHeightOverride?: number
    ) => {
      if (actor === 'ai') {
        aiSwingRef.current = 1;
        soundEngine.playHit('serve');
      } else {
        playerSwingRef.current = 1;
        soundEngine.playHit('aggressive');
      }
      ballTrailRef.current = [];
      bounceMarkRef.current = null;
      flightRef.current = {
        actor,
        start,
        bounce,
        end,
        peakHeight: peakHeightOverride ?? (actor === 'ai' ? 2.4 : 2.1),
        durationMs,
        bounceFrac: 0.64,
        elapsedMs: 0,
        hasBounced: false,
        onComplete,
      };
    },
    []
  );

  // Reset court when changing lessons or clicking Repeat Step
  useEffect(() => {
    clearScheduled();
    flightRef.current = null;
    ballPosRef.current = null;
    ballTrailRef.current = [];
    bounceMarkRef.current = null;
    setHoverZone(null);
    setHoverDir(null);
    setDemoFeedback(null);
    setAutoFlowStage('idle');

    if (lesson.id === 'auto_flow') {
      aiPosRef.current = { x: -1.05, z: 11.75 };
      aiTargetRef.current = { x: -1.05, z: 11.75 };
      playerPosRef.current = { x: 2.8, z: -11.95 };
      playerTargetRef.current = { x: 2.8, z: -11.95 };
      setDemoPhaseLabel('How Play Flows');
    } else if (lesson.id === 'react_stats') {
      aiPosRef.current = { x: -1.05, z: 11.75 };
      aiTargetRef.current = { x: -1.05, z: 11.75 };
      playerPosRef.current = { x: 3.15, z: -11.95 };
      playerTargetRef.current = { x: 3.15, z: -11.95 };
      setDemoPhaseLabel('Tap Left, Middle, or Right');
    } else if (lesson.id === 'dictate_speed_dir') {
      if (dictateKind === 'serve') {
        playerPosRef.current = { x: 1.05, z: -11.75 };
        playerTargetRef.current = { x: 1.05, z: -11.75 };
        aiPosRef.current = { x: -3.15, z: 12.1 };
        aiTargetRef.current = { x: -3.15, z: 12.1 };
      } else if (dictateKind === 'volley') {
        playerPosRef.current = { x: 0.9, z: -2.85 };
        playerTargetRef.current = { x: 0.9, z: -2.85 };
        aiPosRef.current = { x: -0.6, z: 11.7 };
        aiTargetRef.current = { x: -0.6, z: 11.7 };
      } else {
        playerPosRef.current = { x: 1.4, z: -11.6 };
        playerTargetRef.current = { x: 1.4, z: -11.6 };
        aiPosRef.current = { x: -0.6, z: 11.7 };
        aiTargetRef.current = { x: -0.6, z: 11.7 };
      }
      setDemoPhaseLabel('Pick speed & direction');
    }

    return clearScheduled;
  }, [clearScheduled, dictateKind, lesson.id, repeatVersion]);

  // Ultra-HD 30fps court loop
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

      const stepTo = (
        pos: { x: number; z: number },
        target: { x: number; z: number },
        speedMps: number
      ) => {
        const dx = target.x - pos.x;
        const dz = target.z - pos.z;
        const dist = Math.hypot(dx, dz);
        const step = (speedMps * dt) / 1000;
        if (dist <= step || dist < 0.02) {
          pos.x = target.x;
          pos.z = target.z;
        } else {
          pos.x += (dx / dist) * step;
          pos.z += (dz / dist) * step;
        }
      };

      stepTo(aiPosRef.current, aiTargetRef.current, 5.4);
      stepTo(playerPosRef.current, playerTargetRef.current, 5.6);

      if (aiSwingRef.current > 0) aiSwingRef.current = Math.max(0, aiSwingRef.current - dt / 240);
      if (playerSwingRef.current > 0)
        playerSwingRef.current = Math.max(0, playerSwingRef.current - dt / 240);
      if (bounceMarkRef.current) bounceMarkRef.current.ageMs += dt;

      if (flightRef.current) {
        const fl = flightRef.current;
        fl.elapsedMs += dt;
        const frac = Math.min(1, fl.elapsedMs / fl.durationMs);
        const sampled = sampleBallFlight(
          fl.start,
          fl.bounce,
          fl.end,
          fl.peakHeight,
          frac,
          fl.bounceFrac,
          0.24
        );
        ballPosRef.current = sampled.pos;
        ballTrailRef.current = [...ballTrailRef.current.slice(-11), sampled.pos];
        if (sampled.bounced && !fl.hasBounced) {
          fl.hasBounced = true;
          bounceMarkRef.current = { x: fl.bounce.x, z: fl.bounce.z, ageMs: 0 };
          soundEngine.playBounce();
        }
        if (frac >= 1) {
          const done = fl.onComplete;
          flightRef.current = null;
          if (done) done();
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const prepared = prepareHDCanvas(canvas);
        if (prepared) {
          const { ctx, width: w, height: h } = prepared;
          const curLesson = lessonIdRef.current;
          const isReactLesson = curLesson === 'react_stats';
          const isDictateLesson = curLesson === 'dictate_speed_dir';
          const isServeDictate = isDictateLesson && dictateKindRef.current === 'serve';
          const showServeZones = (isReactLesson || isServeDictate) && !flightRef.current;
          const showDictatePaths = isDictateLesson && !isServeDictate && !flightRef.current;

          const targetCamX = Math.max(-3.0, Math.min(3.0, playerPosRef.current.x * 0.52));
          const targetCamZ = Math.max(-0.8, Math.min(3.8, (playerPosRef.current.z + 11.6) * 0.4));
          const camLerp = 1 - Math.exp((-4.8 * dt) / 1000);
          cameraFocusRef.current.x += (targetCamX - cameraFocusRef.current.x) * camLerp;
          cameraFocusRef.current.z += (targetCamZ - cameraFocusRef.current.z) * camLerp;

          renderCourtFrame(ctx, w, h, {
            ball: ballPosRef.current,
            ballTrail: ballTrailRef.current,
            bounceMark: bounceMarkRef.current,
            aiPos: aiPosRef.current,
            playerPos: playerPosRef.current,
            aiSwingProgress: aiSwingRef.current,
            playerSwingProgress: playerSwingRef.current,
            aiTossBall: null,
            courtSide: 'deuce',
            cameraFocus: cameraFocusRef.current,
            followCamera: true,
            highlightMode: isServeDictate
              ? 'serve_player'
              : showDictatePaths
                ? 'dictate'
                : isReactLesson
                  ? 'anticipate'
                  : null,
            highlightServeZones: showServeZones,
            previewServeZones: isReactLesson && !flightRef.current,
            activeServeTarget: hoverZoneRef.current,
            highlightDirection: hoverDirRef.current,
            previewDirections: showDictatePaths
              ? ['crosscourt', 'middle', 'down_the_line']
              : undefined,
            playerStrikeX: playerPosRef.current.x,
          });
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // --- Lesson 1: Computer Auto-Rally -> Pause for User Choice ---
  const handleWatchAutoFlow = () => {
    clearScheduled();
    setAutoFlowStage('rallying');
    setDemoFeedback(null);
    aiPosRef.current = { x: -1.05, z: 11.75 };
    aiTargetRef.current = { x: -1.05, z: 11.75 };
    playerPosRef.current = { x: 3.0, z: -11.95 };
    playerTargetRef.current = { x: 2.1, z: -11.95 };
    setDemoPhaseLabel('Auto-play rally…');

    launchFriendlyShot(
      'ai',
      { x: -1.05, y: 2.62, z: 11.75 },
      { x: 1.9, y: 0, z: -5.2 },
      { x: 2.1, y: 1.0, z: -11.95 },
      850,
      () => {
        setDemoPhaseLabel('Auto-play return…');
        aiTargetRef.current = { x: -2.0, z: 11.6 };
        launchFriendlyShot(
          'player',
          { x: 2.1, y: 1.02, z: -11.95 },
          { x: -1.8, y: 0, z: 8.6 },
          { x: -2.0, y: 1.0, z: 11.6 },
          920,
          () => {
            setDemoPhaseLabel('Short ball — your turn next!');
            playerTargetRef.current = { x: 1.35, z: -10.8 };
            launchFriendlyShot(
              'ai',
              { x: -2.0, y: 1.02, z: 11.6 },
              { x: 1.2, y: 0, z: -7.2 },
              { x: 1.35, y: 1.02, z: -10.8 },
              940,
              () => {
                setAutoFlowStage('paused_for_user');
                soundEngine.playTick(false);
                setDemoPhaseLabel('Paused — your turn');
                setDemoFeedback('Rally paused for your decision.');
              }
            );
          }
        );
      }
    );
  };

  // --- Lesson 2: React Using Statistics ---
  const handleTryReactStats = (zone: ServeZone) => {
    clearScheduled();
    const r = Math.random();
    const actualZone: ServeZone = r < 0.46 ? 'down_the_t' : r < 0.68 ? 'middle' : 'out_wide';

    const xOf = (z: ServeZone) => (z === 'down_the_t' ? 0.65 : z === 'middle' ? 2.15 : 3.85);
    const labelOf = (z: ServeZone) =>
      z === 'down_the_t' ? 'Left (46%)' : z === 'middle' ? 'Middle (22%)' : 'Right (32%)';

    const chosenX = xOf(zone);
    const actualX = xOf(actualZone);
    const matched = zone === actualZone;

    playerTargetRef.current = { x: matched || zone === 'middle' ? actualX : chosenX, z: -11.95 };
    setDemoPhaseLabel(`Picked ${labelOf(zone)}`);

    launchFriendlyShot(
      'ai',
      { x: -1.05, y: 2.62, z: 11.75 },
      { x: actualX * 0.9, y: 0, z: -5.2 },
      { x: actualX, y: 1.0, z: -11.95 },
      900,
      () => {
        if (matched) {
          setDemoFeedback(`Matched ${labelOf(actualZone)} — you take control.`);
        } else if (zone === 'middle') {
          setDemoFeedback(`Went ${labelOf(actualZone)} — Middle still covers both sides.`);
        } else {
          setDemoFeedback(`Went ${labelOf(actualZone)} — wrong side misses.`);
        }
      }
    );
  };

  // --- Lesson 3: Dictate Speed & Direction (Groundstroke / Return / Serve) ---
  const handleTryDictate = (lane: 'left' | 'middle' | 'right') => {
    clearScheduled();
    const dir: ShotDirection | ServeZone =
      dictateKind === 'serve'
        ? lane === 'left'
          ? 'out_wide'
          : lane === 'middle'
            ? 'middle'
            : 'down_the_t'
        : lane === 'left'
          ? 'crosscourt'
          : lane === 'middle'
            ? 'middle'
            : 'down_the_line';

    const err = getShotErrorChance(
      dictateKind,
      demoSpeed,
      dir,
      dictateKind === 'return' ? 'standard' : undefined
    );

    const isServe = dictateKind === 'serve';
    const isVolley = dictateKind === 'volley';
    const startPos: Vec3 = isServe
      ? { x: 1.05, y: 2.65, z: -11.75 }
      : isVolley
        ? { x: 0.9, y: 1.32, z: -2.85 }
        : { x: 1.4, y: 1.02, z: -11.6 };
    const targetX = isServe
      ? lane === 'left'
        ? -3.5
        : lane === 'middle'
          ? -2.0
          : -0.55
      : lane === 'left'
        ? -3.3
        : lane === 'middle'
          ? 0.0
          : 3.3;
    const bounceZ = isServe ? 5.1 : isVolley ? 5.4 : 8.8;
    const speedDur = isVolley
      ? demoSpeed === 'fast'
        ? 560
        : 840
      : demoSpeed === 'fast'
        ? 760
        : 1120;

    // If aiming Middle, AI visibly moves cleanly into position to react back!
    aiTargetRef.current = {
      x: lane === 'middle' ? targetX : targetX * 0.52,
      z: isServe ? 12.0 : isVolley ? 10.6 : 11.4,
    };
    setDemoPhaseLabel(
      `${demoSpeed === 'fast' ? 'Fast' : 'Slow'} ${isVolley ? 'Volley ' : ''}→ ${lane.toUpperCase()} (${err.errorPct}% err)`
    );

    launchFriendlyShot(
      'player',
      startPos,
      { x: targetX, y: 0, z: bounceZ },
      { x: targetX * 1.08, y: 1.0, z: isVolley ? 11.2 : 11.9 },
      speedDur,
      () => {
        if (isVolley) {
          setDemoFeedback(
            lane === 'middle'
              ? `Volley Middle (${err.errorPct}% err) — safer, opponent can react or lob.`
              : `${demoSpeed === 'fast' ? 'Fast' : 'Slow'} Volley ${lane} (${err.errorPct}% err) — punches into open court.`
          );
        } else if (lane === 'middle') {
          setDemoFeedback(`Middle (${err.errorPct}% err) — safer, opponent can react.`);
        } else {
          setDemoFeedback(
            `${demoSpeed === 'fast' ? 'Fast' : 'Slow'} ${lane} (${err.errorPct}% err) — stretches opponent.`
          );
        }
      },
      isVolley ? 1.55 : undefined
    );
  };

  const handleRepeatStep = () => {
    setRepeatVersion((v) => v + 1);
  };

  const handleUnderstoodNext = () => {
    setCompletedIndices((prev) => (prev.includes(lessonIndex) ? prev : [...prev, lessonIndex]));
    if (isLastLesson) {
      onFinish();
    } else {
      setLessonIndex((i) => i + 1);
    }
  };

  // Precomputed live error numbers for Lesson 3
  const dictateLeftErr = getShotErrorChance(
    dictateKind,
    demoSpeed,
    dictateKind === 'serve' ? 'out_wide' : 'crosscourt',
    dictateKind === 'return' ? 'standard' : undefined
  );
  const dictateMidErr = getShotErrorChance(
    dictateKind,
    demoSpeed,
    'middle',
    dictateKind === 'return' ? 'standard' : undefined
  );
  const dictateRightErr = getShotErrorChance(
    dictateKind,
    demoSpeed,
    dictateKind === 'serve' ? 'down_the_t' : 'down_the_line',
    dictateKind === 'return' ? 'standard' : undefined
  );

  return (
    <div
      className="min-h-dvh desktop-viewport-lock bg-[#111715] text-white flex flex-col select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Clean Top Bar */}
      <header className="w-full border-b border-white/10 bg-[#141C19] shrink-0 pt-safe">
        <div className="max-w-[1320px] mx-auto px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToWelcome}
              className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <span className="text-white/25" aria-hidden="true">
              /
            </span>
            <span className="text-xs sm:text-sm font-semibold tracking-tight text-white whitespace-nowrap truncate">
              App Guide
            </span>
          </div>

          <button
            type="button"
            onClick={onFinish}
            className="min-h-[36px] inline-flex items-center text-xs font-medium text-white/75 hover:text-[#DCF218] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Skip
          </button>
        </div>
      </header>

      {/* Topic Step Bar */}
      <div className="w-full border-b border-white/10 bg-[#121916] shrink-0">
        <nav
          aria-label="Tutorial topics"
          className="max-w-[1320px] mx-auto px-3 sm:px-6 py-1.5 sm:py-2 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar"
        >
          {LESSONS.map((item, idx) => {
            const active = idx === lessonIndex;
            const done = completedIndices.includes(idx);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setLessonIndex(idx)}
                className={`px-2.5 sm:px-3 py-1.5 min-h-[34px] rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#DCF218] text-[#111715] font-semibold'
                    : done
                      ? 'text-emerald-300 bg-white/[0.04] hover:bg-white/10'
                      : 'text-white/60 hover:text-white hover:bg-white/5'
                }`}
              >
                <span className="font-mono text-[11px] tabular-nums">{item.number}</span>
                <span>{item.shortTitle}</span>
                {done && !active && <Check className="w-3 h-3" />}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Main 2-Zone Learning Workspace */}
      <main className="flex-1 min-h-0 max-w-[1320px] w-full mx-auto px-3 sm:px-6 py-2.5 sm:py-3.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4">
        {/* Left Zone (7 cols): Live Friendly Court + Interactive Controls */}
        <section className="lg:col-span-7 flex flex-col min-h-0 gap-2.5 sm:gap-3">
          <div className="relative h-[44dvh] min-h-[230px] max-h-[420px] lg:h-auto lg:max-h-none lg:flex-1 lg:min-h-[260px] rounded-lg overflow-hidden bg-[#0E1412] border border-white/10 flex flex-col">
            <div className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[#141C19]/90 border-b border-white/10 flex items-center justify-between gap-2 sm:gap-3 text-[11px] sm:text-xs shrink-0">
              <span className="text-white/90 font-medium truncate">{demoPhaseLabel}</span>
              <span className="font-mono text-[10px] sm:text-[11px] text-[#DCF218] tabular-nums whitespace-nowrap shrink-0">
                {lesson.number} / 0{LESSONS.length}
              </span>
            </div>

            <div className="relative flex-1 min-h-[190px] sm:min-h-[200px]">
              <canvas
                ref={canvasRef}
                aria-label="Interactive friendly tennis simulation court"
                className="w-full h-full block"
              />

              {/* Contextual Feedback Bar */}
              {demoFeedback && (
                <div className="absolute bottom-2 left-2.5 right-2.5 sm:bottom-3 sm:left-4 sm:right-4 bg-[#141E1A]/95 border border-[#DCF218]/40 rounded-md px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs text-white/95">
                  {demoFeedback}
                </div>
              )}
            </div>
          </div>

          {/* Interactive Practice Dock Below Court */}
          <div className="rounded-lg bg-[#16201C] border border-white/10 p-2.5 sm:p-3 shrink-0 space-y-2">
            {/* Mobile-Only One-Hand Grip Alignment Selector (synced with Match View) */}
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

            {/* Lesson 1 Controls: Auto-Play -> User Choice Demo */}
            {lesson.id === 'auto_flow' && (
              <div className={`${thumbPadAlignClass} flex items-center justify-between gap-2`}>
                <button
                  type="button"
                  onClick={handleWatchAutoFlow}
                  disabled={autoFlowStage === 'rallying'}
                  className={`w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold transition-colors touch-manipulation whitespace-nowrap ${
                    autoFlowStage === 'rallying'
                      ? 'bg-white/10 text-white/40 cursor-not-allowed'
                      : 'bg-[#DCF218] hover:bg-[#CBE014] text-[#111715] cursor-pointer'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  {autoFlowStage === 'rallying'
                    ? 'Playing Demo…'
                    : autoFlowStage === 'paused_for_user'
                      ? 'Replay Demo'
                      : 'Play Demo'}
                </button>
              </div>
            )}

            {/* Lesson 2 Controls: React Using Statistics */}
            {lesson.id === 'react_stats' && (
              <div className={thumbPadAlignClass}>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {(
                    [
                      { zone: 'down_the_t' as ServeZone, arrow: '↙', label: 'Left', shortLabel: 'Left', pct: 46, note: 'Favorite target' },
                      { zone: 'middle' as ServeZone, arrow: '↓', label: 'Middle', shortLabel: 'Mid', pct: 22, note: 'Can react both' },
                      { zone: 'out_wide' as ServeZone, arrow: '↘', label: 'Right', shortLabel: 'Right', pct: 32, note: 'Wide angle' },
                    ] as const
                  ).map((item, idx) => (
                    <button
                      key={item.zone}
                      type="button"
                      onMouseEnter={() => setHoverZone(item.zone)}
                      onMouseLeave={() => setHoverZone(null)}
                      onClick={() => handleTryReactStats(item.zone)}
                      className={`min-h-[60px] sm:min-h-0 sm:h-12 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border text-center sm:text-left flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-[colors,transform] duration-75 active:scale-[0.95] touch-manipulation cursor-pointer ${
                        item.pct === 46
                          ? 'bg-[#21332C] border-[#DCF218]/75 text-white hover:bg-[#DCF218] hover:text-[#111715] active:bg-[#DCF218] active:text-[#111715]'
                          : 'bg-[#1D2A25] border-white/20 text-white hover:bg-[#DCF218] hover:text-[#111715] active:bg-[#DCF218] active:text-[#111715]'
                      }`}
                    >
                      <span className="sm:hidden text-lg leading-none" aria-hidden="true">
                        {item.arrow}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] sm:text-sm font-semibold truncate">
                          <span className="hidden sm:inline">{item.arrow} {item.label}</span>
                          <span className="sm:hidden">{item.shortLabel}</span>
                        </div>
                        <div className="font-mono text-[10px] opacity-80 tabular-nums truncate">
                          <span className="sm:hidden">{item.pct}%</span>
                          <span className="hidden sm:inline">
                            Opp {item.pct}% · {item.note}
                          </span>
                        </div>
                      </div>
                      <span className="hidden sm:inline font-mono text-[11px] opacity-60">[{idx + 1}]</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Lesson 3 Controls: Dictate Speed & Direction with Live Error % */}
            {lesson.id === 'dictate_speed_dir' && (
              <div className="space-y-2 sm:space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2">
                  {/* Shot Type Switcher: Groundstroke / Return / Serve / Volley */}
                  <div className="grid grid-cols-4 sm:flex items-center gap-1 bg-black/30 p-1 rounded-md w-full sm:w-auto">
                    {(
                      [
                        { id: 'groundstroke' as ShotContextKind, label: 'Groundstroke', shortLabel: 'Stroke' },
                        { id: 'return' as ShotContextKind, label: 'Return', shortLabel: 'Return' },
                        { id: 'serve' as ShotContextKind, label: 'Serve', shortLabel: 'Serve' },
                        { id: 'volley' as ShotContextKind, label: 'Volley', shortLabel: 'Volley' },
                      ] as const
                    ).map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => setDictateKind(k.id)}
                        className={`px-2 sm:px-2.5 py-1.5 sm:py-1 rounded text-[11px] sm:text-xs font-medium transition-colors touch-manipulation cursor-pointer whitespace-nowrap text-center ${
                          dictateKind === k.id
                            ? 'bg-white text-[#111715] font-semibold'
                            : 'text-white/65 hover:text-white'
                        }`}
                      >
                        <span className="hidden sm:inline">{k.label}</span>
                        <span className="sm:hidden">{k.shortLabel}</span>
                      </button>
                    ))}
                  </div>

                  {/* Speed Switcher: Fast / Slow */}
                  <div className={`grid grid-cols-2 sm:flex items-center gap-1 bg-black/30 p-1 rounded-md ${thumbPadAlignClass} sm:w-auto`}>
                    <button
                      type="button"
                      onClick={() => setDemoSpeed('fast')}
                      className={`min-h-[36px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 sm:py-1 rounded text-[11px] sm:text-xs font-semibold transition-colors touch-manipulation cursor-pointer whitespace-nowrap text-center ${
                        demoSpeed === 'fast'
                          ? 'bg-[#DCF218] text-[#111715]'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      <span className="hidden sm:inline">Fast (Higher err)</span>
                      <span className="sm:hidden">Fast · Riskier</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDemoSpeed('slow')}
                      className={`min-h-[36px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 sm:py-1 rounded text-[11px] sm:text-xs font-semibold transition-colors touch-manipulation cursor-pointer whitespace-nowrap text-center ${
                        demoSpeed === 'slow'
                          ? 'bg-white text-[#111715]'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      <span className="hidden sm:inline">Slow (Safer)</span>
                      <span className="sm:hidden">Slow · Safer</span>
                    </button>
                  </div>
                </div>

                <div className={thumbPadAlignClass}>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                    {(
                      [
                        {
                          lane: 'left' as const,
                          arrow: '↖',
                          label: 'Left',
                          shortLabel: 'Left',
                          dir: 'crosscourt' as ShotDirection,
                          zone: 'out_wide' as ServeZone,
                          err: dictateLeftErr,
                        },
                        {
                          lane: 'middle' as const,
                          arrow: '↑',
                          label: 'Middle',
                          shortLabel: 'Mid',
                          dir: 'middle' as ShotDirection,
                          zone: 'middle' as ServeZone,
                          err: dictateMidErr,
                        },
                        {
                          lane: 'right' as const,
                          arrow: '↗',
                          label: 'Right',
                          shortLabel: 'Right',
                          dir: 'down_the_line' as ShotDirection,
                          zone: 'down_the_t' as ServeZone,
                          err: dictateRightErr,
                        },
                      ] as const
                    ).map((item, idx) => (
                      <button
                        key={item.lane}
                        type="button"
                        onMouseEnter={() => {
                          if (dictateKind === 'serve') setHoverZone(item.zone);
                          else setHoverDir(item.dir);
                        }}
                        onMouseLeave={() => {
                          setHoverZone(null);
                          setHoverDir(null);
                        }}
                        onClick={() => handleTryDictate(item.lane)}
                        className="min-h-[60px] sm:min-h-0 sm:h-12 px-1.5 sm:px-3 py-1.5 sm:py-0 rounded-lg sm:rounded-md border border-emerald-400/55 bg-[#1D2D27] hover:bg-[#DCF218] hover:text-[#111715] active:bg-[#DCF218] active:text-[#111715] active:scale-[0.95] text-white text-center sm:text-left flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-0.5 sm:gap-2 transition-[colors,transform] duration-75 touch-manipulation cursor-pointer"
                      >
                        <span className="sm:hidden text-lg leading-none" aria-hidden="true">
                          {item.arrow}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] sm:text-sm font-semibold truncate">
                            <span className="hidden sm:inline">{item.arrow} {item.label}</span>
                            <span className="sm:hidden">{item.shortLabel}</span>
                          </div>
                          <div className="font-mono text-[10px] opacity-80 tabular-nums truncate">
                            <span className="sm:hidden">{item.err.errorPct}% err</span>
                            <span className="hidden sm:inline">
                              {item.err.errorPct}% err · {item.err.isMiddle ? 'Opponent can react' : 'Corner'}
                            </span>
                          </div>
                        </div>
                        <span className="hidden sm:inline font-mono text-[11px] opacity-60">[{idx + 1}]</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

          </div>
        </section>

        {/* Right Zone (5 cols): Minimal Plain Key Points & Navigation */}
        <aside className="lg:col-span-5 flex flex-col justify-between rounded-lg bg-[#16201C] border border-white/10 p-3.5 sm:p-5 min-h-0">
          <div className="min-h-0">
            <div className="text-[11px] text-[#DCF218] font-mono tabular-nums">
              {lesson.number} / 0{LESSONS.length}
            </div>

            <h1 className="mt-1 text-lg sm:text-xl font-semibold tracking-tight text-white">
              {lesson.title}
            </h1>

            {/* Plain Key Points */}
            <ul className="mt-3 sm:mt-4 space-y-2.5 border-t border-white/10 pt-3 sm:pt-4">
              {lesson.keyPoints.map((point) => (
                <li
                  key={point}
                  className="flex items-start gap-2 text-xs sm:text-sm text-white/85 leading-snug"
                >
                  <span className="text-[#DCF218] font-bold shrink-0" aria-hidden="true">
                    ·
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Replay / Previous / Next Controls */}
          <div className="mt-4 pt-3 border-t border-white/10 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleRepeatStep}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-white/20 bg-white/5 hover:bg-white/10 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Replay
              </button>

              {lessonIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setLessonIndex((i) => Math.max(0, i - 1))}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-md text-xs font-medium text-white/65 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleUnderstoodNext}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-md bg-[#DCF218] hover:bg-[#CBE014] text-[#111715] text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="truncate">
                {isLastLesson
                  ? 'Select Opponents'
                  : `Next: ${LESSONS[lessonIndex + 1].shortTitle}`}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </aside>
      </main>
    </div>
  );
}
