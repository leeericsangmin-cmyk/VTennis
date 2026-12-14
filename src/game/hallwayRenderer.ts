import type {
  ChampionKitStyle,
  ChampionSignatureMove,
  ChampionSurface,
  CreativeRacketSpec,
  HallwayChampion,
  TableGearItem,
} from '../data/champions';
import { HALLWAY_CHAMPIONS } from '../data/champions';
import {
  ANIME_INK,
  ANIME_INK_FAINT,
  drawAnimeHand,
  drawAnimeHead,
  drawAnimeJointDetail,
  drawAnimeLimb,
  drawAnimeShoe,
  drawAnimeSock,
  drawAnimeTorsoDetails,
  getAnimeInkWidth,
  type AnimeExpression,
  type AnimeHairStyle,
} from './animeCharacterArt';

export interface HallwayRenderState {
  cameraPos: number; // Continuous 0 .. N-1 position along the hallway
  walkVelocity: number; // Current walking speed for natural first-person gait bob
  walkPhase: number; // Continuous walking stride phase in radians
  animTimeMs: number;
  reducedMotion?: boolean;
}

export type SelfieFormat =
  | 'story'
  | 'post'
  | 'square'
  | 'pinterest'
  | 'classic'
  | 'landscape';

export interface SelfieDimensionOption {
  id: SelfieFormat;
  label: string;
  ratio: string;
  width: number;
  height: number;
}

export const SELFIE_DIMENSION_OPTIONS: readonly SelfieDimensionOption[] = [
  { id: 'story', label: 'Story / Reels', ratio: '9:16', width: 1080, height: 1920 },
  { id: 'post', label: 'Portrait Post', ratio: '4:5', width: 1080, height: 1350 },
  { id: 'square', label: 'Square', ratio: '1:1', width: 1080, height: 1080 },
  { id: 'pinterest', label: 'Vertical Pin', ratio: '2:3', width: 1080, height: 1620 },
  { id: 'classic', label: 'Feed Wide', ratio: '3:2', width: 1500, height: 1000 },
  { id: 'landscape', label: 'Widescreen', ratio: '16:9', width: 1920, height: 1080 },
];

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

function drawTaperedLimb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r1: number,
  r2: number,
  color: string
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.4) return;
  const nx = -dy / len;
  const ny = dx / len;
  ctx.beginPath();
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
  ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
  ctx.arc(x2, y2, r2, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
  ctx.arc(x1, y1, r1, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/**
 * Draws an original, logo-free custom racquet using each champion's signature colorway
 * and an inventive bespoke frame geometry so tennis lovers recognize the legend purely by color.
 */
export function drawCreativeChampionRacket(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  lengthPx: number,
  angleRad: number,
  spec: CreativeRacketSpec
) {
  const handleLen = lengthPx * 0.29;
  const throatLen = lengthPx * 0.21;
  const headRx = lengthPx * 0.175;
  const headRy = lengthPx * 0.255;
  const baseY = lengthPx * 0.46;
  const gripTopY = baseY - handleLen;
  const throatTopY = gripTopY - throatLen;
  const headCy = throatTopY - headRy * 0.84;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);

  // Soft cast drop shadow beneath the racquet on the table
  ctx.save();
  ctx.translate(lengthPx * 0.025, lengthPx * 0.032);
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = '#070B0A';
  ctx.lineWidth = Math.max(3, lengthPx * 0.038);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, baseY);
  ctx.lineTo(0, gripTopY);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, headCy, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Handle butt cap
  drawRoundedRectPath(
    ctx,
    -lengthPx * 0.032,
    baseY - lengthPx * 0.014,
    lengthPx * 0.064,
    lengthPx * 0.03,
    lengthPx * 0.008
  );
  ctx.fillStyle = spec.frameSecondary;
  ctx.fill();

  // Overgrip handle
  const gripW = Math.max(4, lengthPx * 0.044);
  drawRoundedRectPath(ctx, -gripW / 2, gripTopY, gripW, handleLen, gripW * 0.35);
  ctx.fillStyle = spec.gripColor;
  ctx.fill();

  // Diagonal overgrip spiral wrap lines
  ctx.strokeStyle = 'rgba(20, 24, 22, 0.24)';
  ctx.lineWidth = Math.max(0.8, lengthPx * 0.006);
  for (let i = 1; i <= 5; i++) {
    const gy = gripTopY + (handleLen * i) / 6;
    ctx.beginPath();
    ctx.moveTo(-gripW * 0.48, gy + lengthPx * 0.012);
    ctx.lineTo(gripW * 0.48, gy - lengthPx * 0.012);
    ctx.stroke();
  }

  // Finishing collar tape
  drawRoundedRectPath(
    ctx,
    -gripW * 0.54,
    gripTopY - lengthPx * 0.01,
    gripW * 1.08,
    lengthPx * 0.028,
    lengthPx * 0.006
  );
  ctx.fillStyle = spec.accent;
  ctx.fill();

  // Creative bespoke throat architecture (8 original non-branded structural shapes)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const strutW = Math.max(2.4, lengthPx * 0.028);

  if (spec.geometry === 'diamond_bridge') {
    // Architectural double-arch diamond bridge throat
    ctx.strokeStyle = spec.framePrimary;
    ctx.lineWidth = strutW;
    ctx.beginPath();
    ctx.moveTo(0, gripTopY);
    ctx.lineTo(-headRx * 0.72, gripTopY - throatLen * 0.56);
    ctx.lineTo(-headRx * 0.46, throatTopY - headRy * 0.08);
    ctx.moveTo(0, gripTopY);
    ctx.lineTo(headRx * 0.72, gripTopY - throatLen * 0.56);
    ctx.lineTo(headRx * 0.46, throatTopY - headRy * 0.08);
    ctx.stroke();

    // Inner floating pearl bridge
    ctx.strokeStyle = spec.frameSecondary;
    ctx.lineWidth = strutW * 0.65;
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.46, gripTopY - throatLen * 0.58);
    ctx.lineTo(0, throatTopY + throatLen * 0.14);
    ctx.lineTo(headRx * 0.46, gripTopY - throatLen * 0.58);
    ctx.stroke();
  } else if (spec.geometry === 'split_wing') {
    // Swept aerodynamic delta-wing twin struts
    ctx.strokeStyle = spec.framePrimary;
    ctx.lineWidth = strutW * 1.08;
    ctx.beginPath();
    ctx.moveTo(0, gripTopY);
    ctx.bezierCurveTo(
      -headRx * 0.12,
      gripTopY - throatLen * 0.4,
      -headRx * 0.92,
      gripTopY - throatLen * 0.62,
      -headRx * 0.54,
      throatTopY - headRy * 0.1
    );
    ctx.moveTo(0, gripTopY);
    ctx.bezierCurveTo(
      headRx * 0.12,
      gripTopY - throatLen * 0.4,
      headRx * 0.92,
      gripTopY - throatLen * 0.62,
      headRx * 0.54,
      throatTopY - headRy * 0.1
    );
    ctx.stroke();

    // Twin accent chevrons in throat
    ctx.strokeStyle = spec.accent;
    ctx.lineWidth = strutW * 0.52;
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.45, throatTopY + throatLen * 0.2);
    ctx.lineTo(0, throatTopY + throatLen * 0.34);
    ctx.lineTo(headRx * 0.45, throatTopY + throatLen * 0.2);
    ctx.stroke();
  } else if (spec.geometry === 'hex_twin_spar') {
    // Clean geometric twin-spar parallel rails
    ctx.strokeStyle = spec.framePrimary;
    ctx.lineWidth = strutW;
    ctx.beginPath();
    ctx.moveTo(-gripW * 0.26, gripTopY);
    ctx.lineTo(-headRx * 0.52, throatTopY - headRy * 0.06);
    ctx.moveTo(gripW * 0.26, gripTopY);
    ctx.lineTo(headRx * 0.52, throatTopY - headRy * 0.06);
    ctx.stroke();

    ctx.strokeStyle = spec.frameSecondary;
    ctx.lineWidth = strutW * 0.6;
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.36, gripTopY - throatLen * 0.48);
    ctx.lineTo(headRx * 0.36, gripTopY - throatLen * 0.48);
    ctx.moveTo(-headRx * 0.48, throatTopY + throatLen * 0.14);
    ctx.lineTo(headRx * 0.48, throatTopY + throatLen * 0.14);
    ctx.stroke();
  } else if (spec.geometry === 'wave_throat') {
    // Sculpted sinuous wave throat with gold center spine
    ctx.strokeStyle = spec.framePrimary;
    ctx.lineWidth = strutW * 1.05;
    ctx.beginPath();
    ctx.moveTo(0, gripTopY);
    ctx.quadraticCurveTo(-headRx * 0.78, gripTopY - throatLen * 0.5, -headRx * 0.46, throatTopY);
    ctx.moveTo(0, gripTopY);
    ctx.quadraticCurveTo(headRx * 0.78, gripTopY - throatLen * 0.5, headRx * 0.46, throatTopY);
    ctx.stroke();

    ctx.strokeStyle = spec.frameSecondary;
    ctx.lineWidth = strutW * 0.55;
    ctx.beginPath();
    ctx.moveTo(0, gripTopY - throatLen * 0.1);
    ctx.lineTo(0, throatTopY - headRy * 0.04);
    ctx.stroke();
  } else if (spec.geometry === 'open_arch_wood') {
    // Modern-retro laminated ashwood open arch with twin wood slats
    ctx.strokeStyle = spec.framePrimary;
    ctx.lineWidth = strutW * 1.15;
    ctx.beginPath();
    ctx.moveTo(-gripW * 0.16, gripTopY);
    ctx.quadraticCurveTo(-headRx * 0.34, gripTopY - throatLen * 0.5, -headRx * 0.48, throatTopY);
    ctx.moveTo(gripW * 0.16, gripTopY);
    ctx.quadraticCurveTo(headRx * 0.34, gripTopY - throatLen * 0.5, headRx * 0.48, throatTopY);
    ctx.stroke();

    ctx.strokeStyle = spec.frameSecondary;
    ctx.lineWidth = strutW * 0.5;
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.34, gripTopY - throatLen * 0.65);
    ctx.lineTo(headRx * 0.34, gripTopY - throatLen * 0.65);
    ctx.stroke();
  } else if (spec.geometry === 'tri_spoke') {
    // Radical tri-spoke open truss
    ctx.strokeStyle = spec.frameSecondary;
    ctx.lineWidth = strutW;
    ctx.beginPath();
    ctx.moveTo(0, gripTopY);
    ctx.lineTo(-headRx * 0.55, throatTopY);
    ctx.moveTo(0, gripTopY);
    ctx.lineTo(headRx * 0.55, throatTopY);
    ctx.stroke();

    ctx.strokeStyle = spec.framePrimary;
    ctx.lineWidth = strutW * 0.66;
    ctx.beginPath();
    ctx.moveTo(0, gripTopY - throatLen * 0.18);
    ctx.lineTo(0, throatTopY + headRy * 0.06);
    ctx.moveTo(-headRx * 0.38, throatTopY + throatLen * 0.25);
    ctx.lineTo(headRx * 0.38, throatTopY + throatLen * 0.25);
    ctx.stroke();
  } else {
    // chamfer_box & aero_facet: faceted twin beams with crisp stabilizer bar
    ctx.strokeStyle = spec.framePrimary;
    ctx.lineWidth = strutW;
    ctx.beginPath();
    ctx.moveTo(0, gripTopY);
    ctx.lineTo(-headRx * 0.52, throatTopY - headRy * 0.05);
    ctx.moveTo(0, gripTopY);
    ctx.lineTo(headRx * 0.52, throatTopY - headRy * 0.05);
    ctx.stroke();

    ctx.strokeStyle = spec.accent;
    ctx.lineWidth = strutW * 0.55;
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.42, throatTopY + throatLen * 0.2);
    ctx.lineTo(headRx * 0.42, throatTopY + throatLen * 0.2);
    ctx.stroke();
  }

  // Head hoop shape (subtle geometric variation: faceted/hex vs sculpted teardrop vs classic oval)
  const drawHeadShape = (rx: number, ry: number) => {
    ctx.beginPath();
    if (spec.geometry === 'hex_twin_spar' || spec.geometry === 'aero_facet') {
      // Modern faceted kinetic octagon-oval hoop
      const pts = 12;
      for (let i = 0; i < pts; i++) {
        const a = (i / pts) * Math.PI * 2 - Math.PI / 2;
        const facetBoost = i % 3 === 0 ? 1.035 : 0.99;
        const px = Math.cos(a) * rx * facetBoost;
        const py = headCy + Math.sin(a) * ry * facetBoost;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (spec.geometry === 'split_wing') {
      // Teardrop kinetic aero hoop (slightly broader upper hoop)
      ctx.moveTo(0, headCy - ry);
      ctx.bezierCurveTo(rx * 1.12, headCy - ry * 0.96, rx * 1.04, headCy + ry * 0.45, 0, headCy + ry);
      ctx.bezierCurveTo(-rx * 1.04, headCy + ry * 0.45, -rx * 1.12, headCy - ry * 0.96, 0, headCy - ry);
      ctx.closePath();
    } else {
      ctx.ellipse(0, headCy, rx, ry, 0, 0, Math.PI * 2);
    }
  };

  // Stringbed subtle sheen & clean logo-free lattice (zero brand stencil!)
  ctx.save();
  drawHeadShape(headRx * 0.94, headRy * 0.94);
  ctx.fillStyle = 'rgba(246, 250, 248, 0.11)';
  ctx.fill();
  ctx.clip();

  ctx.strokeStyle = spec.stringTint;
  ctx.lineWidth = Math.max(0.65, lengthPx * 0.0046);
  const cols = 5;
  const rows = 7;
  for (let i = -cols; i <= cols; i++) {
    const sx = (i / (cols + 0.6)) * headRx;
    ctx.beginPath();
    ctx.moveTo(sx, headCy - headRy);
    ctx.lineTo(sx, headCy + headRy);
    ctx.stroke();
  }
  for (let j = -rows; j <= rows; j++) {
    const sy = headCy + (j / (rows + 0.6)) * headRy;
    ctx.beginPath();
    ctx.moveTo(-headRx, sy);
    ctx.lineTo(headRx, sy);
    ctx.stroke();
  }
  ctx.restore();

  // Primary sculpted outer hoop
  drawHeadShape(headRx, headRy);
  ctx.strokeStyle = spec.framePrimary;
  ctx.lineWidth = Math.max(3.2, lengthPx * 0.036);
  ctx.stroke();

  // Signature two-tone color blocking along 3 & 9 o'clock + top crown (instantly iconic by colorway!)
  ctx.beginPath();
  ctx.ellipse(0, headCy, headRx, headRy, 0, -Math.PI * 0.24, Math.PI * 0.24);
  ctx.strokeStyle = spec.frameSecondary;
  ctx.lineWidth = Math.max(2.6, lengthPx * 0.031);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, headCy, headRx, headRy, 0, Math.PI * 0.76, Math.PI * 1.24);
  ctx.stroke();

  // Crown accent stripe (11 to 1 o'clock)
  ctx.beginPath();
  ctx.ellipse(0, headCy, headRx * 1.01, headRy * 1.01, 0, -Math.PI * 0.68, -Math.PI * 0.32);
  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = Math.max(1.8, lengthPx * 0.018);
  ctx.stroke();

  // Specular museum spotlight highlight along upper-left bevel
  ctx.beginPath();
  ctx.ellipse(0, headCy, headRx * 0.94, headRy * 0.94, 0, -Math.PI * 0.82, -Math.PI * 0.56);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = Math.max(1.0, lengthPx * 0.008);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws the iconic framed museum silhouette of each tennis legend inside their portrait.
 * Zero text names — pure instantly recognizable form, posture, and rim lighting.
 */
function drawLegendSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  bottomY: number,
  h: number,
  champion: HallwayChampion
) {
  const { silhouetteFill, rimGlow } = champion.portraitPalette;
  const move = champion.signatureMove;

  ctx.save();

  // Dramatic backlit museum rim-glow behind the silhouette
  const halo = ctx.createRadialGradient(cx, bottomY - h * 0.54, h * 0.05, cx, bottomY - h * 0.54, h * 0.52);
  halo.addColorStop(0, `${rimGlow}52`);
  halo.addColorStop(0.55, `${rimGlow}1A`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - h * 0.65, bottomY - h * 1.08, h * 1.3, h * 1.15);

  const renderBody = (offsetX: number, offsetY: number, fill: string, alpha: number) => {
    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.strokeStyle = fill;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const limb = (x1: number, y1: number, x2: number, y2: number, r1: number, r2: number) =>
      drawTaperedLimb(ctx, x1, y1, x2, y2, r1, r2, fill);

    const headR = h * 0.068;
    let hipX = cx;
    let hipY = bottomY - h * 0.46;
    let shX = cx;
    let shY = bottomY - h * 0.74;
    let headX = cx;
    let headY = bottomY - h * 0.855;

    let lfX = cx - h * 0.14;
    let lfY = bottomY;
    let lkX = cx - h * 0.11;
    let lkY = bottomY - h * 0.24;
    let rfX = cx + h * 0.14;
    let rfY = bottomY;
    let rkX = cx + h * 0.11;
    let rkY = bottomY - h * 0.24;

    let rElbX = cx + h * 0.15;
    let rElbY = shY + h * 0.05;
    let rHndX = cx + h * 0.26;
    let rHndY = shY - h * 0.08;
    let lElbX = cx - h * 0.15;
    let lElbY = shY + h * 0.08;
    let lHndX = cx - h * 0.25;
    let lHndY = shY + h * 0.02;
    let racketAngle = 0.65;
    let racketHand: 'right' | 'left' = 'right';
    let tossBall: { x: number; y: number } | null = null;

    if (move === 'one_hand_backhand') {
      // Classic floating one-handed backhand release
      hipX = cx - h * 0.02;
      shX = cx + h * 0.03;
      headX = cx + h * 0.05;
      lfX = cx - h * 0.19;
      lkX = cx - h * 0.11;
      rfX = cx + h * 0.18;
      rkX = cx + h * 0.12;
      // Right racket arm sweeping gracefully high right
      rElbX = shX + h * 0.14;
      rElbY = shY - h * 0.04;
      rHndX = shX + h * 0.27;
      rHndY = shY - h * 0.14;
      racketAngle = 0.58;
      // Left arm extended gracefully behind for balance
      lElbX = shX - h * 0.16;
      lElbY = shY + h * 0.04;
      lHndX = shX - h * 0.29;
      lHndY = shY + h * 0.01;
    } else if (move === 'lasso_forehand') {
      // Iconic left-handed lasso overhead forehand whip!
      racketHand = 'left';
      hipX = cx + h * 0.03;
      shX = cx - h * 0.02;
      headX = cx - h * 0.01;
      lfX = cx - h * 0.18;
      lkX = cx - h * 0.14;
      rfX = cx + h * 0.17;
      rfY = bottomY - h * 0.04;
      rkX = cx + h * 0.15;
      // Left arm whipping straight up over head like a lasso
      lElbX = shX - h * 0.13;
      lElbY = shY - h * 0.11;
      lHndX = shX - h * 0.03;
      lHndY = headY - h * 0.1;
      racketAngle = -0.32;
      // Right arm tucked across chest
      rElbX = shX + h * 0.14;
      rElbY = shY + h * 0.07;
      rHndX = shX + h * 0.04;
      rHndY = shY + h * 0.12;
    } else if (move === 'elastic_slide_bh') {
      // Iconic full-split hard-court stretch slide!
      hipY = bottomY - h * 0.36;
      shX = cx + h * 0.08;
      shY = bottomY - h * 0.62;
      headX = cx + h * 0.11;
      headY = bottomY - h * 0.73;
      lfX = cx - h * 0.34;
      lfY = bottomY;
      lkX = cx - h * 0.19;
      lkY = bottomY - h * 0.15;
      rfX = cx + h * 0.3;
      rfY = bottomY;
      rkX = cx + h * 0.17;
      rkY = bottomY - h * 0.19;
      rElbX = shX + h * 0.16;
      rElbY = shY + h * 0.04;
      rHndX = shX + h * 0.29;
      rHndY = shY + h * 0.02;
      racketAngle = 1.25;
      lElbX = shX - h * 0.16;
      lElbY = shY - h * 0.02;
      lHndX = shX - h * 0.27;
      lHndY = shY - h * 0.08;
    } else if (move === 'power_serve') {
      // Trophy pose serve arch with ball high above
      hipX = cx + h * 0.03;
      shX = cx - h * 0.04;
      shY = bottomY - h * 0.72;
      headX = cx - h * 0.03;
      headY = bottomY - h * 0.835;
      lfX = cx + h * 0.13;
      lkX = cx + h * 0.12;
      rfX = cx - h * 0.14;
      rkX = cx - h * 0.11;
      // Left toss arm straight up to the sky
      lElbX = shX + h * 0.05;
      lElbY = shY - h * 0.14;
      lHndX = shX + h * 0.09;
      lHndY = shY - h * 0.27;
      tossBall = { x: lHndX + h * 0.02, y: lHndY - h * 0.1 };
      // Right arm coiled behind back in trophy pose
      rElbX = shX - h * 0.17;
      rElbY = shY - h * 0.03;
      rHndX = shX - h * 0.12;
      rHndY = shY - h * 0.14;
      racketAngle = -0.35;
    } else if (move === 'vintage_two_hand_bh') {
      // Classic Nordic compact two-handed topspin coil
      shX = cx - h * 0.02;
      headX = cx;
      lfX = cx - h * 0.15;
      rfX = cx + h * 0.16;
      rElbX = shX + h * 0.11;
      rElbY = shY + h * 0.06;
      rHndX = shX + h * 0.19;
      rHndY = shY - h * 0.05;
      lElbX = shX - h * 0.06;
      lElbY = shY + h * 0.09;
      lHndX = rHndX - h * 0.02;
      lHndY = rHndY + h * 0.015;
      racketAngle = 0.48;
    } else if (move === 'jump_smash') {
      // Iconic soaring airborne slam-dunk overhead smash!
      hipY = bottomY - h * 0.56;
      shX = cx - h * 0.03;
      shY = bottomY - h * 0.82;
      headX = cx - h * 0.02;
      headY = bottomY - h * 0.925;
      lfX = cx - h * 0.17;
      lfY = bottomY - h * 0.16;
      lkX = cx - h * 0.07;
      lkY = bottomY - h * 0.34;
      rfX = cx + h * 0.19;
      rfY = bottomY - h * 0.22;
      rkX = cx + h * 0.11;
      rkY = bottomY - h * 0.39;
      // Right arm towering overhead smashing down
      rElbX = shX + h * 0.07;
      rElbY = shY - h * 0.13;
      rHndX = shX + h * 0.1;
      rHndY = shY - h * 0.25;
      racketAngle = 0.15;
      lElbX = shX - h * 0.14;
      lElbY = shY + h * 0.06;
      lHndX = shX - h * 0.2;
      lHndY = shY + h * 0.16;
    } else if (move === 'rising_return') {
      // Wide low fierce return crouch
      hipY = bottomY - h * 0.4;
      shY = bottomY - h * 0.67;
      headY = bottomY - h * 0.785;
      lfX = cx - h * 0.23;
      lkX = cx - h * 0.18;
      lkY = bottomY - h * 0.2;
      rfX = cx + h * 0.23;
      rkX = cx + h * 0.18;
      rkY = bottomY - h * 0.2;
      rElbX = shX + h * 0.15;
      rElbY = shY + h * 0.08;
      rHndX = shX + h * 0.08;
      rHndY = shY + h * 0.06;
      lElbX = shX - h * 0.15;
      lElbY = shY + h * 0.08;
      lHndX = shX + h * 0.03;
      lHndY = shY + h * 0.06;
      racketAngle = -0.35;
    } else {
      // drop_shot_whip: high-energy fist pump / explosive whip stance
      shX = cx + h * 0.02;
      lfX = cx - h * 0.17;
      rfX = cx + h * 0.15;
      rfY = bottomY - h * 0.05;
      rElbX = shX + h * 0.15;
      rElbY = shY - h * 0.05;
      rHndX = shX + h * 0.22;
      rHndY = shY - h * 0.16;
      racketAngle = 0.45;
      lElbX = shX - h * 0.14;
      lElbY = shY - h * 0.06;
      lHndX = shX - h * 0.16;
      lHndY = shY - h * 0.17;
    }

    // Legs
    limb(hipX - h * 0.05, hipY, lkX, lkY, h * 0.052, h * 0.036);
    limb(lkX, lkY, lfX, lfY, h * 0.035, h * 0.022);
    limb(hipX + h * 0.05, hipY, rkX, rkY, h * 0.052, h * 0.036);
    limb(rkX, rkY, rfX, rfY, h * 0.035, h * 0.022);

    // Torso silhouette (or pleated dress silhouette for IV)
    ctx.beginPath();
    if (champion.kit.isDress) {
      ctx.moveTo(shX - h * 0.095, shY);
      ctx.lineTo(shX + h * 0.095, shY);
      ctx.lineTo(hipX + h * 0.075, hipY - h * 0.02);
      ctx.lineTo(hipX + h * 0.125, hipY + h * 0.11);
      ctx.lineTo(hipX - h * 0.125, hipY + h * 0.11);
      ctx.lineTo(hipX - h * 0.075, hipY - h * 0.02);
    } else {
      ctx.moveTo(shX - h * 0.105, shY);
      ctx.lineTo(shX + h * 0.105, shY);
      ctx.lineTo(hipX + h * 0.078, hipY + h * 0.06);
      ctx.lineTo(hipX - h * 0.078, hipY + h * 0.06);
    }
    ctx.closePath();
    ctx.fill();

    // Arms
    limb(shX + h * 0.09, shY + h * 0.02, rElbX, rElbY, h * 0.036, h * 0.027);
    limb(rElbX, rElbY, rHndX, rHndY, h * 0.027, h * 0.02);
    limb(shX - h * 0.09, shY + h * 0.02, lElbX, lElbY, h * 0.036, h * 0.027);
    limb(lElbX, lElbY, lHndX, lHndY, h * 0.027, h * 0.02);

    // Head + iconic hair/bandana/braids silhouette cue
    ctx.beginPath();
    ctx.arc(headX, headY, headR, 0, Math.PI * 2);
    ctx.fill();

    if (champion.kit.longHair) {
      ctx.beginPath();
      ctx.ellipse(headX, headY + headR * 0.5, headR * 1.25, headR * 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (champion.kit.bandanaTails) {
      ctx.lineWidth = Math.max(2, h * 0.015);
      ctx.beginPath();
      ctx.moveTo(headX - headR * 0.85, headY - headR * 0.18);
      ctx.quadraticCurveTo(headX - headR * 1.85, headY + headR * 0.15, headX - headR * 2.25, headY + headR * 0.65);
      ctx.moveTo(headX - headR * 0.85, headY - headR * 0.05);
      ctx.quadraticCurveTo(headX - headR * 1.65, headY + headR * 0.35, headX - headR * 1.9, headY + headR * 0.92);
      ctx.stroke();
    }
    if (champion.kit.hairBraids) {
      ctx.lineWidth = Math.max(2.2, h * 0.017);
      for (let b = 0; b < 3; b++) {
        ctx.beginPath();
        ctx.moveTo(headX - headR * 0.6, headY - headR * 0.1 + b * headR * 0.25);
        ctx.quadraticCurveTo(
          headX - headR * 1.75,
          headY + headR * (0.35 + b * 0.28),
          headX - headR * 1.55,
          headY + headR * (1.1 + b * 0.25)
        );
        ctx.stroke();
      }
    }

    // Silhouette racquet
    const rhX = racketHand === 'left' ? lHndX : rHndX;
    const rhY = racketHand === 'left' ? lHndY : rHndY;
    ctx.save();
    ctx.translate(rhX, rhY);
    ctx.rotate(racketAngle);
    ctx.lineWidth = Math.max(2.2, h * 0.02);
    ctx.beginPath();
    ctx.moveTo(0, h * 0.015);
    ctx.lineTo(0, -h * 0.15);
    ctx.stroke();
    ctx.lineWidth = Math.max(2.2, h * 0.019);
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.23, h * 0.062, h * 0.092, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (tossBall) {
      ctx.beginPath();
      ctx.arc(tossBall.x, tossBall.y, h * 0.024, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  // Subtle luminous gold edge highlight shifted slightly for gallery depth
  renderBody(-h * 0.012, -h * 0.008, rimGlow, 0.55);
  // Crisp solid museum legend silhouette
  renderBody(0, 0, silhouetteFill, 0.96);

  ctx.restore();
}

/**
 * Draws the champion in the EXACT TopSpin-inspired character style of the game
 * making a continuous short signature movement animation directly in front of their portrait.
 */
function drawAnimatedHallwayCharacter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  h: number,
  champion: HallwayChampion,
  animTimeMs: number,
  reducedMotion = false,
  staticPose = false
) {
  const kit: ChampionKitStyle = champion.kit;
  const move: ChampionSignatureMove = champion.signatureMove;
  const cycle = staticPose ? 0 : reducedMotion ? 0.45 : ((animTimeMs % 2700) / 2700); // 0..1 smooth 2.7s signature loop
  const wave = staticPose ? 0 : Math.sin(cycle * Math.PI * 2);
  const strikeWindow = staticPose ? 0 : Math.sin(clamp((cycle - 0.22) / 0.48, 0, 1) * Math.PI); // 0 -> 1 -> 0 main move arc
  const isLefty = champion.handedness === 'Left-handed';
  const domSign = isLefty ? -1 : 1;

  // Motion-specific posture offsets
  let shiftX = 0;
  let liftY = 0;
  let crouchY = 0;
  let leanX = 0;
  let stanceSpread = h * 0.135;
  let slideAmt = 0;

  if (staticPose) {
    // Still, balanced standing pose for captured selfie photos (zero movement)
    stanceSpread = h * 0.125;
  } else if (move === 'one_hand_backhand') {
    shiftX = Math.sin(cycle * Math.PI * 2) * h * 0.04;
    crouchY = strikeWindow * h * 0.032;
    leanX = strikeWindow * h * 0.045;
    stanceSpread = h * (0.14 + strikeWindow * 0.045);
  } else if (move === 'lasso_forehand') {
    shiftX = -strikeWindow * h * 0.035;
    liftY = Math.pow(strikeWindow, 1.5) * h * 0.045;
    leanX = -strikeWindow * h * 0.04;
    stanceSpread = h * (0.15 + strikeWindow * 0.04);
  } else if (move === 'elastic_slide_bh') {
    slideAmt = strikeWindow;
    shiftX = strikeWindow * h * 0.095;
    crouchY = strikeWindow * h * 0.088;
    leanX = strikeWindow * h * 0.068;
    stanceSpread = h * (0.145 + strikeWindow * 0.14);
  } else if (move === 'power_serve') {
    const tossPhase = Math.sin(clamp(cycle / 0.45, 0, 1) * Math.PI);
    const jumpPhase = Math.sin(clamp((cycle - 0.42) / 0.34, 0, 1) * Math.PI);
    crouchY = tossPhase * h * 0.055;
    liftY = jumpPhase * h * 0.12;
    leanX = (jumpPhase - tossPhase * 0.5) * h * 0.04;
  } else if (move === 'vintage_two_hand_bh') {
    shiftX = wave * h * 0.035;
    crouchY = strikeWindow * h * 0.038;
    leanX = strikeWindow * h * 0.035;
    stanceSpread = h * (0.135 + strikeWindow * 0.04);
  } else if (move === 'jump_smash') {
    const jumpPhase = Math.sin(clamp((cycle - 0.28) / 0.42, 0, 1) * Math.PI);
    liftY = jumpPhase * h * 0.155;
    crouchY = (1 - jumpPhase) * Math.abs(wave) * h * 0.025;
    leanX = jumpPhase * h * 0.03;
  } else if (move === 'rising_return') {
    crouchY = h * 0.05 + strikeWindow * h * 0.035;
    shiftX = strikeWindow * h * 0.045;
    stanceSpread = h * (0.175 + strikeWindow * 0.045);
  } else {
    // drop_shot_whip
    crouchY = Math.sin(clamp(cycle / 0.45, 0, 1) * Math.PI) * h * 0.045;
    liftY = Math.sin(clamp((cycle - 0.52) / 0.34, 0, 1) * Math.PI) * h * 0.055;
    leanX = strikeWindow * h * 0.042;
  }

  const baseX = cx + shiftX;
  const baseY = groundY - liftY;
  const hipY = baseY - h * 0.47 + crouchY;
  const waistY = baseY - h * 0.55 + crouchY;
  const shoulderY = baseY - h * 0.76 + crouchY;
  const headY = baseY - h * 0.885 + crouchY;

  ctx.save();

  // Floor contact shadow under the animated character
  const shadowScale = clamp(1 - (liftY / h) * 2.1, 0.55, 1) * (1 + slideAmt * 0.35);
  ctx.beginPath();
  ctx.ellipse(baseX + leanX * 0.3, groundY + 2, h * 0.22 * shadowScale, h * 0.048 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6, 10, 9, 0.42)';
  ctx.fill();

  // Legs with strict anatomical proportions
  const leftHipX = baseX - h * 0.062 + leanX * 0.35;
  const rightHipX = baseX + h * 0.062 + leanX * 0.35;
  const leftFootX = baseX - stanceSpread;
  const rightFootX = baseX + stanceSpread;
  const leftFootY = baseY - (move === 'jump_smash' && liftY > 2 ? liftY * 0.14 : 0);
  const rightFootY = baseY - (move === 'jump_smash' && liftY > 2 ? liftY * 0.24 : 0);
  const leftKneeX = (leftHipX + leftFootX) * 0.5 - h * 0.015;
  const leftKneeY = (hipY + leftFootY) * 0.52 + crouchY * 0.25;
  const rightKneeX = (rightHipX + rightFootX) * 0.5 + h * 0.015;
  const rightKneeY = (hipY + rightFootY) * 0.52 + crouchY * 0.25;

  const animeInk = getAnimeInkWidth(h, 0.92);
  const drawLeg = (hx: number, kx: number, ky: number, fx: number, fy: number, shaded: boolean, sideSign: 1 | -1) => {
    const skinBase = shaded ? kit.skinShadow : kit.skin;
    const skinDeepShadow = shaded ? 'rgba(22, 14, 10, 0.24)' : kit.skinShadow;
    // Sculpted anime thigh musculature
    drawAnimeLimb(ctx, hx, hipY + h * 0.02, kx, ky, h * 0.052, h * 0.036, {
      baseColor: skinBase,
      shadowColor: skinDeepShadow,
      inkWidth: animeInk,
      muscleProfile: 'thigh',
      bulgeSide: sideSign,
      shadowSide: 1,
      muscleLines: h > 58,
    });
    drawAnimeJointDetail(ctx, kx, ky, h * 0.035, kit.skinShadow, animeInk, sideSign);

    const sockTopX = kx + (fx - kx) * 0.66;
    const sockTopY = ky + (fy - ky) * 0.66;
    // Sculpted anime calf musculature
    drawAnimeLimb(ctx, kx, ky, sockTopX, sockTopY, h * 0.035, h * 0.024, {
      baseColor: skinBase,
      shadowColor: skinDeepShadow,
      inkWidth: animeInk,
      muscleProfile: 'calf',
      bulgeSide: sideSign,
      shadowSide: 1,
      muscleLines: h > 58,
    });
    // Ribbed crew sock with twin sporty stripes
    drawAnimeSock(
      ctx,
      sockTopX,
      sockTopY,
      fx,
      fy - h * 0.02,
      h * 0.0255,
      h * 0.022,
      shaded ? '#DCE4DF' : '#F4F7F5',
      kit.jerseyTrim,
      animeInk
    );
    // Detailed anime court sneaker
    drawAnimeShoe(ctx, fx, fy - h * 0.012, h * 0.96, sideSign, kit.shoe, kit.shoeAccent, animeInk);
  };

  drawLeg(leftHipX, leftKneeX, leftKneeY, leftFootX, leftFootY, true, -1);
  drawLeg(rightHipX, rightKneeX, rightKneeY, rightFootX, rightFootY, false, 1);

  // Sculpted Shorts or Pleated Anime Athletic Tennis Dress
  if (kit.isDress) {
    const skirtTopL = baseX - h * 0.082 + leanX * 0.5;
    const skirtTopR = baseX + h * 0.082 + leanX * 0.5;
    const skirtBotL = baseX - h * 0.146 + leanX * 0.22;
    const skirtBotR = baseX + h * 0.146 + leanX * 0.22;
    const skirtBotY = hipY + h * 0.136;

    const traceSkirt = () => {
      ctx.beginPath();
      ctx.moveTo(skirtTopL, waistY);
      ctx.lineTo(skirtTopR, waistY);
      ctx.quadraticCurveTo(skirtBotR + h * 0.01, (waistY + skirtBotY) * 0.54, skirtBotR, skirtBotY);
      // Dynamic scalloped anime pleat hem wave
      ctx.quadraticCurveTo(baseX + h * 0.072 + leanX * 0.24, skirtBotY + h * 0.018, baseX + leanX * 0.25, skirtBotY + h * 0.004);
      ctx.quadraticCurveTo(baseX - h * 0.072 + leanX * 0.24, skirtBotY + h * 0.018, skirtBotL, skirtBotY);
      ctx.quadraticCurveTo(skirtBotL - h * 0.01, (waistY + skirtBotY) * 0.54, skirtTopL, waistY);
      ctx.closePath();
    };

    traceSkirt();
    ctx.fillStyle = kit.shorts;
    ctx.fill();

    // Cel-shaded shadow pleats along tennis skirt
    ctx.save();
    traceSkirt();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(baseX + h * 0.015 + leanX * 0.48, waistY);
    ctx.lineTo(skirtTopR + h * 0.02, waistY);
    ctx.lineTo(skirtBotR + h * 0.02, skirtBotY + h * 0.02);
    ctx.lineTo(baseX + h * 0.03 + leanX * 0.25, skirtBotY + h * 0.02);
    ctx.closePath();
    ctx.fillStyle = kit.shortsShadow;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Crisp vertical anime skirt pleat lines
    ctx.strokeStyle = ANIME_INK_FAINT;
    ctx.lineWidth = Math.max(0.7, animeInk * 0.72);
    for (const pFrac of [-0.55, -0.18, 0.2, 0.58]) {
      const tx = baseX + leanX * 0.48 + pFrac * h * 0.075;
      const bx = baseX + leanX * 0.24 + pFrac * h * 0.135;
      ctx.beginPath();
      ctx.moveTo(tx, waistY + h * 0.012);
      ctx.lineTo(bx, skirtBotY + h * 0.006);
      ctx.stroke();
    }

    // Contrasting bottom skirt trim band
    ctx.strokeStyle = kit.jerseyTrim;
    ctx.lineWidth = Math.max(1.4, h * 0.012);
    ctx.beginPath();
    ctx.moveTo(skirtBotL, skirtBotY - h * 0.012);
    ctx.quadraticCurveTo(baseX + leanX * 0.25, skirtBotY + h * 0.008, skirtBotR, skirtBotY - h * 0.012);
    ctx.stroke();
    ctx.restore();

    traceSkirt();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = animeInk;
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else {
    const shortLen = kit.capriShorts ? h * 0.18 : h * 0.125;
    // Left & right sculpted shorts legs with cel shadow and crisp ink
    drawAnimeLimb(
      ctx,
      leftHipX,
      hipY - h * 0.02,
      leftHipX + (leftKneeX - leftHipX) * (kit.capriShorts ? 0.94 : 0.62),
      hipY + shortLen,
      h * 0.062,
      h * 0.052,
      {
        baseColor: kit.shorts,
        shadowColor: kit.shortsShadow,
        inkWidth: animeInk,
        muscleProfile: 'shortsLeg',
        shadowSide: 1,
        hemStripeColor: kit.jerseyTrim,
        hemStripeRatio: 0.88,
      }
    );
    drawAnimeLimb(
      ctx,
      rightHipX,
      hipY - h * 0.02,
      rightHipX + (rightKneeX - rightHipX) * (kit.capriShorts ? 0.94 : 0.62),
      hipY + shortLen,
      h * 0.062,
      h * 0.052,
      {
        baseColor: kit.shorts,
        shadowColor: kit.shortsShadow,
        inkWidth: animeInk,
        muscleProfile: 'shortsLeg',
        shadowSide: 1,
        hemStripeColor: kit.jerseyTrim,
        hemStripeRatio: 0.88,
      }
    );
    // Tailored waistband
    drawRoundedRectPath(ctx, baseX - h * 0.106 + leanX * 0.38, waistY, h * 0.212, h * 0.056, h * 0.018);
    ctx.fillStyle = kit.shorts;
    ctx.fill();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = animeInk * 0.9;
    ctx.stroke();
  }

  // Sculpted Sports-Anime Torso & Kit Details
  const shoulderHalfW = kit.isDress ? h * 0.094 : h * 0.112;
  const waistHalfW = kit.isDress ? h * 0.072 : h * 0.088;
  const torsoLeftX = baseX - shoulderHalfW + leanX;
  const torsoRightX = baseX + shoulderHalfW + leanX;
  const waistLeftX = baseX - waistHalfW + leanX * 0.45;
  const waistRightX = baseX + waistHalfW + leanX * 0.45;

  const traceTorso = () => {
    ctx.beginPath();
    ctx.moveTo(torsoLeftX, shoulderY);
    ctx.quadraticCurveTo(baseX + leanX, shoulderY - h * 0.018, torsoRightX, shoulderY);
    ctx.quadraticCurveTo(
      (torsoRightX + waistRightX) * 0.5 + (kit.isDress ? -h * 0.006 : h * 0.008),
      (shoulderY + waistY) * 0.52,
      waistRightX,
      waistY + h * 0.02
    );
    ctx.quadraticCurveTo(baseX + leanX * 0.45, waistY + h * 0.032, waistLeftX, waistY + h * 0.02);
    ctx.quadraticCurveTo(
      (torsoLeftX + waistLeftX) * 0.5 - (kit.isDress ? -h * 0.006 : h * 0.008),
      (shoulderY + waistY) * 0.52,
      torsoLeftX,
      shoulderY
    );
    ctx.closePath();
  };

  traceTorso();
  ctx.fillStyle = kit.jersey;
  ctx.fill();

  ctx.save();
  traceTorso();
  ctx.clip();

  // Hard-edged cel-shadow flank on jersey
  ctx.beginPath();
  ctx.moveTo(baseX + h * 0.018 + leanX * 0.9, shoulderY - h * 0.02);
  ctx.lineTo(torsoRightX + h * 0.03, shoulderY - h * 0.02);
  ctx.lineTo(waistRightX + h * 0.03, waistY + h * 0.04);
  ctx.lineTo(baseX + h * 0.012 + leanX * 0.48, waistY + h * 0.04);
  ctx.closePath();
  ctx.fillStyle = kit.jerseyShadow;
  ctx.globalAlpha = 0.62;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Vintage vertical pinstripes or athletic side racing piping
  if (kit.pinstripes) {
    ctx.strokeStyle = kit.jerseyTrim;
    ctx.lineWidth = Math.max(0.85, h * 0.0065);
    for (let s = -2; s <= 2; s++) {
      const sx = baseX + leanX * 0.72 + s * h * 0.032;
      ctx.beginPath();
      ctx.moveTo(sx, shoulderY + h * 0.01);
      ctx.lineTo(sx, waistY + h * 0.025);
      ctx.stroke();
    }
  } else {
    // Sleek side flank piping
    ctx.strokeStyle = kit.jerseyTrim;
    ctx.lineWidth = Math.max(1.2, h * 0.014);
    ctx.beginPath();
    ctx.moveTo(torsoLeftX + h * 0.01, shoulderY + h * 0.01);
    ctx.lineTo(waistLeftX + h * 0.008, waistY + h * 0.02);
    ctx.stroke();
  }
  ctx.restore();

  traceTorso();
  ctx.strokeStyle = ANIME_INK;
  ctx.lineWidth = animeInk;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Collarbone V-neck, polo/athletic collar trim & sports-anime jersey tension folds
  drawAnimeTorsoDetails(ctx, {
    neckX: baseX + leanX,
    neckY: shoulderY - h * 0.006,
    shLX: torsoLeftX,
    shLY: shoulderY,
    shRX: torsoRightX,
    shRY: shoulderY,
    hipLX: waistLeftX,
    hipLY: waistY + h * 0.02,
    hipRX: waistRightX,
    hipRY: waistY + h * 0.02,
    scaleH: h,
    trimColor: kit.jerseyTrim,
    shadowColor: kit.jerseyShadow,
    skinColor: kit.skin,
    facing: 'front',
    vNeck: !kit.pinstripes,
    sleeveless: kit.sleeveless,
  });

  // Arms & Animated Signature Movement Kinematics
  const domShX = baseX + domSign * shoulderHalfW + leanX;
  const offShX = baseX - domSign * shoulderHalfW + leanX;
  const shYArm = shoulderY + h * 0.025;

  let domElbX = domShX + domSign * h * 0.08;
  let domElbY = shYArm + h * 0.09;
  let domHndX = domShX + domSign * h * 0.15;
  let domHndY = shYArm + h * 0.06;

  let offElbX = offShX - domSign * h * 0.08;
  let offElbY = shYArm + h * 0.09;
  let offHndX = offShX - domSign * h * 0.12;
  let offHndY = shYArm + h * 0.05;

  let racketAngle = domSign * 0.45;
  let tossBallPos: { x: number; y: number } | null = null;
  let swooshAlpha = 0;

  if (staticPose) {
    // Relaxed, completely still portrait photo stance holding the racquet calmly at rest
    domElbX = domShX + domSign * h * 0.068;
    domElbY = shYArm + h * 0.105;
    domHndX = domShX + domSign * h * 0.118;
    domHndY = shYArm + h * 0.155;
    offElbX = offShX - domSign * h * 0.055;
    offElbY = shYArm + h * 0.108;
    offHndX = offShX - domSign * h * 0.038;
    offHndY = shYArm + h * 0.205;
    racketAngle = domSign * 0.26;
    swooshAlpha = 0;
  } else if (move === 'one_hand_backhand') {
    const p = strikeWindow;
    domElbX = domShX + (-0.06 + p * 0.18) * h;
    domElbY = shYArm + (0.09 - p * 0.13) * h;
    domHndX = domShX + (-0.11 + p * 0.34) * h;
    domHndY = shYArm + (0.08 - p * 0.21) * h;
    offElbX = offShX - (0.05 + p * 0.09) * h;
    offElbY = shYArm + (0.08 - p * 0.04) * h;
    offHndX = offShX - (0.09 + p * 0.16) * h;
    offHndY = shYArm + (0.05 - p * 0.06) * h;
    racketAngle = -0.75 + p * 1.38;
    swooshAlpha = Math.sin(clamp((cycle - 0.32) / 0.22, 0, 1) * Math.PI);
  } else if (move === 'lasso_forehand') {
    const p = strikeWindow;
    domElbX = domShX + domSign * (0.11 - p * 0.04) * h;
    domElbY = shYArm + (0.08 - p * 0.2) * h;
    domHndX = domShX + domSign * (0.15 - p * 0.13) * h;
    domHndY = shYArm + (0.06 - p * 0.32) * h;
    offElbX = offShX - domSign * (0.06 - p * 0.04) * h;
    offElbY = shYArm + (0.09 + p * 0.02) * h;
    offHndX = offShX - domSign * (0.02 - p * 0.08) * h;
    offHndY = shYArm + (0.11 - p * 0.01) * h;
    racketAngle = -1.2 + p * 0.95;
    swooshAlpha = Math.sin(clamp((cycle - 0.34) / 0.2, 0, 1) * Math.PI);
  } else if (move === 'elastic_slide_bh') {
    const p = strikeWindow;
    domElbX = domShX + (0.05 + p * 0.11) * h;
    domElbY = shYArm + (0.08 - p * 0.05) * h;
    domHndX = domShX + (0.09 + p * 0.18) * h;
    domHndY = shYArm + (0.05 - p * 0.08) * h;
    offElbX = offShX + (-0.06 + p * 0.14) * h;
    offElbY = shYArm + (0.08 - p * 0.03) * h;
    offHndX = domHndX - h * 0.025;
    offHndY = domHndY + h * 0.015;
    racketAngle = -0.35 + p * 1.15;
    swooshAlpha = Math.sin(clamp((cycle - 0.35) / 0.22, 0, 1) * Math.PI);
  } else if (move === 'power_serve') {
    const toss = Math.sin(clamp(cycle / 0.45, 0, 1) * Math.PI);
    const smash = Math.sin(clamp((cycle - 0.42) / 0.34, 0, 1) * Math.PI);
    offElbX = offShX - h * 0.03;
    offElbY = shYArm + (0.09 - toss * 0.22) * h;
    offHndX = offShX - h * 0.02;
    offHndY = shYArm + (0.08 - toss * 0.34) * h;
    domElbX = domShX + (0.09 - smash * 0.03) * h;
    domElbY = shYArm + (0.06 - (toss * 0.1 + smash * 0.21)) * h;
    domHndX = domShX + (0.12 - smash * 0.08) * h;
    domHndY = shYArm + (0.02 - (toss * 0.14 + smash * 0.32)) * h;
    racketAngle = 0.25 - smash * 0.6;
    swooshAlpha = smash;
    if (cycle > 0.14 && cycle < 0.56) {
      const ballArc = Math.sin(((cycle - 0.14) / 0.42) * Math.PI);
      tossBallPos = { x: offHndX + h * 0.04, y: shYArm - h * 0.25 - ballArc * h * 0.28 };
    }
  } else if (move === 'vintage_two_hand_bh') {
    const p = strikeWindow;
    domElbX = domShX + (-0.04 + p * 0.15) * h;
    domElbY = shYArm + (0.09 - p * 0.1) * h;
    domHndX = domShX + (-0.06 + p * 0.23) * h;
    domHndY = shYArm + (0.07 - p * 0.17) * h;
    offElbX = offShX + (0.02 + p * 0.12) * h;
    offElbY = shYArm + (0.1 - p * 0.08) * h;
    offHndX = domHndX - h * 0.02;
    offHndY = domHndY + h * 0.015;
    racketAngle = -0.65 + p * 1.25;
    swooshAlpha = Math.sin(clamp((cycle - 0.34) / 0.22, 0, 1) * Math.PI);
  } else if (move === 'jump_smash') {
    const jump = Math.sin(clamp((cycle - 0.28) / 0.42, 0, 1) * Math.PI);
    domElbX = domShX + (0.08 - jump * 0.02) * h;
    domElbY = shYArm + (0.06 - jump * 0.22) * h;
    domHndX = domShX + (0.11 - jump * 0.05) * h;
    domHndY = shYArm + (0.03 - jump * 0.34) * h;
    offElbX = offShX - h * 0.09;
    offElbY = shYArm + (0.08 + jump * 0.04) * h;
    offHndX = offShX - h * 0.13;
    offHndY = shYArm + (0.1 + jump * 0.08) * h;
    racketAngle = 0.2 - jump * 0.35;
    swooshAlpha = jump;
  } else if (move === 'rising_return') {
    const p = strikeWindow;
    domElbX = domShX + (0.04 + p * 0.1) * h;
    domElbY = shYArm + (0.09 - p * 0.08) * h;
    domHndX = domShX + (0.06 + p * 0.16) * h;
    domHndY = shYArm + (0.07 - p * 0.13) * h;
    offElbX = offShX + (0.02 + p * 0.12) * h;
    offElbY = shYArm + (0.09 - p * 0.06) * h;
    offHndX = domHndX - h * 0.02;
    offHndY = domHndY + h * 0.015;
    racketAngle = -0.5 + p * 1.15;
    swooshAlpha = Math.sin(clamp((cycle - 0.33) / 0.2, 0, 1) * Math.PI);
  } else {
    const p = strikeWindow;
    domElbX = domShX + (0.08 + p * 0.08) * h;
    domElbY = shYArm + (0.08 - p * 0.14) * h;
    domHndX = domShX + (0.14 + p * 0.09) * h;
    domHndY = shYArm + (0.06 - p * 0.22) * h;
    offElbX = offShX - h * 0.09;
    offElbY = shYArm + (0.08 - p * 0.12) * h;
    offHndX = offShX - h * 0.11;
    offHndY = shYArm + (0.05 - p * 0.2) * h;
    racketAngle = -0.25 + p * 0.85;
    swooshAlpha = Math.sin(clamp((cycle - 0.35) / 0.2, 0, 1) * Math.PI);
  }

  const isTwoHandMove =
    !staticPose && (move === 'elastic_slide_bh' || move === 'vintage_two_hand_bh' || move === 'rising_return');

  // Sculpted anime off-arm (deltoid/bicep + brachioradialis forearm + wristband + articulated hand)
  drawAnimeLimb(ctx, offShX, shYArm, offElbX, offElbY, h * 0.036, h * 0.028, {
    baseColor: kit.skin,
    shadowColor: kit.skinShadow,
    inkWidth: animeInk,
    muscleProfile: 'upperArm',
    bulgeSide: domSign >= 0 ? -1 : 1,
    shadowSide: 1,
    muscleLines: h > 56,
  });
  if (!kit.sleeveless) {
    drawAnimeLimb(
      ctx,
      offShX,
      shYArm,
      offShX + (offElbX - offShX) * 0.48,
      shYArm + (offElbY - shYArm) * 0.48,
      h * 0.043,
      h * 0.037,
      {
        baseColor: kit.jersey,
        shadowColor: kit.jerseyShadow,
        inkWidth: animeInk,
        muscleProfile: 'sleeve',
        hemStripeColor: kit.jerseyTrim,
      }
    );
  }
  drawAnimeLimb(ctx, offElbX, offElbY, offHndX, offHndY, h * 0.027, h * 0.02, {
    baseColor: kit.skin,
    shadowColor: kit.skinShadow,
    inkWidth: animeInk,
    muscleProfile: 'forearm',
    bulgeSide: domSign >= 0 ? -1 : 1,
    shadowSide: 1,
    muscleLines: h > 56,
  });
  drawAnimeLimb(
    ctx,
    offElbX + (offHndX - offElbX) * 0.72,
    offElbY + (offHndY - offElbY) * 0.72,
    offElbX + (offHndX - offElbX) * 0.9,
    offElbY + (offHndY - offElbY) * 0.9,
    h * 0.025,
    h * 0.024,
    {
      baseColor: kit.wristbandColor,
      shadowColor: 'rgba(14, 22, 20, 0.22)',
      inkWidth: animeInk * 0.85,
      muscleProfile: 'plain',
    }
  );
  drawAnimeHand(
    ctx,
    offHndX,
    offHndY,
    Math.atan2(offHndY - offElbY, offHndX - offElbX),
    h * 0.028,
    kit.skin,
    kit.skinShadow,
    animeInk,
    isTwoHandMove ? 'grip' : move === 'drop_shot_whip' && strikeWindow > 0.35 ? 'fist' : 'open',
    domSign >= 0 ? -1 : 1
  );

  // Expressive High-Detail Sports-Anime Head, Face, Layered Hair & Headwear
  const headX = baseX + leanX * 1.05;
  const animeEyePalette = ['#1F4E78', '#1F6B50', '#7D3B26', '#3A4A8C', '#5C4426', '#245E6E'];
  const championHairStyle: AnimeHairStyle = kit.hairBraids
    ? 'braids'
    : kit.longHair
      ? 'long'
      : kit.isDress
        ? 'ponytail'
        : (['spiky', 'swept', 'undercut', 'slick'] as const)[champion.index % 4];
  const championExpression: AnimeExpression = staticPose
    ? 'smile'
    : strikeWindow > 0.36 || swooshAlpha > 0.2
      ? 'intense'
      : 'focused';

  drawAnimeHead(ctx, {
    x: headX,
    y: headY,
    headR: h * 0.068,
    scaleH: h,
    skin: kit.skin,
    skinShadow: kit.skinShadow,
    hair: kit.hair,
    eyeColor: animeEyePalette[champion.index % animeEyePalette.length],
    facing: 'front',
    turn: staticPose ? 0.08 * domSign : clamp((leanX / Math.max(1, h)) * 5.2, -0.55, 0.55),
    gazeY: tossBallPos ? -0.5 : 0.02,
    tilt: (leanX / Math.max(1, h)) * 0.55,
    expression: championExpression,
    hairStyle: championHairStyle,
    headband: kit.headband,
    bandanaTails: kit.bandanaTails ?? false,
    drawNeck: true,
    neckTargetX: baseX + leanX,
    neckTargetY: shoulderY + h * 0.015,
    windPhase: staticPose ? 0 : animTimeMs * 0.008 + champion.index * 1.1,
    feminine: kit.isDress ?? false,
  });

  // Sculpted anime dominant racquet arm (deltoid/bicep + sleeve + forearm + wristband + gripping hand)
  drawAnimeLimb(ctx, domShX, shYArm, domElbX, domElbY, h * 0.037, h * 0.029, {
    baseColor: kit.skin,
    shadowColor: kit.skinShadow,
    inkWidth: animeInk,
    muscleProfile: 'upperArm',
    bulgeSide: domSign >= 0 ? 1 : -1,
    shadowSide: 1,
    muscleLines: h > 56,
  });
  if (!kit.sleeveless) {
    drawAnimeLimb(
      ctx,
      domShX,
      shYArm,
      domShX + (domElbX - domShX) * 0.48,
      shYArm + (domElbY - shYArm) * 0.48,
      h * 0.044,
      h * 0.038,
      {
        baseColor: kit.jersey,
        shadowColor: kit.jerseyShadow,
        inkWidth: animeInk,
        muscleProfile: 'sleeve',
        hemStripeColor: kit.jerseyTrim,
      }
    );
  }
  drawAnimeLimb(ctx, domElbX, domElbY, domHndX, domHndY, h * 0.028, h * 0.021, {
    baseColor: kit.skin,
    shadowColor: kit.skinShadow,
    inkWidth: animeInk,
    muscleProfile: 'forearm',
    bulgeSide: domSign >= 0 ? 1 : -1,
    shadowSide: 1,
    muscleLines: h > 56,
  });

  // Dominant wristband
  drawAnimeLimb(
    ctx,
    domElbX + (domHndX - domElbX) * 0.72,
    domElbY + (domHndY - domElbY) * 0.72,
    domElbX + (domHndX - domElbX) * 0.9,
    domElbY + (domHndY - domElbY) * 0.9,
    h * 0.025,
    h * 0.024,
    {
      baseColor: kit.wristbandColor,
      shadowColor: 'rgba(14, 22, 20, 0.22)',
      inkWidth: animeInk * 0.85,
      muscleProfile: 'plain',
    }
  );

  // Kinetic motion swoosh arc during peak swing (never shown in still selfie photos)
  if (swooshAlpha > 0.08 && !reducedMotion && !staticPose) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(domHndX, domHndY - h * 0.12, h * 0.16, -Math.PI * 0.85, -Math.PI * 0.22);
    ctx.strokeStyle = `rgba(220, 242, 24, ${swooshAlpha * 0.55})`;
    ctx.lineWidth = Math.max(2, h * 0.022);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Champion's custom color-coded racquet in hand!
  drawCreativeChampionRacket(ctx, domHndX, domHndY - h * 0.11, h * 0.34, racketAngle, champion.racket);

  // Detailed anime hand gripping the racquet handle
  drawAnimeHand(
    ctx,
    domHndX,
    domHndY,
    Math.atan2(domHndY - domElbY, domHndX - domElbX),
    h * 0.03,
    kit.skin,
    kit.skinShadow,
    animeInk,
    'grip',
    domSign >= 0 ? 1 : -1
  );

  // Serve toss ball if active
  if (tossBallPos) {
    ctx.beginPath();
    ctx.arc(tossBallPos.x, tossBallPos.y, Math.max(3, h * 0.022), 0, Math.PI * 2);
    ctx.fillStyle = champion.ballTint;
    ctx.fill();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = Math.max(0.8, animeInk * 0.75);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws the favorite-surface tabletop texture (manicured grass, crushed red clay,
 * tournament blue/night/deco-turf hard court) with authentic court chalk/tape lines.
 */
export function drawSurfaceTabletop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  topW: number,
  botW: number,
  tableH: number,
  surface: ChampionSurface
) {
  const tl = { x: x - topW / 2, y };
  const tr = { x: x + topW / 2, y };
  const br = { x: x + botW / 2, y: y + tableH };
  const bl = { x: x - botW / 2, y: y + tableH };

  ctx.save();
  // Pedestal base shadow & museum stand legs
  const legInset = botW * 0.34;
  ctx.fillStyle = '#0D1210';
  ctx.fillRect(x - legInset - 10, y + tableH + 10, 18, tableH * 1.45);
  ctx.fillRect(x + legInset - 8, y + tableH + 10, 18, tableH * 1.45);
  // Subtle brass leg trim
  ctx.fillStyle = 'rgba(206, 174, 102, 0.35)';
  ctx.fillRect(x - legInset - 10, y + tableH + 10, 3, tableH * 1.45);
  ctx.fillRect(x + legInset + 7, y + tableH + 10, 3, tableH * 1.45);

  // Dark walnut/ebony beveled table apron lip
  const lipH = Math.max(11, tableH * 0.13);
  ctx.beginPath();
  ctx.moveTo(bl.x, bl.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(br.x - 4, br.y + lipH);
  ctx.lineTo(bl.x + 4, bl.y + lipH);
  ctx.closePath();
  const lipGrad = ctx.createLinearGradient(0, bl.y, 0, bl.y + lipH);
  lipGrad.addColorStop(0, '#2B241C');
  lipGrad.addColorStop(1, '#120F0C');
  ctx.fillStyle = lipGrad;
  ctx.fill();

  // Thin brushed-brass inlay line along front edge of table
  ctx.strokeStyle = 'rgba(216, 184, 112, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(bl.x + 2, bl.y + 2);
  ctx.lineTo(br.x - 2, br.y + 2);
  ctx.stroke();

  // Tabletop trapezoidal clip
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.save();
  ctx.clip();

  if (surface === 'grass' || surface === 'grass_classic') {
    // Alternating manicured championship grass mower bands
    const bands = 8;
    for (let i = 0; i < bands; i++) {
      const bx = x - botW / 2 + (botW * i) / bands;
      const bw = botW / bands + 1;
      ctx.fillStyle =
        i % 2 === 0
          ? surface === 'grass'
            ? '#245F39'
            : '#205536'
          : surface === 'grass'
            ? '#2F7246'
            : '#2A6743';
      ctx.fillRect(bx, y, bw, tableH);
    }
    // Subtle lush turf depth gradient
    const gShade = ctx.createLinearGradient(0, y, 0, y + tableH);
    gShade.addColorStop(0, 'rgba(10, 28, 16, 0.22)');
    gShade.addColorStop(0.5, 'rgba(255, 255, 255, 0.04)');
    gShade.addColorStop(1, 'rgba(8, 20, 12, 0.2)');
    ctx.fillStyle = gShade;
    ctx.fillRect(x - botW / 2, y, botW, tableH);

    // Crisp white chalk baseline + center T mark
    ctx.strokeStyle = 'rgba(246, 250, 246, 0.88)';
    ctx.lineWidth = Math.max(2.5, tableH * 0.032);
    ctx.beginPath();
    ctx.moveTo(x - botW * 0.44, y + tableH * 0.72);
    ctx.lineTo(x + botW * 0.44, y + tableH * 0.72);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y + tableH * 0.72);
    ctx.lineTo(x, y + tableH * 0.52);
    ctx.stroke();
  } else if (surface === 'clay' || surface === 'clay_vintage' || surface === 'clay_sunlit') {
    // Rich crushed red terracotta clay surface
    const clayGrad = ctx.createLinearGradient(0, y, 0, y + tableH);
    if (surface === 'clay_vintage') {
      clayGrad.addColorStop(0, '#994124');
      clayGrad.addColorStop(1, '#7C321A');
    } else if (surface === 'clay_sunlit') {
      clayGrad.addColorStop(0, '#CA5A2B');
      clayGrad.addColorStop(1, '#A4421D');
    } else {
      clayGrad.addColorStop(0, '#BC4E26');
      clayGrad.addColorStop(1, '#983A1B');
    }
    ctx.fillStyle = clayGrad;
    ctx.fillRect(x - botW / 2, y, botW, tableH);

    // Organic fine clay-dust speckles (deterministic pattern for silky zero-flicker 60fps!)
    ctx.fillStyle = 'rgba(255, 224, 196, 0.13)';
    for (let i = 0; i < 36; i++) {
      const px = x - botW * 0.46 + ((i * 73.1) % 100) * 0.0092 * botW;
      const py = y + ((i * 39.7) % 100) * 0.0096 * tableH;
      ctx.fillRect(px, py, 2.2, 1.4);
    }

    // Riveted white clay tape line
    ctx.strokeStyle = 'rgba(248, 245, 240, 0.86)';
    ctx.lineWidth = Math.max(2.6, tableH * 0.034);
    ctx.beginPath();
    ctx.moveTo(x - botW * 0.44, y + tableH * 0.74);
    ctx.lineTo(x + botW * 0.44, y + tableH * 0.74);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - botW * 0.25, y + tableH * 0.16);
    ctx.lineTo(x - botW * 0.3, y + tableH * 0.74);
    ctx.stroke();
  } else {
    // Hard court surfaces: Blue Hard / Night Hard / Deco-Turf Teal
    const hardGrad = ctx.createLinearGradient(0, y, 0, y + tableH);
    if (surface === 'hard_blue') {
      hardGrad.addColorStop(0, '#22599A');
      hardGrad.addColorStop(1, '#1A457A');
    } else if (surface === 'hard_night') {
      hardGrad.addColorStop(0, '#273D66');
      hardGrad.addColorStop(1, '#1A2B4C');
    } else {
      hardGrad.addColorStop(0, '#1F646B');
      hardGrad.addColorStop(1, '#174D54');
    }
    ctx.fillStyle = hardGrad;
    ctx.fillRect(x - botW / 2, y, botW, tableH);

    // Subtle outer apron border
    ctx.fillStyle = surface === 'hard_night' ? 'rgba(18, 66, 52, 0.42)' : 'rgba(16, 44, 72, 0.36)';
    ctx.fillRect(x - botW / 2, y, botW, tableH * 0.2);

    // Crisp acrylic court lines
    ctx.strokeStyle = 'rgba(244, 248, 250, 0.9)';
    ctx.lineWidth = Math.max(2.5, tableH * 0.032);
    ctx.beginPath();
    ctx.moveTo(x - botW * 0.44, y + tableH * 0.22);
    ctx.lineTo(x + botW * 0.44, y + tableH * 0.22);
    ctx.moveTo(x - botW * 0.44, y + tableH * 0.76);
    ctx.lineTo(x + botW * 0.44, y + tableH * 0.76);
    ctx.stroke();
  }

  // Soft overhead gallery spotlight reflection sheen across the table
  const spot = ctx.createRadialGradient(x, y + tableH * 0.44, tableH * 0.05, x, y + tableH * 0.44, botW * 0.44);
  spot.addColorStop(0, 'rgba(255, 250, 232, 0.18)');
  spot.addColorStop(1, 'rgba(255, 250, 232, 0)');
  ctx.fillStyle = spot;
  ctx.fillRect(x - botW / 2, y, botW, tableH);

  ctx.restore(); // end tabletop clip

  // Crisp bevel outline around tabletop
  ctx.strokeStyle = 'rgba(232, 210, 152, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws iconic, logo-free memorabilia gear items resting on the champion's favorite-surface table.
 */
function drawTableGearItem(
  ctx: CanvasRenderingContext2D,
  item: TableGearItem,
  x: number,
  y: number,
  s: number,
  champion: HallwayChampion
) {
  ctx.save();
  ctx.translate(x, y);

  // Subtle ambient contact shadow on the court tabletop
  ctx.beginPath();
  ctx.ellipse(0, s * 0.22, s * 0.56, s * 0.16, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 12, 10, 0.28)';
  ctx.fill();

  switch (item) {
    case 'twin_bottles': {
      // Iconic pair of perfectly aligned courtside hydration bottles (zero logo!)
      const drawBottle = (bx: number, capColor: string, bodyColor: string) => {
        drawRoundedRectPath(ctx, bx - s * 0.14, -s * 0.34, s * 0.28, s * 0.54, s * 0.06);
        ctx.fillStyle = bodyColor;
        ctx.fill();
        // Clean mid-band stripe
        ctx.fillStyle = capColor;
        ctx.fillRect(bx - s * 0.14, -s * 0.12, s * 0.28, s * 0.12);
        // Bottle neck & sport nozzle cap
        drawRoundedRectPath(ctx, bx - s * 0.08, -s * 0.46, s * 0.16, s * 0.13, s * 0.03);
        ctx.fillStyle = capColor;
        ctx.fill();
        // Gloss highlight
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.fillRect(bx - s * 0.09, -s * 0.3, s * 0.04, s * 0.44);
      };
      drawBottle(-s * 0.21, '#E86122', '#DCE6ED');
      drawBottle(s * 0.21, '#191C1F', '#F3F6F4');
      break;
    }

    case 'white_cardigan':
    case 'polo_fold':
    case 'sleeveless_fold':
    case 'pleated_dress_fold': {
      // Neatly folded championship garment (zero logo)
      const isCardigan = item === 'white_cardigan';
      const isDress = item === 'pleated_dress_fold';
      const baseColor = isCardigan ? '#F7F8F5' : champion.kit.jersey;
      const trimColor = isCardigan ? '#C6A353' : champion.kit.jerseyTrim;

      drawRoundedRectPath(ctx, -s * 0.48, -s * 0.26, s * 0.96, s * 0.48, s * 0.09);
      ctx.fillStyle = baseColor;
      ctx.fill();
      ctx.strokeStyle = 'rgba(18, 22, 20, 0.2)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Collar / V-neck / Zipper / Pleat detail
      if (isCardigan) {
        // Gold center zip & twin heritage lapel stripes
        ctx.strokeStyle = trimColor;
        ctx.lineWidth = Math.max(2, s * 0.045);
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.25);
        ctx.lineTo(0, s * 0.21);
        ctx.stroke();
        ctx.strokeStyle = '#1E4D3B';
        ctx.lineWidth = Math.max(1.4, s * 0.032);
        ctx.beginPath();
        ctx.moveTo(-s * 0.18, -s * 0.25);
        ctx.lineTo(0, -s * 0.05);
        ctx.lineTo(s * 0.18, -s * 0.25);
        ctx.stroke();
      } else if (isDress) {
        // Gold waist sash & crisp pleats
        ctx.fillStyle = trimColor;
        ctx.fillRect(-s * 0.46, -s * 0.02, s * 0.92, s * 0.08);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        for (let p = -3; p <= 3; p++) {
          ctx.beginPath();
          ctx.moveTo(p * s * 0.11, s * 0.06);
          ctx.lineTo(p * s * 0.13, s * 0.22);
          ctx.stroke();
        }
      } else {
        // Structured collar + accent chest band
        ctx.fillStyle = trimColor;
        ctx.fillRect(-s * 0.46, -s * 0.06, s * 0.92, s * 0.085);
        ctx.beginPath();
        ctx.moveTo(-s * 0.2, -s * 0.26);
        ctx.lineTo(0, -s * 0.1);
        ctx.lineTo(s * 0.2, -s * 0.26);
        ctx.strokeStyle = trimColor;
        ctx.lineWidth = Math.max(1.8, s * 0.04);
        ctx.stroke();
      }
      break;
    }

    case 'denim_shorts_fold': {
      // Iconic 90s acid-washed denim shorts fold with hot-magenta liner accent
      drawRoundedRectPath(ctx, -s * 0.46, -s * 0.24, s * 0.92, s * 0.44, s * 0.08);
      ctx.fillStyle = '#335985';
      ctx.fill();
      ctx.fillStyle = '#EC3B83';
      ctx.fillRect(-s * 0.44, s * 0.12, s * 0.88, s * 0.08);
      ctx.strokeStyle = '#E5C675';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(-s * 0.4, -s * 0.18, s * 0.8, s * 0.26);
      ctx.setLineDash([]);
      break;
    }

    case 'white_headband':
    case 'striped_headband':
    case 'tied_bandana':
    case 'neon_bandana':
    case 'beaded_band': {
      // Headgear piece
      const bandColor =
        item === 'white_headband'
          ? '#F6F7F4'
          : item === 'striped_headband'
            ? '#F3F0E6'
            : item === 'neon_bandana'
              ? '#EC3B83'
              : item === 'beaded_band'
                ? '#1B1922'
                : champion.kit.headband ?? '#E86122';

      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.44, s * 0.19, -0.08, 0, Math.PI * 2);
      ctx.strokeStyle = bandColor;
      ctx.lineWidth = Math.max(5, s * 0.15);
      ctx.stroke();

      if (item === 'striped_headband') {
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.44, s * 0.19, -0.08, 0, Math.PI * 2);
        ctx.strokeStyle = '#1D3252';
        ctx.lineWidth = Math.max(2, s * 0.055);
        ctx.stroke();
      } else if (item === 'beaded_band') {
        for (let b = 0; b < 7; b++) {
          const a = (b / 7) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * s * 0.42, Math.sin(a) * s * 0.18, Math.max(2.2, s * 0.055), 0, Math.PI * 2);
          ctx.fillStyle = b % 2 === 0 ? '#E8C66D' : '#F8F7F2';
          ctx.fill();
        }
      } else if (item === 'tied_bandana' || item === 'neon_bandana') {
        // Iconic knotted trailing tails
        ctx.strokeStyle = bandColor;
        ctx.lineWidth = Math.max(3, s * 0.09);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s * 0.36, -s * 0.04);
        ctx.quadraticCurveTo(s * 0.56, s * 0.08, s * 0.64, s * 0.22);
        ctx.moveTo(s * 0.34, s * 0.02);
        ctx.quadraticCurveTo(s * 0.46, s * 0.18, s * 0.5, s * 0.3);
        ctx.stroke();
      }
      break;
    }

    case 'arm_sleeve': {
      // Sleek compression performance sleeve
      ctx.save();
      ctx.rotate(-0.22);
      drawRoundedRectPath(ctx, -s * 0.46, -s * 0.13, s * 0.92, s * 0.26, s * 0.1);
      ctx.fillStyle = '#172844';
      ctx.fill();
      ctx.fillStyle = '#F2F6FA';
      ctx.fillRect(-s * 0.38, -s * 0.13, s * 0.08, s * 0.26);
      ctx.fillRect(s * 0.3, -s * 0.13, s * 0.08, s * 0.26);
      ctx.restore();
      break;
    }

    case 'leather_grip_roll': {
      // Classic rolled tan leather grip coil
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = '#9C6235';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = '#5C371C';
      ctx.fill();
      ctx.strokeStyle = '#C98F5A';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.24, 0, Math.PI * 1.7);
      ctx.stroke();
      break;
    }

    case 'wristbands': {
      // Pair of clean double-wide terry wristbands
      const drawBand = (bx: number) => {
        drawRoundedRectPath(ctx, bx - s * 0.16, -s * 0.18, s * 0.32, s * 0.36, s * 0.08);
        ctx.fillStyle = champion.kit.wristbandColor;
        ctx.fill();
        ctx.fillStyle = champion.kit.jerseyTrim;
        ctx.fillRect(bx - s * 0.16, -s * 0.03, s * 0.32, s * 0.06);
      };
      drawBand(-s * 0.21);
      drawBand(s * 0.21);
      break;
    }

    default: {
      // Iconic logo-free tennis court shoe (tailored colors per legend!)
      const shoeColor = champion.kit.shoe;
      const accent = champion.kit.shoeAccent;
      const isHighTop = item === 'neon_hightops';

      // Shoe upper silhouette
      ctx.beginPath();
      ctx.moveTo(-s * 0.5, s * 0.14);
      ctx.lineTo(-s * 0.48, isHighTop ? -s * 0.36 : -s * 0.22);
      ctx.lineTo(-s * 0.14, isHighTop ? -s * 0.34 : -s * 0.2);
      ctx.quadraticCurveTo(s * 0.08, -s * 0.12, s * 0.32, -s * 0.04);
      ctx.quadraticCurveTo(s * 0.54, 0, s * 0.52, s * 0.14);
      ctx.closePath();
      ctx.fillStyle = shoeColor;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 20, 18, 0.26)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Clean accent midsole & heel stabilizer (zero brand logos)
      drawRoundedRectPath(ctx, -s * 0.51, s * 0.1, s * 1.04, s * 0.12, s * 0.05);
      ctx.fillStyle = item === 'vintage_canvas_shoes' ? '#E9E2D0' : '#F4F6F5';
      ctx.fill();
      drawRoundedRectPath(ctx, -s * 0.48, s * 0.02, s * 0.32, s * 0.1, s * 0.04);
      ctx.fillStyle = accent;
      ctx.fill();

      // Crisp shoe laces
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(1.3, s * 0.032);
      for (let l = 0; l < 3; l++) {
        const lx = -s * 0.04 + l * s * 0.095;
        const ly = -s * 0.14 + l * s * 0.04;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + s * 0.05, ly - s * 0.05);
        ctx.stroke();
      }
      break;
    }
  }

  ctx.restore();
}

/**
 * Renders one complete Champion Alcove (Framed Silhouette Portrait + Game-Style Animated Legend +
 * Favorite-Surface Display Table with Iconic Gear & Creative Logo-Free Racquet).
 */
function drawChampionAlcove(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number,
  alcoveW: number,
  alcoveH: number,
  champion: HallwayChampion,
  animTimeMs: number,
  focusAlpha: number,
  reducedMotion = false,
  showPlaqueName = true,
  staticPose = false
) {
  ctx.save();
  ctx.globalAlpha = clamp(focusAlpha, 0, 1);

  const portraitW = Math.min(alcoveW * 0.62, alcoveH * 0.44);
  const portraitH = portraitW * 1.18;
  const portraitX = centerX - portraitW / 2;
  const portraitY = topY + alcoveH * 0.065;

  // Overhead brass gallery picture lamp casting warm spotlight cone
  const lampW = portraitW * 0.42;
  const lampY = portraitY - Math.max(14, alcoveH * 0.034);
  const coneGrad = ctx.createLinearGradient(centerX, lampY, centerX, portraitY + portraitH * 1.12);
  coneGrad.addColorStop(0, 'rgba(255, 240, 198, 0.28)');
  coneGrad.addColorStop(0.55, 'rgba(255, 236, 186, 0.09)');
  coneGrad.addColorStop(1, 'rgba(255, 236, 186, 0)');
  ctx.beginPath();
  ctx.moveTo(centerX - lampW * 0.4, lampY);
  ctx.lineTo(centerX + lampW * 0.4, lampY);
  ctx.lineTo(centerX + portraitW * 0.78, portraitY + portraitH * 1.12);
  ctx.lineTo(centerX - portraitW * 0.78, portraitY + portraitH * 1.12);
  ctx.closePath();
  ctx.fillStyle = coneGrad;
  ctx.fill();

  drawRoundedRectPath(ctx, centerX - lampW / 2, lampY - 5, lampW, 8, 4);
  ctx.fillStyle = '#C9A962';
  ctx.fill();
  ctx.fillStyle = '#FFF5D6';
  ctx.fillRect(centerX - lampW * 0.36, lampY + 1, lampW * 0.72, 2.5);

  // Museum Portrait Drop Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  drawRoundedRectPath(ctx, portraitX + 8, portraitY + 10, portraitW, portraitH, 4);
  ctx.fill();

  // Ornate Brushed-Gold Outer Gallery Frame
  const framePad = Math.max(7, portraitW * 0.052);
  const frameGrad = ctx.createLinearGradient(portraitX, portraitY, portraitX + portraitW, portraitY + portraitH);
  frameGrad.addColorStop(0, '#E0C47C');
  frameGrad.addColorStop(0.45, champion.portraitPalette.frameGold);
  frameGrad.addColorStop(1, '#7A5F2C');
  drawRoundedRectPath(ctx, portraitX, portraitY, portraitW, portraitH, 4);
  ctx.fillStyle = frameGrad;
  ctx.fill();

  // Cream Museum Mat Inner Border
  const matPad = Math.max(5, portraitW * 0.036);
  drawRoundedRectPath(
    ctx,
    portraitX + framePad,
    portraitY + framePad,
    portraitW - framePad * 2,
    portraitH - framePad * 2,
    2
  );
  ctx.fillStyle = '#EFECE2';
  ctx.fill();

  // Inner Painted Portrait Canvas
  const artX = portraitX + framePad + matPad;
  const artY = portraitY + framePad + matPad;
  const artW = portraitW - (framePad + matPad) * 2;
  const artH = portraitH - (framePad + matPad) * 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(artX, artY, artW, artH);
  ctx.clip();

  const bgGrad = ctx.createLinearGradient(artX, artY, artX, artY + artH);
  bgGrad.addColorStop(0, champion.portraitPalette.bgTop);
  bgGrad.addColorStop(1, champion.portraitPalette.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(artX, artY, artW, artH);

  // Subtle architectural court-line motif inside portrait background
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(artX + artW * 0.08, artY + artH * 0.08, artW * 0.84, artH * 0.84);

  // Iconic Legend Silhouette (zero player names!)
  drawLegendSilhouette(ctx, centerX, artY + artH * 0.94, artH * 0.82, champion);
  ctx.restore();

  // Simple Brushed-Brass Nameplate on live hallway view (omitted completely for pure text-free selfies!)
  if (showPlaqueName) {
    const plaqueH = Math.max(17, framePad * 1.65);
    const fontSize = Math.max(10, Math.min(13, Math.round(plaqueH * 0.56)));
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    const maxPlaqueW = portraitW * 0.86;
    const measuredW = ctx.measureText(champion.name).width + 18;
    const plaqueW = Math.min(maxPlaqueW, Math.max(66, measuredW));
    const plaqueY = portraitY + portraitH - plaqueH * 0.72;

    drawRoundedRectPath(ctx, centerX - plaqueW / 2, plaqueY, plaqueW, plaqueH, 2.5);
    ctx.fillStyle = '#181511';
    ctx.fill();
    ctx.strokeStyle = '#D4B46A';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#F5E4AE';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(champion.name, centerX, plaqueY + plaqueH * 0.52, plaqueW - 10);
  }

  // Game-Style Animated Character performing signature movement in front of the portrait!
  const tableTopY = portraitY + portraitH + alcoveH * 0.085;
  const charGroundY = tableTopY + alcoveH * 0.018;
  const charH = Math.min(alcoveH * 0.37, portraitH * 0.76);
  const charX = centerX + portraitW * 0.34;

  // Low dark gallery stage pad right under character
  ctx.beginPath();
  ctx.ellipse(charX, charGroundY + 3, charH * 0.28, charH * 0.06, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(18, 26, 22, 0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(216, 184, 112, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  drawAnimatedHallwayCharacter(
    ctx,
    charX,
    charGroundY,
    charH,
    champion,
    animTimeMs,
    reducedMotion,
    staticPose
  );

  // Favorite-Surface Display Table in the foreground!
  const tableTopW = Math.min(alcoveW * 0.72, alcoveH * 0.72);
  const tableBotW = Math.min(alcoveW * 0.9, tableTopW * 1.24);
  const tableH = Math.min(alcoveH * 0.23, tableTopW * 0.36);

  drawSurfaceTabletop(ctx, centerX, tableTopY, tableTopW, tableBotW, tableH, champion.surface);

  // Creative Logo-Free Color-Coded Racquet resting prominently in the center of the surface table
  const racketLen = Math.min(tableBotW * 0.44, tableH * 1.62);
  drawCreativeChampionRacket(
    ctx,
    centerX - tableBotW * 0.02,
    tableTopY + tableH * 0.52,
    racketLen,
    -1.08,
    champion.racket
  );

  // Iconic Logo-Free Gear arranged neatly on left & right flanks of the surface table
  const gearScale = Math.min(tableH * 0.42, tableBotW * 0.115);
  const gearSlots: Array<{ x: number; y: number }> = [
    { x: centerX - tableBotW * 0.3, y: tableTopY + tableH * 0.45 },
    { x: centerX + tableBotW * 0.3, y: tableTopY + tableH * 0.46 },
    { x: centerX - tableBotW * 0.24, y: tableTopY + tableH * 0.74 },
    { x: centerX + tableBotW * 0.25, y: tableTopY + tableH * 0.74 },
  ];

  champion.gearItems.slice(0, 4).forEach((item, idx) => {
    const slot = gearSlots[idx];
    if (!slot) return;
    drawTableGearItem(ctx, item, slot.x, slot.y, gearScale, champion);
  });

  // Fresh championship tennis ball resting near the racquet head
  const ballR = Math.max(5.5, tableH * 0.068);
  const bx = centerX + tableBotW * 0.12;
  const by = tableTopY + tableH * 0.68;
  ctx.beginPath();
  ctx.ellipse(bx + 2, by + ballR * 0.82, ballR * 1.05, ballR * 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(5, 10, 8, 0.36)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(bx, by, ballR, 0, Math.PI * 2);
  ctx.fillStyle = champion.ballTint;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = Math.max(1, ballR * 0.16);
  ctx.beginPath();
  ctx.arc(bx - ballR * 0.48, by, ballR * 0.68, -0.7, 0.7);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws the grand receding First-Person Hallway of Champions architectural corridor
 * (wood-paneled walls, marble runner floor, coffered ceiling beams, warm gallery sconces,
 * and distant perspective portrait bays gliding past as the user walks).
 */
export function drawHallwayArchitecture(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cameraPos: number,
  bobX: number,
  bobY: number
) {
  const vx = W * 0.5 + bobX * 0.55;
  const vy = H * 0.41 + bobY * 0.4;

  // Deep atmospheric museum corridor backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0D1311');
  bg.addColorStop(0.42, '#16211D');
  bg.addColorStop(1, '#0C1210');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Far vanishing arch glow at the end of the long hallway
  const archW = Math.min(W * 0.22, 220);
  const archH = Math.min(H * 0.28, 220);
  const farGlow = ctx.createRadialGradient(vx, vy, 8, vx, vy, archW * 1.4);
  farGlow.addColorStop(0, 'rgba(220, 200, 146, 0.24)');
  farGlow.addColorStop(0.55, 'rgba(30, 77, 59, 0.16)');
  farGlow.addColorStop(1, 'rgba(12, 18, 16, 0)');
  ctx.fillStyle = farGlow;
  ctx.fillRect(0, 0, W, H);

  // Perspective Ceiling
  const ceilGrad = ctx.createLinearGradient(0, 0, 0, vy);
  ceilGrad.addColorStop(0, '#0F1613');
  ceilGrad.addColorStop(1, '#1A2621');
  ctx.fillStyle = ceilGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(vx + archW * 0.5, vy - archH * 0.5);
  ctx.lineTo(vx - archW * 0.5, vy - archH * 0.5);
  ctx.closePath();
  ctx.fill();

  // Perspective Left & Right Wood-Paneled Walls
  const wallGradL = ctx.createLinearGradient(0, 0, vx, 0);
  wallGradL.addColorStop(0, '#121C18');
  wallGradL.addColorStop(1, '#1E2D26');
  ctx.fillStyle = wallGradL;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(vx - archW * 0.5, vy - archH * 0.5);
  ctx.lineTo(vx - archW * 0.5, vy + archH * 0.52);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();

  const wallGradR = ctx.createLinearGradient(W, 0, vx, 0);
  wallGradR.addColorStop(0, '#121C18');
  wallGradR.addColorStop(1, '#1E2D26');
  ctx.fillStyle = wallGradR;
  ctx.beginPath();
  ctx.moveTo(W, 0);
  ctx.lineTo(vx + archW * 0.5, vy - archH * 0.5);
  ctx.lineTo(vx + archW * 0.5, vy + archH * 0.52);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Perspective Polished Gallery Floor + Emerald Championship Carpet Runner
  const floorGrad = ctx.createLinearGradient(0, vy + archH * 0.5, 0, H);
  floorGrad.addColorStop(0, '#161F1B');
  floorGrad.addColorStop(0.45, '#1D2924');
  floorGrad.addColorStop(1, '#101815');
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(vx - archW * 0.5, vy + archH * 0.52);
  ctx.lineTo(vx + archW * 0.5, vy + archH * 0.52);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Grand emerald & gold-trimmed center gallery carpet runner
  ctx.beginPath();
  ctx.moveTo(W * 0.24 + bobX * 0.3, H);
  ctx.lineTo(vx - archW * 0.25, vy + archH * 0.52);
  ctx.lineTo(vx + archW * 0.25, vy + archH * 0.52);
  ctx.lineTo(W * 0.76 + bobX * 0.3, H);
  ctx.closePath();
  ctx.fillStyle = '#183F30';
  ctx.fill();

  ctx.strokeStyle = 'rgba(210, 178, 108, 0.52)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W * 0.26 + bobX * 0.3, H);
  ctx.lineTo(vx - archW * 0.22, vy + archH * 0.52);
  ctx.moveTo(W * 0.74 + bobX * 0.3, H);
  ctx.lineTo(vx + archW * 0.22, vy + archH * 0.52);
  ctx.stroke();

  // Moving perspective corridor bays (pillars, ceiling ribs, wall sconces & distant gallery portraits!)
  const strideFrac = ((cameraPos % 1) + 1) % 1;
  for (let depthIdx = 7; depthIdx >= 0; depthIdx--) {
    const z = depthIdx + (1 - strideFrac); // 0.01 .. 8
    const persp = 1 / (0.38 + z * 0.52); // larger near viewer, smaller far down hallway
    const halfW = W * 0.54 * persp;
    const topY = vy - H * 0.44 * persp;
    const botY = vy + H * 0.52 * persp;

    const leftX = vx - halfW;
    const rightX = vx + halfW;

    // Ceiling coffered beam
    ctx.strokeStyle = `rgba(216, 186, 118, ${clamp(persp * 0.26, 0.04, 0.24)})`;
    ctx.lineWidth = Math.max(1, 3.2 * persp);
    ctx.beginPath();
    ctx.moveTo(leftX, topY);
    ctx.lineTo(rightX, topY);
    ctx.stroke();

    // Overhead warm recessed gallery spotlight on ceiling
    const lightR = Math.max(2, 10 * persp);
    ctx.beginPath();
    ctx.ellipse(vx, topY + 2, lightR * 1.9, lightR * 0.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 240, 198, ${clamp(persp * 0.55, 0.08, 0.45)})`;
    ctx.fill();

    // Left & right vertical gallery wall pilasters
    ctx.strokeStyle = `rgba(216, 186, 118, ${clamp(persp * 0.22, 0.04, 0.2)})`;
    ctx.lineWidth = Math.max(1, 3.5 * persp);
    ctx.beginPath();
    ctx.moveTo(leftX, topY);
    ctx.lineTo(leftX, botY);
    ctx.moveTo(rightX, topY);
    ctx.lineTo(rightX, botY);
    ctx.stroke();

    // Floor marble transverse seam
    ctx.strokeStyle = `rgba(255, 255, 255, ${clamp(persp * 0.1, 0.02, 0.09)})`;
    ctx.lineWidth = Math.max(0.75, 1.4 * persp);
    ctx.beginPath();
    ctx.moveTo(leftX, botY);
    ctx.lineTo(rightX, botY);
    ctx.stroke();

    // Subtle glowing distant framed portraits receding along left & right hallway walls
    if (depthIdx >= 1 && depthIdx <= 5) {
      const nextPersp = 1 / (0.38 + (z + 0.55) * 0.52);
      const midP = (persp + nextPersp) * 0.5;
      const pTop = vy - H * 0.23 * midP;
      const pBot = vy + H * 0.12 * midP;
      const lx1 = vx - W * 0.515 * persp;
      const lx2 = vx - W * 0.515 * nextPersp;
      const rx1 = vx + W * 0.515 * persp;
      const rx2 = vx + W * 0.515 * nextPersp;
      const frameAlpha = clamp(midP * 0.48, 0.08, 0.36);

      // Left wall receding portrait frame
      ctx.beginPath();
      ctx.moveTo(lx1, pTop);
      ctx.lineTo(lx2, vy - H * 0.23 * nextPersp);
      ctx.lineTo(lx2, vy + H * 0.12 * nextPersp);
      ctx.lineTo(lx1, pBot);
      ctx.closePath();
      ctx.fillStyle = `rgba(26, 40, 34, ${frameAlpha})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(216, 184, 112, ${frameAlpha * 1.25})`;
      ctx.lineWidth = Math.max(1, 2 * midP);
      ctx.stroke();

      // Right wall receding portrait frame
      ctx.beginPath();
      ctx.moveTo(rx1, pTop);
      ctx.lineTo(rx2, vy - H * 0.23 * nextPersp);
      ctx.lineTo(rx2, vy + H * 0.12 * nextPersp);
      ctx.lineTo(rx1, pBot);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Distant sunlit arched corridor doorway at vanishing point
  ctx.beginPath();
  ctx.arc(vx, vy - archH * 0.12, archW * 0.34, Math.PI, 0, false);
  ctx.lineTo(vx + archW * 0.34, vy + archH * 0.52);
  ctx.lineTo(vx - archW * 0.34, vy + archH * 0.52);
  ctx.closePath();
  ctx.fillStyle = 'rgba(220, 206, 162, 0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(216, 184, 112, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/**
 * Renders the live 60fps First-Person Hallway of Champions scene.
 */
export function renderHallwayFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: HallwayRenderState
) {
  const { cameraPos, walkVelocity, walkPhase, animTimeMs, reducedMotion = false } = state;

  // Natural subtle first-person walking stride bob while gliding down the corridor
  const walkAmt = reducedMotion ? 0 : clamp(Math.abs(walkVelocity) * 1.2, 0, 1);
  const bobY = Math.sin(walkPhase * 2) * 7.5 * walkAmt;
  const bobX = Math.cos(walkPhase) * 5.0 * walkAmt;

  // 1. First-person architectural Hallway of Champions corridor
  drawHallwayArchitecture(ctx, width, height, cameraPos, bobX, bobY);

  // 2. Render visible champion alcoves (current + adjacent neighbors sliding in perspective)
  const centerIdx = Math.round(cameraPos);
  const isCompact = width < 640;
  const topSafe = isCompact ? 62 : 70;
  const bottomSafe = isCompact ? 158 : 138;
  const usableH = Math.max(260, height - topSafe - bottomSafe);
  const baseAlcoveW = Math.min(width * (isCompact ? 0.94 : 0.62), usableH * 1.05);

  const visibleOffsets = [-1, 1, 0]; // Draw neighbors first, focal champion crisp on top
  for (const delta of visibleOffsets) {
    const idx = centerIdx + delta;
    if (idx < 0 || idx >= HALLWAY_CHAMPIONS.length) continue;
    const champion = HALLWAY_CHAMPIONS[idx];
    const rel = idx - cameraPos; // 0 when centered right in front of viewer
    const absRel = Math.abs(rel);
    if (absRel > 1.35) continue;

    // Perspective lateral glide + slight depth scale down as alcoves move to periphery
    const scale = clamp(1 - absRel * 0.34, 0.52, 1);
    const xSpacing = isCompact ? width * 0.92 : Math.min(width * 0.68, baseAlcoveW * 1.18);
    const cx = width * 0.5 + rel * xSpacing + bobX;
    const cyTop = topSafe + (1 - scale) * usableH * 0.16 + bobY;
    const alpha = clamp(1 - Math.pow(absRel, 1.45) * 0.82, 0.14, 1);

    drawChampionAlcove(
      ctx,
      cx,
      cyTop,
      baseAlcoveW * scale,
      usableH * scale,
      champion,
      animTimeMs,
      alpha,
      reducedMotion
    );
  }

  // Subtle museum edge vignette to keep focal portrait & gear table crisp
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
 * Exact hit-test for the centered framed portrait in the Hallway of Champions
 * so users can click/tap the portrait to learn more about the champion.
 */
export function hitTestHallwayPortrait(
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  const isCompact = width < 640;
  const topSafe = isCompact ? 62 : 70;
  const bottomSafe = isCompact ? 158 : 138;
  const usableH = Math.max(260, height - topSafe - bottomSafe);
  const baseAlcoveW = Math.min(width * (isCompact ? 0.94 : 0.62), usableH * 1.05);

  const portraitW = Math.min(baseAlcoveW * 0.62, usableH * 0.44);
  const portraitH = portraitW * 1.18;
  const portraitX = width * 0.5 - portraitW / 2;
  const portraitY = topSafe + usableH * 0.065;
  const pad = 12;

  return (
    x >= portraitX - pad &&
    x <= portraitX + portraitW + pad &&
    y >= portraitY - pad &&
    y <= portraitY + portraitH + pad
  );
}

/**
 * Generates a high-resolution, completely text-free social media photo
 * featuring ONLY the champion's portrait, animated character, and favorite-surface
 * table with iconic logo-free gear & racquet — zero app name and zero text overlays.
 */
export function renderChampionSelfieCard(
  champion: HallwayChampion,
  animTimeMs: number,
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

  // 1. Atmospheric Hallway of Champions architectural backdrop
  drawHallwayArchitecture(ctx, W, H, champion.index, 0, 0);

  // 2. Responsive framing so portrait + character + gear table fill every social ratio cleanly
  const isWide = W > H;
  const topPad = isWide ? H * 0.045 : H * 0.085;
  const bottomPad = isWide ? H * 0.045 : H * 0.085;
  const usableH = H - topPad - bottomPad;
  const alcoveH = usableH * (isWide ? 1.04 : 0.96);
  const alcoveW = isWide
    ? Math.min(W * 0.72, alcoveH * 1.12)
    : Math.min(W * 0.94, alcoveH * 0.94);

  drawChampionAlcove(
    ctx,
    W * 0.5,
    topPad,
    alcoveW,
    alcoveH,
    champion,
    0,
    1,
    true,
    false, // Pure text-free photo: zero plaque text, zero app title, zero captions
    true // Static poised stance: player stands completely still for the captured photo
  );

  // Subtle museum edge vignette for studio photo depth (zero text)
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
