import type { PlayExecutionType, Vec3 } from '../types/tennis';

// ITF Regulation Tennis Court dimensions (meters)
export const COURT = {
  halfLength: 11.885, // Baseline at z = ±11.885
  serviceLine: 6.4, // Service line at z = ±6.40
  singlesHalfWidth: 4.115, // Singles sidelines at x = ±4.115
  doublesHalfWidth: 5.485, // Doubles sidelines at x = ±5.485
  netHeightCenter: 0.914,
  netHeightPost: 1.07,
  netPostX: 5.95,
  apronHalfWidth: 12.0,
  apronHalfLength: 18.8,
} as const;

const MPH_TO_MPS = 0.44704;

export interface CameraConfig {
  pos: Vec3;
  lookAt: Vec3;
  fovDeg: number;
}

// Slightly elevated behind-player perspective for clear depth reading and balanced vertical centering
export const COURT_LEVEL_CAMERA: CameraConfig = {
  pos: { x: 0, y: 5.35, z: -19.2 },
  lookAt: { x: 0, y: 0.2, z: 0.0 },
  fovDeg: 48,
};

export interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
  depth: number;
  visible: boolean;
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

export function createProjector(
  width: number,
  height: number,
  camera: CameraConfig = COURT_LEVEL_CAMERA,
  cameraFocus?: { x: number; z: number },
  followCamera = false
) {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;

  // Gently adjust elevation on narrower viewports while keeping the court large and centered
  const portraitFactor = Math.max(0, Math.min(1, (1.35 - aspect) / 0.65));

  const focusX = followCamera && cameraFocus ? Math.max(-3.6, Math.min(3.6, cameraFocus.x)) : 0;
  const focusZ = followCamera && cameraFocus ? Math.max(-1.2, Math.min(4.6, cameraFocus.z)) : 0;

  // Orbital player-follow pan: camera shifts behind the player while angling gently toward court center
  // so both the player and the opposite sideline / opponent stay dynamically framed.
  const effectivePos: Vec3 = {
    x: camera.pos.x + focusX * 0.72,
    y: camera.pos.y + portraitFactor * 0.65 - Math.max(0, focusZ) * 0.14,
    z: camera.pos.z - portraitFactor * 0.65 + focusZ * 0.82,
  };
  const effectiveLookAt: Vec3 = {
    x: camera.lookAt.x + focusX * 0.44,
    y: camera.lookAt.y,
    z: camera.lookAt.z + focusZ * 0.52,
  };

  const forward = normalize({
    x: effectiveLookAt.x - effectivePos.x,
    y: effectiveLookAt.y - effectivePos.y,
    z: effectiveLookAt.z - effectivePos.z,
  });

  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
  const right = normalize(cross(worldUp, forward));
  const up = cross(forward, right);

  const fovRad = (camera.fovDeg * Math.PI) / 180;
  const verticalFocalLength = (safeH * 0.5) / Math.tan(fovRad * 0.5);

  // When follow-camera is enabled, we can zoom in comfortably (~25% larger court & players on mobile)
  // because the camera tracks wide lateral runs and net approaches dynamically.
  const nearRefZ = Math.min(-5.8, -12.4 + Math.max(0, focusZ) * 0.72);
  const nearRefRel: Vec3 = {
    x: effectiveLookAt.x - effectivePos.x,
    y: -effectivePos.y,
    z: nearRefZ - effectivePos.z,
  };
  const nearCamZ = Math.max(4, dot(nearRefRel, forward));
  const targetHalfWidth = followCamera ? 5.15 : 6.45;
  const horizontalFocalLength = (safeW * 0.485 * nearCamZ) / targetHalfWidth;

  // Measure vertical angular span from far player headroom to near returner feet
  // so the playable court is mathematically centered vertically in every aspect ratio.
  const farTopRel: Vec3 = {
    x: effectiveLookAt.x - effectivePos.x,
    y: 2.15 - effectivePos.y,
    z: 12.1 - effectivePos.z,
  };
  const nearBotZ = Math.min(-6.0, -13.1 + Math.max(0, focusZ) * 0.75);
  const nearBotRel: Vec3 = {
    x: effectiveLookAt.x - effectivePos.x,
    y: -effectivePos.y,
    z: nearBotZ - effectivePos.z,
  };

  const farTopCamZ = Math.max(4, dot(farTopRel, forward));
  const farTopNormY = dot(farTopRel, up) / farTopCamZ;

  const nearBotCamZ = Math.max(3, dot(nearBotRel, forward));
  const nearBotNormY = dot(nearBotRel, up) / nearBotCamZ;

  const spanNormY = Math.max(0.25, farTopNormY - nearBotNormY);
  const maxSpanFocal = (safeH * 0.78) / spanNormY;

  const focalLength = Math.min(verticalFocalLength, horizontalFocalLength, maxSpanFocal);

  const cx = safeW * 0.5;
  const midNormY = (farTopNormY + nearBotNormY) * 0.5;
  const cy = safeH * 0.51 + midNormY * focalLength;

  return function project(p: Vec3): ProjectedPoint {
    const rel: Vec3 = {
      x: p.x - effectivePos.x,
      y: p.y - effectivePos.y,
      z: p.z - effectivePos.z,
    };

    const camZ = dot(rel, forward);
    if (camZ <= 0.4) {
      return { x: cx, y: cy, scale: 0, depth: camZ, visible: false };
    }

    const camX = dot(rel, right);
    const camY = dot(rel, up);

    const scale = focalLength / camZ;
    return {
      x: cx + camX * scale,
      y: cy - camY * scale,
      scale,
      depth: camZ,
      visible: true,
    };
  };
}

export interface ShotPhysicsResult {
  durationMs: number;
  bounceTimeMs: number;
  postBounceTimeMs: number;
  postBounceSpeedMph: number;
  peakHeight: number;
  dragFactor: number;
  reactionWindowMs: number;
}

/**
 * Computes realistic tennis ball flight timing using 3D court distance,
 * launch speed (mph), exponential pre-bounce aerodynamic drag, and real-world
 * court post-bounce speed retention calibrated to ITF/pro match data:
 *
 * Serves (~20 ft / 6.096 m post-bounce):
 *   75-85 mph -> ~50 mph post-bounce (~273 ms)
 *   90-100 mph -> ~60 mph post-bounce (~227 ms)
 *   105-115 mph -> ~70 mph post-bounce (~195 ms)
 *   120-130 mph -> ~80 mph post-bounce (~170 ms)
 *   135-145 mph -> ~90 mph post-bounce (~152 ms)
 *   150+ mph -> ~100 mph post-bounce (~136 ms)
 *
 * Groundstrokes (~8 ft / 2.438 m post-bounce):
 *   45-55 mph -> ~30 mph post-bounce (~182 ms)
 *   60-70 mph -> ~40 mph post-bounce (~136 ms)
 *   75-85 mph -> ~50 mph post-bounce (~109 ms)
 *   90-100 mph -> ~60 mph post-bounce (~91 ms)
 *   105+ mph -> ~70 mph post-bounce (~78 ms)
 */
export function computeShotPhysics(
  start: Vec3,
  bounce: Vec3,
  end: Vec3,
  speedMph: number,
  playType: PlayExecutionType,
  isServe: boolean
): ShotPhysicsResult {
  const v0 = Math.max(18, speedMph * MPH_TO_MPS);

  const preDist = Math.hypot(bounce.x - start.x, bounce.z - start.z);
  const postDist = Math.hypot(end.x - bounce.x, end.z - bounce.z);

  // Pre-bounce aerodynamic drag (m^-1) & subtle court-bounce spin factor
  let dragK = 0.0155;
  let postBounceSpinMult = 1.0;
  let arcBoost = 1.0;

  if (playType === 'Flat Drive') {
    dragK = 0.0142;
    postBounceSpinMult = 1.02;
    arcBoost = 0.86;
  } else if (playType === 'Heavy Topspin') {
    dragK = 0.016;
    postBounceSpinMult = 1.0;
    arcBoost = 1.12;
  } else if (playType === 'Skidding Slice' || playType === 'Low Chip') {
    dragK = 0.0152;
    postBounceSpinMult = 1.01;
    arcBoost = 0.82;
  } else if (playType === 'Deep Loop') {
    dragK = 0.019;
    postBounceSpinMult = 0.95;
    arcBoost = 1.38;
  } else if (playType === 'Sharp Angle') {
    dragK = 0.0162;
    postBounceSpinMult = 0.99;
    arcBoost = 1.02;
  } else if (playType === 'Net Volley') {
    dragK = 0.0148;
    postBounceSpinMult = 0.96;
    arcBoost = 0.78;
  } else if (playType === 'Drop Volley') {
    dragK = 0.024;
    postBounceSpinMult = 0.62;
    arcBoost = 0.88;
  } else if (playType === 'Lob') {
    dragK = 0.022;
    postBounceSpinMult = 0.9;
    arcBoost = 2.6;
  } else if (playType === 'Overhead Smash') {
    dragK = 0.0138;
    postBounceSpinMult = 1.04;
    arcBoost = 0.85;
  }

  // Pre-bounce flight time under exponential aerodynamic drag: t(d) = (exp(k*d) - 1) / (k*v0)
  const preTimeSec = (Math.exp(dragK * preDist) - 1) / (dragK * v0);

  // Calibrated post-bounce speed curve matching real-world serve & groundstroke tables:
  // (80->50, 95->60, 110->70, 125->80, 140->90, 155->100; 50->30, 65->40, 80->50, 95->60, 110->70)
  const basePostBounceMph = Math.max(18, (speedMph - 5) * (2 / 3));
  const postBounceSpeedMph = Math.round(Math.max(18, basePostBounceMph * postBounceSpinMult));
  const postBounceSpeedMps = postBounceSpeedMph * MPH_TO_MPS;
  const postTimeSec = postDist / postBounceSpeedMps;

  const bounceTimeMs = Math.round(preTimeSec * 1000);
  const postBounceTimeMs = Math.round(postTimeSec * 1000);
  const durationMs = bounceTimeMs + postBounceTimeMs;

  // Physical peak height clearing the 0.914m net cleanly
  const basePeak = isServe
    ? Math.max(start.y, 2.55)
    : playType === 'Lob'
      ? Math.max(5.8, Math.min(6.9, 5.9 + preTimeSec * 0.55))
      : playType === 'Net Volley'
        ? Math.max(1.25, Math.min(1.7, start.y + 0.25))
        : playType === 'Overhead Smash'
          ? Math.max(start.y, 2.35)
          : Math.max(1.32, Math.min(2.85, (1.15 + preTimeSec * 1.15) * arcBoost));

  // Reaction window equals exact physical flight time from opponent contact to player contact
  // (strictly inversely proportional to ball speed — no distorting floor/ceiling clamps)
  const reactionWindowMs = durationMs;

  return {
    durationMs,
    bounceTimeMs,
    postBounceTimeMs,
    postBounceSpeedMph,
    peakHeight: basePeak,
    dragFactor: dragK,
    reactionWindowMs,
  };
}

/**
 * Evaluates a physically grounded 3D tennis ball trajectory with aerodynamic
 * horizontal deceleration and realistic pre-/post-bounce timing.
 */
export function sampleBallFlight(
  start: Vec3,
  bounce: Vec3,
  end: Vec3,
  peakHeight: number,
  tRaw: number,
  bounceFrac = 0.68,
  dragStrength = 0.24,
  noBounce = false
): { pos: Vec3; bounced: boolean } {
  const t = Math.max(0, Math.min(1, tRaw));

  // Ease-out spatial progression reflecting aerodynamic deceleration
  const applyDragEase = (u: number, strength: number) => {
    return (1 - strength) * u + strength * (1 - Math.pow(1 - u, 1.65));
  };

  // Direct mid-air flight (for net volley or overhead smash intercepts taken before the bounce)
  if (noBounce) {
    const s = applyDragEase(t, dragStrength * 0.7);
    const x = start.x + (end.x - start.x) * s;
    const z = start.z + (end.z - start.z) * s;
    const ctrlY = Math.max(peakHeight * 1.22, Math.max(start.y, end.y) + 0.55);
    const y = (1 - t) * (1 - t) * start.y + 2 * (1 - t) * t * ctrlY + t * t * end.y;
    return { pos: { x, y: Math.max(0.25, y), z }, bounced: false };
  }

  const bFrac = Math.max(0.25, Math.min(0.88, bounceFrac));

  if (t <= bFrac) {
    const u = t / bFrac;
    const s = applyDragEase(u, dragStrength);
    const x = start.x + (bounce.x - start.x) * s;
    const z = start.z + (bounce.z - start.z) * s;

    // Gravity-curved arc peaking smoothly above net height and dropping to y=0 at bounce
    const ctrlY = Math.max(peakHeight * 1.32, Math.max(start.y, 1.15) + 0.45);
    const y = (1 - u) * (1 - u) * start.y + 2 * (1 - u) * u * ctrlY;
    return { pos: { x, y: Math.max(0.03, y), z }, bounced: false };
  }

  const u = (t - bFrac) / (1 - bFrac);
  const s = applyDragEase(u, dragStrength * 0.75);
  const x = bounce.x + (end.x - bounce.x) * s;
  const z = bounce.z + (end.z - bounce.z) * s;
  const postPeak = Math.max(end.y * 1.18, 0.72);
  const y = 2 * (1 - u) * u * postPeak + u * u * end.y;
  return { pos: { x, y: Math.max(0.03, y), z }, bounced: true };
}
