import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { FavoritePlay, Vec3 } from '../types/tennis';
import { renderCourtFrame } from '../game/courtRenderer';
import { sampleBallFlight } from '../game/projection';

interface PlayFilmPlayerProps {
  plays: FavoritePlay[];
  opponentName: string;
  minimal?: boolean;
}

export function PlayFilmPlayer({ plays, opponentName, minimal = false }: PlayFilmPlayerProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<0.5 | 1>(1);
  const [activeCaption, setActiveCaption] = useState<{ label: string; detail: string; actor: 'ai' | 'player' }>({
    label: plays[0]?.shots[0]?.label ?? '',
    detail: plays[0]?.shots[0]?.detail ?? '',
    actor: 'ai',
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const elapsedRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const trailRef = useRef<Vec3[]>([]);
  const lastShotIdxRef = useRef(-1);

  const activePlay = plays[selectedIndex] ?? plays[0];

  // Reset when opponent or selected play changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [plays]);

  useEffect(() => {
    elapsedRef.current = 0;
    trailRef.current = [];
    lastShotIdxRef.current = -1;
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = 'scaleX(0)';
    }
    if (activePlay?.shots[0]) {
      setActiveCaption({
        label: activePlay.shots[0].label,
        detail: activePlay.shots[0].detail,
        actor: activePlay.shots[0].actor,
      });
    }
  }, [activePlay]);

  useEffect(() => {
    if (!activePlay) return;

    const pauseBetweenLoopsMs = 850;
    const shotTimeline: { startMs: number; endMs: number; shot: FavoritePlay['shots'][number] }[] = [];
    let cursor = 300; // Initial ready stance beat
    for (const shot of activePlay.shots) {
      shotTimeline.push({ startMs: cursor, endMs: cursor + shot.durationMs, shot });
      cursor += shot.durationMs;
    }
    const totalDuration = cursor + pauseBetweenLoopsMs;

    let rafId = 0;

    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dt = Math.min(48, now - lastFrameRef.current);
      lastFrameRef.current = now;

      if (isPlaying) {
        elapsedRef.current += dt * playbackRate;
        if (elapsedRef.current >= totalDuration) {
          elapsedRef.current = 0;
          trailRef.current = [];
          lastShotIdxRef.current = -1;
        }
      }

      const tMs = elapsedRef.current;
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${Math.min(1, tMs / totalDuration)})`;
      }

      // Compute current shot state
      let ball: Vec3 | null = null;
      let aiTossBall: Vec3 | null = null;
      let bounceMark: { x: number; z: number; ageMs: number } | null = null;
      let aiPos = { x: activePlay.aiStartX, z: 11.6 };
      let playerPos = { x: activePlay.playerStartX, z: -11.5 };
      let aiSwing = 0;
      let playerSwing = 0;

      if (tMs < 300) {
        // Brief toss animation before serve/first shot
        const u = tMs / 300;
        const first = activePlay.shots[0];
        if (first?.isServe) {
          aiTossBall = {
            x: first.start.x,
            y: 1.55 + Math.sin(u * Math.PI * 0.65) * 1.2,
            z: first.start.z,
          };
        }
        trailRef.current = [];
      } else {
        let activeIdx = shotTimeline.findIndex((seg) => tMs >= seg.startMs && tMs < seg.endMs);
        if (activeIdx === -1 && tMs >= shotTimeline[shotTimeline.length - 1].endMs) {
          activeIdx = shotTimeline.length - 1;
        }

        if (activeIdx !== -1) {
          const seg = shotTimeline[activeIdx];
          const localMs = Math.min(seg.shot.durationMs, Math.max(0, tMs - seg.startMs));
          const frac = localMs / seg.shot.durationMs;

          if (lastShotIdxRef.current !== activeIdx) {
            lastShotIdxRef.current = activeIdx;
            trailRef.current = [];
            setActiveCaption({
              label: seg.shot.label,
              detail: seg.shot.detail,
              actor: seg.shot.actor,
            });
          }

          const sampled = sampleBallFlight(
            seg.shot.start,
            seg.shot.bounce,
            seg.shot.end,
            seg.shot.peakHeight,
            frac
          );

          if (tMs < seg.endMs) {
            ball = sampled.pos;
            if (isPlaying) {
              trailRef.current = [...trailRef.current.slice(-11), sampled.pos];
            }
          }

          if (sampled.bounced) {
            const bounceTime = seg.shot.durationMs * 0.68;
            bounceMark = {
              x: seg.shot.bounce.x,
              z: seg.shot.bounce.z,
              ageMs: Math.max(0, localMs - bounceTime),
            };
          }

          // Smooth actor positioning across the play
          if (seg.shot.actor === 'ai') {
            aiPos = { x: seg.shot.start.x, z: Math.min(11.8, Math.max(8.6, seg.shot.start.z)) };
            aiSwing = frac < 0.24 ? frac / 0.24 : 0;

            const prevPlayerX =
              activeIdx > 0 ? shotTimeline[activeIdx - 1].shot.start.x : activePlay.playerStartX;
            const targetPlayerX =
              activeIdx === shotTimeline.length - 1
                ? prevPlayerX + (seg.shot.end.x - prevPlayerX) * 0.42 // Stretched on winner
                : seg.shot.end.x;
            playerPos = {
              x: prevPlayerX + (targetPlayerX - prevPlayerX) * Math.min(1, frac * 1.05),
              z: -11.5,
            };
          } else {
            playerPos = { x: seg.shot.start.x, z: Math.max(-11.8, Math.min(-8.5, seg.shot.start.z)) };
            playerSwing = frac < 0.24 ? frac / 0.24 : 0;

            const prevAiX =
              activeIdx > 0 ? shotTimeline[activeIdx - 1].shot.start.x : activePlay.aiStartX;
            aiPos = {
              x: prevAiX + (seg.shot.end.x - prevAiX) * Math.min(1, frac * 1.05),
              z: Math.min(11.7, Math.max(8.8, seg.shot.end.z)),
            };
          }
        }
      }

      // Render frame to high-DPI canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(300, Math.floor(rect.width));
        const h = Math.max(180, Math.floor(rect.height));

        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          renderCourtFrame(ctx, w, h, {
            ball,
            ballTrail: trailRef.current,
            bounceMark,
            aiPos,
            playerPos,
            aiSwingProgress: aiSwing,
            playerSwingProgress: playerSwing,
            aiTossBall,
            courtSide: activePlay.courtSide,
          });
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    lastFrameRef.current = null;
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activePlay, isPlaying, playbackRate]);

  const handleRestart = () => {
    elapsedRef.current = 0;
    trailRef.current = [];
    lastShotIdxRef.current = -1;
    setIsPlaying(true);
  };

  if (!activePlay) return null;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-neutral-200">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[#141816]">
            Favorite Plays
          </h2>
          {!minimal && (
            <p className="text-xs text-[#636B67] mt-0.5">
              Court-level study · {opponentName}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 bg-neutral-200/70 p-1 rounded-md">
          {plays.map((play, idx) => (
            <button
              key={play.id}
              type="button"
              onClick={() => {
                setSelectedIndex(idx);
                setIsPlaying(true);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                idx === selectedIndex
                  ? 'bg-white text-[#141816] shadow-xs'
                  : 'text-[#555E59] hover:text-[#141816]'
              }`}
            >
              Play 0{idx + 1}
            </button>
          ))}
        </div>
      </div>

      {/* Court-Level Film Viewport */}
      <div className="relative mt-4 w-full aspect-[16/10] bg-[#101514] rounded-lg overflow-hidden border border-neutral-800/40">
        <canvas ref={canvasRef} className="w-full h-full block" />

        {/* Top Film Metadata Strip */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-4 py-2.5 bg-gradient-to-b from-black/70 via-black/30 to-transparent text-xs text-white/90">
          <span className="font-medium tracking-tight truncate">{activePlay.title}</span>
          <span className="font-mono text-[11px] text-white/75 whitespace-nowrap shrink-0">
            {activePlay.patternTag}
          </span>
        </div>

        {/* Bottom Scrim + Live Shot Annotation */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 px-4 pt-8 pb-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white truncate">
                {activeCaption.label}
              </div>
              <div className="text-[11px] font-mono text-white/75 tabular-nums mt-0.5">
                {activeCaption.detail}
              </div>
            </div>
            <div className="font-mono text-[11px] text-[#DCF218] whitespace-nowrap shrink-0 tabular-nums">
              {playbackRate === 0.5 ? '0.5× Slow' : '1.0× Live'}
            </div>
          </div>

          {/* Minimal Hairline Progress Bar */}
          <div className="mt-2.5 h-[2px] w-full bg-white/20 overflow-hidden">
            <div
              ref={progressBarRef}
              className="h-full bg-[#DCF218] origin-left"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
        </div>
      </div>

      {/* Film Controls Row */}
      <div className="mt-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141816] bg-white border border-neutral-300 rounded-md hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={handleRestart}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#555E59] hover:text-[#141816] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Replay
          </button>
        </div>

        <div className="flex items-center gap-1 bg-neutral-200/70 p-0.5 rounded-md">
          <button
            type="button"
            onClick={() => setPlaybackRate(0.5)}
            className={`px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              playbackRate === 0.5
                ? 'bg-white text-[#141816] shadow-xs'
                : 'text-[#555E59] hover:text-[#141816]'
            }`}
          >
            0.5×
          </button>
          <button
            type="button"
            onClick={() => setPlaybackRate(1)}
            className={`px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              playbackRate === 1
                ? 'bg-white text-[#141816] shadow-xs'
                : 'text-[#555E59] hover:text-[#141816]'
            }`}
          >
            1.0×
          </button>
        </div>
      </div>

      {/* Play Tactical Breakdown */}
      {!minimal && (
        <p className="mt-3 text-sm text-[#4A524E] leading-relaxed">{activePlay.summary}</p>
      )}
    </div>
  );
}
