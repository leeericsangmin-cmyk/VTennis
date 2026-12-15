import {
  applyRacquetCustomization,
  HALL_RACQUETS,
  type HallRacquet,
  type RacquetCustomization,
} from '../data/racquets';
import {
  drawCreativeChampionRacket,
  drawHallwayArchitecture,
  drawSurfaceTabletop,
  SELFIE_DIMENSION_OPTIONS,
  type HallwayRenderState,
  type SelfieFormat,
} from './hallwayRenderer';

export interface RacquetHallRenderState extends HallwayRenderState {
  selectedRacquetId: string | null;
  customizations?: Record<string, RacquetCustomization>;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Renders one museum display alcove in the Hall of Racquets:
 * Illuminated architectural showcase arch, large floating creative racquet
 * with subtle idle hover shimmer, surface plinth tabletop, and brass nameplate.
 */
function drawRacquetShowcaseAlcove(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number,
  alcoveW: number,
  alcoveH: number,
  racquet: HallRacquet,
  animTimeMs: number,
  focusAlpha: number,
  isSelected: boolean,
  reducedMotion = false,
  showPlaqueName = true
) {
  ctx.save();
  ctx.globalAlpha = clamp(focusAlpha, 0, 1);

  const caseW = Math.min(alcoveW * 0.68, alcoveH * 0.5);
  const caseH = caseW * 1.2;
  const caseX = centerX - caseW / 2;
  const caseY = topY + alcoveH * 0.055;

  // Overhead brass gallery spotlight fixture & warm illumination cone
  const lampW = caseW * 0.44;
  const lampY = caseY - Math.max(14, alcoveH * 0.032);
  const coneGrad = ctx.createLinearGradient(centerX, lampY, centerX, caseY + caseH * 1.15);
  coneGrad.addColorStop(0, `${racquet.spotlightTint}44`);
  coneGrad.addColorStop(0.5, `${racquet.spotlightTint}14`);
  coneGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.moveTo(centerX - lampW * 0.38, lampY);
  ctx.lineTo(centerX + lampW * 0.38, lampY);
  ctx.lineTo(centerX + caseW * 0.82, caseY + caseH * 1.15);
  ctx.lineTo(centerX - caseW * 0.82, caseY + caseH * 1.15);
  ctx.closePath();
  ctx.fillStyle = coneGrad;
  ctx.fill();

  drawRoundedRectPath(ctx, centerX - lampW / 2, lampY - 5, lampW, 8, 4);
  ctx.fillStyle = '#C9A962';
  ctx.fill();
  ctx.fillStyle = '#FFF6D8';
  ctx.fillRect(centerX - lampW * 0.36, lampY + 1, lampW * 0.72, 2.5);

  // Showcase shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  drawRoundedRectPath(ctx, caseX + 8, caseY + 10, caseW, caseH, 6);
  ctx.fill();

  // Outer museum display bezel (subtle electric-lime highlight when currently equipped)
  const bezelPad = Math.max(6, caseW * 0.042);
  const bezelGrad = ctx.createLinearGradient(caseX, caseY, caseX + caseW, caseY + caseH);
  if (isSelected) {
    bezelGrad.addColorStop(0, '#DCF218');
    bezelGrad.addColorStop(0.5, '#C8A962');
    bezelGrad.addColorStop(1, '#78622D');
  } else {
    bezelGrad.addColorStop(0, '#D8BE7A');
    bezelGrad.addColorStop(0.5, '#A78946');
    bezelGrad.addColorStop(1, '#5D4B24');
  }
  drawRoundedRectPath(ctx, caseX, caseY, caseW, caseH, 6);
  ctx.fillStyle = bezelGrad;
  ctx.fill();

  // Dark museum velvet display recess inside showcase
  const innerX = caseX + bezelPad;
  const innerY = caseY + bezelPad;
  const innerW = caseW - bezelPad * 2;
  const innerH = caseH - bezelPad * 2;

  ctx.save();
  drawRoundedRectPath(ctx, innerX, innerY, innerW, innerH, 3);
  ctx.clip();

  const velvetGrad = ctx.createLinearGradient(innerX, innerY, innerX, innerY + innerH);
  velvetGrad.addColorStop(0, '#101816');
  velvetGrad.addColorStop(0.55, '#172520');
  velvetGrad.addColorStop(1, '#0C1412');
  ctx.fillStyle = velvetGrad;
  ctx.fillRect(innerX, innerY, innerW, innerH);

  // Radial museum halo behind the racquet matched to its color story
  const halo = ctx.createRadialGradient(
    centerX,
    innerY + innerH * 0.46,
    innerW * 0.04,
    centerX,
    innerY + innerH * 0.46,
    innerH * 0.56
  );
  halo.addColorStop(0, `${racquet.spotlightTint}38`);
  halo.addColorStop(0.6, `${racquet.spotlightTint}10`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(innerX, innerY, innerW, innerH);

  // Subtle architectural blueprint hairlines inside display case
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.strokeRect(innerX + innerW * 0.08, innerY + innerH * 0.08, innerW * 0.84, innerH * 0.84);
  ctx.beginPath();
  ctx.moveTo(centerX, innerY + innerH * 0.12);
  ctx.lineTo(centerX, innerY + innerH * 0.88);
  ctx.stroke();

  // Suspended large-scale creative racquet gently breathing inside the glass case
  const floatY = reducedMotion ? 0 : Math.sin(animTimeMs * 0.0022 + racquet.index) * innerH * 0.014;
  const tiltOsc = reducedMotion ? 0 : Math.sin(animTimeMs * 0.0014 + racquet.index) * 0.035;
  const displayRacketLen = Math.min(innerH * 0.82, innerW * 0.94);

  drawCreativeChampionRacket(
    ctx,
    centerX,
    innerY + innerH * 0.5 + floatY,
    displayRacketLen,
    0.34 + tiltOsc,
    racquet.spec
  );

  // Subtle glass showcase reflection diagonal sheen
  const glassSheen = ctx.createLinearGradient(innerX, innerY, innerX + innerW * 0.65, innerY + innerH * 0.55);
  glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  glassSheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.015)');
  glassSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glassSheen;
  ctx.fillRect(innerX, innerY, innerW, innerH);

  ctx.restore();

  // Brushed-brass nameplate at bottom & subtle Vintage/New museum label at top (omitted in pure text-free selfies)
  if (showPlaqueName) {
    // Clean, unboxed museum era classification tucked along top interior margin
    const eraLabel = racquet.category === 'new' ? 'NEW' : 'VINTAGE';
    const eraFontSize = Math.max(9, Math.min(11, Math.round(bezelPad * 1.15)));
    ctx.save();
    ctx.font = `600 ${eraFontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    ctx.fillStyle = racquet.category === 'new' ? '#DCF218' : '#D8C284';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(eraLabel, centerX, innerY + Math.max(12, innerH * 0.055));
    ctx.restore();

    const plaqueH = Math.max(18, bezelPad * 2.15);
    const fontSize = Math.max(10, Math.min(13, Math.round(plaqueH * 0.54)));
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    const maxPlaqueW = caseW * 0.86;
    const measuredW = ctx.measureText(racquet.name).width + 20;
    const plaqueW = Math.min(maxPlaqueW, Math.max(76, measuredW));
    const plaqueY = caseY + caseH - plaqueH * 0.66;

    drawRoundedRectPath(ctx, centerX - plaqueW / 2, plaqueY, plaqueW, plaqueH, 2.5);
    ctx.fillStyle = '#161410';
    ctx.fill();
    ctx.strokeStyle = isSelected ? '#DCF218' : '#D4B46A';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = isSelected ? '#DCF218' : '#F5E4AE';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(racquet.name, centerX, plaqueY + plaqueH * 0.52, plaqueW - 12);
  }

  // Foreground court-surface display plinth with color swatch & resting tennis ball
  const tableTopY = caseY + caseH + alcoveH * 0.075;
  const tableTopW = Math.min(alcoveW * 0.68, alcoveH * 0.68);
  const tableBotW = Math.min(alcoveW * 0.86, tableTopW * 1.24);
  const tableH = Math.min(alcoveH * 0.21, tableTopW * 0.34);

  drawSurfaceTabletop(ctx, centerX, tableTopY, tableTopW, tableBotW, tableH, racquet.surface);

  // Resting second angle silhouette preview of the racquet flat on the plinth
  const tableRacketLen = Math.min(tableBotW * 0.42, tableH * 1.5);
  drawCreativeChampionRacket(
    ctx,
    centerX - tableBotW * 0.06,
    tableTopY + tableH * 0.52,
    tableRacketLen,
    -1.15,
    racquet.spec
  );

  // Three crisp paint-swatch discs showing the racquet's creative palette on the plinth
  const swatchColors = [
    racquet.spec.framePrimary,
    racquet.spec.frameSecondary,
    racquet.spec.accent,
  ];
  const swatchR = Math.max(5.5, tableH * 0.072);
  swatchColors.forEach((col, i) => {
    const sx = centerX + tableBotW * 0.17 + i * swatchR * 2.45;
    const sy = tableTopY + tableH * 0.56;
    ctx.beginPath();
    ctx.ellipse(sx + 1, sy + swatchR * 0.65, swatchR, swatchR * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(sx, sy, swatchR, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });

  ctx.restore();
}

/**
 * Renders the live 60fps First-Person Hall of Racquets scene.
 */
export function renderRacquetHallFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: RacquetHallRenderState
) {
  const {
    cameraPos,
    walkVelocity,
    walkPhase,
    animTimeMs,
    selectedRacquetId,
    customizations,
    reducedMotion = false,
  } = state;

  const walkAmt = reducedMotion ? 0 : clamp(Math.abs(walkVelocity) * 1.2, 0, 1);
  const bobY = Math.sin(walkPhase * 2) * 7.5 * walkAmt;
  const bobX = Math.cos(walkPhase) * 5.0 * walkAmt;

  drawHallwayArchitecture(ctx, width, height, cameraPos, bobX, bobY);

  const centerIdx = Math.round(cameraPos);
  const isCompact = width < 640;
  const topSafe = isCompact ? 62 : 70;
  const bottomSafe = isCompact ? 168 : 148;
  const usableH = Math.max(260, height - topSafe - bottomSafe);
  const baseAlcoveW = Math.min(width * (isCompact ? 0.94 : 0.62), usableH * 1.05);

  const visibleOffsets = [-1, 1, 0];
  for (const delta of visibleOffsets) {
    const idx = centerIdx + delta;
    if (idx < 0 || idx >= HALL_RACQUETS.length) continue;
    const baseRacquet = HALL_RACQUETS[idx];
    const racquet = applyRacquetCustomization(baseRacquet, customizations?.[baseRacquet.id]);
    const rel = idx - cameraPos;
    const absRel = Math.abs(rel);
    if (absRel > 1.35) continue;

    const scale = clamp(1 - absRel * 0.34, 0.52, 1);
    const xSpacing = isCompact ? width * 0.92 : Math.min(width * 0.68, baseAlcoveW * 1.18);
    const cx = width * 0.5 + rel * xSpacing + bobX;
    const cyTop = topSafe + (1 - scale) * usableH * 0.16 + bobY;
    const alpha = clamp(1 - Math.pow(absRel, 1.45) * 0.82, 0.14, 1);

    drawRacquetShowcaseAlcove(
      ctx,
      cx,
      cyTop,
      baseAlcoveW * scale,
      usableH * scale,
      racquet,
      animTimeMs,
      alpha,
      racquet.id === selectedRacquetId,
      reducedMotion
    );
  }

  // Subtle museum edge vignette
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    Math.min(width, height) * 0.34,
    width * 0.5,
    height * 0.48,
    Math.max(width, height) * 0.78
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(5, 9, 8, 0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Exact hit-test for the centered racquet showcase (and resting plinth racquet)
 * so clicking/tapping opens the racquet's description & selection card.
 */
export function hitTestRacquetShowcase(
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  const isCompact = width < 640;
  const topSafe = isCompact ? 62 : 70;
  const bottomSafe = isCompact ? 168 : 148;
  const usableH = Math.max(260, height - topSafe - bottomSafe);
  const baseAlcoveW = Math.min(width * (isCompact ? 0.94 : 0.62), usableH * 1.05);

  const caseW = Math.min(baseAlcoveW * 0.68, usableH * 0.5);
  const caseH = caseW * 1.2;
  const caseX = width * 0.5 - caseW / 2;
  const caseY = topSafe + usableH * 0.055;
  const pad = 16;

  // Include both the illuminated showcase frame and the display plinth right beneath it
  const tableBotY = caseY + caseH + usableH * 0.32;

  return (
    x >= caseX - pad &&
    x <= caseX + caseW + pad &&
    y >= caseY - pad &&
    y <= tableBotY
  );
}

/**
 * Generates a high-resolution, completely text-free, motionless social media photo
 * of the Hall of Racquets showcase and surface plinth across all 6 social dimensions.
 */
export function renderRacquetSelfieCard(
  racquet: HallRacquet,
  format: SelfieFormat
): string {
  const spec =
    SELFIE_DIMENSION_OPTIONS.find((opt) => opt.id === format) ?? SELFIE_DIMENSION_OPTIONS[0];
  const W = spec.width;
  const H = spec.height;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // 1. Hallway architectural backdrop
  drawHallwayArchitecture(ctx, W, H, racquet.index, 0, 0);

  // 2. Responsive framing so the illuminated racquet showcase + plinth fill every ratio cleanly
  const isWide = W > H;
  const topPad = isWide ? H * 0.045 : H * 0.085;
  const bottomPad = isWide ? H * 0.045 : H * 0.085;
  const usableH = H - topPad - bottomPad;
  const alcoveH = usableH * (isWide ? 1.04 : 0.96);
  const alcoveW = isWide
    ? Math.min(W * 0.72, alcoveH * 1.12)
    : Math.min(W * 0.94, alcoveH * 0.94);

  drawRacquetShowcaseAlcove(
    ctx,
    W * 0.5,
    topPad,
    alcoveW,
    alcoveH,
    racquet,
    0,
    1,
    false,
    true, // Motionless crisp photo capture
    false // Pure text-free photo: zero plaque text, zero app name
  );

  // Subtle studio edge vignette
  const vig = ctx.createRadialGradient(
    W * 0.5,
    H * 0.5,
    Math.min(W, H) * 0.36,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.76
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(5, 9, 8, 0.38)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  return canvas.toDataURL('image/png');
}
