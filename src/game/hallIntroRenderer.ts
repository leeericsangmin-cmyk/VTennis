import { HALLWAY_CHAMPIONS } from '../data/champions';
import { HALL_RACQUETS } from '../data/racquets';
import {
  ANIME_INK,
  drawAnimeHand,
  drawAnimeHead,
  drawAnimeJointDetail,
  drawAnimeLimb,
  drawAnimeShoe,
  drawAnimeSock,
  drawAnimeTorsoDetails,
  getAnimeInkWidth,
} from './animeCharacterArt';

export type HallIntroTheme = 'champions' | 'racquets';

export const HALL_INTRO_DURATION_MS = 4500;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface CamPoint {
  rx: number;
  ry: number;
  rz: number;
}

interface ScreenPoint {
  x: number;
  y: number;
  z: number;
  scale: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

interface Camera3D {
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  focal: number;
  cx: number;
  cy: number;
}

function createCamera3D(pos: Vec3, target: Vec3, width: number, height: number, fovDeg = 60): Camera3D {
  const forward = normalize({
    x: target.x - pos.x,
    y: target.y - pos.y,
    z: target.z - pos.z,
  });
  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
  const right = normalize(cross(worldUp, forward));
  const up = cross(forward, right);
  const minDim = Math.min(width, height);
  const focal = (minDim * 0.5) / Math.tan((fovDeg * Math.PI) / 360) * (width > height ? 1.08 : 0.92);
  return {
    pos,
    right,
    up,
    forward,
    focal,
    cx: width * 0.5,
    cy: height * 0.5,
  };
}

function toCamSpace(cam: Camera3D, p: Vec3): CamPoint {
  const d: Vec3 = { x: p.x - cam.pos.x, y: p.y - cam.pos.y, z: p.z - cam.pos.z };
  return {
    rx: dot(d, cam.right),
    ry: dot(d, cam.up),
    rz: dot(d, cam.forward),
  };
}

function projectPoint(cam: Camera3D, p: Vec3, nearZ = 0.2): ScreenPoint | null {
  const cp = toCamSpace(cam, p);
  if (cp.rz < nearZ) return null;
  const invZ = cam.focal / cp.rz;
  return {
    x: cam.cx + cp.rx * invZ,
    y: cam.cy - cp.ry * invZ,
    z: cp.rz,
    scale: invZ,
  };
}

/**
 * Clips a 3D polygon in camera space against the near plane (rz >= nearZ)
 * so wide sweeping pans never pop or invert vertices.
 */
function clipPolygonNear(pts: CamPoint[], nearZ = 0.22): CamPoint[] {
  if (pts.length < 3) return [];
  const out: CamPoint[] = [];
  for (let i = 0; i < pts.length; i++) {
    const cur = pts[i];
    const prev = pts[(i + pts.length - 1) % pts.length];
    const curIn = cur.rz >= nearZ;
    const prevIn = prev.rz >= nearZ;
    if (curIn !== prevIn) {
      const t = (nearZ - prev.rz) / (cur.rz - prev.rz);
      out.push({
        rx: prev.rx + (cur.rx - prev.rx) * t,
        ry: prev.ry + (cur.ry - prev.ry) * t,
        rz: nearZ,
      });
    }
    if (curIn) {
      out.push(cur);
    }
  }
  return out;
}

function drawQuad3D(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  pts: Vec3[],
  fillStyle?: string,
  strokeStyle?: string,
  lineWidth = 1
) {
  const camPts = pts.map((p) => toCamSpace(cam, p));
  const clipped = clipPolygonNear(camPts, 0.22);
  if (clipped.length < 3) return;

  ctx.beginPath();
  for (let i = 0; i < clipped.length; i++) {
    const invZ = cam.focal / clipped[i].rz;
    const sx = cam.cx + clipped[i].rx * invZ;
    const sy = cam.cy - clipped[i].ry * invZ;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();

  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawLine3D(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  a: Vec3,
  b: Vec3,
  strokeStyle: string,
  lineWidth = 1.5
) {
  let ca = toCamSpace(cam, a);
  let cb = toCamSpace(cam, b);
  const nearZ = 0.22;
  if (ca.rz < nearZ && cb.rz < nearZ) return;
  if (ca.rz < nearZ) {
    const t = (nearZ - ca.rz) / (cb.rz - ca.rz);
    ca = { rx: ca.rx + (cb.rx - ca.rx) * t, ry: ca.ry + (cb.ry - ca.ry) * t, rz: nearZ };
  } else if (cb.rz < nearZ) {
    const t = (nearZ - cb.rz) / (ca.rz - cb.rz);
    cb = { rx: cb.rx + (ca.rx - cb.rx) * t, ry: cb.ry + (ca.ry - cb.ry) * t, rz: nearZ };
  }
  const saX = cam.cx + (ca.rx / ca.rz) * cam.focal;
  const saY = cam.cy - (ca.ry / ca.rz) * cam.focal;
  const sbX = cam.cx + (cb.rx / cb.rz) * cam.focal;
  const sbY = cam.cy - (cb.ry / cb.rz) * cam.focal;

  ctx.beginPath();
  ctx.moveTo(saX, saY);
  ctx.lineTo(sbX, sbY);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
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
  if (len < 0.5) {
    ctx.beginPath();
    ctx.arc(x1, y1, Math.max(r1, r2), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    return;
  }
  const nx = -dy / len;
  const ny = dx / len;
  const ang = Math.atan2(dy, dx);
  ctx.beginPath();
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
  ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
  ctx.arc(x2, y2, r2, ang + Math.PI / 2, ang - Math.PI / 2, true);
  ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
  ctx.arc(x1, y1, r1, ang - Math.PI / 2, ang + Math.PI / 2, true);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/**
 * Draws the VTennis player character using true 3D joint projection and depth-sorted limbs,
 * so shoulders, arms, hands, legs, and racquet rotate naturally through front, side-profile,
 * and back views without any arm protruding outward or snapping across the torso.
 */
function drawIntroPlayerCharacter(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  playerPos: Vec3,
  walkPhase: number,
  walkAmp: number,
  alpha: number
) {
  if (alpha <= 0.01) return;
  const feetCenter = projectPoint(cam, { x: playerPos.x, y: 0, z: playerPos.z }, 0.35);
  const headTop = projectPoint(cam, { x: playerPos.x, y: 1.78, z: playerPos.z }, 0.35);
  if (!feetCenter || !headTop) return;

  const h = feetCenter.y - headTop.y;
  if (h < 18 || h > 4200) return;

  // Determine whether camera sees the player's front or back (player faces +Z)
  const toCamX = cam.pos.x - playerPos.x;
  const toCamZ = cam.pos.z - playerPos.z;
  const distHoriz = Math.hypot(toCamX, toCamZ) || 1;
  const cosFront = toCamZ / distHoriz;
  const facingBack = cosFront < -0.05;

  const stride = Math.sin(walkPhase) * walkAmp;
  const strideOpp = -stride;
  const bobM = Math.abs(Math.sin(walkPhase)) * 0.032 * walkAmp;

  const toWorld = (lx: number, ly: number, lz: number): Vec3 => ({
    x: playerPos.x + lx,
    y: ly + bobM,
    z: playerPos.z + lz,
  });

  const proj = (lx: number, ly: number, lz: number): ScreenPoint | null =>
    projectPoint(cam, toWorld(lx, ly, lz), 0.32);

  const camDepth = (lx: number, ly: number, lz: number): number =>
    toCamSpace(cam, toWorld(lx, ly, lz)).rz;

  // Helper to get horizontal 2D screen envelope of a 3D elliptic torso/shorts cross-section
  // so torso thickness stays realistic in front, 3/4, side-profile, and back views.
  const crossSectionBounds = (rx: number, rz: number, y: number): { minX: number; maxX: number; y: number } | null => {
    let minX = Infinity;
    let maxX = -Infinity;
    let sumY = 0;
    let count = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const p = proj(Math.cos(a) * rx, y, Math.sin(a) * rz);
      if (!p) continue;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      sumY += p.y;
      count++;
    }
    if (count < 4) return null;
    return { minX, maxX, y: sumY / count };
  };

  const shBounds = crossSectionBounds(0.205, 0.115, 1.40);
  const waistBounds = crossSectionBounds(0.15, 0.10, 1.00);
  const shortsBotBounds = crossSectionBounds(0.165, 0.115, 0.78);
  const neckBase = proj(0, 1.41, 0);
  const headCenter = proj(0, 1.60, 0.01);

  if (!shBounds || !waistBounds || !shortsBotBounds || !neckBase || !headCenter) return;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  // Soft grounded floor contact shadow beneath the player
  ctx.beginPath();
  ctx.ellipse(feetCenter.x, feetCenter.y + h * 0.01, h * 0.165, h * 0.04, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(4, 8, 7, 0.48)';
  ctx.fill();

  const skin = '#DFB08C';
  const skinShadow = '#BA8763';
  const jersey = '#F4F7F4';
  const jerseyShadow = '#CFD9D2';
  const jerseyAccent = '#1F5C44';
  const shorts = '#16241F';
  const shortsShadow = '#0E1714';
  const hair = '#1A2120';
  const shoe = '#F5F7F4';
  const shoeAccent = '#DCF218';
  const animeInk = getAnimeInkWidth(h, 0.92);

  // --- 1. Depth-sorted Legs (true 3D hip -> knee -> ankle -> shoe, sports-anime sculpted musculature) ---
  const buildLeg = (side: -1 | 1, phaseVal: number) => {
    const liftM = Math.max(0, phaseVal) * 0.055;
    const footZ = phaseVal * 0.30;
    const kneeZ = phaseVal * 0.17 + 0.045;
    const hipW = toWorld(side * 0.095, 0.88, 0);
    const kneeW = toWorld(side * 0.10, 0.47 + liftM * 0.35, kneeZ);
    const ankleW = toWorld(side * 0.10, 0.05 + liftM, footZ);
    const toeW = toWorld(side * 0.10, 0.03 + liftM, footZ + 0.11);
    const depth = toCamSpace(cam, kneeW).rz;
    return { side, hipW, kneeW, ankleW, toeW, depth };
  };

  const legs = [buildLeg(-1, stride), buildLeg(1, strideOpp)].sort((a, b) => b.depth - a.depth);

  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const shaded = i === 0;
    const hipP = projectPoint(cam, leg.hipW, 0.32);
    const kneeP = projectPoint(cam, leg.kneeW, 0.32);
    const ankleP = projectPoint(cam, leg.ankleW, 0.32);
    const toeP = projectPoint(cam, leg.toeW, 0.32);
    if (!hipP || !kneeP || !ankleP || !toeP) continue;

    const legSkin = shaded ? skinShadow : skin;
    const legDeepShadow = shaded ? 'rgba(22, 14, 10, 0.24)' : skinShadow;
    const toeDir: 1 | -1 = toeP.x >= ankleP.x ? 1 : -1;

    drawAnimeLimb(ctx, hipP.x, hipP.y, kneeP.x, kneeP.y, h * 0.048, h * 0.035, {
      baseColor: legSkin,
      shadowColor: legDeepShadow,
      inkWidth: animeInk,
      muscleProfile: 'thigh',
      bulgeSide: toeDir,
      shadowSide: 1,
      muscleLines: h > 70,
    });
    drawAnimeJointDetail(ctx, kneeP.x, kneeP.y, h * 0.034, skinShadow, animeInk, toeDir);

    const sockX = lerp(kneeP.x, ankleP.x, 0.66);
    const sockY = lerp(kneeP.y, ankleP.y, 0.66);
    drawAnimeLimb(ctx, kneeP.x, kneeP.y, sockX, sockY, h * 0.033, h * 0.023, {
      baseColor: legSkin,
      shadowColor: legDeepShadow,
      inkWidth: animeInk,
      muscleProfile: 'calf',
      bulgeSide: toeDir,
      shadowSide: 1,
      muscleLines: h > 70,
    });
    drawAnimeSock(
      ctx,
      sockX,
      sockY,
      ankleP.x,
      ankleP.y,
      h * 0.024,
      h * 0.021,
      shaded ? '#DCE4DF' : '#F4F7F5',
      jerseyAccent,
      animeInk
    );
    drawAnimeShoe(ctx, (ankleP.x + toeP.x) * 0.5, ankleP.y + h * 0.004, h * 0.92, toeDir, shoe, shoeAccent, animeInk);
  }

  // --- 2. Build Left & Right Arms in True 3D (hanging naturally beside hips, swinging along Z) ---
  const buildArm = (side: -1 | 1, phaseVal: number, hasRacquet: boolean) => {
    // Small natural clearance (~1-2cm) from torso; zero awkward lateral protrusion!
    const shX = side * 0.21;
    const elbX = side * 0.225;
    const hndX = side * 0.215;

    const swingZ = phaseVal * (hasRacquet ? 0.16 : 0.22);
    const elbZ = swingZ * 0.45 - 0.02;
    const hndZ = 0.04 + swingZ;

    const shW = toWorld(shX, 1.38, 0.0);
    const elbW = toWorld(elbX, 1.11, elbZ);
    const hndW = toWorld(hndX, 0.85 + Math.max(0, phaseVal) * 0.025, hndZ);

    // Racquet carried comfortably downward & slightly forward in dominant hand
    const buttW = toWorld(hndX, 0.88 + Math.max(0, phaseVal) * 0.025, hndZ - 0.05);
    const throatW = toWorld(hndX, 0.72 + Math.max(0, phaseVal) * 0.02, hndZ + 0.16);
    const hoopCenterW = toWorld(hndX, 0.61 + Math.max(0, phaseVal) * 0.015, hndZ + 0.31);
    const hoopEdgeTopW = toWorld(hndX, 0.72 + Math.max(0, phaseVal) * 0.015, hndZ + 0.35);
    const hoopEdgeFwdW = toWorld(hndX, 0.56 + Math.max(0, phaseVal) * 0.015, hndZ + 0.44);

    const depth = toCamSpace(cam, elbW).rz;
    return {
      side,
      hasRacquet,
      shW,
      elbW,
      hndW,
      buttW,
      throatW,
      hoopCenterW,
      hoopEdgeTopW,
      hoopEdgeFwdW,
      depth,
    };
  };

  const torsoDepth = camDepth(0, 1.20, 0);
  const leftArm = buildArm(-1, stride, false);
  const rightArm = buildArm(1, strideOpp, true);

  const drawArm = (arm: ReturnType<typeof buildArm>, isBehindTorso: boolean) => {
    const shP = projectPoint(cam, arm.shW, 0.32);
    const elbP = projectPoint(cam, arm.elbW, 0.32);
    const hndP = projectPoint(cam, arm.hndW, 0.32);
    if (!shP || !elbP || !hndP) return;

    const armSkin = isBehindTorso ? skinShadow : skin;
    const armDeepShadow = isBehindTorso ? 'rgba(22, 14, 10, 0.24)' : skinShadow;
    const sleeveBase = isBehindTorso ? jerseyShadow : jersey;
    const sleeveShade = isBehindTorso ? '#B5C2B8' : jerseyShadow;

    // Sculpted anime upper arm + tailored athletic short sleeve + forearm
    drawAnimeLimb(ctx, shP.x, shP.y, elbP.x, elbP.y, h * 0.033, h * 0.026, {
      baseColor: armSkin,
      shadowColor: armDeepShadow,
      inkWidth: animeInk,
      muscleProfile: 'upperArm',
      bulgeSide: arm.side,
      shadowSide: 1,
      muscleLines: h > 70,
    });
    drawAnimeLimb(
      ctx,
      shP.x,
      shP.y,
      lerp(shP.x, elbP.x, 0.52),
      lerp(shP.y, elbP.y, 0.52),
      h * 0.04,
      h * 0.034,
      {
        baseColor: sleeveBase,
        shadowColor: sleeveShade,
        inkWidth: animeInk,
        muscleProfile: 'sleeve',
        hemStripeColor: jerseyAccent,
      }
    );
    drawAnimeLimb(ctx, elbP.x, elbP.y, hndP.x, hndP.y, h * 0.025, h * 0.018, {
      baseColor: armSkin,
      shadowColor: armDeepShadow,
      inkWidth: animeInk,
      muscleProfile: 'forearm',
      bulgeSide: arm.side,
      shadowSide: 1,
      muscleLines: h > 70,
    });

    // Crisp athletic wristband on racquet hand
    if (arm.hasRacquet) {
      drawAnimeLimb(
        ctx,
        lerp(elbP.x, hndP.x, 0.72),
        lerp(elbP.y, hndP.y, 0.72),
        lerp(elbP.x, hndP.x, 0.90),
        lerp(elbP.y, hndP.y, 0.90),
        h * 0.023,
        h * 0.022,
        {
          baseColor: '#F5F7F4',
          shadowColor: '#CFD9D2',
          inkWidth: animeInk * 0.85,
          muscleProfile: 'plain',
          hemStripeColor: shoeAccent,
          hemStripeRatio: 0.52,
        }
      );

      // 3D-projected tennis racquet carried relaxed at the player's side
      const buttP = projectPoint(cam, arm.buttW, 0.32);
      const throatP = projectPoint(cam, arm.throatW, 0.32);
      const hoopC = projectPoint(cam, arm.hoopCenterW, 0.32);
      const hoopTop = projectPoint(cam, arm.hoopEdgeTopW, 0.32);
      const hoopFwd = projectPoint(cam, arm.hoopEdgeFwdW, 0.32);
      if (buttP && throatP && hoopC && hoopTop && hoopFwd) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#19221F';
        ctx.lineWidth = Math.max(2, h * 0.015);
        ctx.beginPath();
        ctx.moveTo(buttP.x, buttP.y);
        ctx.lineTo(throatP.x, throatP.y);
        ctx.stroke();

        const axisX = hoopFwd.x - hoopC.x;
        const axisY = hoopFwd.y - hoopC.y;
        const majorR = Math.max(h * 0.055, Math.hypot(axisX, axisY));
        const minorR = Math.max(h * 0.024, Math.hypot(hoopTop.x - hoopC.x, hoopTop.y - hoopC.y) * 0.78);
        const hoopAngle = Math.atan2(axisY, axisX);

        ctx.translate(hoopC.x, hoopC.y);
        ctx.rotate(hoopAngle);
        ctx.beginPath();
        ctx.ellipse(0, 0, majorR, minorR, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(240, 248, 244, 0.15)';
        ctx.fill();
        ctx.strokeStyle = '#1E4D3B';
        ctx.lineWidth = Math.max(2, h * 0.016);
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(0, 0, majorR, minorR, 0, -0.65, 0.65);
        ctx.strokeStyle = '#DCF218';
        ctx.lineWidth = Math.max(1.3, h * 0.01);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Articulated sports-anime hand (gripping racquet or relaxed walking hand)
    drawAnimeHand(
      ctx,
      hndP.x,
      hndP.y,
      Math.atan2(hndP.y - elbP.y, hndP.x - elbP.x),
      h * 0.027,
      armSkin,
      armDeepShadow,
      animeInk,
      arm.hasRacquet ? 'grip' : 'open',
      arm.side
    );
  };

  // Draw any arm that is behind the torso first (proper 3D occlusion during side-profile pan)
  const armsBehind = [leftArm, rightArm].filter((a) => a.depth > torsoDepth).sort((a, b) => b.depth - a.depth);
  const armsFront = [leftArm, rightArm].filter((a) => a.depth <= torsoDepth).sort((a, b) => b.depth - a.depth);

  for (const arm of armsBehind) {
    drawArm(arm, true);
  }

  // --- 3. Sculpted Sports-Anime Shorts & Athletic Torso ---
  const traceShorts = () => {
    ctx.beginPath();
    ctx.moveTo(waistBounds.minX, waistBounds.y);
    ctx.lineTo(waistBounds.maxX, waistBounds.y);
    ctx.lineTo(shortsBotBounds.maxX, shortsBotBounds.y);
    ctx.lineTo(shortsBotBounds.minX, shortsBotBounds.y);
    ctx.closePath();
  };
  traceShorts();
  ctx.fillStyle = shorts;
  ctx.fill();

  const wMidX = (waistBounds.minX + waistBounds.maxX) * 0.5;
  const sMidX = (shortsBotBounds.minX + shortsBotBounds.maxX) * 0.5;
  ctx.beginPath();
  ctx.moveTo(wMidX, waistBounds.y);
  ctx.lineTo(waistBounds.maxX, waistBounds.y);
  ctx.lineTo(shortsBotBounds.maxX, shortsBotBounds.y);
  ctx.lineTo(sMidX, shortsBotBounds.y);
  ctx.closePath();
  ctx.fillStyle = shortsShadow;
  ctx.fill();

  traceShorts();
  ctx.strokeStyle = ANIME_INK;
  ctx.lineWidth = animeInk;
  ctx.lineJoin = 'round';
  ctx.stroke();

  const shMidX = (shBounds.minX + shBounds.maxX) * 0.5;
  const traceTorso = () => {
    ctx.beginPath();
    ctx.moveTo(shBounds.minX, shBounds.y);
    ctx.quadraticCurveTo(shMidX, shBounds.y - h * 0.016, shBounds.maxX, shBounds.y);
    ctx.lineTo(waistBounds.maxX, waistBounds.y + h * 0.014);
    ctx.quadraticCurveTo(wMidX, waistBounds.y + h * 0.022, waistBounds.minX, waistBounds.y + h * 0.014);
    ctx.closePath();
  };

  traceTorso();
  ctx.fillStyle = jersey;
  ctx.fill();

  ctx.save();
  traceTorso();
  ctx.clip();

  // Hard-edged cel-shadow flank on jersey
  ctx.beginPath();
  ctx.moveTo(shBounds.minX - h * 0.02, shBounds.y - h * 0.02);
  ctx.lineTo(shMidX, shBounds.y - h * 0.02);
  ctx.lineTo(wMidX, waistBounds.y + h * 0.03);
  ctx.lineTo(waistBounds.minX - h * 0.02, waistBounds.y + h * 0.03);
  ctx.closePath();
  ctx.fillStyle = jerseyShadow;
  ctx.globalAlpha = clamp(alpha * 0.56, 0, 1);
  ctx.fill();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  // Forest-emerald chest/back athletic band + crisp lime trim
  const bandX = lerp(shBounds.minX, waistBounds.minX, 0.24) - h * 0.01;
  const bandW = lerp(shBounds.maxX, waistBounds.maxX, 0.24) - lerp(shBounds.minX, waistBounds.minX, 0.24) + h * 0.02;
  const bandY = lerp(shBounds.y, waistBounds.y, 0.24);
  ctx.fillStyle = jerseyAccent;
  ctx.fillRect(bandX, bandY, bandW, Math.max(2, h * 0.024));
  ctx.fillStyle = '#DCF218';
  ctx.fillRect(bandX, bandY + Math.max(2, h * 0.024), bandW, Math.max(1.2, h * 0.009));
  ctx.restore();

  traceTorso();
  ctx.strokeStyle = ANIME_INK;
  ctx.lineWidth = animeInk;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Collarbone V-neck, collar trim & sports-anime jersey cloth folds
  drawAnimeTorsoDetails(ctx, {
    neckX: neckBase.x,
    neckY: shBounds.y - h * 0.004,
    shLX: shBounds.minX,
    shLY: shBounds.y,
    shRX: shBounds.maxX,
    shRY: shBounds.y,
    hipLX: waistBounds.minX,
    hipLY: waistBounds.y + h * 0.014,
    hipRX: waistBounds.maxX,
    hipRY: waistBounds.y + h * 0.014,
    scaleH: h,
    trimColor: jerseyAccent,
    shadowColor: jerseyShadow,
    skinColor: skin,
    facing: facingBack ? 'back' : 'front',
    vNeck: true,
  });

  // --- 4. Detailed Sports-Anime Head (3D-aware turn during 180° camera pan!) ---
  const headTurn = clamp(-toCamX / distHoriz, -0.85, 0.85);
  drawAnimeHead(ctx, {
    x: headCenter.x,
    y: headCenter.y,
    headR: h * 0.064,
    scaleH: h,
    skin,
    skinShadow,
    hair,
    eyeColor: '#1E6248',
    facing: facingBack ? 'back' : 'front',
    turn: facingBack ? 0 : headTurn,
    expression: 'focused',
    hairStyle: 'spiky',
    headband: '#DCF218',
    bandanaTails: true,
    drawNeck: true,
    neckTargetX: neckBase.x,
    neckTargetY: shBounds.y + h * 0.01,
    windPhase: walkPhase * 0.9,
  });

  // Draw foreground arm(s) in front of the torso
  for (const arm of armsFront) {
    drawArm(arm, false);
  }

  ctx.restore();
}

/**
 * Renders the 3-beat cinematic opening animation for both Hall of Champions & Hall of Racquets:
 *   1) 3rd-person front entry: camera directly ahead of the player entering through the grand hall doors
 *   2) Sweeping 180° camera pan around the player, revealing the endless ("numberless") hallway
 *   3) Smooth forward glide behind & into the character's eyes, cross-blending seamlessly into
 *      the live first-person view rendered directly underneath.
 */
export function renderHallOpeningAnimation(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  theme: HallIntroTheme,
  renderFinalFirstPerson: () => void
) {
  const t = clamp(progress, 0, 1);

  // Beat timings:
  // Beat 1 [0.00 .. 0.34]: Player walks forward through entrance, camera directly ahead facing player
  // Beat 2 [0.34 .. 0.72]: Camera pans 180° around player, sweeping across the endless numberless hall
  // Beat 3 [0.72 .. 1.00]: Camera pushes behind and right into character's eyes -> seamless 1P handoff
  const walkT = smoothstep(0.0, 0.42, t);
  const panT = easeInOutCubic(clamp((t - 0.32) / 0.40, 0, 1));
  const enterCharT = easeInOutCubic(clamp((t - 0.70) / 0.26, 0, 1));

  // Cross-fade into live First-Person gallery view during final push-in
  const liveBlend = smoothstep(0.84, 0.99, t);

  // Draw the live 1P view first when cross-blending at the end so the transition is silky
  if (liveBlend > 0.001) {
    ctx.save();
    const settleScale = lerp(1.055, 1.0, smoothstep(0.84, 1.0, t));
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(settleScale, settleScale);
    ctx.translate(-width * 0.5, -height * 0.5);
    renderFinalFirstPerson();
    ctx.restore();
    if (liveBlend >= 0.998) return;
  }

  ctx.save();
  if (liveBlend > 0.001) {
    ctx.globalAlpha = 1 - liveBlend;
  }

  // Player position walking into the grand hall along +Z
  const playerZ = lerp(1.1, 7.6, walkT);
  const playerPos: Vec3 = { x: 0, y: 0, z: playerZ };
  const walkPhase = walkT * Math.PI * 5.2;
  const walkAmp = 1 - smoothstep(0.32, 0.46, t);

  // Orbit angle: 0 = directly in front of player (+Z), PI = directly behind player (-Z)
  const orbitAngle = panT * Math.PI;
  // Slightly widen orbit radius during the side sweep so the hall looks monumental
  const sideSweep = Math.sin(orbitAngle);
  const baseRadius = lerp(5.4, 4.7, panT) - sideSweep * 1.15;
  // During Beat 3, push camera straight forward from behind the player into their eye position!
  const pushDist = lerp(baseRadius, -0.35, enterCharT);

  const camX = Math.sin(orbitAngle) * Math.min(2.85, baseRadius * 0.85) * (1 - enterCharT);
  const camZ = playerZ + Math.cos(orbitAngle) * pushDist;
  const camY = lerp(
    lerp(1.52, 2.05, sideSweep * 0.85), // rises gently during the grand pan to showcase the endless hall
    1.62, // settles right into character's eye height during Beat 3
    enterCharT
  );

  // Look target transitions from player's chest/face (Beat 1) -> sweeping down the endless hallway (Beat 2 & 3)
  const lookAheadBlend = smoothstep(0.42, 0.72, t);
  const lookX = lerp(0, 0, lookAheadBlend);
  const lookY = lerp(1.22, lerp(1.78, 1.62, enterCharT), lookAheadBlend);
  const lookZ = lerp(playerZ - 0.15, playerZ + 58, lookAheadBlend);

  const fov = lerp(58, 66, sideSweep) - enterCharT * 6;
  const cam = createCamera3D({ x: camX, y: camY, z: camZ }, { x: lookX, y: lookY, z: lookZ }, width, height, fov);

  // 1. Deep dark-emerald architectural museum backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#0B110F');
  bgGrad.addColorStop(0.48, '#14201B');
  bgGrad.addColorStop(1, '#090F0D');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Infinite vanishing glow straight down the +Z hall (gives the "numberless" luminous depth)
  const farCenter = projectPoint(cam, { x: 0, y: 2.35, z: 170 }, 0.5);
  if (farCenter) {
    const glowR = Math.max(width, height) * 0.42;
    const farGlow = ctx.createRadialGradient(
      farCenter.x,
      farCenter.y,
      6,
      farCenter.x,
      farCenter.y,
      glowR
    );
    farGlow.addColorStop(0, 'rgba(232, 210, 152, 0.34)');
    farGlow.addColorStop(0.35, 'rgba(30, 77, 59, 0.22)');
    farGlow.addColorStop(1, 'rgba(10, 16, 14, 0)');
    ctx.fillStyle = farGlow;
    ctx.fillRect(0, 0, width, height);
  }

  // Architectural corridor dimensions
  const halfW = 3.85;
  const ceilH = 5.3;
  const bayLen = 4.2;
  const numBays = 36; // 151 meters of repeating recessed bays -> feels genuinely numberless!

  // 2. Render corridor bays back-to-front relative to camera Z so overlapping arches & showcases sort cleanly
  const bayIndices: number[] = [];
  for (let i = 0; i < numBays; i++) {
    bayIndices.push(i);
  }
  bayIndices.sort((a, b) => {
    const za = (a + 0.5) * bayLen;
    const zb = (b + 0.5) * bayLen;
    return Math.abs(zb - cam.pos.z) - Math.abs(za - cam.pos.z);
  });

  // Grand entrance archway doors at z = 0 (visible behind the player in Beat 1!)
  const drawEntranceDoors = () => {
    const z0 = 0.0;
    // Entrance back wall surrounding the grand open archway
    drawQuad3D(
      ctx,
      cam,
      [
        { x: -halfW, y: 0, z: z0 },
        { x: -1.65, y: 0, z: z0 },
        { x: -1.65, y: ceilH, z: z0 },
        { x: -halfW, y: ceilH, z: z0 },
      ],
      '#121C18',
      'rgba(216, 184, 112, 0.22)',
      1.2
    );
    drawQuad3D(
      ctx,
      cam,
      [
        { x: 1.65, y: 0, z: z0 },
        { x: halfW, y: 0, z: z0 },
        { x: halfW, y: ceilH, z: z0 },
        { x: 1.65, y: ceilH, z: z0 },
      ],
      '#121C18',
      'rgba(216, 184, 112, 0.22)',
      1.2
    );
    drawQuad3D(
      ctx,
      cam,
      [
        { x: -1.65, y: 3.75, z: z0 },
        { x: 1.65, y: 3.75, z: z0 },
        { x: 1.65, y: ceilH, z: z0 },
        { x: -1.65, y: ceilH, z: z0 },
      ],
      '#101916',
      'rgba(216, 184, 112, 0.28)',
      1.2
    );
    // Warm sunlit stadium/atrium glow streaming through the open double entrance doors
    drawQuad3D(
      ctx,
      cam,
      [
        { x: -1.62, y: 0, z: z0 - 0.05 },
        { x: 1.62, y: 0, z: z0 - 0.05 },
        { x: 1.62, y: 3.72, z: z0 - 0.05 },
        { x: -1.62, y: 3.72, z: z0 - 0.05 },
      ],
      'rgba(244, 232, 198, 0.24)',
      'rgba(224, 196, 124, 0.72)',
      2.2
    );
    // Swung-open grand walnut-and-brass entrance door leaves flanking the doorway
    drawQuad3D(
      ctx,
      cam,
      [
        { x: -1.65, y: 0, z: z0 },
        { x: -2.45, y: 0, z: z0 + 1.15 },
        { x: -2.45, y: 3.68, z: z0 + 1.15 },
        { x: -1.65, y: 3.68, z: z0 },
      ],
      '#1B2621',
      'rgba(216, 184, 112, 0.52)',
      1.6
    );
    drawQuad3D(
      ctx,
      cam,
      [
        { x: 1.65, y: 0, z: z0 },
        { x: 2.45, y: 0, z: z0 + 1.15 },
        { x: 2.45, y: 3.68, z: z0 + 1.15 },
        { x: 1.65, y: 3.68, z: z0 },
      ],
      '#1B2621',
      'rgba(216, 184, 112, 0.52)',
      1.6
    );
  };

  // Draw entrance doors first if they're behind everything else
  const entranceDist = Math.abs(cam.pos.z);
  const playerDist = Math.hypot(cam.pos.x - playerPos.x, cam.pos.z - playerPos.z);
  let playerDrawn = false;
  let entranceDrawn = false;

  const drawPlayerNow = () => {
    if (playerDrawn) return;
    playerDrawn = true;
    // Fade character smoothly right as camera enters their head/eyes in Beat 3
    const charAlpha = 1 - smoothstep(0.79, 0.91, t);
    drawIntroPlayerCharacter(ctx, cam, playerPos, walkPhase, walkAmp, charAlpha);
  };

  for (const i of bayIndices) {
    const z1 = i * bayLen;
    const z2 = (i + 1) * bayLen;
    const zMid = (z1 + z2) * 0.5;
    const dist = Math.abs(zMid - cam.pos.z);

    if (!entranceDrawn && dist < entranceDist) {
      drawEntranceDoors();
      entranceDrawn = true;
    }

    // Distance atmospheric fade so far bays dissolve organically into luminous infinity
    const fog = clamp(1 - dist / 145, 0.06, 1);
    const subtleGold = `rgba(216, 184, 112, ${(0.28 * fog).toFixed(3)})`;
    const floorTone = i % 2 === 0 ? '#16201C' : '#131C18';
    const wallTone = i % 2 === 0 ? '#15221D' : '#121D19';
    const ceilTone = '#0F1815';

    // Floor slab
    drawQuad3D(
      ctx,
      cam,
      [
        { x: -halfW, y: 0, z: z1 },
        { x: halfW, y: 0, z: z1 },
        { x: halfW, y: 0, z: z2 },
        { x: -halfW, y: 0, z: z2 },
      ],
      floorTone
    );

    // Emerald championship center carpet runner with gold trim lines
    drawQuad3D(
      ctx,
      cam,
      [
        { x: -1.48, y: 0.005, z: z1 },
        { x: 1.48, y: 0.005, z: z1 },
        { x: 1.48, y: 0.005, z: z2 },
        { x: -1.48, y: 0.005, z: z2 },
      ],
      '#183F30'
    );
    drawLine3D(ctx, cam, { x: -1.36, y: 0.01, z: z1 }, { x: -1.36, y: 0.01, z: z2 }, `rgba(216, 184, 112, ${(0.55 * fog).toFixed(3)})`, Math.max(1, 2.1 * fog));
    drawLine3D(ctx, cam, { x: 1.36, y: 0.01, z: z1 }, { x: 1.36, y: 0.01, z: z2 }, `rgba(216, 184, 112, ${(0.55 * fog).toFixed(3)})`, Math.max(1, 2.1 * fog));

    // Coffered ceiling panel
    drawQuad3D(
      ctx,
      cam,
      [
        { x: -halfW, y: ceilH, z: z1 },
        { x: halfW, y: ceilH, z: z1 },
        { x: halfW, y: ceilH, z: z2 },
        { x: -halfW, y: ceilH, z: z2 },
      ],
      ceilTone
    );

    // Warm recessed overhead gallery light bar in each bay (creates rhythmic endless vanishing corridor)
    if (dist < 130) {
      drawQuad3D(
        ctx,
        cam,
        [
          { x: -0.68, y: ceilH - 0.02, z: zMid - 0.22 },
          { x: 0.68, y: ceilH - 0.02, z: zMid - 0.22 },
          { x: 0.68, y: ceilH - 0.02, z: zMid + 0.22 },
          { x: -0.68, y: ceilH - 0.02, z: zMid + 0.22 },
        ],
        `rgba(255, 240, 198, ${(0.62 * fog).toFixed(3)})`
      );
    }

    // Left & right wood-paneled walls
    drawQuad3D(
      ctx,
      cam,
      [
        { x: -halfW, y: 0, z: z1 },
        { x: -halfW, y: 0, z: z2 },
        { x: -halfW, y: ceilH, z: z2 },
        { x: -halfW, y: ceilH, z: z1 },
      ],
      wallTone
    );
    drawQuad3D(
      ctx,
      cam,
      [
        { x: halfW, y: 0, z: z1 },
        { x: halfW, y: 0, z: z2 },
        { x: halfW, y: ceilH, z: z2 },
        { x: halfW, y: ceilH, z: z1 },
      ],
      wallTone
    );

    // Architectural brass pilasters & ceiling rib dividing each bay
    drawLine3D(ctx, cam, { x: -halfW, y: 0, z: z1 }, { x: -halfW, y: ceilH, z: z1 }, subtleGold, Math.max(0.8, 2.4 * fog));
    drawLine3D(ctx, cam, { x: halfW, y: 0, z: z1 }, { x: halfW, y: ceilH, z: z1 }, subtleGold, Math.max(0.8, 2.4 * fog));
    drawLine3D(ctx, cam, { x: -halfW, y: ceilH, z: z1 }, { x: halfW, y: ceilH, z: z1 }, subtleGold, Math.max(0.8, 2.0 * fog));

    // Endless illuminated gallery displays along both left & right walls!
    if (dist < 118) {
      const fz1 = zMid - 1.05;
      const fz2 = zMid + 1.05;
      const frameBot = 1.48;
      const frameTop = 3.88;

      for (const side of [-1, 1] as const) {
        const wallX = side * (halfW - 0.05);
        const itemIndex = i * 2 + (side === -1 ? 0 : 1);

        let accentColor = '#D8C284';
        let innerColor = '#1B2D26';
        let rimColor = '#DCF218';

        if (theme === 'champions') {
          const champ = HALLWAY_CHAMPIONS[itemIndex % HALLWAY_CHAMPIONS.length];
          accentColor = champ.portraitPalette.frameGold;
          innerColor = champ.portraitPalette.bgTop;
          rimColor = champ.portraitPalette.rimGlow;
        } else {
          const racq = HALL_RACQUETS[itemIndex % HALL_RACQUETS.length];
          accentColor = '#D4B46A';
          innerColor = '#121E1A';
          rimColor = racq.spec.framePrimary;
        }

        // Subtle warm spotlight halo cast down the wall above each frame
        if (dist < 56) {
          drawQuad3D(
            ctx,
            cam,
            [
              { x: wallX, y: frameTop + 0.45, z: zMid - 0.45 },
              { x: wallX, y: frameTop + 0.45, z: zMid + 0.45 },
              { x: wallX, y: 0.45, z: fz2 + 0.35 },
              { x: wallX, y: 0.45, z: fz1 - 0.35 },
            ],
            `rgba(255, 238, 192, ${(0.075 * fog).toFixed(3)})`
          );
        }

        // Gold museum display frame (portrait or illuminated racquet vitrine)
        drawQuad3D(
          ctx,
          cam,
          [
            { x: wallX, y: frameBot, z: fz1 },
            { x: wallX, y: frameBot, z: fz2 },
            { x: wallX, y: frameTop, z: fz2 },
            { x: wallX, y: frameTop, z: fz1 },
          ],
          innerColor,
          accentColor,
          Math.max(1, 2.8 * fog)
        );

        // Luminous focal silhouette / racquet icon hint inside nearby bays
        if (dist < 62) {
          const insetX = side * (halfW - 0.09);
          if (theme === 'champions') {
            // Backlit golden champion portrait core
            drawQuad3D(
              ctx,
              cam,
              [
                { x: insetX, y: frameBot + 0.24, z: zMid - 0.58 },
                { x: insetX, y: frameBot + 0.24, z: zMid + 0.58 },
                { x: insetX, y: frameTop - 0.26, z: zMid + 0.58 },
                { x: insetX, y: frameTop - 0.26, z: zMid - 0.58 },
              ],
              `rgba(240, 224, 178, ${(0.12 * fog).toFixed(3)})`
            );
            // Stylized athlete figure silhouette stroke inside frame
            drawLine3D(
              ctx,
              cam,
              { x: insetX, y: frameBot + 0.35, z: zMid },
              { x: insetX, y: frameTop - 0.62, z: zMid + 0.08 },
              `rgba(10, 16, 14, ${(0.72 * fog).toFixed(3)})`,
              Math.max(1.5, 6.5 * fog)
            );
            drawLine3D(
              ctx,
              cam,
              { x: insetX, y: frameBot + 1.25, z: zMid - 0.36 },
              { x: insetX, y: frameTop - 0.82, z: zMid + 0.42 },
              rimColor,
              Math.max(1, 2.2 * fog)
            );
          } else {
            // Diagonal illuminated racquet showcase silhouette inside glass vitrine
            drawLine3D(
              ctx,
              cam,
              { x: insetX, y: frameBot + 0.42, z: zMid - 0.36 },
              { x: insetX, y: frameTop - 0.46, z: zMid + 0.38 },
              rimColor,
              Math.max(1.6, 4.6 * fog)
            );
            // Subtle glass highlight stripe
            drawLine3D(
              ctx,
              cam,
              { x: insetX, y: frameBot + 0.22, z: zMid - 0.72 },
              { x: insetX, y: frameTop - 0.22, z: zMid - 0.15 },
              `rgba(255, 255, 255, ${(0.18 * fog).toFixed(3)})`,
              Math.max(0.8, 1.5 * fog)
            );
          }

          // Low museum surface plinth standing below each wall alcove
          const pxOut = side * (halfW - 0.85);
          const pxIn = side * (halfW - 0.06);
          drawQuad3D(
            ctx,
            cam,
            [
              { x: pxOut, y: 0.78, z: fz1 + 0.15 },
              { x: pxIn, y: 0.78, z: fz1 + 0.15 },
              { x: pxIn, y: 0.78, z: fz2 - 0.15 },
              { x: pxOut, y: 0.78, z: fz2 - 0.15 },
            ],
            theme === 'champions' ? '#245B37' : '#1E3C32',
            `rgba(216, 184, 112, ${(0.42 * fog).toFixed(3)})`,
            Math.max(0.7, 1.3 * fog)
          );
          drawQuad3D(
            ctx,
            cam,
            [
              { x: pxOut, y: 0, z: fz1 + 0.15 },
              { x: pxOut, y: 0, z: fz2 - 0.15 },
              { x: pxOut, y: 0.78, z: fz2 - 0.15 },
              { x: pxOut, y: 0.78, z: fz1 + 0.15 },
            ],
            '#101815'
          );
        }
      }
    }

    // Draw the walking player in correct depth order relative to corridor bays
    if (!playerDrawn && dist <= playerDist) {
      drawPlayerNow();
    }
  }

  if (!entranceDrawn) {
    drawEntranceDoors();
  }
  drawPlayerNow();

  // Subtle atmospheric cinema vignette & gentle opening fade-in from dark
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    Math.min(width, height) * 0.3,
    width * 0.5,
    height * 0.48,
    Math.max(width, height) * 0.76
  );
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(4, 8, 7, 0.56)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  if (t < 0.09) {
    const fadeIn = 1 - t / 0.09;
    ctx.fillStyle = `rgba(8, 13, 11, ${fadeIn.toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}
