import type { CameraMode, MatchPhase, TacticStyle } from '../types/tennis';

export interface RecorderDecisionButton {
  arrow: string;
  label: string;
  sublabel: string;
  hovered?: boolean;
}

export interface RecordedDecisionPress {
  title: string;
  speed: TacticStyle;
  buttons: RecorderDecisionButton[];
  pressedIndex: number;
  pressedLabel: string;
  isAuto: boolean;
  pressedAtMs: number;
}

export interface RecorderFrameHUD {
  opponentName: string;
  playerGames: number;
  aiGames: number;
  playerPoints: string;
  aiPoints: string;
  server: 'ai' | 'player';
  isTiebreak: boolean;
  cameraMode: CameraMode;
  phase: MatchPhase;
  decisionTitle: string;
  tactic: TacticStyle;
  activeButtons: RecorderDecisionButton[];
  countdownRatio: number;
  countdownSeconds: number;
  lastShotReadout: string;
  pointBanner: { winner: 'player' | 'ai'; title: string; detail: string } | null;
  lastDecisionPress: RecordedDecisionPress | null;
  nowMs: number;
}

export interface RecordedGameplayClip {
  blob: Blob;
  url: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
  filename: string;
  durationSec: number;
  cameraLabel: string;
}

const MIME_CANDIDATES: ReadonlyArray<{ mime: string; ext: 'mp4' | 'webm' }> = [
  { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
  { mime: 'video/mp4', ext: 'mp4' },
  { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
  { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
  { mime: 'video/webm;codecs=vp9', ext: 'webm' },
  { mime: 'video/webm;codecs=vp8', ext: 'webm' },
  { mime: 'video/webm', ext: 'webm' },
];

export function isRecordingSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (typeof MediaRecorder === 'undefined') return false;
  const testCanvas = document.createElement('canvas');
  return typeof testCanvas.captureStream === 'function';
}

function pickSupportedMime(): { mime: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    for (const candidate of MIME_CANDIDATES) {
      if (MediaRecorder.isTypeSupported(candidate.mime)) {
        return candidate;
      }
    }
  }
  return { mime: 'video/webm', ext: 'webm' };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function getCameraLabel(mode: CameraMode): string {
  if (mode === 'first_person') return '1ST PERSON';
  if (mode === 'follow') return 'FOLLOW CAM';
  return 'FIXED CAM';
}

/**
 * Composites the live court canvas + broadcast scoreboard + interactive decision buttons
 * (including illuminated feedback showing the exact button pressed) into a downloadable & shareable video clip.
 */
export class MatchVideoRecorder {
  private compositeCanvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stream: MediaStream | null = null;
  private startedAtMs = 0;
  private selectedMime = 'video/webm';
  private selectedExt: 'mp4' | 'webm' = 'webm';
  private startCameraMode: CameraMode = 'first_person';
  private active = false;

  constructor(isPortrait: boolean) {
    this.compositeCanvas = document.createElement('canvas');
    this.compositeCanvas.width = isPortrait ? 720 : 1280;
    this.compositeCanvas.height = isPortrait ? 1080 : 720;
    const context = this.compositeCanvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize video recording canvas.');
    }
    this.ctx = context;
  }

  public isRecording(): boolean {
    return this.active;
  }

  public getElapsedSec(): number {
    if (!this.active || this.startedAtMs <= 0) return 0;
    return Math.max(0, Math.floor((performance.now() - this.startedAtMs) / 1000));
  }

  public start(
    sourceCanvas: HTMLCanvasElement,
    initialHud: RecorderFrameHUD,
    audioTrack: MediaStreamTrack | null
  ): void {
    if (this.active) return;

    this.startCameraMode = initialHud.cameraMode;
    this.drawFrame(sourceCanvas, initialHud);

    const videoStream = this.compositeCanvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (audioTrack && audioTrack.readyState === 'live') {
      tracks.push(audioTrack);
    }
    this.stream = new MediaStream(tracks);

    const { mime, ext } = pickSupportedMime();
    this.selectedMime = mime;
    this.selectedExt = ext;
    this.chunks = [];

    const options: MediaRecorderOptions = {
      videoBitsPerSecond: 3_200_000,
    };
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      options.mimeType = mime;
    }

    const recorder = new MediaRecorder(this.stream, options);
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    this.mediaRecorder = recorder;
    this.startedAtMs = performance.now();
    this.active = true;
    recorder.start(250);
  }

  public drawFrame(sourceCanvas: HTMLCanvasElement, hud: RecorderFrameHUD): void {
    const ctx = this.ctx;
    const W = this.compositeCanvas.width;
    const H = this.compositeCanvas.height;
    const isPortrait = H > W;

    const topBarH = isPortrait ? 78 : 54;
    const bottomBarH = isPortrait ? 190 : 124;
    const courtY = topBarH;
    const courtH = H - topBarH - bottomBarH;

    // 1. Background base
    ctx.fillStyle = '#0F1513';
    ctx.fillRect(0, 0, W, H);

    // 2. Top Broadcast Scoreboard Strip
    ctx.fillStyle = '#131B18';
    ctx.fillRect(0, 0, W, topBarH);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, topBarH - 0.5);
    ctx.lineTo(W, topBarH - 0.5);
    ctx.stroke();

    const padX = isPortrait ? 20 : 24;
    const topCenterY = topBarH / 2;

    // Left: VTennis Brand + Camera Angle
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isPortrait ? 20 : 18}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.fillText('VTennis', padX, isPortrait ? topCenterY - 12 : topCenterY);

    ctx.fillStyle = '#DCF218';
    ctx.font = `600 ${isPortrait ? 12 : 11}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const camTag = getCameraLabel(hud.cameraMode);
    if (isPortrait) {
      ctx.fillText(camTag, padX, topCenterY + 13);
    } else {
      ctx.fillText(`·  ${camTag}`, padX + 82, topCenterY + 1);
    }

    // Center/Right: Tabular Tennis Scoreboard
    const scoreAlignRight = isPortrait;
    const scoreAnchorX = scoreAlignRight ? W - padX : W / 2;
    ctx.textAlign = scoreAlignRight ? 'right' : 'center';
    const oppServeDot = hud.server === 'ai' ? '• ' : '';
    const youServeDot = hud.server === 'player' ? ' •' : '';
    const scoreText = hud.isTiebreak
      ? `${oppServeDot}${hud.opponentName} ${hud.aiPoints}  TB  ${hud.playerPoints} You${youServeDot}`
      : `${oppServeDot}${hud.opponentName} ${hud.aiGames} (${hud.aiPoints})  —  (${hud.playerPoints}) ${hud.playerGames} You${youServeDot}`;
    ctx.fillStyle = '#F4F6F4';
    ctx.font = `600 ${isPortrait ? 16 : 16}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(truncateText(ctx, scoreText, isPortrait ? W * 0.68 : W * 0.5), scoreAnchorX, topCenterY);

    // Far Right (Landscape): subtle brand tagline
    if (!isPortrait) {
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('Tactical Tennis', W - padX, topCenterY);
    }

    // 3. Main Court Gameplay Viewport (cover-fit cleanly while preserving full court clarity)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, courtY, W, courtH);
    ctx.clip();

    ctx.fillStyle = '#101514';
    ctx.fillRect(0, courtY, W, courtH);

    if (sourceCanvas.width > 0 && sourceCanvas.height > 0) {
      const srcRatio = sourceCanvas.width / sourceCanvas.height;
      const dstRatio = W / courtH;
      let drawW = W;
      let drawH = courtH;
      let drawX = 0;
      let drawY = courtY;

      if (srcRatio > dstRatio) {
        // Source is wider than slot — fit width to preserve sidelines & direction arrows
        drawW = W;
        drawH = W / srcRatio;
        drawY = courtY + (courtH - drawH) / 2;
      } else {
        // Source is taller — fit height so full court depth stays crisp
        drawH = courtH;
        drawW = courtH * srcRatio;
        drawX = (W - drawW) / 2;
      }
      ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH);
    }

    // Optional Point Banner Overlay inside top of court
    if (hud.phase === 'POINT_OVER' && hud.pointBanner) {
      const bannerW = Math.min(W - 40, isPortrait ? 520 : 560);
      const bannerH = 54;
      const bannerX = (W - bannerW) / 2;
      const bannerY = courtY + 18;
      drawRoundedRect(ctx, bannerX, bannerY, bannerW, bannerH, 8);
      ctx.fillStyle = 'rgba(15, 21, 19, 0.88)';
      ctx.fill();
      ctx.strokeStyle =
        hud.pointBanner.winner === 'player' ? 'rgba(220,242,24,0.75)' : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = hud.pointBanner.winner === 'player' ? '#DCF218' : '#FFFFFF';
      ctx.font = '700 16px Inter, system-ui, -apple-system, sans-serif';
      const bannerTitle = `${hud.pointBanner.winner === 'player' ? 'Point · You' : `Point · ${hud.opponentName}`} — ${hud.pointBanner.title}`;
      ctx.fillText(truncateText(ctx, bannerTitle, bannerW - 28), W / 2, bannerY + 20);

      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(truncateText(ctx, hud.pointBanner.detail, bannerW - 28), W / 2, bannerY + 40);
    }

    ctx.restore();

    // 4. Bottom Interactive Decision Bar (shows active decision options AND the illuminated pressed button!)
    const dockY = courtY + courtH;
    ctx.fillStyle = '#151E1B';
    ctx.fillRect(0, dockY, W, bottomBarH);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, dockY + 0.5);
    ctx.lineTo(W, dockY + 0.5);
    ctx.stroke();

    const press = hud.lastDecisionPress;
    const pressAgeMs = press ? hud.nowMs - press.pressedAtMs : Infinity;
    const showPressedFlash = Boolean(press && pressAgeMs >= 0 && pressAgeMs < 1750);
    const isDecisionActive =
      (hud.phase === 'PLAYER_DICTATE' || hud.phase === 'PLAYER_SERVE_CHOOSE') &&
      hud.activeButtons.length > 0;

    const innerX = padX;
    const innerW = W - padX * 2;

    if (isDecisionActive || showPressedFlash) {
      const displayButtons = isDecisionActive ? hud.activeButtons : press!.buttons;
      const displaySpeed = isDecisionActive ? hud.tactic : press!.speed;
      const displayTitle = isDecisionActive
        ? hud.decisionTitle
        : `${press!.isAuto ? 'AUTO-PICKED' : 'DECISION PRESSED'} · ${press!.speed === 'fast' ? 'FAST' : 'SLOW'} · ${press!.pressedLabel}`;
      const pressedIdx = isDecisionActive ? -1 : press!.pressedIndex;

      // Header line inside bottom dock
      const headerY = dockY + (isPortrait ? 24 : 20);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = isDecisionActive ? '#FFFFFF' : '#DCF218';
      ctx.font = `700 ${isPortrait ? 15 : 14}px Inter, system-ui, -apple-system, sans-serif`;
      ctx.fillText(truncateText(ctx, displayTitle, innerW - 95), innerX, headerY);

      if (isDecisionActive) {
        ctx.textAlign = 'right';
        ctx.fillStyle = hud.phase === 'PLAYER_SERVE_CHOOSE' ? '#DCF218' : '#6EE7B7';
        ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`${hud.countdownSeconds.toFixed(1)}s`, innerX + innerW, headerY);
      } else {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#DCF218';
        ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(press!.isAuto ? 'TIMER AUTO' : 'SELECTED', innerX + innerW, headerY);
      }

      // Timer progress bar
      const barY = dockY + (isPortrait ? 40 : 35);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(innerX, barY, innerW, 4);
      ctx.fillStyle = isDecisionActive
        ? hud.phase === 'PLAYER_SERVE_CHOOSE'
          ? '#DCF218'
          : '#34D399'
        : '#DCF218';
      const fillFrac = isDecisionActive ? Math.max(0, Math.min(1, hud.countdownRatio)) : 1;
      ctx.fillRect(innerX, barY, innerW * fillFrac, 4);

      if (isPortrait) {
        // Portrait layout: Read-only computer ball speed strip on top, 3 direction buttons below
        const speedRowY = dockY + 54;
        const speedRowH = 44;

        drawRoundedRect(ctx, innerX, speedRowY, innerW, speedRowH, 8);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText('BALL SPEED', innerX + 14, speedRowY + speedRowH / 2);

        ctx.fillStyle = displaySpeed === 'fast' ? '#DCF218' : '#FFFFFF';
        ctx.font = '700 15px Inter, system-ui, -apple-system, sans-serif';
        ctx.fillText(displaySpeed === 'fast' ? 'Fast' : 'Slow', innerX + 106, speedRowY + speedRowH / 2);

        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(
          displaySpeed === 'fast' ? 'Higher err · Power' : 'Lower err · Control',
          innerX + innerW - 14,
          speedRowY + speedRowH / 2
        );

        const btnRowY = dockY + 108;
        const btnH = 66;
        const gap = 10;
        const btnW = (innerW - gap * 2) / 3;
        displayButtons.slice(0, 3).forEach((btn, idx) => {
          const bx = innerX + idx * (btnW + gap);
          const isPressed = idx === pressedIdx;
          const isHovered = Boolean(btn.hovered && isDecisionActive);
          const lit = isPressed || isHovered;

          drawRoundedRect(ctx, bx, btnRowY, btnW, btnH, 8);
          ctx.fillStyle = lit ? '#DCF218' : '#1D2D27';
          ctx.fill();
          ctx.strokeStyle = lit
            ? '#FFFFFF'
            : hud.phase === 'PLAYER_SERVE_CHOOSE'
              ? 'rgba(255,255,255,0.32)'
              : 'rgba(52,211,153,0.65)';
          ctx.lineWidth = isPressed ? 3 : 1.5;
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = lit ? '#111715' : '#FFFFFF';
          ctx.font = '700 15px Inter, system-ui, -apple-system, sans-serif';
          ctx.fillText(
            truncateText(ctx, `${btn.arrow} ${btn.label}`, btnW - 14),
            bx + btnW / 2,
            btnRowY + (isPressed ? 22 : 24)
          );

          ctx.fillStyle = lit ? 'rgba(17,23,21,0.82)' : 'rgba(255,255,255,0.72)';
          ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillText(
            truncateText(ctx, isPressed ? '✓ PRESSED' : btn.sublabel, btnW - 14),
            bx + btnW / 2,
            btnRowY + 46
          );
        });
      } else {
        // Landscape layout: Read-only computer ball speed box on left + 3 direction buttons on right
        const rowY = dockY + 48;
        const rowH = 62;
        const speedBoxW = 240;
        const gap = 12;

        drawRoundedRect(ctx, innerX, rowY, speedBoxW, rowH, 8);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText('BALL SPEED', innerX + 14, rowY + 20);

        ctx.fillStyle = displaySpeed === 'fast' ? '#DCF218' : '#FFFFFF';
        ctx.font = '700 16px Inter, system-ui, -apple-system, sans-serif';
        ctx.fillText(displaySpeed === 'fast' ? 'Fast' : 'Slow', innerX + 14, rowY + 42);

        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(
          displaySpeed === 'fast' ? 'Power · Higher err' : 'Control · Lower err',
          innerX + speedBoxW - 14,
          rowY + 42
        );

        // 3 Decision Buttons
        const btnsX = innerX + speedBoxW + gap;
        const btnsTotalW = innerW - speedBoxW - gap;
        const btnW = (btnsTotalW - gap * 2) / 3;

        displayButtons.slice(0, 3).forEach((btn, idx) => {
          const bx = btnsX + idx * (btnW + gap);
          const isPressed = idx === pressedIdx;
          const isHovered = Boolean(btn.hovered && isDecisionActive);
          const lit = isPressed || isHovered;

          drawRoundedRect(ctx, bx, rowY, btnW, rowH, 8);
          ctx.fillStyle = lit ? '#DCF218' : '#1D2D27';
          ctx.fill();
          ctx.strokeStyle = lit
            ? '#FFFFFF'
            : hud.phase === 'PLAYER_SERVE_CHOOSE'
              ? 'rgba(255,255,255,0.32)'
              : 'rgba(52,211,153,0.68)';
          ctx.lineWidth = isPressed ? 3 : 1.5;
          ctx.stroke();

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = lit ? '#111715' : '#FFFFFF';
          ctx.font = '700 16px Inter, system-ui, -apple-system, sans-serif';
          ctx.fillText(
            truncateText(ctx, `${btn.arrow} ${btn.label}`, btnW - 92),
            bx + 14,
            rowY + 23
          );

          ctx.fillStyle = lit ? 'rgba(17,23,21,0.8)' : 'rgba(255,255,255,0.72)';
          ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillText(truncateText(ctx, btn.sublabel, btnW - 92), bx + 14, rowY + 45);

          ctx.textAlign = 'right';
          if (isPressed) {
            ctx.fillStyle = '#111715';
            ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.fillText('✓ PRESSED', bx + btnW - 12, rowY + rowH / 2);
          } else {
            ctx.fillStyle = lit ? 'rgba(17,23,21,0.65)' : 'rgba(255,255,255,0.45)';
            ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.fillText(`[${idx + 1}]`, bx + btnW - 14, rowY + rowH / 2);
          }
        });
      }
    } else {
      // Calm status strip during automatic rally play
      const stripY = dockY + (bottomBarH - 54) / 2;
      drawRoundedRect(ctx, innerX, stripY, innerW, 54, 8);
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = '500 14px Inter, system-ui, -apple-system, sans-serif';
      const statusLabel =
        hud.phase === 'POINT_CONFIRM'
          ? 'Ready to start set'
          : hud.phase === 'MATCH_OVER'
            ? 'Set complete'
            : 'Rally playing automatically';
      ctx.fillText(statusLabel, innerX + 16, stripY + 27);

      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(
        truncateText(ctx, hud.lastShotReadout, innerW * 0.62),
        innerX + innerW - 16,
        stripY + 27
      );
    }
  }

  public stop(): Promise<RecordedGameplayClip | null> {
    if (!this.active || !this.mediaRecorder) {
      return Promise.resolve(null);
    }

    this.active = false;
    const durationSec = Math.max(1, Math.round((performance.now() - this.startedAtMs) / 1000));
    const recorder = this.mediaRecorder;
    const activeStream = this.stream;
    const mime = this.selectedMime;
    const ext = this.selectedExt;
    const cameraLabel = getCameraLabel(this.startCameraMode);

    return new Promise<RecordedGameplayClip | null>((resolve) => {
      recorder.onstop = () => {
        if (activeStream) {
          activeStream.getVideoTracks().forEach((t) => t.stop());
        }
        this.mediaRecorder = null;
        this.stream = null;

        if (this.chunks.length === 0) {
          resolve(null);
          return;
        }

        const blobType = recorder.mimeType || mime;
        const blob = new Blob(this.chunks, { type: blobType });
        this.chunks = [];

        const url = URL.createObjectURL(blob);
        const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        const resolvedExt: 'mp4' | 'webm' = blobType.includes('mp4') ? 'mp4' : ext;
        resolve({
          blob,
          url,
          mimeType: blobType,
          extension: resolvedExt,
          filename: `vtennis-clip-${timestamp}.${resolvedExt}`,
          durationSec,
          cameraLabel,
        });
      };

      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          resolve(null);
        }
      } catch {
        resolve(null);
      }
    });
  }

  public dispose(): void {
    this.active = false;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    if (this.stream) {
      this.stream.getVideoTracks().forEach((t) => t.stop());
    }
    this.mediaRecorder = null;
    this.stream = null;
    this.chunks = [];
  }
}
