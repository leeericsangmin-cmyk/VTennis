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
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Play,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { HALL_RACQUETS, type HallRacquet } from '../data/racquets';
import { prepareHDCanvas } from '../game/courtRenderer';
import { SELFIE_DIMENSION_OPTIONS, type SelfieFormat } from '../game/hallwayRenderer';
import {
  hitTestRacquetShowcase,
  renderRacquetHallFrame,
  renderRacquetSelfieCard,
} from '../game/racquetHallRenderer';

interface RacquetHallViewProps {
  selectedRacquetId: string | null;
  onSelectRacquet: (racquet: HallRacquet) => void;
  onPlayWithRacquet: (racquet: HallRacquet) => void;
  onOpenHallOfChampions: () => void;
  onBack: () => void;
}

export function RacquetHallView({
  selectedRacquetId,
  onSelectRacquet,
  onPlayWithRacquet,
  onOpenHallOfChampions,
  onBack,
}: RacquetHallViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const initialIdx = useMemo(() => {
    if (!selectedRacquetId) return 0;
    const found = HALL_RACQUETS.findIndex((r) => r.id === selectedRacquetId);
    return found >= 0 ? found : 0;
  }, [selectedRacquetId]);

  const [activeIndex, setActiveIndex] = useState(initialIdx);
  const [sliderValue, setSliderValue] = useState(initialIdx);
  const [isShutterFlashing, setIsShutterFlashing] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectedRacquet, setInspectedRacquet] = useState<HallRacquet | null>(null);
  const [isHoveringShowcase, setIsHoveringShowcase] = useState(false);

  // Social Media Selfie Studio state (pure text-free racquet showcase + plinth photo)
  const [showSelfieModal, setShowSelfieModal] = useState(false);
  const [selfieFormat, setSelfieFormat] = useState<SelfieFormat>('story');
  const [selfieDataUrl, setSelfieDataUrl] = useState<string>('');
  const [selfieFeedback, setSelfieFeedback] = useState<string | null>(null);

  const cameraPosRef = useRef(initialIdx);
  const targetPosRef = useRef(initialIdx);
  const walkVelocityRef = useRef(0);
  const walkPhaseRef = useRef(0);
  const animTimeRef = useRef(0);
  const isScrubbingRef = useRef(false);
  const selectedIdRef = useRef<string | null>(selectedRacquetId);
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

  useEffect(() => {
    selectedIdRef.current = selectedRacquetId;
  }, [selectedRacquetId]);

  const maxIdx = HALL_RACQUETS.length - 1;
  const activeRacquet = useMemo(
    () => HALL_RACQUETS[activeIndex] ?? HALL_RACQUETS[0],
    [activeIndex]
  );

  const activeDimension = useMemo(
    () =>
      SELFIE_DIMENSION_OPTIONS.find((opt) => opt.id === selfieFormat) ??
      SELFIE_DIMENSION_OPTIONS[0],
    [selfieFormat]
  );

  const filteredRacquets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return HALL_RACQUETS;
    return HALL_RACQUETS.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.era.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const goToIndex = useCallback(
    (nextIdx: number, instantJump = false) => {
      const clamped = Math.max(0, Math.min(maxIdx, Math.round(nextIdx)));
      targetPosRef.current = clamped;
      if (instantJump && Math.abs(cameraPosRef.current - clamped) > 5) {
        cameraPosRef.current = clamped + (cameraPosRef.current < clamped ? -2 : 2);
      }
      setActiveIndex(clamped);
      setSliderValue(clamped);
    },
    [maxIdx]
  );

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showDirectory || inspectedRacquet || showSelfieModal) {
        if (e.key === 'Escape') {
          setShowDirectory(false);
          setInspectedRacquet(null);
          setShowSelfieModal(false);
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
  }, [goToIndex, inspectedRacquet, showDirectory, showSelfieModal]);

  // Regenerate text-free social media photo whenever dimension changes
  useEffect(() => {
    if (!showSelfieModal) return;
    const url = renderRacquetSelfieCard(activeRacquet, selfieFormat);
    setSelfieDataUrl(url);
  }, [activeRacquet, selfieFormat, showSelfieModal]);

  // 60fps First-Person Hall of Racquets Animation Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.min(50, Math.max(1, now - lastTs));
      const dtSec = dtMs / 1000;
      lastTs = now;
      animTimeRef.current += dtMs;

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

      walkPhaseRef.current += Math.min(0.45, Math.abs(cameraPosRef.current - prevPos) * 7.2);

      const nearest = Math.max(0, Math.min(maxIdx, Math.round(cameraPosRef.current)));
      setActiveIndex((prev) => (prev === nearest ? prev : nearest));

      const canvas = canvasRef.current;
      if (canvas) {
        const prepared = prepareHDCanvas(canvas);
        if (prepared) {
          renderRacquetHallFrame(prepared.ctx, prepared.width, prepared.height, {
            cameraPos: cameraPosRef.current,
            walkVelocity: walkVelocityRef.current,
            walkPhase: walkPhaseRef.current,
            animTimeMs: animTimeRef.current,
            selectedRacquetId: selectedIdRef.current,
            reducedMotion: reducedMotionRef.current,
          });
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [maxIdx]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (showDirectory || inspectedRacquet || showSelfieModal) return;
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
      setIsHoveringShowcase(hitTestRacquetShowcase(localX, localY, rect.width, rect.height));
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
      if (hitTestRacquetShowcase(localX, localY, rect.width, rect.height)) {
        const currentIdx = Math.max(0, Math.min(maxIdx, Math.round(cameraPosRef.current)));
        goToIndex(currentIdx);
        setInspectedRacquet(HALL_RACQUETS[currentIdx] ?? activeRacquet);
        return;
      }
    }

    const snapped = Math.max(0, Math.min(maxIdx, Math.round(targetPosRef.current)));
    goToIndex(snapped);
  };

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

  // Capture crisp text-free photo of the racquet showcase & surface plinth
  const handleCaptureSelfie = () => {
    const snapped = Math.max(0, Math.min(maxIdx, Math.round(cameraPosRef.current)));
    goToIndex(snapped);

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
    link.download = `${activeRacquet.id}-${activeDimension.ratio.replace(':', 'x')}.png`;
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
      const filename = `${activeRacquet.id}-${activeDimension.ratio.replace(':', 'x')}.png`;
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

  const isCurrentEquipped = selectedRacquetId === activeRacquet.id;

  return (
    <div
      className="fixed inset-0 h-dvh w-screen overflow-hidden bg-[#0C1210] text-[#F4F6F4] select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Full-Viewport 60fps First-Person Hall of Racquets Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        className={`absolute inset-0 w-full h-full block touch-none ${
          isHoveringShowcase ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Brief Camera Shutter Flash on Selfie Capture */}
      {isShutterFlashing && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 bg-white/80 transition-opacity duration-150"
        />
      )}

      {/* Top Minimal Architectural Gallery Header */}
      <header className="pointer-events-none absolute top-0 inset-x-0 z-20 pt-safe px-2.5 sm:px-4 py-2 flex items-center justify-between gap-2">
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
            Hall of Racquets
          </span>
        </div>

        {/* Right Actions: Champions Hall + Directory + Play */}
        <div className="pointer-events-auto flex items-center gap-1.5 bg-[#0D1412]/78 backdrop-blur-md border border-white/12 rounded-lg p-1 shadow-lg shrink-0">
          <button
            type="button"
            onClick={onOpenHallOfChampions}
            className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-md text-white/85 hover:text-white hover:bg-white/10 text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 text-[#D8C284]" />
            <span className="hidden md:inline">Champions</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setShowDirectory(true);
            }}
            aria-label="Find a racquet in the Hall of Racquets"
            className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-md text-white/85 hover:text-white hover:bg-white/10 text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Browse</span>
          </button>

          <button
            type="button"
            onClick={() => onPlayWithRacquet(activeRacquet)}
            className="min-h-[36px] px-3 sm:px-3.5 py-1.5 rounded-md bg-[#1E4D3B] hover:bg-[#25604A] text-white text-xs sm:text-[13px] font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-[#DCF218] fill-current" />
            <span>Play</span>
          </button>
        </div>
      </header>

      {/* Bottom Floating Navigation: Racquet Name + Click Prompt + Slider + Equip Action */}
      <footer className="pointer-events-none absolute bottom-0 inset-x-0 z-20 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] sm:pb-4 px-2.5 sm:px-4">
        <div className="pointer-events-auto max-w-2xl mx-auto bg-[#0D1412]/84 backdrop-blur-md border border-white/12 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 shadow-2xl">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="min-w-0 flex items-center gap-2">
              <span className="text-sm sm:text-[15px] font-semibold tracking-tight text-white truncate">
                {activeRacquet.name}
              </span>
              {isCurrentEquipped && (
                <>
                  <span className="text-white/30" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs font-medium text-[#DCF218] whitespace-nowrap">
                    Selected
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setShowDirectory(true);
              }}
              className="font-mono text-[11px] text-[#DCF218]/90 hover:text-[#DCF218] tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeIndex + 1} / {HALL_RACQUETS.length}
            </button>
          </div>

          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setInspectedRacquet(activeRacquet)}
              className="text-[11px] sm:text-xs text-[#D8C284] hover:text-[#F5E4AE] transition-colors text-left cursor-pointer"
            >
              Click the racquet to learn what it was known for
            </button>
          </div>

          {/* Interactive Walk Slide Control + Select Racquet Button */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => goToIndex(activeIndex - 1)}
              disabled={activeIndex <= 0}
              aria-label="Walk to previous racquet"
              className="min-h-[42px] min-w-[40px] rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex-1 flex items-center min-w-0">
              <label htmlFor="racquet-hall-slider" className="sr-only">
                Slide along the Hall of Racquets displays
              </label>
              <input
                id="racquet-hall-slider"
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
              aria-label="Walk to next racquet"
              className="min-h-[42px] min-w-[40px] rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleCaptureSelfie}
              aria-label="Take a selfie photo of this racquet"
              className="min-h-[42px] px-3 sm:px-3.5 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/12 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-[#DCF218]" />
              <span className="hidden sm:inline">Selfie</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectRacquet(activeRacquet)}
              className={`min-h-[42px] px-3.5 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                isCurrentEquipped
                  ? 'bg-[#1E4D3B] text-[#DCF218] border border-[#DCF218]/45'
                  : 'bg-[#DCF218] hover:bg-[#cde312] text-[#111715]'
              }`}
            >
              {isCurrentEquipped && <Check className="w-4 h-4" />}
              <span>{isCurrentEquipped ? 'Selected' : 'Select'}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Racquet Story & Equip Modal (Triggered by Clicking the Racquet) */}
      {inspectedRacquet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="racquet-story-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => setInspectedRacquet(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-[#131C19] border border-white/15 text-[#F4F6F4] p-4 sm:p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-[#D8C284]">
                  {inspectedRacquet.era}
                </div>
                <h2
                  id="racquet-story-title"
                  className="mt-0.5 text-lg font-semibold tracking-tight text-white"
                >
                  {inspectedRacquet.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedRacquet(null)}
                aria-label="Close racquet details"
                className="p-2 -m-1 text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Creative Colorway Swatch Strip */}
            <div className="mt-3 flex items-center gap-2 text-xs text-white/60">
              <span
                className="w-4 h-4 rounded-xs border border-white/25 shrink-0"
                style={{ backgroundColor: inspectedRacquet.spec.framePrimary }}
                aria-hidden="true"
              />
              <span
                className="w-4 h-4 rounded-xs border border-white/25 shrink-0"
                style={{ backgroundColor: inspectedRacquet.spec.frameSecondary }}
                aria-hidden="true"
              />
              <span
                className="w-4 h-4 rounded-xs border border-white/25 shrink-0"
                style={{ backgroundColor: inspectedRacquet.spec.accent }}
                aria-hidden="true"
              />
              <span className="ml-1 text-[11px] text-white/55">
                Custom color-inspired frame
              </span>
            </div>

            <p className="mt-3 text-sm text-white/85 leading-relaxed">
              {inspectedRacquet.description}
            </p>

            <div className="mt-4 pt-3.5 border-t border-white/10 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onSelectRacquet(inspectedRacquet);
                  setInspectedRacquet(null);
                }}
                className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  selectedRacquetId === inspectedRacquet.id
                    ? 'bg-[#1E4D3B] text-[#DCF218] border border-[#DCF218]/45'
                    : 'border border-white/20 text-white hover:bg-white/10'
                }`}
              >
                {selectedRacquetId === inspectedRacquet.id && <Check className="w-3.5 h-3.5" />}
                <span>
                  {selectedRacquetId === inspectedRacquet.id ? 'Selected' : 'Select Racquet'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInspectedRacquet(null);
                  onPlayWithRacquet(inspectedRacquet);
                }}
                className="min-h-[42px] px-3 py-2 rounded-lg bg-[#DCF218] hover:bg-[#cde312] text-[#111715] text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play With It</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Racquet Directory Modal */}
      {showDirectory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="racquet-directory-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => setShowDirectory(false)}
        >
          <div
            className="w-full max-w-md max-h-[84dvh] flex flex-col rounded-xl bg-[#131C19] border border-white/15 text-[#F4F6F4] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
              <h2
                id="racquet-directory-title"
                className="text-base font-semibold tracking-tight text-white"
              >
                Hall of Racquets ({HALL_RACQUETS.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowDirectory(false)}
                aria-label="Close racquet directory"
                className="p-2 -m-1 text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-white/10">
              <div className="relative">
                <Search className="w-4 h-4 text-white/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search racquet or era..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-lg bg-black/40 border border-white/15 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#DCF218]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.07]">
              {filteredRacquets.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-white/55">
                  No racquet matched &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                filteredRacquets.map((racquet) => {
                  const isCurrent = racquet.index === activeIndex;
                  const isEquipped = racquet.id === selectedRacquetId;
                  return (
                    <button
                      key={racquet.id}
                      type="button"
                      onClick={() => {
                        setShowDirectory(false);
                        goToIndex(racquet.index, true);
                      }}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isCurrent ? 'bg-[#1E4D3B]/45' : 'hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span
                          className="w-3.5 h-3.5 rounded-xs border border-white/30 shrink-0"
                          style={{
                            background: `linear-gradient(135deg, ${racquet.spec.framePrimary} 55%, ${racquet.spec.accent} 55%)`,
                          }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-medium truncate ${
                              isCurrent ? 'text-[#DCF218] font-semibold' : 'text-white'
                            }`}
                          >
                            {racquet.name}
                          </div>
                          <div className="text-[11px] text-white/50 truncate">{racquet.era}</div>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-[#DCF218] tabular-nums shrink-0">
                        {isEquipped ? 'Selected' : `#${racquet.index + 1}`}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Social Media Selfie Preview & Download Modal (Pure Text-Free Racquet Showcase Photo) */}
      {showSelfieModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="racquet-selfie-title"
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
                  id="racquet-selfie-title"
                  className="text-base font-semibold tracking-tight text-white"
                >
                  {activeRacquet.name}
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

              {/* Clean Text-Free Photo Preview */}
              <div className="rounded-lg overflow-hidden border border-white/15 bg-[#0A100E] flex items-center justify-center p-2">
                {selfieDataUrl ? (
                  <img
                    src={selfieDataUrl}
                    alt={`${activeRacquet.name} showcase display`}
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
    </div>
  );
}
