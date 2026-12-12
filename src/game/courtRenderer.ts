import type { CameraMode, CourtRenderState, CourtSide, ServeZone, ShotDirection, Vec3 } from '../types/tennis';
import { COURT, COURT_LEVEL_CAMERA, createProjector } from './projection';
import { resolveShotDirectionGeometry } from './engine';

interface PlayerKitPalette {
  skin: string;
  skinShadow: string;
  hair: string;
  jersey: string;
  jerseyShadow: string;
  jerseyTrim: string;
  shorts: string;
  shortsShadow: string;
  shoe: string;
  shoeAccent: string;
  headband: string | null;
  hasCap?: boolean;
  racketFrame: string;
  racketAccent: string;
}

const NEAR_PLAYER_KIT: PlayerKitPalette = {
  skin: '#D9A782',
  skinShadow: '#B88460',
  hair: '#1E2321',
  jersey: '#F4F7F4',
  jerseyShadow: '#CFD9D2',
  jerseyTrim: '#1F5C44',
  shorts: '#16241F',
  shortsShadow: '#0E1714',
  shoe: '#F4F7F4',
  shoeAccent: '#DCF218',
  headband: '#DCF218',
  racketFrame: '#1C2421',
  racketAccent: '#DCF218',
};

const OPPONENT_KITS: Record<string, PlayerKitPalette> = {
  vance: {
    skin: '#D6A37E',
    skinShadow: '#B27E5B',
    hair: '#221E1C',
    jersey: '#1E3A5F',
    jerseyShadow: '#132742',
    jerseyTrim: '#DCF218',
    shorts: '#161F28',
    shortsShadow: '#0E141B',
    shoe: '#ECF2EE',
    shoeAccent: '#DCF218',
    headband: '#F4F7F4',
    racketFrame: '#1A2024',
    racketAccent: '#DCF218',
  },
  sato: {
    skin: '#DFB48E',
    skinShadow: '#BC8E6A',
    hair: '#17191B',
    jersey: '#9B292E',
    jerseyShadow: '#731C20',
    jerseyTrim: '#F5F7F5',
    shorts: '#1B2024',
    shortsShadow: '#111518',
    shoe: '#F2F4F3',
    shoeAccent: '#D94B4F',
    headband: '#F5F7F5',
    hasCap: true,
    racketFrame: '#252A2E',
    racketAccent: '#E05257',
  },
  kovac: {
    skin: '#E2B796',
    skinShadow: '#BF9170',
    hair: '#6E5338',
    jersey: '#235A9C',
    jerseyShadow: '#173E6E',
    jerseyTrim: '#E6F0FA',
    shorts: '#172336',
    shortsShadow: '#0F1826',
    shoe: '#EFF4F8',
    shoeAccent: '#5AA4F0',
    headband: null,
    racketFrame: '#1B2636',
    racketAccent: '#6EB5FF',
  },
  silva: {
    skin: '#C48B62',
    skinShadow: '#9F6A44',
    hair: '#1B1715',
    jersey: '#B94B26',
    jerseyShadow: '#8D3619',
    jerseyTrim: '#F4DFC8',
    shorts: '#1F1D1C',
    shortsShadow: '#131211',
    shoe: '#F3EEE8',
    shoeAccent: '#E37345',
    headband: '#1F1D1C',
    racketFrame: '#241F1D',
    racketAccent: '#F07D4A',
  },
  brooks: {
    skin: '#8D5B3E',
    skinShadow: '#6B422A',
    hair: '#161414',
    jersey: '#1E2523',
    jerseyShadow: '#121715',
    jerseyTrim: '#E2BD62',
    shorts: '#141918',
    shortsShadow: '#0B0F0E',
    shoe: '#1D2220',
    shoeAccent: '#E2BD62',
    headband: '#E2BD62',
    racketFrame: '#161918',
    racketAccent: '#E2BD62',
  },
};

function getOpponentKit(opponentId?: string): PlayerKitPalette {
  if (opponentId && OPPONENT_KITS[opponentId]) {
    return OPPONENT_KITS[opponentId];
  }
  return OPPONENT_KITS.vance;
}

/**
 * Configures a crisp retina canvas backing store with strict mobile GPU VRAM ceilings
 * so detailed characters and smooth 30fps gameplay never crash or stutter on phones.
 */
export function prepareHDCanvas(
  canvas: HTMLCanvasElement
): { ctx: CanvasRenderingContext2D; width: number; height: number } | null {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(200, Math.round(rect.width));
  const height = Math.max(140, Math.round(rect.height));

  const isBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';
  const nativeDpr = isBrowser ? window.devicePixelRatio || 1 : 1;
  const isMobile =
    isBrowser &&
    (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1);

  // Balanced Retina scaling: crisp edges without exhausting mobile GPU memory
  let targetDpr = isMobile
    ? Math.min(2.25, Math.max(nativeDpr, 1.5))
    : Math.min(2.5, Math.max(nativeDpr, 1.5));

  const maxDim = isMobile ? 2560 : 4096;
  const maxPixels = isMobile ? 3_600_000 : 8_000_000;

  if (width * targetDpr > maxDim) targetDpr = maxDim / width;
  if (height * targetDpr > maxDim) targetDpr = maxDim / height;
  const totalPixels = width * targetDpr * (height * targetDpr);
  if (totalPixels > maxPixels) {
    targetDpr *= Math.sqrt(maxPixels / totalPixels);
  }
  targetDpr = Math.max(1, targetDpr);

  const backingW = Math.round(width * targetDpr);
  const backingH = Math.round(height * targetDpr);

  if (canvas.width !== backingW || canvas.height !== backingH) {
    canvas.width = backingW;
    canvas.height = backingH;
  }

  let ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    const fallbackDpr = Math.min(1.5, nativeDpr);
    canvas.width = Math.round(width * fallbackDpr);
    canvas.height = Math.round(height * fallbackDpr);
    ctx = canvas.getContext('2d');
    if (!ctx) return null;
  }

  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  return { ctx, width, height };
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  size: number,
  color: string
) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle - Math.PI / 6), toY - size * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(toX - size * Math.cos(angle + Math.PI / 6), toY - size * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  project: ReturnType<typeof createProjector>,
  points: Vec3[],
  fillStyle: string | CanvasGradient,
  strokeStyle?: string,
  lineWidth = 1
) {
  const projected = project.polygon(points);
  if (!projected || projected.length < 3) return;

  ctx.beginPath();
  ctx.moveTo(projected[0].x, projected[0].y);
  for (let i = 1; i < projected.length; i++) {
    ctx.lineTo(projected[i].x, projected[i].y);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawLine3D(
  ctx: CanvasRenderingContext2D,
  project: ReturnType<typeof createProjector>,
  a: Vec3,
  b: Vec3,
  strokeStyle: string,
  lineWidth: number
) {
  const seg = project.segment(a, b);
  if (!seg) return;
  const [pa, pb] = seg;
  ctx.beginPath();
  ctx.moveTo(pa.x, pa.y);
  ctx.lineTo(pb.x, pb.y);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fillStyle: string
) {
  const r = Math.min(radius, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

/**
 * Draws an anatomically tapered limb capsule (fast pure-geometry path, no blurs).
 */
function drawTaperedLimb(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r0: number,
  r1: number,
  fillStyle: string
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) {
    ctx.beginPath();
    ctx.arc(x0, y0, Math.max(r0, r1), 0, Math.PI * 2);
    ctx.fillStyle = fillStyle;
    ctx.fill();
    return;
  }

  const nx = -dy / len;
  const ny = dx / len;
  const angle = Math.atan2(dy, dx);

  ctx.beginPath();
  ctx.moveTo(x0 + nx * r0, y0 + ny * r0);
  ctx.lineTo(x1 + nx * r1, y1 + ny * r1);
  ctx.arc(x1, y1, r1, angle + Math.PI / 2, angle - Math.PI / 2, true);
  ctx.lineTo(x0 - nx * r0, y0 - ny * r0);
  ctx.arc(x0, y0, r0, angle - Math.PI / 2, angle + Math.PI / 2, true);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

function getServeZoneBounds(side: CourtSide, zone: ServeZone, forPlayerServe = false): [number, number] {
  const isRightBox = forPlayerServe ? side === 'ad' : side === 'deuce';
  const w = COURT.singlesHalfWidth;
  const third = w / 3;

  if (isRightBox) {
    if (zone === 'down_the_t') return [0, third];
    if (zone === 'middle') return [third, third * 2];
    return [third * 2, w];
  } else {
    if (zone === 'down_the_t') return [-third, 0];
    if (zone === 'middle') return [-third * 2, -third];
    return [-w, -third * 2];
  }
}

function getDirectionPreviewTarget(
  direction: ShotDirection,
  isNearSide: boolean,
  actorX: number,
  aiHandedness: 'Right-handed' | 'Left-handed' = 'Right-handed',
  actorZ?: number
): {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  strikeX: number;
  targetCenterX: number;
  originZ: number;
  targetCenterZ: number;
} {
  const geom = resolveShotDirectionGeometry(
    direction,
    actorX,
    isNearSide,
    isNearSide ? aiHandedness : 'Right-handed'
  );

  const zMin = isNearSide ? (geom.isWideAngle ? -10.8 : -11.4) : geom.isWideAngle ? 5.6 : 6.6;
  const zMax = isNearSide ? (geom.isWideAngle ? -5.6 : -6.6) : geom.isWideAngle ? 10.8 : 11.4;
  const pad = Math.max(0.75, geom.laneHalfWidth);
  const originZ = isNearSide
    ? Math.min(11.1, Math.max(2.6, actorZ ?? 11.1))
    : Math.max(-11.1, Math.min(-2.6, actorZ ?? -11.1));

  return {
    xMin: Math.max(-COURT.singlesHalfWidth, geom.targetCenterX - pad),
    xMax: Math.min(COURT.singlesHalfWidth, geom.targetCenterX + pad),
    zMin,
    zMax,
    strikeX: geom.strikeX,
    targetCenterX: geom.targetCenterX,
    originZ,
    targetCenterZ: (zMin + zMax) * 0.5,
  };
}

function drawAthleticShoe(
  ctx: CanvasRenderingContext2D,
  footX: number,
  footY: number,
  h: number,
  facingDir: number,
  kit: PlayerKitPalette,
  isBackFoot: boolean
) {
  const shoeW = h * 0.092;
  const shoeH = h * 0.038;
  const dir = facingDir >= 0 ? 1 : -1;

  ctx.save();
  ctx.translate(footX, footY);

  // Shoe upper
  ctx.beginPath();
  ctx.ellipse(dir * shoeW * 0.14, -shoeH * 0.45, shoeW * 0.55, shoeH * 0.55, 0, 0, Math.PI * 2);
  ctx.fillStyle = isBackFoot ? kit.shortsShadow : kit.shoe;
  ctx.fill();

  // Accent heel / quarter stripe
  ctx.beginPath();
  ctx.arc(-dir * shoeW * 0.14, -shoeH * 0.45, shoeH * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = kit.shoeAccent;
  ctx.fill();

  // Crisp court outsole
  fillRoundedRect(
    ctx,
    -shoeW * 0.44,
    -shoeH * 0.22,
    shoeW * 0.96,
    shoeH * 0.28,
    shoeH * 0.12,
    isBackFoot ? 'rgba(220, 228, 224, 0.72)' : '#F8FAF8'
  );

  ctx.restore();
}

function drawProRacket(
  ctx: CanvasRenderingContext2D,
  handX: number,
  handY: number,
  angle: number,
  h: number,
  kit: PlayerKitPalette,
  swooshStrength: number,
  swooshDir: number
) {
  const handleLen = h * 0.085;
  const throatLen = h * 0.068;
  const headRx = h * 0.056;
  const headRy = h * 0.082;
  const headCenterY = -(handleLen + throatLen + headRy * 0.78);

  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(angle);

  // Kinetic motion arc right after impact
  if (swooshStrength > 0.08) {
    ctx.save();
    ctx.beginPath();
    const startA = swooshDir >= 0 ? -Math.PI * 0.85 : -Math.PI * 0.55;
    const endA = swooshDir >= 0 ? -Math.PI * 0.45 : -Math.PI * 0.15;
    ctx.arc(0, headCenterY, h * 0.135, startA, endA);
    ctx.strokeStyle = `rgba(220, 242, 24, ${swooshStrength * 0.48})`;
    ctx.lineWidth = Math.max(1.5, h * 0.022);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Grip handle
  ctx.strokeStyle = '#181D1B';
  ctx.lineWidth = Math.max(1.8, h * 0.021);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.015);
  ctx.lineTo(0, -handleLen);
  ctx.stroke();

  // White overgrip wrap hint
  ctx.strokeStyle = 'rgba(244, 247, 244, 0.82)';
  ctx.lineWidth = Math.max(1.2, h * 0.014);
  ctx.beginPath();
  ctx.moveTo(0, h * 0.008);
  ctx.lineTo(0, -handleLen * 0.88);
  ctx.stroke();

  // V-throat twin struts
  ctx.strokeStyle = kit.racketFrame;
  ctx.lineWidth = Math.max(1.3, h * 0.013);
  ctx.beginPath();
  ctx.moveTo(0, -handleLen);
  ctx.lineTo(-headRx * 0.58, -(handleLen + throatLen));
  ctx.moveTo(0, -handleLen);
  ctx.lineTo(headRx * 0.58, -(handleLen + throatLen));
  ctx.stroke();

  // Stringbed fill
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(245, 250, 246, 0.16)';
  ctx.fill();

  // Lightweight stringbed mesh (only drawn when large enough to be visible — keeps mobile fast)
  if (h > 48) {
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(245, 250, 246, 0.34)';
    ctx.lineWidth = Math.max(0.55, h * 0.004);
    for (let i = -2; i <= 2; i++) {
      const sx = (i / 2.8) * headRx;
      ctx.beginPath();
      ctx.moveTo(sx, headCenterY - headRy);
      ctx.lineTo(sx, headCenterY + headRy);
      ctx.stroke();
    }
    for (let j = -2; j <= 2; j++) {
      const sy = headCenterY + (j / 2.8) * headRy;
      ctx.beginPath();
      ctx.moveTo(-headRx, sy);
      ctx.lineTo(headRx, sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Outer graphite frame rim
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.strokeStyle = kit.racketFrame;
  ctx.lineWidth = Math.max(1.8, h * 0.019);
  ctx.stroke();

  // Crisp colored accent arc along top/sides of hoop
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, -Math.PI * 0.82, -Math.PI * 0.18);
  ctx.strokeStyle = kit.racketAccent;
  ctx.lineWidth = Math.max(1.2, h * 0.013);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws an articulated, stylized athletic tennis player with tapered limbs,
 * tournament kit, athletic shoes, headband/cap, running stride, serve trophy pose,
 * and smooth follow-through swings — pure lightweight 2D Canvas geometry for 60/30fps mobile safety.
 */
function drawAthletePlayer(
  ctx: CanvasRenderingContext2D,
  project: ReturnType<typeof createProjector>,
  pos: { x: number; z: number },
  vel: { vx: number; vz: number },
  isNearPlayer: boolean,
  swingProgress: number,
  serveTossProgress: number,
  ballX: number | null,
  handedness: 'Right-handed' | 'Left-handed',
  kit: PlayerKitPalette,
  animTimeMs: number
) {
  const ground = project({ x: pos.x, y: 0, z: pos.z });
  const headTop = project({ x: pos.x, y: 1.82, z: pos.z });
  if (!ground.visible || !headTop.visible) return;

  const h = Math.max(24, ground.y - headTop.y);
  const moveSpeed = Math.hypot(vel.vx, vel.vz);
  const moveBlend = Math.max(0, Math.min(1, (moveSpeed - 0.35) / 4.2));
  const moveDirX = Math.abs(vel.vx) > 0.25 ? Math.sign(vel.vx) : 0;

  // Screen-space dominant racket hand side:
  // Near player faces AWAY from camera (right hand = +1); far AI faces CAMERA (right hand = -1)
  const domHandScreenSign = isNearPlayer
    ? handedness === 'Left-handed'
      ? -1
      : 1
    : handedness === 'Left-handed'
      ? 1
      : -1;

  // Determine active swing side (forehand vs backhand based on ball position when swinging)
  const isSwinging = swingProgress > 0.01;
  const hitPhase = isSwinging ? 1 - swingProgress : 0; // 0 at contact -> 1 at recovery
  const followCurve = isSwinging ? Math.sin(Math.min(1, hitPhase * 1.15) * Math.PI) : 0;
  const ballSideSign = ballX !== null && Math.abs(ballX - pos.x) > 0.12 ? Math.sign(ballX - pos.x) : domHandScreenSign;
  const activeSwingSide = isSwinging ? ballSideSign : domHandScreenSign;
  const isBackhandSwing = isSwinging && activeSwingSide !== domHandScreenSign;

  // Stride cycle & natural athletic rhythm
  const stridePhase = animTimeMs * 0.0135 + (isNearPlayer ? 0 : 1.8);
  const strideSin = Math.sin(stridePhase) * moveBlend;
  const strideCos = Math.cos(stridePhase) * moveBlend;
  const idlePulse = (1 - moveBlend) * Math.sin(animTimeMs * 0.0052 + (isNearPlayer ? 0 : 2.1)) * h * 0.007;

  // Serve trophy crouch & stretch
  const tossActive = !isNearPlayer && serveTossProgress > 0.01;
  const tossCrouch = tossActive ? Math.sin(serveTossProgress * Math.PI) * h * 0.045 : 0;

  // Dynamic athletic posture offsets
  const verticalBob = Math.abs(strideSin) * h * 0.022 + idlePulse + tossCrouch;
  const sprintLean = moveDirX * moveBlend * h * 0.052;
  const swingTwistX = isSwinging
    ? activeSwingSide * (0.045 - hitPhase * 0.095) * h
    : tossActive
      ? domHandScreenSign * serveTossProgress * h * 0.03
      : 0;
  const torsoShiftX = sprintLean + swingTwistX;

  const baseX = ground.x;
  const baseY = ground.y;

  // Key joint heights
  const hipY = baseY - h * 0.48 + verticalBob;
  const waistY = baseY - h * 0.56 + verticalBob;
  const shoulderY = baseY - h * 0.77 + verticalBob;
  const neckY = baseY - h * 0.81 + verticalBob;
  const headY = baseY - h * 0.895 + verticalBob;

  ctx.save();

  // 1. Soft dual-layer contact shadow
  ctx.beginPath();
  ctx.ellipse(baseX + torsoShiftX * 0.35, baseY + 1, h * (0.24 + moveBlend * 0.05), h * 0.058, 0, 0, Math.PI * 2);
  ctx.fillStyle = isNearPlayer ? 'rgba(6, 14, 11, 0.28)' : 'rgba(6, 14, 11, 0.24)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(baseX + torsoShiftX * 0.25, baseY + 1, h * 0.145, h * 0.034, 0, 0, Math.PI * 2);
  ctx.fillStyle = isNearPlayer ? 'rgba(4, 10, 8, 0.34)' : 'rgba(4, 10, 8, 0.32)';
  ctx.fill();

  // Slight transparency on near player so incoming balls & court lines stay crystal clear
  ctx.globalAlpha = isNearPlayer ? 0.9 : 0.98;

  // 2. Articulated Legs (Left & Right with running stride or coiled split-step stance)
  const stanceHalf = h * (0.125 + (1 - moveBlend) * 0.02);
  const hipHalf = h * 0.068;

  const leftLift = Math.max(0, strideSin) * h * 0.085;
  const rightLift = Math.max(0, -strideSin) * h * 0.085;

  const leftFootX = baseX - stanceHalf + strideCos * h * 0.11;
  const leftFootY = baseY - leftLift;
  const rightFootX = baseX + stanceHalf - strideCos * h * 0.11;
  const rightFootY = baseY - rightLift;

  const leftHipX = baseX - hipHalf + torsoShiftX * 0.35;
  const rightHipX = baseX + hipHalf + torsoShiftX * 0.35;

  const leftKneeX = (leftHipX + leftFootX) * 0.5 - h * 0.015 + strideCos * h * 0.045;
  const leftKneeY = (hipY + leftFootY) * 0.52 - leftLift * 0.35;
  const rightKneeX = (rightHipX + rightFootX) * 0.5 + h * 0.015 - strideCos * h * 0.045;
  const rightKneeY = (hipY + rightFootY) * 0.52 - rightLift * 0.35;

  const drawLeg = (
    hx: number,
    kx: number,
    ky: number,
    fx: number,
    fy: number,
    isShaded: boolean,
    footDir: number
  ) => {
    const skinTone = isShaded ? kit.skinShadow : kit.skin;
    // Upper thigh
    drawTaperedLimb(ctx, hx, hipY + h * 0.02, kx, ky, h * 0.052, h * 0.036, skinTone);
    // Calf
    const sockTopX = kx + (fx - kx) * 0.72;
    const sockTopY = ky + (fy - ky) * 0.72;
    drawTaperedLimb(ctx, kx, ky, sockTopX, sockTopY, h * 0.035, h * 0.024, skinTone);
    // Athletic crew sock
    drawTaperedLimb(
      ctx,
      sockTopX,
      sockTopY,
      fx,
      fy - h * 0.015,
      h * 0.025,
      h * 0.022,
      isShaded ? '#D6DDD8' : '#F3F6F4'
    );
    // Court tennis shoe
    drawAthleticShoe(ctx, fx, fy, h, footDir, kit, isShaded);
  };

  // Draw back leg first for natural overlap when sprinting
  if (strideSin >= 0) {
    drawLeg(leftHipX, leftKneeX, leftKneeY, leftFootX, leftFootY, true, moveDirX || -1);
    drawLeg(rightHipX, rightKneeX, rightKneeY, rightFootX, rightFootY, false, moveDirX || 1);
  } else {
    drawLeg(rightHipX, rightKneeX, rightKneeY, rightFootX, rightFootY, true, moveDirX || 1);
    drawLeg(leftHipX, leftKneeX, leftKneeY, leftFootX, leftFootY, false, moveDirX || -1);
  }

  // 3. Tailored Athletic Shorts
  const shortsTopW = h * 0.115;
  const shortsHemY = hipY + h * 0.095;
  ctx.beginPath();
  ctx.moveTo(baseX - shortsTopW + torsoShiftX * 0.42, waistY + h * 0.015);
  ctx.lineTo(baseX + shortsTopW + torsoShiftX * 0.42, waistY + h * 0.015);
  ctx.lineTo(rightKneeX * 0.42 + rightHipX * 0.58 + h * 0.052, shortsHemY);
  ctx.lineTo(baseX + h * 0.012 + torsoShiftX * 0.32, shortsHemY - h * 0.025);
  ctx.lineTo(baseX - h * 0.012 + torsoShiftX * 0.32, shortsHemY - h * 0.025);
  ctx.lineTo(leftKneeX * 0.42 + leftHipX * 0.58 - h * 0.052, shortsHemY);
  ctx.closePath();
  ctx.fillStyle = kit.shorts;
  ctx.fill();

  // Subtle shaded side panel on shorts for 3D depth
  ctx.beginPath();
  ctx.moveTo(baseX + torsoShiftX * 0.42, waistY + h * 0.015);
  ctx.lineTo(baseX + shortsTopW + torsoShiftX * 0.42, waistY + h * 0.015);
  ctx.lineTo(rightKneeX * 0.42 + rightHipX * 0.58 + h * 0.052, shortsHemY);
  ctx.lineTo(baseX + h * 0.012 + torsoShiftX * 0.32, shortsHemY - h * 0.025);
  ctx.closePath();
  ctx.fillStyle = kit.shortsShadow;
  ctx.fill();

  // Crisp waistband trim
  ctx.beginPath();
  ctx.moveTo(baseX - shortsTopW + torsoShiftX * 0.44, waistY + h * 0.015);
  ctx.lineTo(baseX + shortsTopW + torsoShiftX * 0.44, waistY + h * 0.015);
  ctx.strokeStyle = kit.jerseyTrim;
  ctx.lineWidth = Math.max(1.1, h * 0.012);
  ctx.stroke();

  // Shoulder anchor points
  const shoulderHalf = h * 0.145;
  const leftShoulderX = baseX - shoulderHalf + torsoShiftX;
  const rightShoulderX = baseX + shoulderHalf + torsoShiftX;
  const racketShoulderX = domHandScreenSign > 0 ? rightShoulderX : leftShoulderX;
  const offShoulderX = domHandScreenSign > 0 ? leftShoulderX : rightShoulderX;
  const offSign = -domHandScreenSign;

  // 4. Non-racket balance / serve-toss arm (drawn behind/beside torso)
  let offElbowX = offShoulderX + offSign * h * 0.085 - strideCos * h * 0.035;
  let offElbowY = shoulderY + h * 0.125;
  let offHandX = offElbowX + offSign * h * 0.055;
  let offHandY = offElbowY + h * 0.085;

  if (tossActive) {
    // Classic serve toss extension upward
    const lift = Math.min(1, serveTossProgress * 1.35);
    offElbowX = offShoulderX + offSign * h * 0.05;
    offElbowY = shoulderY - h * (0.04 + lift * 0.11);
    offHandX = offElbowX + offSign * h * 0.02;
    offHandY = offElbowY - h * (0.06 + lift * 0.13);
  } else if (isSwinging) {
    // Athletic counter-balance arm tuck/extend during swing
    offElbowX = offShoulderX + offSign * h * (0.095 + followCurve * 0.04);
    offElbowY = shoulderY + h * (0.11 - followCurve * 0.04);
    offHandX = offElbowX + offSign * h * (0.045 - followCurve * 0.02);
    offHandY = offElbowY + h * (0.06 - followCurve * 0.05);
  } else if (moveBlend < 0.25) {
    // Ready stance: non-racket hand lightly cradles near racket throat across chest
    offElbowX = offShoulderX + offSign * h * 0.06;
    offElbowY = shoulderY + h * 0.135;
    offHandX = baseX + torsoShiftX * 0.75 + domHandScreenSign * h * 0.035;
    offHandY = shoulderY + h * 0.16;
  }

  // Draw off-arm upper + forearm
  drawTaperedLimb(ctx, offShoulderX, shoulderY + h * 0.02, offElbowX, offElbowY, h * 0.034, h * 0.028, kit.skinShadow);
  drawTaperedLimb(ctx, offElbowX, offElbowY, offHandX, offHandY, h * 0.027, h * 0.021, kit.skinShadow);

  // 5. Sculpted Athletic Jersey / Polo Torso
  const torsoTopLeft = leftShoulderX;
  const torsoTopRight = rightShoulderX;
  const torsoBotLeft = baseX - h * 0.108 + torsoShiftX * 0.45;
  const torsoBotRight = baseX + h * 0.108 + torsoShiftX * 0.45;

  // Main jersey body
  ctx.beginPath();
  ctx.moveTo(torsoBotLeft, waistY + h * 0.02);
  ctx.lineTo(torsoBotRight, waistY + h * 0.02);
  ctx.lineTo(torsoTopRight, shoulderY + h * 0.01);
  ctx.quadraticCurveTo(baseX + torsoShiftX, shoulderY - h * 0.022, torsoTopLeft, shoulderY + h * 0.01);
  ctx.closePath();
  ctx.fillStyle = kit.jersey;
  ctx.fill();

  // Directional 3D torso shading (right side subtle shadow)
  ctx.beginPath();
  ctx.moveTo(baseX + h * 0.015 + torsoShiftX * 0.5, waistY + h * 0.02);
  ctx.lineTo(torsoBotRight, waistY + h * 0.02);
  ctx.lineTo(torsoTopRight, shoulderY + h * 0.01);
  ctx.lineTo(baseX + h * 0.02 + torsoShiftX * 0.92, shoulderY - h * 0.008);
  ctx.closePath();
  ctx.fillStyle = kit.jerseyShadow;
  ctx.fill();

  // Athletic side/shoulder accent stripe
  ctx.beginPath();
  ctx.moveTo(torsoTopLeft + h * 0.01, shoulderY + h * 0.012);
  ctx.lineTo(torsoTopLeft + h * 0.038, shoulderY + h * 0.004);
  ctx.lineTo(torsoBotLeft + h * 0.026, waistY + h * 0.018);
  ctx.lineTo(torsoBotLeft, waistY + h * 0.018);
  ctx.closePath();
  ctx.fillStyle = kit.jerseyTrim;
  ctx.fill();

  // Short athletic jersey sleeves capping both shoulders
  drawTaperedLimb(
    ctx,
    offShoulderX,
    shoulderY + h * 0.015,
    offShoulderX + (offElbowX - offShoulderX) * 0.42,
    shoulderY + h * 0.015 + (offElbowY - shoulderY) * 0.42,
    h * 0.044,
    h * 0.038,
    kit.jerseyShadow
  );

  // Subtle collar / V-neck detail
  ctx.beginPath();
  ctx.moveTo(baseX - h * 0.048 + torsoShiftX, shoulderY - h * 0.005);
  ctx.lineTo(baseX + torsoShiftX, shoulderY + h * (isNearPlayer ? 0.016 : 0.045));
  ctx.lineTo(baseX + h * 0.048 + torsoShiftX, shoulderY - h * 0.005);
  ctx.strokeStyle = kit.jerseyTrim;
  ctx.lineWidth = Math.max(1.2, h * 0.014);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 6. Neck, Sculpted Head, Hair, Headband / Visor Cap
  const headCenterX = baseX + torsoShiftX * 1.04;
  // Neck
  drawTaperedLimb(ctx, headCenterX, neckY + h * 0.025, headCenterX, headY + h * 0.04, h * 0.036, h * 0.032, kit.skinShadow);

  const headRx = h * 0.068;
  const headRy = h * 0.082;

  // Subtle ears
  ctx.fillStyle = kit.skinShadow;
  ctx.beginPath();
  ctx.ellipse(headCenterX - headRx * 0.96, headY + headRy * 0.08, headRx * 0.16, headRy * 0.24, 0, 0, Math.PI * 2);
  ctx.ellipse(headCenterX + headRx * 0.96, headY + headRy * 0.08, headRx * 0.16, headRy * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head base shape
  ctx.beginPath();
  ctx.ellipse(headCenterX, headY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = kit.skin;
  ctx.fill();

  // Subtle facial jaw/side shadow
  ctx.beginPath();
  ctx.ellipse(headCenterX + headRx * 0.18, headY + headRy * 0.08, headRx * 0.72, headRy * 0.84, 0, -Math.PI * 0.4, Math.PI * 0.55);
  ctx.fillStyle = kit.skinShadow;
  ctx.globalAlpha *= 0.42;
  ctx.fill();
  ctx.globalAlpha = isNearPlayer ? 0.9 : 0.98;

  if (isNearPlayer) {
    // Viewed from behind: fuller back-of-head athletic hair silhouette
    ctx.beginPath();
    ctx.ellipse(headCenterX, headY - headRy * 0.12, headRx * 1.04, headRy * 0.88, 0, Math.PI * 0.95, Math.PI * 2.05);
    ctx.lineTo(headCenterX + headRx * 0.85, headY + headRy * 0.34);
    ctx.quadraticCurveTo(headCenterX, headY + headRy * 0.55, headCenterX - headRx * 0.85, headY + headRy * 0.34);
    ctx.closePath();
    ctx.fillStyle = kit.hair;
    ctx.fill();

    if (kit.headband) {
      fillRoundedRect(
        ctx,
        headCenterX - headRx * 1.02,
        headY - headRy * 0.42,
        headRx * 2.04,
        headRy * 0.25,
        headRy * 0.1,
        kit.headband
      );
    }
  } else {
    // Viewed from front across the net: hair crown + brow/gaze definition
    ctx.beginPath();
    ctx.ellipse(headCenterX, headY - headRy * 0.26, headRx * 1.05, headRy * 0.74, 0, Math.PI * 0.98, Math.PI * 2.02);
    ctx.quadraticCurveTo(headCenterX + headRx * 0.25, headY - headRy * 0.42, headCenterX - headRx * 1.04, headY - headRy * 0.22);
    ctx.closePath();
    ctx.fillStyle = kit.hair;
    ctx.fill();

    if (kit.hasCap) {
      // Crisp athletic tennis cap + brim shadow
      ctx.beginPath();
      ctx.ellipse(headCenterX, headY - headRy * 0.34, headRx * 1.06, headRy * 0.65, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#F5F7F5';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(headCenterX, headY - headRy * 0.3, headRx * 1.15, headRy * 0.2, 0, 0, Math.PI);
      ctx.fillStyle = '#D8E0DA';
      ctx.fill();
    } else if (kit.headband) {
      fillRoundedRect(
        ctx,
        headCenterX - headRx * 1.02,
        headY - headRy * 0.46,
        headRx * 2.04,
        headRy * 0.23,
        headRy * 0.1,
        kit.headband
      );
    }

    // Minimalist focused athletic brow / gaze line (only when large enough so it stays ultra clean)
    if (h > 44) {
      ctx.strokeStyle = 'rgba(22, 18, 16, 0.52)';
      ctx.lineWidth = Math.max(1, h * 0.011);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(headCenterX - headRx * 0.46, headY - headRy * 0.06);
      ctx.lineTo(headCenterX - headRx * 0.14, headY - headRy * 0.04);
      ctx.moveTo(headCenterX + headRx * 0.14, headY - headRy * 0.04);
      ctx.lineTo(headCenterX + headRx * 0.46, headY - headRy * 0.06);
      ctx.stroke();
    }
  }

  // 7. Racket Arm, Sleeve, Wristband & Pro Racket
  let elbowX: number;
  let elbowY: number;
  let handX: number;
  let handY: number;
  let racketAngle: number;

  if (tossActive) {
    // Serve trophy pose: racket elbow bent up behind shoulder, head poised skyward
    const coil = Math.min(1, serveTossProgress * 1.25);
    elbowX = racketShoulderX + domHandScreenSign * h * (0.12 + coil * 0.04);
    elbowY = shoulderY + h * (0.04 - coil * 0.09);
    handX = elbowX + domHandScreenSign * h * (0.04 - coil * 0.03);
    handY = elbowY - h * (0.06 + coil * 0.09);
    racketAngle = domHandScreenSign * (0.35 - coil * 0.55);
  } else if (isSwinging) {
    // Contact (hitPhase ~ 0) -> high athletic follow-through across body (hitPhase ~ 0.45) -> recovery (hitPhase ~ 1)
    const swingSweep = Math.sin(hitPhase * Math.PI);
    const contactReach = Math.max(0, 1 - hitPhase * 2.1);

    if (isBackhandSwing) {
      // Backhand sweep from across body outward toward activeSwingSide
      elbowX = racketShoulderX + activeSwingSide * h * (0.04 + swingSweep * 0.14);
      elbowY = shoulderY + h * (0.12 - swingSweep * 0.09);
      handX = elbowX + activeSwingSide * h * (0.08 + contactReach * 0.09 + swingSweep * 0.07);
      handY = elbowY + h * (0.04 - swingSweep * 0.16);
      racketAngle = activeSwingSide * (0.75 - hitPhase * 0.65);
    } else {
      // Forehand whip from extended contact up over opposite shoulder
      const acrossX = domHandScreenSign * (0.16 * contactReach - 0.17 * swingSweep);
      elbowX = racketShoulderX + domHandScreenSign * h * (0.11 - swingSweep * 0.13);
      elbowY = shoulderY + h * (0.11 - swingSweep * 0.09);
      handX = racketShoulderX + acrossX * h + domHandScreenSign * h * 0.05;
      handY = shoulderY + h * (0.14 - swingSweep * 0.24 - contactReach * 0.05);
      racketAngle = domHandScreenSign * (0.82 - hitPhase * 1.55);
    }
  } else {
    // Ready / running stance with natural arm swing
    const runSwing = strideCos * h * 0.045;
    elbowX = racketShoulderX + domHandScreenSign * h * 0.095 + runSwing * 0.4;
    elbowY = shoulderY + h * 0.13;
    handX = elbowX + domHandScreenSign * h * (0.045 - (1 - moveBlend) * 0.06) + runSwing;
    handY = elbowY + h * (0.055 - (1 - moveBlend) * 0.025);
    racketAngle = domHandScreenSign * (0.42 - (1 - moveBlend) * 0.55);
  }

  // Racket arm short sleeve cap
  drawTaperedLimb(
    ctx,
    racketShoulderX,
    shoulderY + h * 0.015,
    racketShoulderX + (elbowX - racketShoulderX) * 0.45,
    shoulderY + h * 0.015 + (elbowY - shoulderY) * 0.45,
    h * 0.045,
    h * 0.039,
    kit.jersey
  );

  // Upper arm + forearm
  drawTaperedLimb(ctx, racketShoulderX, shoulderY + h * 0.022, elbowX, elbowY, h * 0.035, h * 0.029, kit.skin);
  drawTaperedLimb(ctx, elbowX, elbowY, handX, handY, h * 0.028, h * 0.022, kit.skin);

  // Athletic wristband near wrist
  const wristX = elbowX + (handX - elbowX) * 0.8;
  const wristY = elbowY + (handY - elbowY) * 0.8;
  drawTaperedLimb(ctx, wristX, wristY, handX, handY, h * 0.024, h * 0.023, kit.headband ?? kit.jerseyTrim);

  // Pro tennis racket
  const swooshStrength = isSwinging ? Math.max(0, (swingProgress - 0.35) / 0.65) : 0;
  drawProRacket(ctx, handX, handY, racketAngle, h, kit, swooshStrength, activeSwingSide);

  ctx.restore();
}

function drawFirstPersonRacket(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  swingProgress: number,
  ballX: number | null,
  playerX: number
) {
  const isSwinging = swingProgress > 0.01;
  const hitPhase = isSwinging ? 1 - swingProgress : 0;
  const swingArc = isSwinging ? Math.sin(hitPhase * Math.PI) : 0;
  const isBackhand = ballX !== null && ballX < playerX - 0.15;
  const sideSign = isBackhand ? -1 : 1;

  // Compact, unobtrusive pro foreground racket with crisp follow-through sweep
  const unit = Math.min(width, height);
  const idleX = width * 0.84;
  const idleY = height * 1.03;
  const swingX = isBackhand
    ? width * (0.2 + hitPhase * 0.58)
    : width * (0.84 - hitPhase * 0.56);
  const swingY = height * (1.02 - swingArc * 0.24);

  const gripX = isSwinging ? swingX : idleX;
  const gripY = isSwinging ? swingY : idleY;
  const angle = isSwinging ? sideSign * (0.52 - hitPhase * 1.42) : -0.3;

  const handleLen = unit * 0.075;
  const throatLen = unit * 0.068;
  const shaftTotal = handleLen + throatLen;
  const headRx = unit * 0.056;
  const headRy = unit * 0.082;
  const headCenterY = -shaftTotal - headRy * 0.8;

  ctx.save();
  ctx.globalAlpha = isSwinging ? 0.62 + swingArc * 0.32 : 0.46;
  ctx.translate(gripX, gripY);
  ctx.rotate(angle);

  // Crisp swing swoosh trail on contact
  if (swingProgress > 0.35) {
    const swooshAlpha = ((swingProgress - 0.35) / 0.65) * 0.38;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, headCenterY, unit * 0.132, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.strokeStyle = `rgba(220, 242, 24, ${swooshAlpha})`;
    ctx.lineWidth = Math.max(2.5, unit * 0.01);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Subtle athletic wristband & gripping hand at base of handle
  fillRoundedRect(
    ctx,
    -unit * 0.014,
    unit * 0.018,
    unit * 0.028,
    unit * 0.022,
    unit * 0.006,
    '#DCF218'
  );

  ctx.fillStyle = '#D9A782';
  ctx.beginPath();
  ctx.ellipse(0, unit * 0.008, unit * 0.015, unit * 0.018, 0, 0, Math.PI * 2);
  ctx.fill();

  // Handle with white overgrip wrap
  ctx.strokeStyle = '#18201D';
  ctx.lineWidth = Math.max(4, unit * 0.012);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, unit * 0.03);
  ctx.lineTo(0, -handleLen);
  ctx.stroke();

  ctx.strokeStyle = '#ECF2ED';
  ctx.lineWidth = Math.max(2.6, unit * 0.0085);
  ctx.beginPath();
  ctx.moveTo(0, unit * 0.02);
  ctx.lineTo(0, -handleLen * 0.9);
  ctx.stroke();

  // Twin V-throat graphite bridge
  ctx.strokeStyle = '#1D2723';
  ctx.lineWidth = Math.max(2.8, unit * 0.0075);
  ctx.beginPath();
  ctx.moveTo(0, -handleLen);
  ctx.lineTo(-headRx * 0.56, -shaftTotal);
  ctx.moveTo(0, -handleLen);
  ctx.lineTo(headRx * 0.56, -shaftTotal);
  ctx.stroke();

  // Inner throat cross-bridge
  ctx.strokeStyle = '#DCF218';
  ctx.lineWidth = Math.max(1.5, unit * 0.004);
  ctx.beginPath();
  ctx.moveTo(-headRx * 0.42, -(handleLen + throatLen * 0.72));
  ctx.lineTo(headRx * 0.42, -(handleLen + throatLen * 0.72));
  ctx.stroke();

  // Translucent stringbed + crisp minimal hoop
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(220, 242, 24, 0.07)';
  ctx.fill();

  // Stringbed grid + subtle V stencil clipped to hoop
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(247, 249, 247, 0.3)';
  ctx.lineWidth = 0.8;
  for (let i = -3; i <= 3; i++) {
    const sx = (i / 3.5) * headRx;
    ctx.beginPath();
    ctx.moveTo(sx, headCenterY - headRy);
    ctx.lineTo(sx, headCenterY + headRy);
    ctx.stroke();
  }
  for (let j = -4; j <= 4; j++) {
    const sy = headCenterY + (j / 4.5) * headRy;
    ctx.beginPath();
    ctx.moveTo(-headRx, sy);
    ctx.lineTo(headRx, sy);
    ctx.stroke();
  }

  // Subtle geometric V string stencil
  ctx.strokeStyle = 'rgba(220, 242, 24, 0.45)';
  ctx.lineWidth = Math.max(1.6, unit * 0.0042);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-headRx * 0.3, headCenterY - headRy * 0.24);
  ctx.lineTo(0, headCenterY + headRy * 0.26);
  ctx.lineTo(headRx * 0.3, headCenterY - headRy * 0.24);
  ctx.stroke();
  ctx.restore();

  // Outer matte graphite bezel rim
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#18211E';
  ctx.lineWidth = Math.max(3.6, unit * 0.01);
  ctx.stroke();

  // Crisp optic-lime performance rim accent
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#DCF218';
  ctx.lineWidth = Math.max(1.8, unit * 0.0052);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws lightweight projected courtside umpire chair & benches outside the doubles lines
 * for pro-tournament spatial depth without adding visual clutter or mobile overhead.
 */
function drawCourtsideFurniture(
  ctx: CanvasRenderingContext2D,
  project: ReturnType<typeof createProjector>
) {
  // Umpire chair positioned outside left net post (x = -7.35, z = 0)
  const ux = -7.35;
  const chairColor = '#162520';
  const railColor = 'rgba(230, 238, 233, 0.22)';

  // Chair shadow
  drawPolygon(
    ctx,
    project,
    [
      { x: ux - 0.55, y: 0.005, z: -0.55 },
      { x: ux + 0.55, y: 0.005, z: -0.55 },
      { x: ux + 0.65, y: 0.005, z: 0.65 },
      { x: ux - 0.45, y: 0.005, z: 0.65 },
    ],
    'rgba(6, 12, 10, 0.28)'
  );

  // Chair support legs
  drawLine3D(ctx, project, { x: ux - 0.36, y: 0, z: -0.35 }, { x: ux - 0.28, y: 1.85, z: -0.25 }, railColor, 1.5);
  drawLine3D(ctx, project, { x: ux + 0.36, y: 0, z: -0.35 }, { x: ux + 0.28, y: 1.85, z: -0.25 }, railColor, 1.5);
  drawLine3D(ctx, project, { x: ux - 0.36, y: 0, z: 0.35 }, { x: ux - 0.28, y: 1.85, z: 0.25 }, railColor, 1.5);
  drawLine3D(ctx, project, { x: ux + 0.36, y: 0, z: 0.35 }, { x: ux + 0.28, y: 1.85, z: 0.25 }, railColor, 1.5);

  // Umpire platform & seat back
  drawPolygon(
    ctx,
    project,
    [
      { x: ux - 0.34, y: 1.85, z: -0.3 },
      { x: ux + 0.34, y: 1.85, z: -0.3 },
      { x: ux + 0.34, y: 1.85, z: 0.3 },
      { x: ux - 0.34, y: 1.85, z: 0.3 },
    ],
    chairColor,
    railColor,
    1
  );
  drawPolygon(
    ctx,
    project,
    [
      { x: ux - 0.34, y: 1.85, z: -0.28 },
      { x: ux - 0.34, y: 2.48, z: -0.28 },
      { x: ux - 0.34, y: 2.48, z: 0.28 },
      { x: ux - 0.34, y: 1.85, z: 0.28 },
    ],
    '#1F352E',
    railColor,
    1
  );

  // Minimal courtside player bench on opposite side (x = 7.45, z = 1.6..3.8)
  drawPolygon(
    ctx,
    project,
    [
      { x: 7.2, y: 0.45, z: 1.5 },
      { x: 7.75, y: 0.45, z: 1.5 },
      { x: 7.75, y: 0.45, z: 3.7 },
      { x: 7.2, y: 0.45, z: 3.7 },
    ],
    '#1A2D27',
    'rgba(255, 255, 255, 0.12)',
    1
  );
  drawLine3D(ctx, project, { x: 7.25, y: 0, z: 1.65 }, { x: 7.25, y: 0.45, z: 1.65 }, railColor, 1.4);
  drawLine3D(ctx, project, { x: 7.25, y: 0, z: 3.55 }, { x: 7.25, y: 0.45, z: 3.55 }, railColor, 1.4);
}

export function renderCourtFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: CourtRenderState
) {
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  const cameraMode: CameraMode = state.cameraMode ?? (state.followCamera ? 'follow' : 'fixed');
  const isFirstPerson = cameraMode === 'first_person';
  const cameraLookX = state.cameraLookX ?? 0;
  const animTimeMs = state.animTimeMs ?? 0;

  const project = createProjector(
    width,
    height,
    COURT_LEVEL_CAMERA,
    state.cameraFocus,
    Boolean(state.followCamera),
    cameraMode,
    cameraLookX
  );

  // 1. Atmospheric twilight Grand Slam arena backdrop
  const horizonPt = project({ x: isFirstPerson ? cameraLookX : 0, y: 0, z: isFirstPerson ? 120 : 45 });
  const horizonY = horizonPt.visible ? horizonPt.y : height * (isFirstPerson ? 0.42 : 0.24);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(10, horizonY + 14));
  skyGrad.addColorStop(0, '#0C1211');
  skyGrad.addColorStop(0.58, '#131D1B');
  skyGrad.addColorStop(1, '#1A2724');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, Math.max(0, horizonY + 16));

  // Subtle stadium floodlight atmospheric glow above far court
  const lightGrad = ctx.createRadialGradient(
    width * 0.5,
    Math.max(10, horizonY * 0.35),
    width * 0.04,
    width * 0.5,
    Math.max(10, horizonY * 0.5),
    width * 0.58
  );
  lightGrad.addColorStop(0, 'rgba(218, 240, 224, 0.075)');
  lightGrad.addColorStop(1, 'rgba(218, 240, 224, 0)');
  ctx.fillStyle = lightGrad;
  ctx.fillRect(0, 0, width, Math.max(0, horizonY + 16));

  // Tiered dark architectural stadium stands silhouette
  const standsTopY = Math.max(0, horizonY - height * 0.16);
  const wallTopY = Math.max(0, horizonY - height * 0.075);
  ctx.fillStyle = '#121E1B';
  ctx.fillRect(0, standsTopY, width, Math.max(0, wallTopY - standsTopY + 2));

  // Quiet horizontal stadium tier lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1;
  for (let tier = 1; tier <= 3; tier++) {
    const ty = standsTopY + ((wallTopY - standsTopY) * tier) / 4;
    ctx.beginPath();
    ctx.moveTo(0, ty);
    ctx.lineTo(width, ty);
    ctx.stroke();
  }

  // Far perimeter courtside backwall (tournament forest-slate boarding)
  ctx.fillStyle = '#142621';
  ctx.fillRect(0, wallTopY, width, Math.max(0, horizonY - wallTopY + 12));

  // Clean architectural top rail along perimeter wall
  ctx.strokeStyle = 'rgba(247, 249, 247, 0.16)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(0, wallTopY);
  ctx.lineTo(width, wallTopY);
  ctx.stroke();

  // Subtle vertical backwall panel seams & quiet center tournament stripe
  const wallH = Math.max(0, horizonY - wallTopY);
  if (wallH > 12) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    const panels = 10;
    for (let p = 1; p < panels; p++) {
      const px = (width * p) / panels;
      ctx.beginPath();
      ctx.moveTo(px, wallTopY);
      ctx.lineTo(px, horizonY);
      ctx.stroke();
    }

    // Quiet minimalist tournament ribbon on center backwall
    const centerPt = project({ x: 0, y: 0, z: 18.8 });
    const brandX = centerPt.visible ? centerPt.x : width * 0.5;
    ctx.fillStyle = 'rgba(220, 242, 24, 0.14)';
    ctx.fillRect(brandX - width * 0.09, wallTopY + wallH * 0.44, width * 0.18, 2);
  }

  // Outer court apron ground fill
  const apronGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  apronGrad.addColorStop(0, '#142520');
  apronGrad.addColorStop(1, '#0F1A17');
  ctx.fillStyle = apronGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // 2. Outer court surround polygon
  drawPolygon(
    ctx,
    project,
    [
      { x: -COURT.apronHalfWidth, y: 0, z: COURT.apronHalfLength },
      { x: COURT.apronHalfWidth, y: 0, z: COURT.apronHalfLength },
      { x: COURT.apronHalfWidth, y: 0, z: -COURT.apronHalfLength },
      { x: -COURT.apronHalfWidth, y: 0, z: -COURT.apronHalfLength },
    ],
    '#182D27'
  );

  // 3. Main playing court surface (rich tournament hard-court green with subtle stadium light depth)
  const courtGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  courtGrad.addColorStop(0, '#1D4E3C');
  courtGrad.addColorStop(0.55, '#225945');
  courtGrad.addColorStop(1, '#1C4B3A');

  drawPolygon(
    ctx,
    project,
    [
      { x: -COURT.doublesHalfWidth, y: 0, z: COURT.halfLength },
      { x: COURT.doublesHalfWidth, y: 0, z: COURT.halfLength },
      { x: COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength },
      { x: -COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength },
    ],
    courtGrad
  );

  // Subtle tonal depth inside singles court
  const singlesGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  singlesGrad.addColorStop(0, '#215844');
  singlesGrad.addColorStop(0.5, '#26654E');
  singlesGrad.addColorStop(1, '#205542');

  drawPolygon(
    ctx,
    project,
    [
      { x: -COURT.singlesHalfWidth, y: 0, z: COURT.halfLength },
      { x: COURT.singlesHalfWidth, y: 0, z: COURT.halfLength },
      { x: COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength },
      { x: -COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength },
    ],
    singlesGrad
  );

  // Subtle ground shadow cast by the tennis net (grounds 3D spatial depth immediately)
  drawPolygon(
    ctx,
    project,
    [
      { x: -COURT.netPostX, y: 0.003, z: 0 },
      { x: COURT.netPostX, y: 0.003, z: 0 },
      { x: COURT.netPostX, y: 0.003, z: 0.62 },
      { x: -COURT.netPostX, y: 0.003, z: 0.62 },
    ],
    'rgba(7, 18, 14, 0.24)'
  );

  // Courtside umpire chair & player bench
  drawCourtsideFurniture(ctx, project);

  // 4. Optional tactical zone overlays (Serve Return boxes / Direction Preview / Dictation / Anticipation)
  if (state.highlightServeZones || state.previewServeZones) {
    const isPlayerServe = state.highlightMode === 'serve_player';
    const isRightBox = isPlayerServe ? state.courtSide === 'ad' : state.courtSide === 'deuce';
    const zones: ServeZone[] = isRightBox
      ? ['down_the_t', 'middle', 'out_wide']
      : ['out_wide', 'middle', 'down_the_t'];
    const zNear = isPlayerServe ? 0.05 : -COURT.serviceLine;
    const zFar = isPlayerServe ? COURT.serviceLine : -0.05;
    const isPreview = Boolean(state.previewServeZones);
    const hasHover = Boolean(state.activeServeTarget);

    zones.forEach((zKey) => {
      const [x0, x1] = getServeZoneBounds(state.courtSide, zKey, isPlayerServe);
      const isSelected = state.activeServeTarget === zKey;
      const dimmed = isPreview && hasHover && !isSelected;

      drawPolygon(
        ctx,
        project,
        [
          { x: x0, y: 0.005, z: zFar },
          { x: x1, y: 0.005, z: zFar },
          { x: x1, y: 0.005, z: zNear },
          { x: x0, y: 0.005, z: zNear },
        ],
        isSelected
          ? 'rgba(220, 242, 24, 0.28)'
          : isPreview
            ? dimmed
              ? 'rgba(255, 255, 255, 0.04)'
              : 'rgba(220, 242, 24, 0.14)'
            : 'rgba(255, 255, 255, 0.055)',
        isSelected
          ? 'rgba(220, 242, 24, 0.82)'
          : isPreview
            ? dimmed
              ? 'rgba(255, 255, 255, 0.14)'
              : 'rgba(220, 242, 24, 0.55)'
            : 'rgba(255, 255, 255, 0.14)',
        isPreview ? 1.3 : 1
      );

      if (isPreview) {
        const laneCenterX = (x0 + x1) * 0.5;
        const originPoint: Vec3 = isPlayerServe
          ? {
              x: state.playerPos.x,
              y: 0.04,
              z: isFirstPerson
                ? Math.max(state.playerPos.z + 0.55, -11.2)
                : Math.max(state.playerPos.z, -11.6),
            }
          : { x: state.aiPos.x, y: 0.04, z: 11.4 };
        const targetPoint: Vec3 = isPlayerServe
          ? { x: laneCenterX, y: 0.02, z: 5.05 }
          : { x: laneCenterX, y: 0.02, z: -4.2 };
        const seg = project.segment(originPoint, targetPoint);
        if (seg) {
          const [pOrigin, pTarget] = seg;
          const strokeColor = isSelected
            ? 'rgba(220, 242, 24, 0.95)'
            : dimmed
              ? 'rgba(255, 255, 255, 0.22)'
              : 'rgba(220, 242, 24, 0.72)';
          ctx.save();
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.moveTo(pOrigin.x, pOrigin.y);
          ctx.lineTo(pTarget.x, pTarget.y);
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = isSelected ? 2.4 : 1.7;
          ctx.stroke();
          ctx.restore();
          drawArrowhead(ctx, pOrigin.x, pOrigin.y, pTarget.x, pTarget.y, isSelected ? 9 : 7, strokeColor);
        }
      }
    });
  }

  // Multi-direction full court preview during dictation
  if (
    state.previewDirections &&
    state.previewDirections.length > 0 &&
    (state.highlightMode === 'dictate' || state.highlightMode === 'anticipate')
  ) {
    const isNear = state.highlightMode === 'anticipate';
    const actorX = isNear ? state.aiPos.x : (state.playerStrikeX ?? state.playerPos.x);
    const handedness = isNear ? (state.aiHandedness ?? 'Right-handed') : 'Right-handed';
    const hasHover = Boolean(state.highlightDirection);

    const getStaggeredTargetZ = (dir: ShotDirection): number => {
      if (isNear) {
        if (dir === 'middle') return -8.8;
        if (dir === 'inside_out') return -6.6;
        if (dir === 'down_the_line') return -8.1;
        if (dir === 'crosscourt') return -9.7;
        return -10.8;
      }
      if (dir === 'middle') return 8.8;
      if (dir === 'inside_out') return 6.7;
      if (dir === 'down_the_line') return 8.3;
      if (dir === 'crosscourt') return 9.6;
      return 10.6;
    };

    state.previewDirections.forEach((dir) => {
      const isSelected = state.highlightDirection === dir;
      const dimmed = hasHover && !isSelected;
      const actorZ = isNear ? state.aiPos.z : state.playerPos.z;
      const box = getDirectionPreviewTarget(dir, isNear, actorX, handedness, actorZ);

      const accentFill = isNear
        ? isSelected
          ? 'rgba(252, 211, 77, 0.28)'
          : dimmed
            ? 'rgba(252, 211, 77, 0.04)'
            : 'rgba(252, 211, 77, 0.14)'
        : isSelected
          ? 'rgba(220, 242, 24, 0.28)'
          : dimmed
            ? 'rgba(220, 242, 24, 0.04)'
            : 'rgba(220, 242, 24, 0.14)';

      const accentStroke = isNear
        ? isSelected
          ? 'rgba(252, 211, 77, 0.92)'
          : dimmed
            ? 'rgba(255, 255, 255, 0.16)'
            : 'rgba(252, 211, 77, 0.62)'
        : isSelected
          ? 'rgba(220, 242, 24, 0.92)'
          : dimmed
            ? 'rgba(255, 255, 255, 0.16)'
            : 'rgba(220, 242, 24, 0.65)';

      drawPolygon(
        ctx,
        project,
        [
          { x: box.xMin, y: 0.01, z: box.zMax },
          { x: box.xMax, y: 0.01, z: box.zMax },
          { x: box.xMax, y: 0.01, z: box.zMin },
          { x: box.xMin, y: 0.01, z: box.zMin },
        ],
        accentFill,
        accentStroke,
        isSelected ? 1.8 : 1.2
      );

      const targetZ = getStaggeredTargetZ(dir);
      const arrowOriginZ =
        isFirstPerson && !isNear ? Math.max(box.originZ, state.playerPos.z + 0.55) : box.originZ;
      const seg = project.segment(
        { x: box.strikeX, y: 0.03, z: arrowOriginZ },
        { x: box.targetCenterX, y: 0.02, z: targetZ }
      );
      if (seg) {
        const [pOrigin, pTarget] = seg;
        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(pOrigin.x, pOrigin.y);
        ctx.lineTo(pTarget.x, pTarget.y);
        ctx.strokeStyle = accentStroke;
        ctx.lineWidth = isSelected ? 2.5 : 1.7;
        ctx.stroke();
        ctx.restore();
        drawArrowhead(ctx, pOrigin.x, pOrigin.y, pTarget.x, pTarget.y, isSelected ? 9 : 7, accentStroke);
      }
    });
  } else if (
    state.highlightDirection &&
    (state.highlightMode === 'dictate' || state.highlightMode === 'anticipate')
  ) {
    const isNear = state.highlightMode === 'anticipate';
    const actorX = isNear ? state.aiPos.x : (state.playerStrikeX ?? state.playerPos.x);
    const actorZ = isNear ? state.aiPos.z : state.playerPos.z;
    const box = getDirectionPreviewTarget(
      state.highlightDirection,
      isNear,
      actorX,
      state.aiHandedness ?? 'Right-handed',
      actorZ
    );

    drawPolygon(
      ctx,
      project,
      [
        { x: box.xMin, y: 0.01, z: box.zMax },
        { x: box.xMax, y: 0.01, z: box.zMax },
        { x: box.xMax, y: 0.01, z: box.zMin },
        { x: box.xMin, y: 0.01, z: box.zMin },
      ],
      state.highlightMode === 'dictate' ? 'rgba(212, 236, 0, 0.22)' : 'rgba(255, 255, 255, 0.16)',
      state.highlightMode === 'dictate' ? 'rgba(212, 236, 0, 0.72)' : 'rgba(255, 255, 255, 0.45)',
      1.25
    );

    const arrowOriginZ =
      isFirstPerson && !isNear ? Math.max(box.originZ, state.playerPos.z + 0.55) : box.originZ;
    const seg = project.segment(
      { x: box.strikeX, y: 0.02, z: arrowOriginZ },
      { x: box.targetCenterX, y: 0.02, z: box.targetCenterZ }
    );
    if (seg) {
      const [pOrigin, pTarget] = seg;
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(pOrigin.x, pOrigin.y);
      ctx.lineTo(pTarget.x, pTarget.y);
      ctx.strokeStyle =
        state.highlightMode === 'dictate'
          ? 'rgba(220, 242, 24, 0.65)'
          : 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 5. Crisp white ITF court lines
  const lineColor = 'rgba(247, 249, 247, 0.93)';
  const baseW = Math.max(1.2, width * 0.0017);

  // Far baseline & near baseline
  drawLine3D(
    ctx,
    project,
    { x: -COURT.doublesHalfWidth, y: 0, z: COURT.halfLength },
    { x: COURT.doublesHalfWidth, y: 0, z: COURT.halfLength },
    lineColor,
    baseW * 0.95
  );
  drawLine3D(
    ctx,
    project,
    { x: -COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength },
    { x: COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength },
    lineColor,
    baseW * 1.55
  );

  // Doubles sidelines
  drawLine3D(
    ctx,
    project,
    { x: -COURT.doublesHalfWidth, y: 0, z: COURT.halfLength },
    { x: -COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength },
    'rgba(247, 249, 247, 0.78)',
    baseW
  );
  drawLine3D(
    ctx,
    project,
    { x: COURT.doublesHalfWidth, y: 0, z: COURT.halfLength },
    { x: COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength },
    'rgba(247, 249, 247, 0.78)',
    baseW
  );

  // Singles sidelines
  drawLine3D(
    ctx,
    project,
    { x: -COURT.singlesHalfWidth, y: 0, z: COURT.halfLength },
    { x: -COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength },
    lineColor,
    baseW * 1.15
  );
  drawLine3D(
    ctx,
    project,
    { x: COURT.singlesHalfWidth, y: 0, z: COURT.halfLength },
    { x: COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength },
    lineColor,
    baseW * 1.15
  );

  // Service lines (far & near)
  drawLine3D(
    ctx,
    project,
    { x: -COURT.singlesHalfWidth, y: 0, z: COURT.serviceLine },
    { x: COURT.singlesHalfWidth, y: 0, z: COURT.serviceLine },
    lineColor,
    baseW
  );
  drawLine3D(
    ctx,
    project,
    { x: -COURT.singlesHalfWidth, y: 0, z: -COURT.serviceLine },
    { x: COURT.singlesHalfWidth, y: 0, z: -COURT.serviceLine },
    lineColor,
    baseW * 1.25
  );

  // Center service line
  drawLine3D(
    ctx,
    project,
    { x: 0, y: 0, z: COURT.serviceLine },
    { x: 0, y: 0, z: -COURT.serviceLine },
    lineColor,
    baseW * 1.1
  );

  // Center baseline hash marks
  drawLine3D(
    ctx,
    project,
    { x: 0, y: 0, z: COURT.halfLength },
    { x: 0, y: 0, z: COURT.halfLength - 0.35 },
    lineColor,
    baseW
  );
  drawLine3D(
    ctx,
    project,
    { x: 0, y: 0, z: -COURT.halfLength },
    { x: 0, y: 0, z: -COURT.halfLength + 0.42 },
    lineColor,
    baseW * 1.3
  );

  // 6. Expanding court bounce mark (crisp impact ring + subtle court contact scuff)
  if (state.bounceMark && state.bounceMark.ageMs < 950) {
    const bp = project({ x: state.bounceMark.x, y: 0.01, z: state.bounceMark.z });
    if (bp.visible) {
      const progress = state.bounceMark.ageMs / 950;
      const easeOut = 1 - Math.pow(1 - progress, 2);
      const radius = Math.max(4.5, bp.scale * (0.14 + easeOut * 0.5));
      const dotR = Math.max(2.2, bp.scale * 0.055);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(bp.x, bp.y, dotR, dotR * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(220, 242, 24, ${(1 - progress) * 0.85})`;
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(bp.x, bp.y, radius, radius * 0.34, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(218, 240, 20, ${(1 - progress) * 0.92})`;
      ctx.lineWidth = 1.85;
      ctx.stroke();

      if (progress < 0.45) {
        const innerR = radius * 0.55;
        ctx.beginPath();
        ctx.ellipse(bp.x, bp.y, innerR, innerR * 0.34, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - progress / 0.45) * 0.55})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 7. Far AI opponent (articulated athletic player drawn behind net)
  drawAthletePlayer(
    ctx,
    project,
    state.aiPos,
    state.aiVel ?? { vx: 0, vz: 0 },
    false,
    state.aiSwingProgress,
    state.aiServeTossProgress ?? 0,
    state.ball ? state.ball.x : null,
    state.aiHandedness ?? 'Right-handed',
    getOpponentKit(state.opponentId),
    animTimeMs
  );

  // AI serve toss ball (when tossing behind far baseline)
  if (state.aiTossBall) {
    const tp = project(state.aiTossBall);
    if (tp.visible) {
      const r = Math.max(2.8, tp.scale * 0.075);
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#DCF218';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(tp.x - r * 0.25, tp.y - r * 0.25, r * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.fill();
    }
  }

  // 8. Ball if currently on the FAR side of the net (z > 0)
  const drawBallAndTrail = (filterFar: boolean) => {
    if (!state.ball) return;
    const isFar = state.ball.z > 0;
    if (isFar !== filterFar) return;

    // Soft ground shadow
    const shadow = project({ x: state.ball.x, y: 0.01, z: state.ball.z });
    if (shadow.visible) {
      const heightFade = Math.max(0.2, 1 - state.ball.y * 0.16);
      const sr = Math.max(2.2, shadow.scale * 0.092 * heightFade);
      ctx.beginPath();
      ctx.ellipse(shadow.x, shadow.y, sr * 1.28, sr * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(5, 12, 9, ${0.44 * heightFade})`;
      ctx.fill();
    }

    // Tapered motion trail (near-plane clipped for smooth first-person fly-bys)
    if (state.ballTrail.length > 1) {
      for (let i = 1; i < state.ballTrail.length; i++) {
        const seg = project.segment(state.ballTrail[i - 1], state.ballTrail[i]);
        if (!seg) continue;
        const [p0, p1] = seg;
        const frac = i / state.ballTrail.length;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = `rgba(220, 242, 24, ${frac * 0.44})`;
        ctx.lineWidth = Math.max(1, Math.min(isFirstPerson ? 14 : 9, p1.scale * 0.068 * frac));
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    // 3D-shaded optic-yellow tennis ball with subtle seam detail when close
    const bp = project(state.ball);
    if (bp.visible) {
      const r = Math.max(
        3.2,
        Math.min(isFirstPerson ? 23 : 13.5, bp.scale * (isFirstPerson ? 0.058 : 0.074))
      );

      // Base sphere
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#DCF218';
      ctx.fill();

      // Subtle lower shading crescent for spherical depth
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, r, 0.15, Math.PI * 0.92);
      ctx.fillStyle = 'rgba(138, 162, 12, 0.36)';
      ctx.fill();

      // Subtle curved white tennis ball seam (visible when close in POV / near court)
      if (r >= 5.5) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.lineWidth = Math.max(0.8, r * 0.1);
        ctx.beginPath();
        ctx.arc(bp.x - r * 0.65, bp.y, r * 0.78, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bp.x + r * 0.65, bp.y, r * 0.78, Math.PI * 0.55, Math.PI * 1.45);
        ctx.stroke();
        ctx.restore();
      }

      // Crisp specular highlight
      ctx.beginPath();
      ctx.arc(bp.x - r * 0.28, bp.y - r * 0.28, r * 0.33, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.fill();
    }
  };

  drawBallAndTrail(true);

  // 9. Pro Tournament Tennis Net (at z = 0)
  const meshCols = 26;
  const getNetSagY = (wx: number) =>
    COURT.netHeightCenter +
    (COURT.netHeightPost - COURT.netHeightCenter) * Math.pow(Math.abs(wx) / COURT.netPostX, 2);

  for (let i = 0; i < meshCols; i++) {
    const x0 = -COURT.netPostX + (i / meshCols) * (COURT.netPostX * 2);
    const x1 = -COURT.netPostX + ((i + 1) / meshCols) * (COURT.netPostX * 2);
    drawPolygon(
      ctx,
      project,
      [
        { x: x0, y: 0, z: 0 },
        { x: x0, y: getNetSagY(x0), z: 0 },
        { x: x1, y: getNetSagY(x1), z: 0 },
        { x: x1, y: 0, z: 0 },
      ],
      'rgba(10, 18, 15, 0.36)'
    );
  }

  // Fine net mesh verticals
  for (let i = 1; i < meshCols; i++) {
    const wx = -COURT.netPostX + (i / meshCols) * (COURT.netPostX * 2);
    drawLine3D(
      ctx,
      project,
      { x: wx, y: 0, z: 0 },
      { x: wx, y: getNetSagY(wx), z: 0 },
      'rgba(255, 255, 255, 0.13)',
      0.75
    );
  }

  // Horizontal mesh lines
  for (let hFrac = 0.25; hFrac < 0.95; hFrac += 0.25) {
    drawLine3D(
      ctx,
      project,
      { x: -COURT.netPostX, y: COURT.netHeightPost * hFrac, z: 0 },
      { x: COURT.netPostX, y: COURT.netHeightPost * hFrac, z: 0 },
      'rgba(255, 255, 255, 0.13)',
      0.75
    );
  }

  // Center net strap
  drawLine3D(
    ctx,
    project,
    { x: 0, y: 0, z: 0 },
    { x: 0, y: COURT.netHeightCenter, z: 0 },
    'rgba(248, 250, 248, 0.88)',
    2.1
  );

  // Crisp white top net tape with subtle underside depth edge
  const tapeWidth = Math.max(2.3, width * 0.0029);
  for (let i = 0; i < meshCols; i++) {
    const x0 = -COURT.netPostX + (i / meshCols) * (COURT.netPostX * 2);
    const x1 = -COURT.netPostX + ((i + 1) / meshCols) * (COURT.netPostX * 2);
    drawLine3D(
      ctx,
      project,
      { x: x0, y: getNetSagY(x0) - 0.025, z: 0 },
      { x: x1, y: getNetSagY(x1) - 0.025, z: 0 },
      'rgba(10, 16, 14, 0.45)',
      tapeWidth * 0.65
    );
    drawLine3D(
      ctx,
      project,
      { x: x0, y: getNetSagY(x0), z: 0 },
      { x: x1, y: getNetSagY(x1), z: 0 },
      '#F7F9F7',
      tapeWidth
    );
  }

  // Sculpted net posts with metallic top caps
  const postWidth = Math.max(3.2, width * 0.0044);
  for (const postX of [-COURT.netPostX, COURT.netPostX]) {
    drawLine3D(
      ctx,
      project,
      { x: postX, y: 0, z: 0 },
      { x: postX, y: COURT.netHeightPost + 0.03, z: 0 },
      '#0E1614',
      postWidth
    );
    drawLine3D(
      ctx,
      project,
      { x: postX, y: COURT.netHeightPost, z: 0 },
      { x: postX, y: COURT.netHeightPost + 0.055, z: 0 },
      'rgba(235, 242, 238, 0.65)',
      postWidth * 0.85
    );
  }

  // 10. Ball if currently on the NEAR side of the net (z <= 0)
  drawBallAndTrail(false);

  // 11. Near foreground player (First-Person POV pro racket vs Articulated Athlete in Follow/Fixed)
  if (isFirstPerson) {
    drawFirstPersonRacket(
      ctx,
      width,
      height,
      state.playerSwingProgress,
      state.ball ? state.ball.x : null,
      state.playerPos.x
    );
  } else {
    drawAthletePlayer(
      ctx,
      project,
      state.playerPos,
      state.playerVel ?? { vx: 0, vz: 0 },
      true,
      state.playerSwingProgress,
      0,
      state.ball ? state.ball.x : null,
      'Right-handed',
      NEAR_PLAYER_KIT,
      animTimeMs
    );
  }

  ctx.restore();
}
