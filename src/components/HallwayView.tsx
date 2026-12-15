import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  LayoutGrid,
  Play,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { HALLWAY_CHAMPIONS, type HallwayChampion } from '../data/champions';
import { prepareHDCanvas } from '../game/courtRenderer';
import {
  HALL_INTRO_DURATION_MS,
  renderHallOpeningAnimation,
} from '../game/hallIntroRenderer';
import {
  hitTestHallwayPortrait,
  renderChampionSelfieCard,
  renderHallwayFrame,
  SELFIE_DIMENSION_OPTIONS,
  type SelfieFormat,
} from '../game/hallwayRenderer';

interface HallwayViewProps {
  onBack: () => void;
  onPlayChampion: (champion: HallwayChampion) => void;
  onOpenHallOfRacquets?: () => void;
}

export function HallwayView({
  onBack,
  onPlayChampion,
  onOpenHallOfRacquets,
}: HallwayViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [sliderValue, setSliderValue] = useState(0);
  const [isShutterFlashing, setIsShutterFlashing] = useState(false);

  // Quick Player Finder & Portrait Bio state
  const [showPlayerFinder, setShowPlayerFinder] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [socialFilter, setSocialFilter] = useState<'all' | 'social'>('all');
  const [inspectedChampion, setInspectedChampion] = useState<HallwayChampion | null>(null);
  const [isHoveringPortrait, setIsHoveringPortrait] = useState(false);

  // Social Media Selfie Studio state (pure text-free portrait + gear photo)
  const [showSelfieModal, setShowSelfieModal] = useState(false);
  const [selfieFormat, setSelfieFormat] = useState<SelfieFormat>('story');
  const [selfieDataUrl, setSelfieDataUrl] = useState<string>('');
  const [selfieFeedback, setSelfieFeedback] = useState<string | null>(null);
  const [capturedTimeMs, setCapturedTimeMs] = useState<number>(950);

  // Smooth 60fps walking camera refs
  const cameraPosRef = useRef(0);
  const targetPosRef = useRef(0);
  const walkVelocityRef = useRef(0);
  const walkPhaseRef = useRef(0);
  const animTimeRef = useRef(0);
  const isScrubbingRef = useRef(false);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    startPos: number;
    moved: boolean;
  } | null>(null);
  const reducedMotionRef = useRef(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [introActive, setIntroActive] = useState(!reducedMotionRef.current);
  const introActiveRef = useRef(!reducedMotionRef.current);
  const introElapsedRef = useRef(0);

  const skipIntro = useCallback(() => {
    if (!introActiveRef.current) return;
    introActiveRef.current = false;
    introElapsedRef.current = HALL_INTRO_DURATION_MS;
    setIntroActive(false);
  }, []);

  const maxIdx = HALLWAY_CHAMPIONS.length - 1;
  const activeChampion = useMemo(
    () => HALLWAY_CHAMPIONS[activeIndex] ?? HALLWAY_CHAMPIONS[0],
    [activeIndex]
  );

  const activeDimension = useMemo(
    () =>
      SELFIE_DIMENSION_OPTIONS.find((opt) => opt.id === selfieFormat) ??
      SELFIE_DIMENSION_OPTIONS[0],
    [selfieFormat]
  );

  const championsWithSocialCount = useMemo(
    () => HALLWAY_CHAMPIONS.filter((c) => c.socials.length > 0).length,
    []
  );

  const filteredChampions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return HALLWAY_CHAMPIONS.filter((c) => {
      if (socialFilter === 'social' && c.socials.length === 0) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q);
    });
  }, [searchQuery, socialFilter]);

  const goToIndex = useCallback(
    (nextIdx: number, instantJump = false) => {
      const clamped = Math.max(0, Math.min(maxIdx, Math.round(nextIdx)));
      targetPosRef.current = clamped;
      if (instantJump && Math.abs(cameraPosRef.current - clamped) > 6) {
        // Jump nearby and smoothly walk the final 2 alcoves so long jumps feel responsive yet grounded
        cameraPosRef.current = clamped + (cameraPosRef.current < clamped ? -2.2 : 2.2);
      }
      setActiveIndex(clamped);
      setSliderValue(clamped);
    },
    [maxIdx]
  );

  // Keyboard navigation (Left/Right arrows to walk down the hallway, Esc to close modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (introActiveRef.current) {
        if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          skipIntro();
        }
        return;
      }
      if (showSelfieModal || showPlayerFinder || inspectedChampion) {
        if (e.key === 'Escape') {
          setShowSelfieModal(false);
          setShowPlayerFinder(false);
          setInspectedChampion(null);
        }
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToIndex(Math.round(targetPosRef.current) + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToIndex(Math.round(targetPosRef.current) - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToIndex, inspectedChampion, showPlayerFinder, showSelfieModal, skipIntro]);

  // 60fps First-Person Walking Hallway Animation Loop (O(1) constant render time for all 200 players)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.min(50, Math.max(1, now - lastTs));
      const dtSec = dtMs / 1000;
      lastTs = now;
      animTimeRef.current += dtMs;

      // Smooth spring-damped walking transition down the corridor
      const prevPos = cameraPosRef.current;
      const diff = targetPosRef.current - prevPos;
      const followRate = isScrubbingRef.current ? 18 : 7.5;
      const alpha = 1 - Math.exp(-followRate * dtSec);

      if (Math.abs(diff) < 0.0008 && !isScrubbingRef.current) {
        cameraPosRef.current = targetPosRef.current;
        walkVelocityRef.current *= Math.exp(-14 * dtSec);
      } else {
        cameraPosRef.current = prevPos + diff * alpha;
        const instantVel = (cameraPosRef.current - prevPos) / Math.max(0.008, dtSec);
        walkVelocityRef.current = walkVelocityRef.current * 0.72 + instantVel * 0.28;
      }

      // Advance natural walking stride phase proportionally to corridor travel
      walkPhaseRef.current += Math.min(0.45, Math.abs(cameraPosRef.current - prevPos) * 7.2);

      const nearest = Math.max(0, Math.min(maxIdx, Math.round(cameraPosRef.current)));
      setActiveIndex((prev) => (prev === nearest ? prev : nearest));

      const canvas = canvasRef.current;
      if (canvas) {
        const prepared = prepareHDCanvas(canvas);
        if (prepared) {
          const drawLiveHallway = () => {
            renderHallwayFrame(prepared.ctx, prepared.width, prepared.height, {
              cameraPos: cameraPosRef.current,
              walkVelocity: walkVelocityRef.current,
              walkPhase: walkPhaseRef.current,
              animTimeMs: animTimeRef.current,
              reducedMotion: reducedMotionRef.current,
            });
          };

          if (introActiveRef.current) {
            introElapsedRef.current += dtMs;
            const progress = Math.min(1, introElapsedRef.current / HALL_INTRO_DURATION_MS);
            renderHallOpeningAnimation(
              prepared.ctx,
              prepared.width,
              prepared.height,
              progress,
              'champions',
              drawLiveHallway
            );
            if (progress >= 1) {
              introActiveRef.current = false;
              setIntroActive(false);
            }
          } else {
            drawLiveHallway();
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [maxIdx]);

  // Regenerate text-free social media photo whenever dimension changes
  useEffect(() => {
    if (!showSelfieModal) return;
    const url = renderChampionSelfieCard(activeChampion, capturedTimeMs, selfieFormat);
    setSelfieDataUrl(url);
  }, [activeChampion, capturedTimeMs, selfieFormat, showSelfieModal]);

  // Touch/Mouse horizontal swipe on the hallway canvas (and click-portrait to learn more)
  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (introActiveRef.current) {
      skipIntro();
      return;
    }
    if (showSelfieModal || showPlayerFinder || inspectedChampion) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    isScrubbingRef.current = true;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startPos: targetPosRef.current,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    const drag = dragStartRef.current;
    if (!drag) {
      setIsHoveringPortrait(hitTestHallwayPortrait(localX, localY, rect.width, rect.height));
      return;
    }

    const dx = Math.abs(e.clientX - drag.x);
    const dy = Math.abs(e.clientY - drag.y);
    if (dx > 8 || dy > 8) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const width = Math.max(300, window.innerWidth);
    const deltaNorm = (drag.x - e.clientX) / (width * 0.58);
    const nextPos = Math.max(0, Math.min(maxIdx, drag.startPos + deltaNorm));
    targetPosRef.current = nextPos;
    setSliderValue(nextPos);
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragStartRef.current;
    if (!drag) return;
    dragStartRef.current = null;
    isScrubbingRef.current = false;

    if (!drag.moved) {
      const rect = e.currentTarget.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      if (hitTestHallwayPortrait(localX, localY, rect.width, rect.height)) {
        const currentIdx = Math.max(0, Math.min(maxIdx, Math.round(cameraPosRef.current)));
        goToIndex(currentIdx);
        setInspectedChampion(HALLWAY_CHAMPIONS[currentIdx] ?? activeChampion);
        return;
      }
    }

    const snapped = Math.max(0, Math.min(maxIdx, Math.round(targetPosRef.current)));
    goToIndex(snapped);
  };

  // Slider scrubbing handler (glides smoothly across all 200 champions)
  const handleSliderChange = (rawValue: number) => {
    isScrubbingRef.current = true;
    targetPosRef.current = rawValue;
    setSliderValue(rawValue);
  };

  const handleSliderRelease = () => {
    isScrubbingRef.current = false;
    const snapped = Math.max(0, Math.min(maxIdx, Math.round(targetPosRef.current)));
    goToIndex(snapped);
  };

  // Capture crisp text-free photo of portrait + gear table
  const handleCaptureSelfie = () => {
    const snapped = Math.max(0, Math.min(maxIdx, Math.round(cameraPosRef.current)));
    goToIndex(snapped);

    setCapturedTimeMs(animTimeRef.current);
    setSelfieFeedback(null);
    setIsShutterFlashing(true);
    window.setTimeout(() => {
      setIsShutterFlashing(false);
      setShowSelfieModal(true);
    }, 130);
  };

  const handleDownloadSelfie = () => {
    if (!selfieDataUrl) return;
    const link = document.createElement('a');
    link.href = selfieDataUrl;
    link.download = `${activeChampion.id}-${activeDimension.ratio.replace(':', 'x')}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setSelfieFeedback('Photo downloaded! Ready to upload to social media.');
  };

  const handleShareSelfie = async () => {
    if (!selfieDataUrl) return;
    setSelfieFeedback(null);

    try {
      const response = await fetch(selfieDataUrl);
      const blob = await response.blob();
      const filename = `${activeChampion.id}-${activeDimension.ratio.replace(':', 'x')}.png`;
      const file = new File([blob], filename, { type: 'image/png' });
      const shareData: ShareData = {
        files: [file],
      };

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare(shareData)
      ) {
        await navigator.share(shareData);
        setSelfieFeedback('Shared from your device!');
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
    }

    handleDownloadSelfie();
  };

  return (
    <div
      className="fixed inset-0 h-dvh w-screen overflow-hidden bg-[#0C1210] text-[#F4F6F4] select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Full-Viewport 60fps First-Person Hallway of Champions Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        className={`absolute inset-0 w-full h-full block touch-none ${
          isHoveringPortrait ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Brief Camera Shutter Flash on Selfie Capture */}
      {isShutterFlashing && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 bg-white/80 transition-opacity duration-150"
        />
      )}

      {/* Subtle Skip Control During Cinematic Entrance Animation */}
      {introActive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] px-4 flex items-center justify-between gap-3">
          <div className="bg-[#0D1412]/72 backdrop-blur-md border border-white/12 rounded-lg px-3 py-1.5 shadow-lg">
            <span className="text-xs font-medium tracking-tight text-[#F5E4AE]">
              Entering Hall of Champions
            </span>
          </div>
          <button
            type="button"
            onClick={skipIntro}
            className="pointer-events-auto min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0D1412]/78 hover:bg-[#16231F] backdrop-blur-md border border-white/18 text-xs font-medium text-white/90 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            Skip Intro
          </button>
        </div>
      )}

      {/* Top Minimal Architectural Gallery Header */}
      <header
        className={`pointer-events-none absolute top-0 inset-x-0 z-20 pt-safe px-2.5 sm:px-4 py-2 flex items-center justify-between gap-2 transition-opacity duration-500 ${
          introActive ? 'opacity-0 invisible' : 'opacity-100 visible'
        }`}
      >
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-3 bg-[#0D1412]/78 backdrop-blur-md border border-white/12 rounded-lg px-2.5 sm:px-3.5 py-1.5 shadow-lg min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Home"
            className="inline-flex items-center justify-center gap-1 min-h-[32px] min-w-[32px] sm:min-w-0 text-xs font-medium text-white/80 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Home</span>
          </button>

          <span className="w-px h-4 bg-white/15 shrink-0" aria-hidden="true" />

          <span className="font-semibold tracking-tight text-xs sm:text-sm text-white whitespace-nowrap truncate">
            Hallway of Champions
          </span>
        </div>

        {/* Right Actions: Hall of Racquets + Find Legend + Play Tiebreak */}
        <div className="pointer-events-auto flex items-center gap-1.5 bg-[#0D1412]/78 backdrop-blur-md border border-white/12 rounded-lg p-1 shadow-lg shrink-0">
          {onOpenHallOfRacquets && (
            <button
              type="button"
              onClick={onOpenHallOfRacquets}
              aria-label="Open Hall of Racquets"
              className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-md text-white/85 hover:text-white hover:bg-white/10 text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[#D8C284]" />
              <span className="hidden md:inline">Hall of Racquets</span>
              <span className="md:hidden">Racquets</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setShowPlayerFinder(true);
            }}
            aria-label="Find a player in the Hallway of Champions"
            className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-md text-white/85 hover:text-white hover:bg-white/10 text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Find Player</span>
          </button>

          <button
            type="button"
            onClick={() => onPlayChampion(activeChampion)}
            className="min-h-[36px] px-3 sm:px-3.5 py-1.5 rounded-md bg-[#1E4D3B] hover:bg-[#25604A] text-white text-xs sm:text-[13px] font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-[#DCF218] fill-current" />
            <span>Play Tiebreak</span>
          </button>
        </div>
      </header>

      {/* Bottom Floating Hallway Navigation: Simple Player Name + Portrait Hint + Slide Bar + Selfie Action */}
      <footer
        className={`pointer-events-none absolute bottom-0 inset-x-0 z-20 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] sm:pb-4 px-2.5 sm:px-4 transition-opacity duration-500 ${
          introActive ? 'opacity-0 invisible' : 'opacity-100 visible'
        }`}
      >
        <div className="pointer-events-auto max-w-2xl mx-auto bg-[#0D1412]/84 backdrop-blur-md border border-white/12 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 shadow-2xl">
          {/* Simple Player Name & Position Counter */}
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-sm sm:text-[15px] font-semibold tracking-tight text-white truncate">
              {activeChampion.name}
            </span>

            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setShowPlayerFinder(true);
              }}
              className="font-mono text-[11px] text-[#DCF218]/90 hover:text-[#DCF218] tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeIndex + 1} / {HALLWAY_CHAMPIONS.length}
            </button>
          </div>

          <div className="mb-2 flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setInspectedChampion(activeChampion)}
              className="text-[11px] sm:text-xs text-[#D8C284] hover:text-[#F5E4AE] transition-colors text-left cursor-pointer"
            >
              Tap portrait for champion bio
            </button>

            {activeChampion.socials.length > 0 && (
              <div className="flex items-center gap-2 text-[11px] sm:text-xs shrink-0">
                {activeChampion.socials.map((social, idx) => (
                  <span key={social.url} className="inline-flex items-center gap-2">
                    {idx > 0 && (
                      <span className="text-white/25" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <a
                      href={social.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-white/80 hover:text-[#DCF218] transition-colors whitespace-nowrap"
                    >
                      <span>{social.label}</span>
                      <ExternalLink className="w-2.5 h-2.5 opacity-70 shrink-0" />
                    </a>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Interactive Walk Slide Control + Selfie Button */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => goToIndex(activeIndex - 1)}
              disabled={activeIndex <= 0}
              aria-label="Walk to previous player portrait"
              className="min-h-[42px] min-w-[40px] rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Smooth Hallway Slide Bar across all 200 players */}
            <div className="flex-1 flex items-center min-w-0">
              <label htmlFor="hallway-walk-slider" className="sr-only">
                Slide along the Hallway of Champions portraits
              </label>
              <input
                id="hallway-walk-slider"
                type="range"
                min={0}
                max={maxIdx}
                step={0.05}
                value={sliderValue}
                onChange={(e) => handleSliderChange(Number(e.target.value))}
                onPointerUp={handleSliderRelease}
                onTouchEnd={handleSliderRelease}
                onKeyUp={handleSliderRelease}
                className="w-full h-2 accent-[#DCF218] bg-white/18 rounded-lg cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={() => goToIndex(activeIndex + 1)}
              disabled={activeIndex >= maxIdx}
              aria-label="Walk to next player portrait"
              className="min-h-[42px] min-w-[40px] rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {/* Primary Selfie Button: Pure Portrait + Gear Table Photo */}
            <button
              type="button"
              onClick={handleCaptureSelfie}
              className="min-h-[42px] px-3.5 sm:px-4 rounded-lg bg-[#DCF218] hover:bg-[#cde312] active:scale-[0.98] text-[#111715] text-xs sm:text-sm font-semibold transition-[colors,transform] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>Selfie</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Quick Player Finder Modal (Jump to any of the 200 Champions) */}
      {showPlayerFinder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="player-finder-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => setShowPlayerFinder(false)}
        >
          <div
            className="w-full max-w-md max-h-[84dvh] flex flex-col rounded-xl bg-[#131C19] border border-white/15 text-[#F4F6F4] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
              <h2
                id="player-finder-title"
                className="text-base font-semibold tracking-tight text-white"
              >
                Hallway Directory ({HALLWAY_CHAMPIONS.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowPlayerFinder(false)}
                aria-label="Close directory"
                className="p-2 -m-1 text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-white/10 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-white/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search player name..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-lg bg-black/40 border border-white/15 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#DCF218]"
                />
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/40">
                <button
                  type="button"
                  onClick={() => setSocialFilter('all')}
                  className={`min-h-[36px] px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    socialFilter === 'all'
                      ? 'bg-[#DCF218] text-[#111715] font-semibold'
                      : 'text-white/75 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  All Champions{' '}
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      socialFilter === 'all' ? 'text-[#111715]/75' : 'text-white/45'
                    }`}
                  >
                    ({HALLWAY_CHAMPIONS.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSocialFilter('social')}
                  className={`min-h-[36px] px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    socialFilter === 'social'
                      ? 'bg-[#DCF218] text-[#111715] font-semibold'
                      : 'text-white/75 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  Social Media{' '}
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      socialFilter === 'social' ? 'text-[#111715]/75' : 'text-white/45'
                    }`}
                  >
                    ({championsWithSocialCount})
                  </span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.07]">
              {filteredChampions.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-white/55">
                  No player matched &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                filteredChampions.map((champ) => {
                  const isCurrent = champ.index === activeIndex;
                  return (
                    <button
                      key={champ.id}
                      type="button"
                      onClick={() => {
                        setShowPlayerFinder(false);
                        goToIndex(champ.index, true);
                      }}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isCurrent ? 'bg-[#1E4D3B]/45' : 'hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className={`text-sm font-medium truncate ${
                            isCurrent ? 'text-[#DCF218] font-semibold' : 'text-white'
                          }`}
                        >
                          {champ.name}
                        </span>
                        {champ.socials.length > 0 && (
                          <span className="text-[11px] text-[#D8C284] whitespace-nowrap shrink-0">
                            · Social
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-white/45 tabular-nums shrink-0">
                        #{champ.index + 1}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Social Media Selfie Preview & Download Modal (Pure Text-Free Portrait + Gear Photo) */}
      {showSelfieModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="selfie-studio-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => setShowSelfieModal(false)}
        >
          <div
            className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-xl bg-[#131C19] border border-white/15 text-[#F4F6F4] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-white/10">
              <div>
                <h2
                  id="selfie-studio-title"
                  className="text-base font-semibold tracking-tight text-white"
                >
                  {activeChampion.name}
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-white/55 tabular-nums">
                  {activeDimension.ratio} · {activeDimension.width}×{activeDimension.height} PNG
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSelfieModal(false)}
                aria-label="Close selfie modal"
                className="p-2 -m-1 text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {/* 6 Social Media Dimension Options */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-black/40">
                {SELFIE_DIMENSION_OPTIONS.map((dim) => {
                  const selected = selfieFormat === dim.id;
                  return (
                    <button
                      key={dim.id}
                      type="button"
                      onClick={() => setSelfieFormat(dim.id)}
                      className={`min-h-[42px] px-2 py-1.5 rounded-md text-center transition-colors cursor-pointer flex flex-col items-center justify-center ${
                        selected
                          ? 'bg-[#DCF218] text-[#111715]'
                          : 'text-white/75 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      <span className="font-mono text-xs font-semibold leading-tight tabular-nums">
                        {dim.ratio}
                      </span>
                      <span
                        className={`text-[10px] leading-tight mt-0.5 whitespace-nowrap ${
                          selected ? 'text-[#111715]/80 font-medium' : 'text-white/50'
                        }`}
                      >
                        {dim.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Clean Text-Free Photo Preview (Portrait + Gear Only) */}
              <div className="rounded-lg overflow-hidden border border-white/15 bg-[#0A100E] flex items-center justify-center p-2">
                {selfieDataUrl ? (
                  <img
                    src={selfieDataUrl}
                    alt={`${activeChampion.name} portrait and gear display`}
                    referrerPolicy="no-referrer"
                    className="max-h-[44dvh] max-w-full w-auto rounded object-contain shadow-lg"
                  />
                ) : (
                  <div className="h-48 flex items-center justify-center text-xs text-white/50">
                    Preparing photo...
                  </div>
                )}
              </div>

              {selfieFeedback && (
                <p className="text-xs font-medium text-[#DCF218] leading-snug">{selfieFeedback}</p>
              )}

              {/* Download & Social Share Actions */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadSelfie}
                  className="min-h-[44px] px-3 py-2.5 rounded-lg bg-[#DCF218] hover:bg-[#cde312] text-[#111715] text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareSelfie()}
                  className="min-h-[44px] px-3 py-2.5 rounded-lg bg-[#1E4D3B] hover:bg-[#25604A] text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-[#DCF218]" />
                  <span>Share Post</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Champion Bio Modal (2-sentence highlight under 150 chars when clicking the portrait) */}
      {inspectedChampion && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="champion-bio-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => setInspectedChampion(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-[#131C19] border border-white/15 text-[#F4F6F4] p-4 sm:p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2
                id="champion-bio-title"
                className="text-lg font-semibold tracking-tight text-white"
              >
                {inspectedChampion.name}
              </h2>
              <button
                type="button"
                onClick={() => setInspectedChampion(null)}
                aria-label="Close champion summary"
                className="p-2 -m-1 text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-3 text-sm text-white/85 leading-relaxed">
              {inspectedChampion.bio}
            </p>

            {inspectedChampion.socials.length > 0 && (
              <div className="mt-3.5 pt-3 border-t border-white/10">
                <div className="text-[11px] text-white/55 mb-2">Official Social Media</div>
                <div className="flex flex-wrap items-center gap-2">
                  {inspectedChampion.socials.map((social) => (
                    <a
                      key={social.url}
                      href={social.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-white/18 bg-white/[0.04] hover:bg-white/10 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <span>{social.label}</span>
                      <span className="text-white/55">{social.handle}</span>
                      <ExternalLink className="w-3 h-3 text-[#DCF218] shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 pt-3.5 border-t border-white/10 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInspectedChampion(null)}
                className="min-h-[42px] px-3 py-2 rounded-lg border border-white/20 hover:bg-white/10 text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = inspectedChampion;
                  setInspectedChampion(null);
                  onPlayChampion(target);
                }}
                className="min-h-[42px] px-3 py-2 rounded-lg bg-[#DCF218] hover:bg-[#cde312] text-[#111715] text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play Tiebreak</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
