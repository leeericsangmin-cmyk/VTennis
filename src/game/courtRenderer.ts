import type {
  CameraMode,
  CourtRenderState,
  CourtSide,
  CourtZoneLabelInfo,
  ServeZone,
  ShotDirection,
  SlideState,
  Vec3,
} from '../types/tennis';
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

export interface InteractiveCourtZone {
  kind: 'serve' | 'dictate';
  id: ServeZone | ShotDirection;
  polygon: { x: number; y: number }[];
  center: { x: number; y: number };
  labelCenter: { x: number; y: number };
  origin: { x: number; y: number };
  arrowTip: { x: number; y: number };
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
 * Configures a crisp 60fps retina canvas backing store with strict device-adaptive GPU VRAM ceilings
 * (phone vs tablet vs desktop) so rich 60fps animations never crash or stutter on mobile.
 */
export function prepareHDCanvas(
  canvas: HTMLCanvasElement
): { ctx: CanvasRenderingContext2D; width: number; height: number } | null {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(200, Math.round(rect.width));
  const height = Math.max(140, Math.round(rect.height));

  const isBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';
  const nativeDpr = isBrowser ? window.devicePixelRatio || 1 : 1;
  const isTouchDevice =
    isBrowser &&
    (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1);
  const minDim = Math.min(width, height);
  const isPhone = isTouchDevice && minDim <= 540;
  const isTablet = isTouchDevice && minDim > 540;

  let targetDpr = isPhone
    ? Math.min(2.0, Math.max(nativeDpr, 1.5))
    : isTablet
      ? Math.min(2.0, Math.max(nativeDpr, 1.5))
      : Math.min(2.25, Math.max(nativeDpr, 1.5));

  const maxDim = isPhone ? 2048 : isTablet ? 2560 : 3840;
  const maxPixels = isPhone ? 2_600_000 : isTablet ? 4_200_000 : 7_500_000;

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
  fillStyle: string,
  strokeStyle?: string,
  lineWidth = 1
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
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/**
 * Draws an anatomically tapered limb capsule (fast pure-geometry path, zero blurs).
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

function getStaggeredTargetZ(dir: ShotDirection, isNear: boolean): number {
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
}

function buildCourtProjector(width: number, height: number, state: CourtRenderState) {
  const cameraMode: CameraMode = state.cameraMode ?? (state.followCamera ? 'follow' : 'fixed');
  const cameraLookX = state.cameraLookX ?? 0;
  return createProjector(
    width,
    height,
    COURT_LEVEL_CAMERA,
    state.cameraFocus,
    Boolean(state.followCamera),
    cameraMode,
    cameraLookX,
    state.cameraEyeBobY ?? 0,
    state.cameraRecoilZ ?? 0,
    state.cameraLookY ?? 0.72,
    state.cameraRollRad ?? 0
  );
}

/**
 * Separates label chip X coordinates cleanly so all 3 on-court tappable targets
 * remain distinct and readable even on narrow portrait phones.
 */
function spreadLabelCenters(zones: InteractiveCourtZone[], width: number) {
  if (zones.length <= 1) return;
  const sorted = [...zones].sort((a, b) => a.labelCenter.x - b.labelCenter.x);
  const chipW = width < 480 ? 88 : 112;
  const minGap = chipW + 8;
  const padX = chipW * 0.5 + 10;

  // Clamp within viewport first
  for (const z of sorted) {
    z.labelCenter.x = Math.max(padX, Math.min(width - padX, z.labelCenter.x));
  }

  // Forward pass push right
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (cur.labelCenter.x - prev.labelCenter.x < minGap) {
      cur.labelCenter.x = prev.labelCenter.x + minGap;
    }
  }

  // Overflow check from right edge -> shift group back left cleanly
  const overflow = sorted[sorted.length - 1].labelCenter.x - (width - padX);
  if (overflow > 0) {
    for (const z of sorted) {
      z.labelCenter.x -= overflow;
    }
    for (let i = sorted.length - 2; i >= 0; i--) {
      const next = sorted[i + 1];
      const cur = sorted[i];
      if (next.labelCenter.x - cur.labelCenter.x < minGap) {
        cur.labelCenter.x = Math.max(padX, next.labelCenter.x - minGap);
      }
    }
  }
}

/**
 * Computes exact projected 2D screen polygons and label positions for currently active
 * tappable court zones (serve lanes or shot direction boxes). Shared by renderer & touch hit-tester.
 */
export function computeInteractiveCourtZones(
  width: number,
  height: number,
  state: CourtRenderState
): InteractiveCourtZone[] {
  const project = buildCourtProjector(width, height, state);
  const cameraMode: CameraMode = state.cameraMode ?? (state.followCamera ? 'follow' : 'fixed');
  const isFirstPerson = cameraMode === 'first_person';
  const result: InteractiveCourtZone[] = [];

  if ((state.highlightServeZones || state.previewServeZones) && state.highlightMode === 'serve_player') {
    const isRightBox = state.courtSide === 'ad';
    const zones: ServeZone[] = isRightBox
      ? ['down_the_t', 'middle', 'out_wide']
      : ['out_wide', 'middle', 'down_the_t'];
    const zNear = 0.05;
    const zFar = COURT.serviceLine;

    for (const zKey of zones) {
      const [x0, x1] = getServeZoneBounds(state.courtSide, zKey, true);
      const poly = project.polygon([
        { x: x0, y: 0.005, z: zFar },
        { x: x1, y: 0.005, z: zFar },
        { x: x1, y: 0.005, z: zNear },
        { x: x0, y: 0.005, z: zNear },
      ]);
      if (!poly || poly.length < 3) continue;

      const laneCenterX = (x0 + x1) * 0.5;
      const originPoint: Vec3 = {
        x: state.playerPos.x,
        y: 0.04,
        z: isFirstPerson
          ? Math.max(state.playerPos.z + 0.55, -11.2)
          : Math.max(state.playerPos.z, -11.6),
      };
      const targetPoint: Vec3 = { x: laneCenterX, y: 0.02, z: 5.05 };
      const seg = project.segment(originPoint, targetPoint);
      const centerPt = project({ x: laneCenterX, y: 0.03, z: 3.7 });
      const labelY = centerPt.visible
        ? Math.max(height * 0.24, Math.min(height * 0.72, centerPt.y - 12))
        : height * 0.45;
      const labelX = centerPt.visible ? centerPt.x : width * 0.5;

      result.push({
        kind: 'serve',
        id: zKey,
        polygon: poly.map((p) => ({ x: p.x, y: p.y })),
        center: { x: labelX, y: centerPt.visible ? centerPt.y : labelY },
        labelCenter: { x: labelX, y: labelY },
        origin: seg ? { x: seg[0].x, y: seg[0].y } : { x: width * 0.5, y: height * 0.9 },
        arrowTip: seg ? { x: seg[1].x, y: seg[1].y } : { x: labelX, y: labelY },
      });
    }

    spreadLabelCenters(result, width);
    return result;
  }

  if (
    state.previewDirections &&
    state.previewDirections.length > 0 &&
    state.highlightMode === 'dictate'
  ) {
    const actorX = state.playerStrikeX ?? state.playerPos.x;
    const actorZ = state.playerPos.z;

    for (const dir of state.previewDirections) {
      const box = getDirectionPreviewTarget(dir, false, actorX, 'Right-handed', actorZ);
      const poly = project.polygon([
        { x: box.xMin, y: 0.01, z: box.zMax },
        { x: box.xMax, y: 0.01, z: box.zMax },
        { x: box.xMax, y: 0.01, z: box.zMin },
        { x: box.xMin, y: 0.01, z: box.zMin },
      ]);
      if (!poly || poly.length < 3) continue;

      const targetZ = getStaggeredTargetZ(dir, false);
      const arrowOriginZ = isFirstPerson ? Math.max(box.originZ, state.playerPos.z + 0.55) : box.originZ;
      const seg = project.segment(
        { x: box.strikeX, y: 0.03, z: arrowOriginZ },
        { x: box.targetCenterX, y: 0.02, z: targetZ }
      );
      const centerPt = project({ x: box.targetCenterX, y: 0.03, z: targetZ });
      const labelY = centerPt.visible
        ? Math.max(height * 0.24, Math.min(height * 0.72, centerPt.y - 10))
        : height * 0.44;
      const labelX = centerPt.visible ? centerPt.x : width * 0.5;

      result.push({
        kind: 'dictate',
        id: dir,
        polygon: poly.map((p) => ({ x: p.x, y: p.y })),
        center: { x: labelX, y: centerPt.visible ? centerPt.y : labelY },
        labelCenter: { x: labelX, y: labelY },
        origin: seg ? { x: seg[0].x, y: seg[0].y } : { x: width * 0.5, y: height * 0.9 },
        arrowTip: seg ? { x: seg[1].x, y: seg[1].y } : { x: labelX, y: labelY },
      });
    }

    spreadLabelCenters(result, width);
    return result;
  }

  return result;
}

function isPointInPolygon(px: number, py: number, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Touch-friendly hit-test for tapping or hovering highlighted court target sections.
 * Prioritizes direct taps inside the highlighted 3D court section polygon, then generous
 * proximity to the section label/center or directional arrow for mobile ergonomics.
 */
export function hitTestInteractiveCourtZone(
  px: number,
  py: number,
  zones: InteractiveCourtZone[],
  viewportWidth: number
): InteractiveCourtZone | null {
  if (zones.length === 0) return null;

  // 1. Direct tap inside highlighted 3D court section polygon
  for (const z of zones) {
    if (isPointInPolygon(px, py, z.polygon)) {
      return z;
    }
  }

  // 2. Generous proximity tap to label text, target box center, or directional arrow line
  let best: InteractiveCourtZone | null = null;
  let bestDist = Math.max(72, viewportWidth * 0.105);
  for (const z of zones) {
    const dLabel = Math.hypot(px - z.labelCenter.x, py - z.labelCenter.y);
    const dCenter = Math.hypot(px - z.center.x, py - z.center.y);
    const dArrow = pointToSegmentDist(px, py, z.origin.x, z.origin.y, z.arrowTip.x, z.arrowTip.y);
    const d = Math.min(dLabel, dCenter, dArrow * 1.15);
    if (d < bestDist) {
      bestDist = d;
      best = z;
    }
  }

  return best;
}

function drawAthleticShoe(
  ctx: CanvasRenderingContext2D,
  footX: number,
  footY: number,
  h: number,
  facingDir: number,
  kit: PlayerKitPalette,
  isBackFoot: boolean,
  tiltRad = 0
) {
  const shoeW = h * 0.102;
  const shoeH = h * 0.044;
  const dir = facingDir >= 0 ? 1 : -1;

  ctx.save();
  ctx.translate(footX, footY);
  if (Math.abs(tiltRad) > 0.01) {
    ctx.rotate(tiltRad);
  }

  // Main upper body
  ctx.beginPath();
  ctx.ellipse(dir * shoeW * 0.14, -shoeH * 0.48, shoeW * 0.56, shoeH * 0.56, 0, 0, Math.PI * 2);
  ctx.fillStyle = isBackFoot ? kit.shortsShadow : kit.shoe;
  ctx.fill();

  // Structured heel counter stabilizer cup
  ctx.beginPath();
  ctx.ellipse(-dir * shoeW * 0.24, -shoeH * 0.48, shoeW * 0.22, shoeH * 0.44, 0, 0, Math.PI * 2);
  ctx.fillStyle = kit.shoeAccent;
  ctx.fill();

  // Reinforced toe-drag cap (hard-court durability pad)
  ctx.beginPath();
  ctx.ellipse(dir * shoeW * 0.44, -shoeH * 0.4, shoeW * 0.18, shoeH * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = isBackFoot ? 'rgba(18, 26, 23, 0.55)' : 'rgba(22, 32, 28, 0.22)';
  ctx.fill();

  // Lace-box detail stripes when close up
  if (h > 55) {
    ctx.strokeStyle = isBackFoot ? 'rgba(240, 245, 242, 0.35)' : 'rgba(18, 28, 24, 0.35)';
    ctx.lineWidth = Math.max(0.75, h * 0.005);
    for (let i = 0; i < 3; i++) {
      const lx = dir * shoeW * (0.04 + i * 0.1);
      ctx.beginPath();
      ctx.moveTo(lx, -shoeH * 0.78);
      ctx.lineTo(lx + dir * shoeW * 0.04, -shoeH * 0.54);
      ctx.stroke();
    }
  }

  // Cushioned midsole + herringbone rubber outsole strip
  fillRoundedRect(
    ctx,
    -shoeW * 0.45,
    -shoeH * 0.24,
    shoeW * 0.98,
    shoeH * 0.24,
    shoeH * 0.1,
    isBackFoot ? 'rgba(218, 226, 222, 0.72)' : '#F8FAF8'
  );
  fillRoundedRect(
    ctx,
    -shoeW * 0.45,
    -shoeH * 0.06,
    shoeW * 0.98,
    shoeH * 0.1,
    shoeH * 0.04,
    '#141D1A'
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
  const handleLen = h * 0.088;
  const throatLen = h * 0.072;
  const headRx = h * 0.058;
  const headRy = h * 0.086;
  const headCenterY = -(handleLen + throatLen + headRy * 0.76);

  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(angle);

  // Dual-arc kinetic motion swoosh on impact
  if (swooshStrength > 0.06) {
    ctx.save();
    const startA = swooshDir >= 0 ? -Math.PI * 0.88 : -Math.PI * 0.52;
    const endA = swooshDir >= 0 ? -Math.PI * 0.42 : -Math.PI * 0.12;
    ctx.beginPath();
    ctx.arc(0, headCenterY, h * 0.145, startA, endA);
    ctx.strokeStyle = `rgba(220, 242, 24, ${swooshStrength * 0.58})`;
    ctx.lineWidth = Math.max(1.8, h * 0.025);
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, headCenterY, h * 0.115, startA + 0.08, endA - 0.06);
    ctx.strokeStyle = `rgba(255, 255, 255, ${swooshStrength * 0.4})`;
    ctx.lineWidth = Math.max(1, h * 0.012);
    ctx.stroke();
    ctx.restore();
  }

  // Butt cap at handle base
  fillRoundedRect(
    ctx,
    -Math.max(1.4, h * 0.014),
    h * 0.008,
    Math.max(2.8, h * 0.028),
    Math.max(1.8, h * 0.014),
    Math.max(0.6, h * 0.004),
    kit.racketFrame
  );

  // Carbon-graphite grip handle core
  ctx.strokeStyle = '#181D1B';
  ctx.lineWidth = Math.max(2.0, h * 0.022);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.014);
  ctx.lineTo(0, -handleLen);
  ctx.stroke();

  // Pro white overgrip wrap with spiral seam ribs when close up
  ctx.strokeStyle = 'rgba(244, 247, 244, 0.9)';
  ctx.lineWidth = Math.max(1.3, h * 0.015);
  ctx.beginPath();
  ctx.moveTo(0, h * 0.008);
  ctx.lineTo(0, -handleLen * 0.88);
  ctx.stroke();

  if (h > 58) {
    ctx.strokeStyle = 'rgba(28, 36, 33, 0.34)';
    ctx.lineWidth = Math.max(0.7, h * 0.0045);
    const halfG = Math.max(1.1, h * 0.0085);
    for (let g = 1; g <= 4; g++) {
      const gy = -handleLen * (g * 0.2);
      ctx.beginPath();
      ctx.moveTo(-halfG, gy + h * 0.006);
      ctx.lineTo(halfG, gy - h * 0.005);
      ctx.stroke();
    }
  }

  // Grip finishing collar tape
  ctx.strokeStyle = kit.racketAccent;
  ctx.lineWidth = Math.max(1.6, h * 0.017);
  ctx.beginPath();
  ctx.moveTo(0, -handleLen * 0.86);
  ctx.lineTo(0, -handleLen * 0.99);
  ctx.stroke();

  // Aerodynamic sculpted V-throat twin struts + inner graphite bevel
  ctx.strokeStyle = kit.racketFrame;
  ctx.lineWidth = Math.max(1.6, h * 0.016);
  ctx.beginPath();
  ctx.moveTo(0, -handleLen);
  ctx.quadraticCurveTo(-headRx * 0.22, -(handleLen + throatLen * 0.55), -headRx * 0.58, -(handleLen + throatLen));
  ctx.moveTo(0, -handleLen);
  ctx.quadraticCurveTo(headRx * 0.22, -(handleLen + throatLen * 0.55), headRx * 0.58, -(handleLen + throatLen));
  ctx.stroke();

  // Throat stabilizer bridge bar
  ctx.strokeStyle = kit.racketAccent;
  ctx.lineWidth = Math.max(1.1, h * 0.01);
  ctx.beginPath();
  ctx.moveTo(-headRx * 0.44, -(handleLen + throatLen * 0.82));
  ctx.lineTo(headRx * 0.44, -(handleLen + throatLen * 0.82));
  ctx.stroke();

  // Subtle throat metallic sheen highlight
  if (h > 52) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = Math.max(0.7, h * 0.005);
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.08, -handleLen - throatLen * 0.18);
    ctx.lineTo(-headRx * 0.46, -(handleLen + throatLen * 0.88));
    ctx.stroke();
  }

  // Stringbed base tint
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(245, 250, 246, 0.16)';
  ctx.fill();

  // Detailed main & cross strings + stencil emblem + vibration dampener
  if (h > 42) {
    ctx.save();
    ctx.clip();
    const stringCols = h > 85 ? 3 : 2;
    const stringRows = h > 85 ? 4 : 2;
    ctx.strokeStyle = 'rgba(245, 250, 246, 0.4)';
    ctx.lineWidth = Math.max(0.55, h * 0.0038);
    for (let i = -stringCols; i <= stringCols; i++) {
      const sx = (i / (stringCols + 0.7)) * headRx;
      ctx.beginPath();
      ctx.moveTo(sx, headCenterY - headRy);
      ctx.lineTo(sx, headCenterY + headRy);
      ctx.stroke();
    }
    for (let j = -stringRows; j <= stringRows; j++) {
      const sy = headCenterY + (j / (stringRows + 0.7)) * headRy;
      ctx.beginPath();
      ctx.moveTo(-headRx, sy);
      ctx.lineTo(headRx, sy);
      ctx.stroke();
    }

    // Crisp pro stringbed V-stencil logo
    if (h > 62) {
      ctx.strokeStyle = kit.racketAccent;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = Math.max(1.1, h * 0.0085);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-headRx * 0.32, headCenterY - headRy * 0.22);
      ctx.lineTo(0, headCenterY + headRy * 0.24);
      ctx.lineTo(headRx * 0.32, headCenterY - headRy * 0.22);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Silicone vibration dampener at lower stringbed throat
    if (h > 55) {
      ctx.beginPath();
      ctx.arc(0, headCenterY + headRy * 0.68, Math.max(1.2, h * 0.01), 0, Math.PI * 2);
      ctx.fillStyle = kit.racketAccent;
      ctx.fill();
    }
    ctx.restore();
  }

  // Outer sculpted graphite frame rim
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.strokeStyle = kit.racketFrame;
  ctx.lineWidth = Math.max(2.0, h * 0.021);
  ctx.stroke();

  // Protective top-hoop grommet bumper guard (10 o'clock to 2 o'clock)
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx * 1.03, headRy * 1.02, 0, -Math.PI * 0.78, -Math.PI * 0.22);
  ctx.strokeStyle = '#0D1311';
  ctx.lineWidth = Math.max(1.3, h * 0.012);
  ctx.stroke();

  // Side accent paint striping (3 o'clock & 9 o'clock)
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, -Math.PI * 0.16, Math.PI * 0.22);
  ctx.strokeStyle = kit.racketAccent;
  ctx.lineWidth = Math.max(1.3, h * 0.013);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, Math.PI * 0.78, Math.PI * 1.16);
  ctx.stroke();

  // Crisp glossy specular frame glint
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx * 0.97, headRy * 0.97, 0, -Math.PI * 0.68, -Math.PI * 0.38);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = Math.max(0.8, h * 0.006);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a richly articulated, TopSpin-inspired fluid 60fps athletic tennis player with tapered limbs,
 * detailed pro apparel, running/scrambling strides, hard-court lunge slides, split-step hops,
 * serve trophy coil & jump drive, two-handed backhands, head ball-tracking, and dynamic swing follow-throughs.
 */
function drawAthletePlayer(
  ctx: CanvasRenderingContext2D,
  project: ReturnType<typeof createProjector>,
  pos: { x: number; z: number },
  vel: { vx: number; vz: number },
  isNearPlayer: boolean,
  swingProgress: number,
  serveTossProgress: number,
  serveJumpProgress: number,
  splitStepProgress: number,
  ballX: number | null,
  handedness: 'Right-handed' | 'Left-handed',
  kit: PlayerKitPalette,
  animTimeMs: number,
  slide?: SlideState,
  scramble = 0,
  stridePhaseRad?: number
) {
  const ground = project({ x: pos.x, y: 0, z: pos.z });
  const headTop = project({ x: pos.x, y: 1.82, z: pos.z });
  if (!ground.visible || !headTop.visible) return;

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const h = Math.max(24, ground.y - headTop.y);
  const moveSpeed = Math.hypot(vel.vx, vel.vz);
  const moveBlend = Math.max(0, Math.min(1, (moveSpeed - 0.35) / 4.2));
  const moveDirSmooth = Math.max(-1, Math.min(1, vel.vx / 2.6));
  const moveDirSign = Math.abs(vel.vx) > 0.25 ? Math.sign(vel.vx) : 0;

  const slideIntensity = slide ? Math.max(0, Math.min(1, slide.intensity)) : 0;
  // Cubic smoothstep eliminates entry/exit pop when transitioning into and out of a hard-court slide
  const slideEase = slideIntensity * slideIntensity * (3 - 2 * slideIntensity);
  const slideDir = slide && slide.dir !== 0 ? Math.sign(slide.dir) : moveDirSign || 1;
  const scrambleAmt = Math.max(0, Math.min(1, scramble));
  const scrambleEase = scrambleAmt * scrambleAmt * (3 - 2 * scrambleAmt);

  const domHandScreenSign = isNearPlayer
    ? handedness === 'Left-handed'
      ? -1
      : 1
    : handedness === 'Left-handed'
      ? 1
      : -1;

  const isSwinging = swingProgress > 0.01;
  const hitPhase = isSwinging ? 1 - swingProgress : 0;
  const followCurve = isSwinging ? Math.sin(Math.min(1, hitPhase * 1.15) * Math.PI) : 0;
  const ballSideSign =
    ballX !== null && Math.abs(ballX - pos.x) > 0.12 ? Math.sign(ballX - pos.x) : domHandScreenSign;
  const activeSwingSide = isSwinging ? ballSideSign : domHandScreenSign;
  const isBackhandSwing = isSwinging && activeSwingSide !== domHandScreenSign;

  // Natural continuous athletic stride cycle (zero phase jumps, damped smoothly during slides)
  const effectiveStrideBlend = Math.min(1.08, (moveBlend + scrambleEase * 0.16) * (1 - slideEase * 0.92));
  const stridePhase = stridePhaseRad ?? (animTimeMs * 0.0085 + (isNearPlayer ? 0 : 1.8));
  const strideSin = Math.sin(stridePhase) * effectiveStrideBlend;
  const strideCos = Math.cos(stridePhase) * effectiveStrideBlend;
  const idlePulse =
    (1 - moveBlend) *
    (1 - slideEase) *
    Math.sin(animTimeMs * 0.0045 + (isNearPlayer ? 0 : 2.1)) *
    h *
    0.007;

  const tossActive = !isNearPlayer && serveTossProgress > 0.01;
  const tossCrouch = tossActive ? Math.sin(serveTossProgress * Math.PI) * h * 0.05 : 0;
  const serveJumpLift =
    serveJumpProgress > 0.01 ? Math.sin(serveJumpProgress * Math.PI) * h * 0.125 : 0;
  const splitHopLift =
    splitStepProgress > 0.01 ? Math.sin(splitStepProgress * Math.PI) * h * 0.044 : 0;
  const airborneLift = Math.max(serveJumpLift, splitHopLift);

  // Smoothly eased lunge-slide crouch & athletic sprint lean (compact, well-proportioned)
  const slideDrop = slideEase * h * 0.072;
  const scrambleDrop = scrambleEase * (1 - slideEase * 0.55) * h * 0.038;
  const verticalBob =
    Math.abs(strideSin) * h * 0.018 + idlePulse + tossCrouch + slideDrop + scrambleDrop - airborneLift;
  const sprintLean = moveDirSmooth * effectiveStrideBlend * h * (0.062 + scrambleEase * 0.028);
  const slideLean = slideDir * slideEase * h * 0.088;
  const swingTwistX = isSwinging
    ? activeSwingSide * (0.06 - hitPhase * 0.115) * h
    : tossActive
      ? domHandScreenSign * serveTossProgress * h * 0.035
      : 0;
  const torsoShiftX = sprintLean + slideLean + swingTwistX;

  const baseX = ground.x;
  const groundY = ground.y;
  const baseY = groundY - airborneLift;

  const hipY = baseY - h * 0.48 + verticalBob;
  const waistY = baseY - h * 0.56 + verticalBob;
  const shoulderY = baseY - h * 0.77 + verticalBob;
  const neckY = baseY - h * 0.81 + verticalBob;
  const headY = baseY - h * 0.895 + verticalBob;

  // Gaze tracking horizontally toward the ball
  const gazeOffset =
    !isNearPlayer && ballX !== null
      ? Math.max(-1, Math.min(1, (ballX - pos.x) * 0.25)) * h * 0.014
      : 0;

  ctx.save();

  // 1. Soft dual-layer contact shadow anchored on the court surface (widens smoothly during slide/scramble)
  const airShadowScale = Math.max(0.68, 1 - (airborneLift / h) * 1.9);
  const dynamicShadowSpread = 1 + slideEase * 0.44 + scrambleEase * 0.15;
  ctx.beginPath();
  ctx.ellipse(
    baseX + torsoShiftX * 0.35,
    groundY + 1,
    h * (0.24 + moveBlend * 0.05) * airShadowScale * dynamicShadowSpread,
    h * 0.062 * airShadowScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = isNearPlayer ? 'rgba(6, 14, 11, 0.32)' : 'rgba(6, 14, 11, 0.27)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(
    baseX + torsoShiftX * 0.25,
    groundY + 1,
    h * 0.15 * airShadowScale * dynamicShadowSpread,
    h * 0.038 * airShadowScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = isNearPlayer ? 'rgba(4, 10, 8, 0.38)' : 'rgba(4, 10, 8, 0.34)';
  ctx.fill();

  ctx.globalAlpha = isNearPlayer ? 0.93 : 0.99;

  // 2. Articulated Legs (smooth natural running strides blended seamlessly via smoothstep into hard-court slide)
  const splitWiden = splitStepProgress > 0.01 ? Math.sin(splitStepProgress * Math.PI) * h * 0.048 : 0;
  const stanceHalf = h * (0.126 + (1 - moveBlend) * 0.02 + scrambleEase * 0.028) + splitWiden;
  const hipHalf = h * 0.068;

  const strideLiftMult = 0.088 + scrambleEase * 0.025;
  const strideReachMult = 0.125 + scrambleEase * 0.032;
  const leftLift = Math.max(0, strideSin) * h * strideLiftMult;
  const rightLift = Math.max(0, -strideSin) * h * strideLiftMult;

  const runLeftFootX = baseX - stanceHalf + strideCos * h * strideReachMult;
  const runLeftFootY = baseY - leftLift;
  const runRightFootX = baseX + stanceHalf - strideCos * h * strideReachMult;
  const runRightFootY = baseY - rightLift;

  const leftHipX = baseX - hipHalf + torsoShiftX * 0.36;
  const rightHipX = baseX + hipHalf + torsoShiftX * 0.36;

  const runLeftKneeX = (leftHipX + runLeftFootX) * 0.5 - h * 0.018 + strideCos * h * 0.048;
  const runLeftKneeY = (hipY + runLeftFootY) * 0.52 - leftLift * 0.36;
  const runRightKneeX = (rightHipX + runRightFootX) * 0.5 + h * 0.018 - strideCos * h * 0.048;
  const runRightKneeY = (hipY + runRightFootY) * 0.52 - rightLift * 0.36;

  let leftFootX = runLeftFootX;
  let leftFootY = runLeftFootY;
  let rightFootX = runRightFootX;
  let rightFootY = runRightFootY;
  let leftKneeX = runLeftKneeX;
  let leftKneeY = runLeftKneeY;
  let rightKneeX = runRightKneeX;
  let rightKneeY = runRightKneeY;
  let leftShoeTilt = 0;
  let rightShoeTilt = 0;

  if (slideEase > 0.002) {
    // Compact, anatomically grounded hard-court slide stance (zero rubbery leg stretching)
    const leadReach = h * 0.135;
    const trailDrag = h * 0.105;
    let sLeftFootX: number;
    let sLeftFootY: number;
    let sRightFootX: number;
    let sRightFootY: number;
    let sLeftKneeX: number;
    let sLeftKneeY: number;
    let sRightKneeX: number;
    let sRightKneeY: number;
    let sLeftTilt: number;
    let sRightTilt: number;

    if (slideDir > 0) {
      sRightFootX = baseX + stanceHalf + leadReach;
      sRightFootY = baseY;
      sLeftFootX = baseX - stanceHalf - trailDrag;
      sLeftFootY = baseY - h * 0.006;

      sRightKneeX = (rightHipX + sRightFootX) * 0.56;
      sRightKneeY = (hipY + sRightFootY) * 0.48 + h * 0.024;
      sLeftKneeX = (leftHipX + sLeftFootX) * 0.5 + h * 0.018;
      sLeftKneeY = (hipY + sLeftFootY) * 0.54 + h * 0.022;

      sRightTilt = -0.13;
      sLeftTilt = 0.22;
    } else {
      sLeftFootX = baseX - stanceHalf - leadReach;
      sLeftFootY = baseY;
      sRightFootX = baseX + stanceHalf + trailDrag;
      sRightFootY = baseY - h * 0.006;

      sLeftKneeX = (leftHipX + sLeftFootX) * 0.56;
      sLeftKneeY = (hipY + sLeftFootY) * 0.48 + h * 0.024;
      sRightKneeX = (rightHipX + sRightFootX) * 0.5 - h * 0.018;
      sRightKneeY = (hipY + sRightFootY) * 0.54 + h * 0.022;

      sLeftTilt = 0.13;
      sRightTilt = -0.22;
    }

    leftFootX = lerp(runLeftFootX, sLeftFootX, slideEase);
    leftFootY = lerp(runLeftFootY, sLeftFootY, slideEase);
    rightFootX = lerp(runRightFootX, sRightFootX, slideEase);
    rightFootY = lerp(runRightFootY, sRightFootY, slideEase);
    leftKneeX = lerp(runLeftKneeX, sLeftKneeX, slideEase);
    leftKneeY = lerp(runLeftKneeY, sLeftKneeY, slideEase);
    rightKneeX = lerp(runRightKneeX, sRightKneeX, slideEase);
    rightKneeY = lerp(runRightKneeY, sRightKneeY, slideEase);
    leftShoeTilt = sLeftTilt * slideEase;
    rightShoeTilt = sRightTilt * slideEase;
  }

  // Enforce anatomical limb-length ceiling so legs and arms never stretch unnaturally
  const clampJoint = (
    px: number,
    py: number,
    cx: number,
    cy: number,
    maxLen: number
  ): [number, number] => {
    const dx = cx - px;
    const dy = cy - py;
    const len = Math.hypot(dx, dy);
    if (len <= maxLen || len < 1e-4) return [cx, cy];
    const scale = maxLen / len;
    return [px + dx * scale, py + dy * scale];
  };

  [leftKneeX, leftKneeY] = clampJoint(leftHipX, hipY + h * 0.02, leftKneeX, leftKneeY, h * 0.255);
  [leftFootX, leftFootY] = clampJoint(leftKneeX, leftKneeY, leftFootX, leftFootY, h * 0.255);
  [rightKneeX, rightKneeY] = clampJoint(rightHipX, hipY + h * 0.02, rightKneeX, rightKneeY, h * 0.255);
  [rightFootX, rightFootY] = clampJoint(rightKneeX, rightKneeY, rightFootX, rightFootY, h * 0.255);

  const drawLeg = (
    hx: number,
    kx: number,
    ky: number,
    fx: number,
    fy: number,
    isShaded: boolean,
    footDir: number,
    shoeTilt: number
  ) => {
    const skinTone = isShaded ? kit.skinShadow : kit.skin;
    drawTaperedLimb(ctx, hx, hipY + h * 0.02, kx, ky, h * 0.055, h * 0.038, skinTone);
    const sockTopX = kx + (fx - kx) * 0.68;
    const sockTopY = ky + (fy - ky) * 0.68;
    drawTaperedLimb(ctx, kx, ky, sockTopX, sockTopY, h * 0.037, h * 0.025, skinTone);
    // Pro athletic crew sock + twin ribbed sport cuff stripe
    drawTaperedLimb(
      ctx,
      sockTopX,
      sockTopY,
      fx,
      fy - h * 0.015,
      h * 0.026,
      h * 0.022,
      isShaded ? '#D4DCD7' : '#F4F7F5'
    );
    if (h > 52) {
      const bandX = sockTopX + (fx - sockTopX) * 0.22;
      const bandY = sockTopY + (fy - sockTopY) * 0.22;
      drawTaperedLimb(
        ctx,
        sockTopX,
        sockTopY,
        bandX,
        bandY,
        h * 0.0265,
        h * 0.0255,
        isShaded ? kit.shortsShadow : kit.jerseyTrim
      );
    }
    drawAthleticShoe(ctx, fx, fy, h, footDir, kit, isShaded, shoeTilt);
  };

  const footDirFallback = slideEase > 0.25 ? slideDir : moveDirSign;
  if (slideEase > 0.35 ? slideDir > 0 : strideSin >= 0) {
    drawLeg(leftHipX, leftKneeX, leftKneeY, leftFootX, leftFootY, true, footDirFallback || -1, leftShoeTilt);
    drawLeg(rightHipX, rightKneeX, rightKneeY, rightFootX, rightFootY, false, footDirFallback || 1, rightShoeTilt);
  } else {
    drawLeg(rightHipX, rightKneeX, rightKneeY, rightFootX, rightFootY, true, footDirFallback || 1, rightShoeTilt);
    drawLeg(leftHipX, leftKneeX, leftKneeY, leftFootX, leftFootY, false, footDirFallback || -1, leftShoeTilt);
  }

  // 3. Tailored Pro Athletic Shorts (contoured shading, side piping, hem crease, waistband trim)
  const shortsTopW = h * 0.118;
  const shortsHemY = hipY + h * 0.098;
  const shortsLeftOuter = leftKneeX * 0.42 + leftHipX * 0.58 - h * 0.054;
  const shortsRightOuter = rightKneeX * 0.42 + rightHipX * 0.58 + h * 0.054;
  ctx.beginPath();
  ctx.moveTo(baseX - shortsTopW + torsoShiftX * 0.42, waistY + h * 0.015);
  ctx.lineTo(baseX + shortsTopW + torsoShiftX * 0.42, waistY + h * 0.015);
  ctx.lineTo(shortsRightOuter, shortsHemY);
  ctx.lineTo(baseX + h * 0.012 + torsoShiftX * 0.32, shortsHemY - h * 0.025);
  ctx.lineTo(baseX - h * 0.012 + torsoShiftX * 0.32, shortsHemY - h * 0.025);
  ctx.lineTo(shortsLeftOuter, shortsHemY);
  ctx.closePath();
  ctx.fillStyle = kit.shorts;
  ctx.fill();

  // Contoured shadow fold on right leg of shorts
  ctx.beginPath();
  ctx.moveTo(baseX + torsoShiftX * 0.42, waistY + h * 0.015);
  ctx.lineTo(baseX + shortsTopW + torsoShiftX * 0.42, waistY + h * 0.015);
  ctx.lineTo(shortsRightOuter, shortsHemY);
  ctx.lineTo(baseX + h * 0.012 + torsoShiftX * 0.32, shortsHemY - h * 0.025);
  ctx.closePath();
  ctx.fillStyle = kit.shortsShadow;
  ctx.fill();

  // Athletic side-seam piping accent along outer shorts edges
  if (h > 44) {
    ctx.strokeStyle = kit.jerseyTrim;
    ctx.lineWidth = Math.max(1.0, h * 0.011);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(baseX - shortsTopW + torsoShiftX * 0.42 + h * 0.008, waistY + h * 0.028);
    ctx.lineTo(shortsLeftOuter + h * 0.008, shortsHemY - h * 0.008);
    ctx.moveTo(baseX + shortsTopW + torsoShiftX * 0.42 - h * 0.008, waistY + h * 0.028);
    ctx.lineTo(shortsRightOuter - h * 0.008, shortsHemY - h * 0.008);
    ctx.stroke();

    // Crisp hem stitching line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = Math.max(0.75, h * 0.006);
    ctx.beginPath();
    ctx.moveTo(shortsLeftOuter + h * 0.004, shortsHemY - h * 0.007);
    ctx.lineTo(baseX - h * 0.014 + torsoShiftX * 0.32, shortsHemY - h * 0.028);
    ctx.moveTo(baseX + h * 0.014 + torsoShiftX * 0.32, shortsHemY - h * 0.028);
    ctx.lineTo(shortsRightOuter - h * 0.004, shortsHemY - h * 0.007);
    ctx.stroke();
  }

  // Elastic waistband contrast trim
  ctx.beginPath();
  ctx.moveTo(baseX - shortsTopW + torsoShiftX * 0.44, waistY + h * 0.015);
  ctx.lineTo(baseX + shortsTopW + torsoShiftX * 0.44, waistY + h * 0.015);
  ctx.strokeStyle = kit.jerseyTrim;
  ctx.lineWidth = Math.max(1.3, h * 0.014);
  ctx.stroke();

  // Shoulder anchor points
  const shoulderHalf = h * 0.148;
  const leftShoulderX = baseX - shoulderHalf + torsoShiftX;
  const rightShoulderX = baseX + shoulderHalf + torsoShiftX;
  const racketShoulderX = domHandScreenSign > 0 ? rightShoulderX : leftShoulderX;
  const offShoulderX = domHandScreenSign > 0 ? leftShoulderX : rightShoulderX;
  const offSign = -domHandScreenSign;

  // Compute racket arm target first so two-handed backhand & full-stretch scrambles look authentic!
  let elbowX: number;
  let elbowY: number;
  let handX: number;
  let handY: number;
  let racketAngle: number;

  if (tossActive) {
    const coil = Math.min(1, serveTossProgress * 1.25);
    elbowX = racketShoulderX + domHandScreenSign * h * (0.12 + coil * 0.045);
    elbowY = shoulderY + h * (0.04 - coil * 0.1);
    handX = elbowX + domHandScreenSign * h * (0.04 - coil * 0.03);
    handY = elbowY - h * (0.06 + coil * 0.1);
    racketAngle = domHandScreenSign * (0.35 - coil * 0.58);
  } else if (serveJumpProgress > 0.05 && isSwinging) {
    const ext = Math.sin(serveJumpProgress * Math.PI);
    elbowX = racketShoulderX + domHandScreenSign * h * (0.07 - hitPhase * 0.09);
    elbowY = shoulderY - h * (0.12 * ext - hitPhase * 0.15);
    handX = elbowX + domHandScreenSign * h * (0.03 - hitPhase * 0.12);
    handY = elbowY - h * (0.14 * ext - hitPhase * 0.18);
    racketAngle = domHandScreenSign * (0.18 - hitPhase * 1.75);
  } else if (isSwinging) {
    const swingSweep = Math.sin(hitPhase * Math.PI);
    const contactReach = Math.max(0, 1 - hitPhase * 2.1);

    if (isBackhandSwing) {
      elbowX = racketShoulderX + activeSwingSide * h * (0.05 + swingSweep * 0.145);
      elbowY = shoulderY + h * (0.12 - swingSweep * 0.1);
      handX = elbowX + activeSwingSide * h * (0.08 + contactReach * 0.095 + swingSweep * 0.075);
      handY = elbowY + h * (0.04 - swingSweep * 0.175);
      racketAngle = activeSwingSide * (0.8 - hitPhase * 0.74);
    } else {
      const acrossX = domHandScreenSign * (0.175 * contactReach - 0.185 * swingSweep);
      elbowX = racketShoulderX + domHandScreenSign * h * (0.11 - swingSweep * 0.13);
      elbowY = shoulderY + h * (0.11 - swingSweep * 0.1);
      handX = racketShoulderX + acrossX * h + domHandScreenSign * h * 0.05;
      handY = shoulderY + h * (0.14 - swingSweep * 0.255 - contactReach * 0.05);
      racketAngle = domHandScreenSign * (0.86 - hitPhase * 1.65);
    }
  } else {
    // Base running / ready racket arm blended smoothly into sliding or scrambling reach (zero pop)
    const runSwing = strideCos * h * 0.048;
    const baseElbowX = racketShoulderX + domHandScreenSign * h * 0.095 + runSwing * 0.4;
    const baseElbowY = shoulderY + h * 0.13;
    const baseHandX = baseElbowX + domHandScreenSign * h * (0.045 - (1 - moveBlend) * 0.06) + runSwing;
    const baseHandY = baseElbowY + h * (0.055 - (1 - moveBlend) * 0.025);
    const baseAngle = domHandScreenSign * (0.42 - (1 - moveBlend) * 0.55);

    const stretchBlend = Math.max(slideEase, scrambleEase * 0.72);
    if (stretchBlend > 0.002) {
      const stretchSign = slideEase > 0.15 ? slideDir : moveDirSign || domHandScreenSign;
      const sElbowX = racketShoulderX + stretchSign * h * 0.11;
      const sElbowY = shoulderY + h * 0.105;
      const sHandX = sElbowX + stretchSign * h * 0.088;
      const sHandY = sElbowY + h * 0.022;
      const sAngle = stretchSign * 0.72;

      elbowX = lerp(baseElbowX, sElbowX, stretchBlend);
      elbowY = lerp(baseElbowY, sElbowY, stretchBlend);
      handX = lerp(baseHandX, sHandX, stretchBlend);
      handY = lerp(baseHandY, sHandY, stretchBlend);
      racketAngle = lerp(baseAngle, sAngle, stretchBlend);
    } else {
      elbowX = baseElbowX;
      elbowY = baseElbowY;
      handX = baseHandX;
      handY = baseHandY;
      racketAngle = baseAngle;
    }
  }

  // Clamp racket arm to anatomical upper-arm & forearm proportions
  [elbowX, elbowY] = clampJoint(racketShoulderX, shoulderY + h * 0.022, elbowX, elbowY, h * 0.155);
  [handX, handY] = clampJoint(elbowX, elbowY, handX, handY, h * 0.145);

  // 4. Non-racket balance / serve-toss / two-handed-backhand / smooth slide counterbalance arm
  let offElbowX = offShoulderX + offSign * h * 0.088 - strideCos * h * (0.042 + scrambleEase * 0.022);
  let offElbowY = shoulderY + h * (0.125 - scrambleEase * 0.02);
  let offHandX = offElbowX + offSign * h * (0.058 + scrambleEase * 0.024);
  let offHandY = offElbowY + h * (0.082 - scrambleEase * 0.028);

  if (tossActive) {
    const lift = Math.min(1, serveTossProgress * 1.35);
    offElbowX = offShoulderX + offSign * h * 0.05;
    offElbowY = shoulderY - h * (0.04 + lift * 0.12);
    offHandX = offElbowX + offSign * h * 0.02;
    offHandY = offElbowY - h * (0.06 + lift * 0.14);
  } else if (isBackhandSwing) {
    offElbowX = (offShoulderX + handX) * 0.5 + offSign * h * 0.04;
    offElbowY = Math.max(shoulderY + h * 0.08, (shoulderY + handY) * 0.55);
    offHandX = handX;
    offHandY = handY + h * 0.01;
  } else if (isSwinging) {
    offElbowX = offShoulderX + offSign * h * (0.095 + followCurve * 0.045);
    offElbowY = shoulderY + h * (0.11 - followCurve * 0.045);
    offHandX = offElbowX + offSign * h * (0.045 - followCurve * 0.02);
    offHandY = offElbowY + h * (0.06 - followCurve * 0.05);
  } else {
    const readyBlend = Math.max(0, Math.min(1, (0.32 - moveBlend) / 0.32)) * (1 - slideEase);
    if (readyBlend > 0.002) {
      const rElbowX = offShoulderX + offSign * h * 0.06;
      const rElbowY = shoulderY + h * 0.135;
      const rHandX = baseX + torsoShiftX * 0.75 + domHandScreenSign * h * 0.035;
      const rHandY = shoulderY + h * 0.16;
      offElbowX = lerp(offElbowX, rElbowX, readyBlend);
      offElbowY = lerp(offElbowY, rElbowY, readyBlend);
      offHandX = lerp(offHandX, rHandX, readyBlend);
      offHandY = lerp(offHandY, rHandY, readyBlend);
    }
    if (slideEase > 0.002) {
      // Compact athletic counterbalance arm opposite the slide (bent naturally, zero beige stretch)
      const sOffElbowX = offShoulderX - slideDir * h * 0.105;
      const sOffElbowY = shoulderY + h * 0.082;
      const sOffHandX = sOffElbowX - slideDir * h * 0.082;
      const sOffHandY = sOffElbowY + h * 0.036;
      offElbowX = lerp(offElbowX, sOffElbowX, slideEase);
      offElbowY = lerp(offElbowY, sOffElbowY, slideEase);
      offHandX = lerp(offHandX, sOffHandX, slideEase);
      offHandY = lerp(offHandY, sOffHandY, slideEase);
    }
  }

  // Clamp off-arm to anatomical proportions so it never stretches during slides or transitions
  [offElbowX, offElbowY] = clampJoint(offShoulderX, shoulderY + h * 0.02, offElbowX, offElbowY, h * 0.15);
  [offHandX, offHandY] = clampJoint(offElbowX, offElbowY, offHandX, offHandY, h * 0.14);

  drawTaperedLimb(ctx, offShoulderX, shoulderY + h * 0.02, offElbowX, offElbowY, h * 0.034, h * 0.028, kit.skinShadow);
  drawTaperedLimb(ctx, offElbowX, offElbowY, offHandX, offHandY, h * 0.027, h * 0.021, kit.skinShadow);
  // Off-hand sweat wristband
  if (h > 48) {
    const offWristX = offElbowX + (offHandX - offElbowX) * 0.78;
    const offWristY = offElbowY + (offHandY - offElbowY) * 0.78;
    drawTaperedLimb(ctx, offWristX, offWristY, offHandX, offHandY, h * 0.023, h * 0.022, kit.headband ?? kit.jerseyTrim);
  }

  // 5. Detailed Pro Tennis Jersey / Polo Torso (yoke seams, chest emblem, mesh side stripes, sleeve cuffs, collar)
  const torsoTopLeft = leftShoulderX;
  const torsoTopRight = rightShoulderX;
  const torsoBotLeft = baseX - h * 0.11 + torsoShiftX * 0.45;
  const torsoBotRight = baseX + h * 0.11 + torsoShiftX * 0.45;

  ctx.beginPath();
  ctx.moveTo(torsoBotLeft, waistY + h * 0.022);
  ctx.lineTo(torsoBotRight, waistY + h * 0.022);
  ctx.lineTo(torsoTopRight, shoulderY + h * 0.01);
  ctx.quadraticCurveTo(baseX + torsoShiftX, shoulderY - h * 0.022, torsoTopLeft, shoulderY + h * 0.01);
  ctx.closePath();
  ctx.fillStyle = kit.jersey;
  ctx.fill();

  // Contoured torso shadow plane
  ctx.beginPath();
  ctx.moveTo(baseX + h * 0.015 + torsoShiftX * 0.5, waistY + h * 0.022);
  ctx.lineTo(torsoBotRight, waistY + h * 0.022);
  ctx.lineTo(torsoTopRight, shoulderY + h * 0.01);
  ctx.lineTo(baseX + h * 0.02 + torsoShiftX * 0.92, shoulderY - h * 0.008);
  ctx.closePath();
  ctx.fillStyle = kit.jerseyShadow;
  ctx.fill();

  // Stadium floodlight shoulder/chest rim highlight
  ctx.beginPath();
  ctx.moveTo(torsoTopLeft + h * 0.014, shoulderY + h * 0.014);
  ctx.quadraticCurveTo(baseX + torsoShiftX, shoulderY - h * 0.012, torsoTopRight - h * 0.018, shoulderY + h * 0.016);
  ctx.lineTo(torsoTopRight - h * 0.04, shoulderY + h * 0.068);
  ctx.quadraticCurveTo(baseX + torsoShiftX, shoulderY + h * 0.048, torsoTopLeft + h * 0.036, shoulderY + h * 0.068);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
  ctx.fill();

  // Pro athletic side-panel trim stripes (left & right flank)
  ctx.beginPath();
  ctx.moveTo(torsoTopLeft + h * 0.01, shoulderY + h * 0.014);
  ctx.lineTo(torsoTopLeft + h * 0.036, shoulderY + h * 0.008);
  ctx.lineTo(torsoBotLeft + h * 0.026, waistY + h * 0.018);
  ctx.lineTo(torsoBotLeft, waistY + h * 0.018);
  ctx.closePath();
  ctx.fillStyle = kit.jerseyTrim;
  ctx.fill();

  if (h > 46) {
    ctx.beginPath();
    ctx.moveTo(torsoTopRight - h * 0.01, shoulderY + h * 0.014);
    ctx.lineTo(torsoTopRight - h * 0.032, shoulderY + h * 0.008);
    ctx.lineTo(torsoBotRight - h * 0.022, waistY + h * 0.018);
    ctx.lineTo(torsoBotRight, waistY + h * 0.018);
    ctx.closePath();
    ctx.fillStyle = kit.jerseyTrim;
    ctx.globalAlpha *= 0.72;
    ctx.fill();
    ctx.globalAlpha = isNearPlayer ? 0.93 : 0.99;

    // Tailored upper chest/back horizontal yoke piping seam
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(0.8, h * 0.006);
    ctx.beginPath();
    ctx.moveTo(torsoTopLeft + h * 0.028, shoulderY + h * 0.072);
    ctx.quadraticCurveTo(baseX + torsoShiftX * 0.85, shoulderY + h * 0.088, torsoTopRight - h * 0.028, shoulderY + h * 0.072);
    ctx.stroke();

    // Subtle athletic hem band at waist
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.lineWidth = Math.max(0.9, h * 0.007);
    ctx.beginPath();
    ctx.moveTo(torsoBotLeft + h * 0.006, waistY + h * 0.015);
    ctx.lineTo(torsoBotRight - h * 0.006, waistY + h * 0.015);
    ctx.stroke();

    // Crisp polo placket & chest crest on opponent (facing camera) / athletic back spine vent on near player
    if (!isNearPlayer) {
      ctx.strokeStyle = kit.jerseyTrim;
      ctx.lineWidth = Math.max(1.0, h * 0.009);
      ctx.beginPath();
      ctx.moveTo(baseX + torsoShiftX, shoulderY + h * 0.042);
      ctx.lineTo(baseX + torsoShiftX * 0.88, shoulderY + h * 0.095);
      ctx.stroke();

      // Small subtle woven athletic chest crest
      ctx.beginPath();
      ctx.arc(baseX - h * 0.056 + torsoShiftX * 0.9, shoulderY + h * 0.068, Math.max(1.2, h * 0.011), 0, Math.PI * 2);
      ctx.fillStyle = kit.jerseyTrim;
      ctx.fill();
    } else {
      // Back-of-jersey athletic performance stripe & ventilation panel
      ctx.strokeStyle = kit.jerseyTrim;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = Math.max(1.1, h * 0.01);
      ctx.beginPath();
      ctx.moveTo(baseX + torsoShiftX * 0.94, shoulderY + h * 0.024);
      ctx.lineTo(baseX + torsoShiftX * 0.62, waistY - h * 0.02);
      ctx.stroke();
      ctx.globalAlpha = 0.93;
    }
  }

  // Off-arm tailored short sleeve + contrast cuff band
  const offSleeveEndX = offShoulderX + (offElbowX - offShoulderX) * 0.44;
  const offSleeveEndY = shoulderY + h * 0.015 + (offElbowY - shoulderY) * 0.44;
  drawTaperedLimb(ctx, offShoulderX, shoulderY + h * 0.015, offSleeveEndX, offSleeveEndY, h * 0.046, h * 0.039, kit.jerseyShadow);
  if (h > 46) {
    const cuffStartX = offShoulderX + (offSleeveEndX - offShoulderX) * 0.82;
    const cuffStartY = shoulderY + h * 0.015 + (offSleeveEndY - (shoulderY + h * 0.015)) * 0.82;
    drawTaperedLimb(ctx, cuffStartX, cuffStartY, offSleeveEndX, offSleeveEndY, h * 0.04, h * 0.039, kit.jerseyTrim);
  }

  // Sculpted athletic collar trim
  ctx.beginPath();
  ctx.moveTo(baseX - h * 0.05 + torsoShiftX, shoulderY - h * 0.005);
  ctx.lineTo(baseX + torsoShiftX, shoulderY + h * (isNearPlayer ? 0.018 : 0.046));
  ctx.lineTo(baseX + h * 0.05 + torsoShiftX, shoulderY - h * 0.005);
  ctx.strokeStyle = kit.jerseyTrim;
  ctx.lineWidth = Math.max(1.4, h * 0.016);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 6. Neck, Sculpted Head, Hair, Headband / Visor Cap with Gaze Tracking
  const headCenterX = baseX + torsoShiftX * 1.04;
  drawTaperedLimb(ctx, headCenterX, neckY + h * 0.025, headCenterX, headY + h * 0.04, h * 0.036, h * 0.032, kit.skinShadow);

  const headRx = h * 0.068;
  const headRy = h * 0.082;

  ctx.fillStyle = kit.skinShadow;
  ctx.beginPath();
  ctx.ellipse(headCenterX - headRx * 0.96, headY + headRy * 0.08, headRx * 0.16, headRy * 0.24, 0, 0, Math.PI * 2);
  ctx.ellipse(headCenterX + headRx * 0.96, headY + headRy * 0.08, headRx * 0.16, headRy * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(headCenterX, headY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = kit.skin;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(headCenterX + headRx * 0.18, headY + headRy * 0.08, headRx * 0.72, headRy * 0.84, 0, -Math.PI * 0.4, Math.PI * 0.55);
  ctx.fillStyle = kit.skinShadow;
  ctx.globalAlpha *= 0.42;
  ctx.fill();
  ctx.globalAlpha = isNearPlayer ? 0.93 : 0.99;

  if (isNearPlayer) {
    ctx.beginPath();
    ctx.ellipse(headCenterX, headY - headRy * 0.12, headRx * 1.04, headRy * 0.88, 0, Math.PI * 0.95, Math.PI * 2.05);
    ctx.lineTo(headCenterX + headRx * 0.85, headY + headRy * 0.34);
    ctx.quadraticCurveTo(headCenterX, headY + headRy * 0.55, headCenterX - headRx * 0.85, headY + headRy * 0.34);
    ctx.closePath();
    ctx.fillStyle = kit.hair;
    ctx.fill();

    // Subtle stadium hair highlight sheen
    if (h > 55) {
      ctx.beginPath();
      ctx.ellipse(headCenterX - headRx * 0.15, headY - headRy * 0.58, headRx * 0.52, headRy * 0.16, -0.15, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fill();
    }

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
      // Subtle headband back-knot fold
      if (h > 52) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.fillRect(headCenterX - headRx * 0.14, headY - headRy * 0.42, headRx * 0.28, headRy * 0.25);
      }
    }
  } else {
    ctx.beginPath();
    ctx.ellipse(headCenterX, headY - headRy * 0.26, headRx * 1.05, headRy * 0.74, 0, Math.PI * 0.98, Math.PI * 2.02);
    ctx.quadraticCurveTo(headCenterX + headRx * 0.25, headY - headRy * 0.42, headCenterX - headRx * 1.04, headY - headRy * 0.22);
    ctx.closePath();
    ctx.fillStyle = kit.hair;
    ctx.fill();

    if (kit.hasCap) {
      ctx.beginPath();
      ctx.ellipse(headCenterX, headY - headRy * 0.34, headRx * 1.06, headRy * 0.65, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#F5F7F5';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(headCenterX + gazeOffset * 0.7, headY - headRy * 0.3, headRx * 1.15, headRy * 0.2, 0, 0, Math.PI);
      ctx.fillStyle = '#D8E0DA';
      ctx.fill();
      // Cap front seam accent
      ctx.strokeStyle = kit.jersey;
      ctx.lineWidth = Math.max(0.8, h * 0.007);
      ctx.beginPath();
      ctx.moveTo(headCenterX, headY - headRy * 0.94);
      ctx.lineTo(headCenterX + gazeOffset * 0.4, headY - headRy * 0.34);
      ctx.stroke();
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

    if (h > 42) {
      ctx.strokeStyle = 'rgba(22, 18, 16, 0.56)';
      ctx.lineWidth = Math.max(1, h * 0.011);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(headCenterX + gazeOffset - headRx * 0.46, headY - headRy * 0.06);
      ctx.lineTo(headCenterX + gazeOffset - headRx * 0.14, headY - headRy * 0.04);
      ctx.moveTo(headCenterX + gazeOffset + headRx * 0.14, headY - headRy * 0.04);
      ctx.lineTo(headCenterX + gazeOffset + headRx * 0.46, headY - headRy * 0.06);
      ctx.stroke();
    }
  }

  // 7. Racket Arm, Tailored Sleeve + Cuff, Wristband & Pro Racket
  const domSleeveEndX = racketShoulderX + (elbowX - racketShoulderX) * 0.46;
  const domSleeveEndY = shoulderY + h * 0.015 + (elbowY - shoulderY) * 0.46;
  drawTaperedLimb(ctx, racketShoulderX, shoulderY + h * 0.015, domSleeveEndX, domSleeveEndY, h * 0.046, h * 0.04, kit.jersey);
  if (h > 46) {
    const domCuffX = racketShoulderX + (domSleeveEndX - racketShoulderX) * 0.82;
    const domCuffY = shoulderY + h * 0.015 + (domSleeveEndY - (shoulderY + h * 0.015)) * 0.82;
    drawTaperedLimb(ctx, domCuffX, domCuffY, domSleeveEndX, domSleeveEndY, h * 0.041, h * 0.04, kit.jerseyTrim);
  }
  drawTaperedLimb(ctx, racketShoulderX, shoulderY + h * 0.022, elbowX, elbowY, h * 0.035, h * 0.029, kit.skin);
  drawTaperedLimb(ctx, elbowX, elbowY, handX, handY, h * 0.028, h * 0.022, kit.skin);

  const wristX = elbowX + (handX - elbowX) * 0.78;
  const wristY = elbowY + (handY - elbowY) * 0.78;
  drawTaperedLimb(ctx, wristX, wristY, handX, handY, h * 0.025, h * 0.024, kit.headband ?? kit.jerseyTrim);

  const swooshStrength = isSwinging ? Math.max(0, (swingProgress - 0.3) / 0.7) : 0;
  drawProRacket(ctx, handX, handY, racketAngle, h, kit, swooshStrength, activeSwingSide);

  ctx.restore();
}

/**
 * Draws ONLY the user's detailed pro tennis racquet in true eye-level First-Person POV.
 * Features spiral overgrip, finishing tape, aerodynamic Y-throat, dense stringbed, V-stencil,
 * vibration dampener, grommet guard, and silky swing/slide/stride response without blocking the court.
 */
function drawFirstPersonProRacket(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: CourtRenderState,
  animTimeMs: number
) {
  const isCompact = width < 520;
  const scaleBase = Math.min(width, height);
  const racketScale = Math.max(92, Math.min(185, scaleBase * (isCompact ? 0.3 : 0.255)));

  const swing = Math.max(0, Math.min(1, state.playerSwingProgress));
  const hitPhase = swing > 0.01 ? 1 - swing : 0;
  const swingSweep = swing > 0.01 ? Math.sin(hitPhase * Math.PI) : 0;

  const vel = state.playerVel ?? { vx: 0, vz: 0 };
  const moveSpeed = Math.hypot(vel.vx, vel.vz);
  const moveBlend = Math.max(0, Math.min(1, (moveSpeed - 0.35) / 5.5));
  const stridePhase = state.playerStridePhase ?? animTimeMs * 0.008;

  const slideIntensity = state.playerSlide ? Math.max(0, Math.min(1, state.playerSlide.intensity)) : 0;
  const slideEase = slideIntensity * slideIntensity * (3 - 2 * slideIntensity);
  const slideDir = state.playerSlide?.dir ? Math.sign(state.playerSlide.dir) : 0;

  const isDictating = state.highlightMode === 'dictate' || state.highlightMode === 'serve_player';
  const ballSideOffset =
    state.ball && !isDictating
      ? Math.max(-1, Math.min(1, (state.ball.x - state.playerPos.x) * 0.35))
      : 0;
  const isBackhandSide = ballSideOffset < -0.22;

  // Smooth natural bob + slide tilt + swing arc
  const idleSwayX = Math.sin(animTimeMs * 0.0026) * 4 * (1 - moveBlend);
  const idleSwayY = Math.cos(animTimeMs * 0.0034) * 3.5 * (1 - moveBlend);
  const runSwayX = Math.cos(stridePhase) * 9 * moveBlend * (1 - slideEase * 0.8);
  const runSwayY = Math.abs(Math.sin(stridePhase)) * 7 * moveBlend * (1 - slideEase * 0.8);
  const slideShiftX = slideDir * slideEase * width * 0.045;
  const slideShiftY = slideEase * height * 0.022;

  // Anchor racquet neatly in lower-right foreground (tucked lower during court dictation so zones stay 100% clear)
  let anchorX = width * (isCompact ? 0.77 : 0.75) + idleSwayX + runSwayX + slideShiftX + ballSideOffset * width * 0.055;
  let anchorY = height * (isDictating ? 1.07 : 0.995) + idleSwayY + runSwayY + slideShiftY;
  let angle = -0.34 + slideDir * slideEase * 0.22 + ballSideOffset * 0.16;

  if (swing > 0.01) {
    const dir = isBackhandSide ? -1 : 1;
    anchorX -= dir * swingSweep * width * 0.28;
    anchorY -= swingSweep * height * 0.15;
    angle += dir * (0.45 - hitPhase * 1.75);
  }

  const handleLen = racketScale * 0.56;
  const throatLen = racketScale * 0.42;
  const headRx = racketScale * 0.38;
  const headRy = racketScale * 0.54;
  const headCenterY = -(handleLen + throatLen + headRy * 0.76);

  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(angle);
  ctx.globalAlpha = isDictating ? 0.62 : 0.94;

  const customRacket = state.playerRacket ?? null;
  const framePrimary = customRacket?.framePrimary ?? NEAR_PLAYER_KIT.racketFrame;
  const frameSecondary = customRacket?.frameSecondary ?? NEAR_PLAYER_KIT.racketAccent;
  const accentColor = customRacket?.accent ?? NEAR_PLAYER_KIT.racketAccent;
  const gripColor = customRacket?.gripColor ?? '#EFF4F0';
  const stringTint = customRacket?.stringTint ?? 'rgba(242, 248, 244, 0.36)';
  const geom = customRacket?.geometry ?? 'chamfer_box';

  // Dual-arc kinetic swing swoosh right on impact
  if (swing > 0.22) {
    const swooshAlpha = (swing - 0.22) / 0.78;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, headCenterY, racketScale * 0.78, -Math.PI * 0.86, -Math.PI * 0.28);
    ctx.strokeStyle = `rgba(220, 242, 24, ${swooshAlpha * 0.54})`;
    ctx.lineWidth = Math.max(4, racketScale * 0.085);
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, headCenterY, racketScale * 0.62, -Math.PI * 0.8, -Math.PI * 0.34);
    ctx.strokeStyle = `rgba(255, 255, 255, ${swooshAlpha * 0.38})`;
    ctx.lineWidth = Math.max(2, racketScale * 0.04);
    ctx.stroke();
    ctx.restore();
  }

  // Butt cap + carbon handle + custom pro overgrip with diagonal spiral wrap seams
  const gripW = racketScale * 0.125;
  fillRoundedRect(
    ctx,
    -gripW * 0.62,
    racketScale * 0.04,
    gripW * 1.24,
    racketScale * 0.09,
    4,
    customRacket ? frameSecondary : '#141B18'
  );
  fillRoundedRect(ctx, -gripW * 0.5, -handleLen, gripW, handleLen + racketScale * 0.06, gripW * 0.35, '#1B221F');
  fillRoundedRect(ctx, -gripW * 0.44, -handleLen * 0.88, gripW * 0.88, handleLen * 0.9, gripW * 0.28, gripColor);

  ctx.strokeStyle = 'rgba(22, 30, 27, 0.28)';
  ctx.lineWidth = Math.max(1.2, racketScale * 0.012);
  for (let g = 1; g <= 6; g++) {
    const gy = -handleLen * (g * 0.135);
    ctx.beginPath();
    ctx.moveTo(-gripW * 0.42, gy + gripW * 0.32);
    ctx.lineTo(gripW * 0.42, gy - gripW * 0.26);
    ctx.stroke();
  }

  // Finishing collar tape
  fillRoundedRect(ctx, -gripW * 0.48, -handleLen * 0.98, gripW * 0.96, handleLen * 0.12, 2, accentColor);

  // Sculpted creative throat architecture matched to the selected Hall of Racquets frame
  const throatStartY = -handleLen * 0.94;
  const throatEndY = -(handleLen + throatLen);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = framePrimary;
  ctx.lineWidth = Math.max(4.5, racketScale * 0.088);

  if (geom === 'diamond_bridge') {
    ctx.beginPath();
    ctx.moveTo(0, throatStartY);
    ctx.lineTo(-headRx * 0.72, -(handleLen + throatLen * 0.54));
    ctx.lineTo(-headRx * 0.5, throatEndY);
    ctx.moveTo(0, throatStartY);
    ctx.lineTo(headRx * 0.72, -(handleLen + throatLen * 0.54));
    ctx.lineTo(headRx * 0.5, throatEndY);
    ctx.stroke();

    ctx.strokeStyle = frameSecondary;
    ctx.lineWidth = Math.max(2.8, racketScale * 0.048);
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.48, -(handleLen + throatLen * 0.56));
    ctx.lineTo(0, -(handleLen + throatLen * 0.86));
    ctx.lineTo(headRx * 0.48, -(handleLen + throatLen * 0.56));
    ctx.stroke();
  } else if (geom === 'split_wing') {
    ctx.beginPath();
    ctx.moveTo(0, throatStartY);
    ctx.bezierCurveTo(
      -headRx * 0.12,
      -(handleLen + throatLen * 0.38),
      -headRx * 0.92,
      -(handleLen + throatLen * 0.62),
      -headRx * 0.56,
      throatEndY
    );
    ctx.moveTo(0, throatStartY);
    ctx.bezierCurveTo(
      headRx * 0.12,
      -(handleLen + throatLen * 0.38),
      headRx * 0.92,
      -(handleLen + throatLen * 0.62),
      headRx * 0.56,
      throatEndY
    );
    ctx.stroke();

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(2.6, racketScale * 0.044);
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.46, -(handleLen + throatLen * 0.76));
    ctx.lineTo(0, -(handleLen + throatLen * 0.62));
    ctx.lineTo(headRx * 0.46, -(handleLen + throatLen * 0.76));
    ctx.stroke();
  } else if (geom === 'hex_twin_spar') {
    ctx.beginPath();
    ctx.moveTo(-gripW * 0.28, throatStartY);
    ctx.lineTo(-headRx * 0.54, throatEndY);
    ctx.moveTo(gripW * 0.28, throatStartY);
    ctx.lineTo(headRx * 0.54, throatEndY);
    ctx.stroke();

    ctx.strokeStyle = frameSecondary;
    ctx.lineWidth = Math.max(2.6, racketScale * 0.044);
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.38, -(handleLen + throatLen * 0.48));
    ctx.lineTo(headRx * 0.38, -(handleLen + throatLen * 0.48));
    ctx.moveTo(-headRx * 0.48, -(handleLen + throatLen * 0.82));
    ctx.lineTo(headRx * 0.48, -(handleLen + throatLen * 0.82));
    ctx.stroke();
  } else if (geom === 'tri_spoke') {
    ctx.strokeStyle = frameSecondary;
    ctx.beginPath();
    ctx.moveTo(0, throatStartY);
    ctx.lineTo(-headRx * 0.56, throatEndY);
    ctx.moveTo(0, throatStartY);
    ctx.lineTo(headRx * 0.56, throatEndY);
    ctx.stroke();

    ctx.strokeStyle = framePrimary;
    ctx.lineWidth = Math.max(3, racketScale * 0.052);
    ctx.beginPath();
    ctx.moveTo(0, -(handleLen + throatLen * 0.14));
    ctx.lineTo(0, throatEndY - headRy * 0.04);
    ctx.moveTo(-headRx * 0.42, -(handleLen + throatLen * 0.72));
    ctx.lineTo(headRx * 0.42, -(handleLen + throatLen * 0.72));
    ctx.stroke();
  } else if (geom === 'wave_throat') {
    ctx.beginPath();
    ctx.moveTo(0, throatStartY);
    ctx.quadraticCurveTo(-headRx * 0.78, -(handleLen + throatLen * 0.5), -headRx * 0.5, throatEndY);
    ctx.moveTo(0, throatStartY);
    ctx.quadraticCurveTo(headRx * 0.78, -(handleLen + throatLen * 0.5), headRx * 0.5, throatEndY);
    ctx.stroke();

    ctx.strokeStyle = frameSecondary;
    ctx.lineWidth = Math.max(2.6, racketScale * 0.044);
    ctx.beginPath();
    ctx.moveTo(0, -(handleLen + throatLen * 0.1));
    ctx.lineTo(0, throatEndY);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-gripW * 0.14, throatStartY);
    ctx.quadraticCurveTo(-headRx * 0.24, -(handleLen + throatLen * 0.52), -headRx * 0.58, throatEndY);
    ctx.moveTo(gripW * 0.14, throatStartY);
    ctx.quadraticCurveTo(headRx * 0.24, -(handleLen + throatLen * 0.52), headRx * 0.58, throatEndY);
    ctx.stroke();

    // Throat graphite specular bevel highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = Math.max(1.4, racketScale * 0.02);
    ctx.beginPath();
    ctx.moveTo(-gripW * 0.16, -handleLen * 0.96);
    ctx.quadraticCurveTo(-headRx * 0.26, -(handleLen + throatLen * 0.52), -headRx * 0.56, -(handleLen + throatLen * 0.96));
    ctx.stroke();

    // Throat stabilizer bridge bar
    ctx.strokeStyle = customRacket ? frameSecondary : accentColor;
    ctx.lineWidth = Math.max(2.8, racketScale * 0.042);
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.46, -(handleLen + throatLen * 0.82));
    ctx.lineTo(headRx * 0.46, -(handleLen + throatLen * 0.82));
    ctx.stroke();
  }

  // Creative hoop contour (faceted, aerodynamic teardrop, or classic oval)
  const traceHeadHoop = (rx: number, ry: number) => {
    ctx.beginPath();
    if (customRacket && (geom === 'hex_twin_spar' || geom === 'aero_facet')) {
      const pts = 12;
      for (let i = 0; i < pts; i++) {
        const a = (i / pts) * Math.PI * 2 - Math.PI / 2;
        const boost = i % 3 === 0 ? 1.035 : 0.99;
        const px = Math.cos(a) * rx * boost;
        const py = headCenterY + Math.sin(a) * ry * boost;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (customRacket && geom === 'split_wing') {
      ctx.moveTo(0, headCenterY - ry);
      ctx.bezierCurveTo(rx * 1.12, headCenterY - ry * 0.95, rx * 1.04, headCenterY + ry * 0.45, 0, headCenterY + ry);
      ctx.bezierCurveTo(-rx * 1.04, headCenterY + ry * 0.45, -rx * 1.12, headCenterY - ry * 0.95, 0, headCenterY - ry);
      ctx.closePath();
    } else {
      ctx.ellipse(0, headCenterY, rx, ry, 0, 0, Math.PI * 2);
    }
  };

  // Translucent stringbed + crisp 16x19-style pro string grid + vibration dampener
  traceHeadHoop(headRx, headRy);
  ctx.fillStyle = 'rgba(244, 250, 246, 0.09)';
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.strokeStyle = stringTint;
  ctx.lineWidth = Math.max(0.8, racketScale * 0.0085);
  const cols = 5;
  const rows = 7;
  for (let i = -cols; i <= cols; i++) {
    const sx = (i / (cols + 0.6)) * headRx;
    ctx.beginPath();
    ctx.moveTo(sx, headCenterY - headRy);
    ctx.lineTo(sx, headCenterY + headRy);
    ctx.stroke();
  }
  for (let j = -rows; j <= rows; j++) {
    const sy = headCenterY + (j / (rows + 0.6)) * headRy;
    ctx.beginPath();
    ctx.moveTo(-headRx, sy);
    ctx.lineTo(headRx, sy);
    ctx.stroke();
  }

  // Default VTennis V-stencil only on default stock frame (Hall of Racquets frames stay pure & logo-free!)
  if (!customRacket) {
    ctx.strokeStyle = accentColor;
    ctx.globalAlpha *= 0.62;
    ctx.lineWidth = Math.max(2.2, racketScale * 0.026);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-headRx * 0.34, headCenterY - headRy * 0.24);
    ctx.lineTo(0, headCenterY + headRy * 0.25);
    ctx.lineTo(headRx * 0.34, headCenterY - headRy * 0.24);
    ctx.stroke();
    ctx.globalAlpha = isDictating ? 0.62 : 0.94;
  }

  // Silicone vibration dampener tucked above throat
  ctx.beginPath();
  ctx.ellipse(0, headCenterY + headRy * 0.72, racketScale * 0.044, racketScale * 0.032, 0, 0, Math.PI * 2);
  ctx.fillStyle = accentColor;
  ctx.fill();
  ctx.strokeStyle = '#121917';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Outer sculpted hoop frame
  traceHeadHoop(headRx, headRy);
  ctx.strokeStyle = framePrimary;
  ctx.lineWidth = Math.max(5.5, racketScale * 0.088);
  ctx.stroke();

  // Protective top-hoop grommet bumper guard
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx * 1.03, headRy * 1.02, 0, -Math.PI * 0.8, -Math.PI * 0.2);
  ctx.strokeStyle = customRacket ? accentColor : '#0C1210';
  ctx.lineWidth = Math.max(2.6, racketScale * 0.038);
  ctx.stroke();

  // Side accent striping (3 & 9 o'clock)
  ctx.strokeStyle = customRacket ? frameSecondary : accentColor;
  ctx.lineWidth = Math.max(2.6, racketScale * 0.042);
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, -Math.PI * 0.16, Math.PI * 0.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, Math.PI * 0.8, Math.PI * 1.16);
  ctx.stroke();

  // Crisp glossy specular frame sheen
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx * 0.96, headRy * 0.96, 0, -Math.PI * 0.68, -Math.PI * 0.36);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = Math.max(1.4, racketScale * 0.018);
  ctx.stroke();

  ctx.restore();
}

function drawCourtsideFurniture(
  ctx: CanvasRenderingContext2D,
  project: ReturnType<typeof createProjector>
) {
  const ux = -7.45;
  const chairColor = '#162520';
  const railColor = 'rgba(232, 240, 235, 0.28)';

  // Ground shadow under umpire chair
  drawPolygon(
    ctx,
    project,
    [
      { x: ux - 0.62, y: 0.005, z: -0.58 },
      { x: ux + 0.62, y: 0.005, z: -0.58 },
      { x: ux + 0.74, y: 0.005, z: 0.72 },
      { x: ux - 0.48, y: 0.005, z: 0.72 },
    ],
    'rgba(5, 11, 9, 0.32)'
  );

  // Umpire chair tubular frame legs
  drawLine3D(ctx, project, { x: ux - 0.38, y: 0, z: -0.36 }, { x: ux - 0.28, y: 1.88, z: -0.26 }, railColor, 1.6);
  drawLine3D(ctx, project, { x: ux + 0.38, y: 0, z: -0.36 }, { x: ux + 0.28, y: 1.88, z: -0.26 }, railColor, 1.6);
  drawLine3D(ctx, project, { x: ux - 0.38, y: 0, z: 0.36 }, { x: ux - 0.28, y: 1.88, z: 0.26 }, railColor, 1.6);
  drawLine3D(ctx, project, { x: ux + 0.38, y: 0, z: 0.36 }, { x: ux + 0.28, y: 1.88, z: 0.26 }, railColor, 1.6);

  // Access ladder rungs
  for (let step = 1; step <= 4; step++) {
    const sy = step * 0.38;
    const inset = (sy / 1.88) * 0.1;
    drawLine3D(
      ctx,
      project,
      { x: ux + 0.38 - inset, y: sy, z: -0.36 + inset },
      { x: ux + 0.38 - inset, y: sy, z: 0.36 - inset },
      'rgba(220, 232, 226, 0.22)',
      1.15
    );
  }

  // Seat base, backrest & sun canopy frame
  drawPolygon(
    ctx,
    project,
    [
      { x: ux - 0.34, y: 1.88, z: -0.3 },
      { x: ux + 0.34, y: 1.88, z: -0.3 },
      { x: ux + 0.34, y: 1.88, z: 0.3 },
      { x: ux - 0.34, y: 1.88, z: 0.3 },
    ],
    chairColor,
    railColor,
    1.1
  );
  drawPolygon(
    ctx,
    project,
    [
      { x: ux - 0.34, y: 1.88, z: -0.28 },
      { x: ux - 0.34, y: 2.54, z: -0.28 },
      { x: ux - 0.34, y: 2.54, z: 0.28 },
      { x: ux - 0.34, y: 1.88, z: 0.28 },
    ],
    '#1F3730',
    railColor,
    1.1
  );
  // Subtle umpire scoring tablet & microphone arm
  drawPolygon(
    ctx,
    project,
    [
      { x: ux + 0.26, y: 2.18, z: 0.12 },
      { x: ux + 0.42, y: 2.18, z: 0.12 },
      { x: ux + 0.42, y: 2.24, z: 0.34 },
      { x: ux + 0.26, y: 2.24, z: 0.34 },
    ],
    'rgba(220, 242, 24, 0.24)',
    'rgba(247, 249, 247, 0.35)',
    0.9
  );
  // Overhead sun-visor roof panel
  drawLine3D(ctx, project, { x: ux - 0.34, y: 2.54, z: -0.26 }, { x: ux - 0.34, y: 2.95, z: -0.26 }, railColor, 1.2);
  drawLine3D(ctx, project, { x: ux - 0.34, y: 2.54, z: 0.26 }, { x: ux - 0.34, y: 2.95, z: 0.26 }, railColor, 1.2);
  drawPolygon(
    ctx,
    project,
    [
      { x: ux - 0.42, y: 2.95, z: -0.4 },
      { x: ux + 0.48, y: 2.92, z: -0.4 },
      { x: ux + 0.48, y: 2.92, z: 0.4 },
      { x: ux - 0.42, y: 2.95, z: 0.4 },
    ],
    '#152722',
    'rgba(247, 249, 247, 0.2)',
    1
  );

  // Right courtside player benches + racket bags & folded court towel accents
  for (const bz of [-3.6, 1.5]) {
    drawPolygon(
      ctx,
      project,
      [
        { x: 7.22, y: 0.005, z: bz - 0.06 },
        { x: 7.86, y: 0.005, z: bz - 0.06 },
        { x: 7.9, y: 0.005, z: bz + 2.25 },
        { x: 7.26, y: 0.005, z: bz + 2.25 },
      ],
      'rgba(5, 12, 10, 0.26)'
    );
    drawPolygon(
      ctx,
      project,
      [
        { x: 7.2, y: 0.46, z: bz },
        { x: 7.78, y: 0.46, z: bz },
        { x: 7.78, y: 0.46, z: bz + 2.15 },
        { x: 7.2, y: 0.46, z: bz + 2.15 },
      ],
      '#1A2E28',
      'rgba(255, 255, 255, 0.14)',
      1
    );
    // Backrest bar
    drawPolygon(
      ctx,
      project,
      [
        { x: 7.76, y: 0.46, z: bz },
        { x: 7.84, y: 0.88, z: bz },
        { x: 7.84, y: 0.88, z: bz + 2.15 },
        { x: 7.76, y: 0.46, z: bz + 2.15 },
      ],
      '#152621',
      'rgba(255, 255, 255, 0.1)',
      0.9
    );
    drawLine3D(ctx, project, { x: 7.26, y: 0, z: bz + 0.18 }, { x: 7.26, y: 0.46, z: bz + 0.18 }, railColor, 1.4);
    drawLine3D(ctx, project, { x: 7.26, y: 0, z: bz + 1.98 }, { x: 7.26, y: 0.46, z: bz + 1.98 }, railColor, 1.4);

    // Pro tennis tour bag resting beside bench
    drawPolygon(
      ctx,
      project,
      [
        { x: 7.3, y: 0.47, z: bz + 0.35 },
        { x: 7.72, y: 0.47, z: bz + 0.35 },
        { x: 7.72, y: 0.72, z: bz + 1.05 },
        { x: 7.3, y: 0.72, z: bz + 1.05 },
      ],
      '#121C19',
      'rgba(220, 242, 24, 0.32)',
      1
    );
    // Folded white tournament towel
    drawPolygon(
      ctx,
      project,
      [
        { x: 7.32, y: 0.48, z: bz + 1.38 },
        { x: 7.66, y: 0.48, z: bz + 1.38 },
        { x: 7.66, y: 0.54, z: bz + 1.78 },
        { x: 7.32, y: 0.54, z: bz + 1.78 },
      ],
      'rgba(242, 247, 244, 0.72)'
    );
  }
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
  const isCompact = width < 520;

  const project = buildCourtProjector(width, height, state);

  // 1. TopSpin-style night-session Grand Slam arena backdrop with stadium floodlight beams
  const horizonPt = project({ x: isFirstPerson ? cameraLookX : 0, y: 0, z: isFirstPerson ? 120 : 45 });
  const horizonY = horizonPt.visible ? horizonPt.y : height * (isFirstPerson ? 0.42 : 0.24);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(10, horizonY + 14));
  skyGrad.addColorStop(0, '#070D0C');
  skyGrad.addColorStop(0.54, '#101C19');
  skyGrad.addColorStop(1, '#1A2B26');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, Math.max(0, horizonY + 16));

  // Soft overhead stadium light glow (gentle atmospheric breathing)
  const lightPulse = 0.085 + Math.sin(animTimeMs * 0.0014) * 0.012;
  const lightGrad = ctx.createRadialGradient(
    width * 0.5,
    Math.max(10, horizonY * 0.32),
    width * 0.04,
    width * 0.5,
    Math.max(10, horizonY * 0.5),
    width * 0.66
  );
  lightGrad.addColorStop(0, `rgba(226, 248, 234, ${lightPulse})`);
  lightGrad.addColorStop(1, 'rgba(226, 248, 234, 0)');
  ctx.fillStyle = lightGrad;
  ctx.fillRect(0, 0, width, Math.max(0, horizonY + 16));

  // Broadcast floodlight towers + subtle volumetric light cones (pure low-alpha polygons, zero blur)
  const standsTopY = Math.max(0, horizonY - height * 0.17);
  const wallTopY = Math.max(0, horizonY - height * 0.078);
  if (standsTopY > 18) {
    const fixtureY = Math.max(10, standsTopY * 0.42);
    for (const fx of [0.2, 0.5, 0.8]) {
      const lx = width * fx;
      const coneGrad = ctx.createLinearGradient(lx, fixtureY, lx, horizonY + 8);
      coneGrad.addColorStop(0, 'rgba(235, 250, 240, 0.11)');
      coneGrad.addColorStop(0.6, 'rgba(225, 246, 232, 0.032)');
      coneGrad.addColorStop(1, 'rgba(225, 246, 232, 0)');
      ctx.beginPath();
      ctx.moveTo(lx - 18, fixtureY + 4);
      ctx.lineTo(lx + 18, fixtureY + 4);
      ctx.lineTo(lx + width * 0.14, horizonY + 8);
      ctx.lineTo(lx - width * 0.14, horizonY + 8);
      ctx.closePath();
      ctx.fillStyle = coneGrad;
      ctx.fill();

      fillRoundedRect(ctx, lx - 16, fixtureY, 32, 4, 2, 'rgba(242, 252, 246, 0.44)');
      fillRoundedRect(ctx, lx - 11, fixtureY + 1, 22, 2, 1, 'rgba(255, 255, 255, 0.82)');
    }
  }

  // Tiered Grand Slam stadium seating with subtle depth gradient & crisp spectator rows
  const standsH = Math.max(0, wallTopY - standsTopY + 2);
  const standsGrad = ctx.createLinearGradient(0, standsTopY, 0, wallTopY);
  standsGrad.addColorStop(0, '#0D1714');
  standsGrad.addColorStop(1, '#14231F');
  ctx.fillStyle = standsGrad;
  ctx.fillRect(0, standsTopY, width, standsH);

  if (standsH > 10) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.lineWidth = 1;
    const tiers = 4;
    for (let tier = 1; tier <= tiers; tier++) {
      const ty = standsTopY + (standsH * tier) / (tiers + 1);
      ctx.beginPath();
      ctx.moveTo(0, ty);
      ctx.lineTo(width, ty);
      ctx.stroke();

      // Subtle blurred-free spectator texture dashes across lower tiers
      if (tier >= 2) {
        ctx.fillStyle = tier % 2 === 0 ? 'rgba(220, 236, 226, 0.055)' : 'rgba(220, 242, 24, 0.04)';
        const step = isCompact ? 18 : 22;
        for (let sx = (tier * 9) % step; sx < width; sx += step) {
          ctx.fillRect(sx, ty - 2.5, 5, 2);
        }
      }
    }
  }

  // Far perimeter courtside tournament backwall
  const wallH = Math.max(0, horizonY - wallTopY);
  const wallGrad = ctx.createLinearGradient(0, wallTopY, 0, horizonY + 10);
  wallGrad.addColorStop(0, '#162A24');
  wallGrad.addColorStop(1, '#0F1F1B');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, wallTopY, width, wallH + 12);

  // Crisp top aluminum rail
  ctx.strokeStyle = 'rgba(247, 249, 247, 0.22)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, wallTopY);
  ctx.lineTo(width, wallTopY);
  ctx.stroke();

  if (wallH > 12) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.lineWidth = 1;
    const panels = 10;
    for (let p = 1; p < panels; p++) {
      const px = (width * p) / panels;
      ctx.beginPath();
      ctx.moveTo(px, wallTopY);
      ctx.lineTo(px, horizonY);
      ctx.stroke();
    }

    // Center court broadcast rail accent + subtle shot-clock housing on far wall
    const centerPt = project({ x: 0, y: 0, z: 18.8 });
    const brandX = centerPt.visible ? centerPt.x : width * 0.5;
    ctx.fillStyle = 'rgba(220, 242, 24, 0.24)';
    ctx.fillRect(brandX - width * 0.1, wallTopY + wallH * 0.44, width * 0.2, 2.2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(brandX - width * 0.1, wallTopY + wallH * 0.62, width * 0.2, 1);
  }

  // Outer court apron ground fill
  const apronGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  apronGrad.addColorStop(0, '#13241F');
  apronGrad.addColorStop(1, '#0C1613');
  ctx.fillStyle = apronGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // 2. Outer court surround polygon (tournament stadium deep slate-emerald)
  drawPolygon(
    ctx,
    project,
    [
      { x: -COURT.apronHalfWidth, y: 0, z: COURT.apronHalfLength },
      { x: COURT.apronHalfWidth, y: 0, z: COURT.apronHalfLength },
      { x: COURT.apronHalfWidth, y: 0, z: -COURT.apronHalfLength },
      { x: -COURT.apronHalfWidth, y: 0, z: -COURT.apronHalfLength },
    ],
    '#162B25'
  );

  // 3. Main playing court surface with realistic TopSpin hard-court lighting sheen
  const courtGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  courtGrad.addColorStop(0, '#1B4B39');
  courtGrad.addColorStop(0.52, '#225D48');
  courtGrad.addColorStop(1, '#1A4837');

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

  const singlesGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  singlesGrad.addColorStop(0, '#1F5743');
  singlesGrad.addColorStop(0.48, '#286C53');
  singlesGrad.addColorStop(1, '#1E5440');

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

  // Subtle floodlight specular reflection sheen across the center acrylic surface
  const sheenPt = project({ x: 0, y: 0, z: 2.5 });
  if (sheenPt.visible) {
    const sheenGrad = ctx.createRadialGradient(
      sheenPt.x,
      sheenPt.y,
      width * 0.02,
      sheenPt.x,
      sheenPt.y,
      width * 0.48
    );
    sheenGrad.addColorStop(0, 'rgba(220, 248, 232, 0.095)');
    sheenGrad.addColorStop(0.55, 'rgba(220, 248, 232, 0.028)');
    sheenGrad.addColorStop(1, 'rgba(220, 248, 232, 0)');
    drawPolygon(
      ctx,
      project,
      [
        { x: -COURT.doublesHalfWidth, y: 0.001, z: COURT.halfLength },
        { x: COURT.doublesHalfWidth, y: 0.001, z: COURT.halfLength },
        { x: COURT.doublesHalfWidth, y: 0.001, z: -COURT.halfLength },
        { x: -COURT.doublesHalfWidth, y: 0.001, z: -COURT.halfLength },
      ],
      sheenGrad
    );
  }

  // Deterministic authentic Grand Slam hard-court baseline wear patches (lightweight, zero flicker)
  const wearSpots = [
    { x: 0, z: -11.6, rx: 1.9, rz: 0.85 },
    { x: -3.2, z: -11.7, rx: 1.15, rz: 0.65 },
    { x: 3.2, z: -11.7, rx: 1.15, rz: 0.65 },
    { x: 0, z: 11.6, rx: 1.9, rz: 0.85 },
    { x: -3.1, z: 11.7, rx: 1.1, rz: 0.6 },
    { x: 3.1, z: 11.7, rx: 1.1, rz: 0.6 },
  ];
  ctx.save();
  ctx.fillStyle = 'rgba(180, 218, 198, 0.042)';
  for (const spot of wearSpots) {
    const sp = project({ x: spot.x, y: 0.002, z: spot.z });
    if (!sp.visible) continue;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, Math.max(6, sp.scale * spot.rx), Math.max(2, sp.scale * spot.rz * 0.34), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Subtle dark architectural bevel framing the playing surface against the outer surround
  drawLine3D(ctx, project, { x: -COURT.doublesHalfWidth - 0.08, y: 0.001, z: COURT.halfLength + 0.08 }, { x: COURT.doublesHalfWidth + 0.08, y: 0.001, z: COURT.halfLength + 0.08 }, 'rgba(5, 14, 11, 0.35)', 1.5);
  drawLine3D(ctx, project, { x: -COURT.doublesHalfWidth - 0.08, y: 0.001, z: -COURT.halfLength - 0.08 }, { x: COURT.doublesHalfWidth + 0.08, y: 0.001, z: -COURT.halfLength - 0.08 }, 'rgba(5, 14, 11, 0.38)', 2.0);
  drawLine3D(ctx, project, { x: -COURT.doublesHalfWidth - 0.08, y: 0.001, z: COURT.halfLength + 0.08 }, { x: -COURT.doublesHalfWidth - 0.08, y: 0.001, z: -COURT.halfLength - 0.08 }, 'rgba(5, 14, 11, 0.32)', 1.5);
  drawLine3D(ctx, project, { x: COURT.doublesHalfWidth + 0.08, y: 0.001, z: COURT.halfLength + 0.08 }, { x: COURT.doublesHalfWidth + 0.08, y: 0.001, z: -COURT.halfLength - 0.08 }, 'rgba(5, 14, 11, 0.32)', 1.5);

  // Fading hard-court shoe skid marks left behind during wide slides
  if (state.skidMarks && state.skidMarks.length > 0) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const mark of state.skidMarks) {
      const life = Math.max(0, 1 - mark.ageMs / mark.maxAgeMs);
      if (life <= 0) continue;
      const seg = project.segment(
        { x: mark.x1, y: 0.004, z: mark.z1 },
        { x: mark.x2, y: 0.004, z: mark.z2 }
      );
      if (!seg) continue;
      const [p0, p1] = seg;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle = `rgba(220, 238, 232, ${life * 0.2})`;
      ctx.lineWidth = Math.max(1.2, Math.min(3.4, p1.scale * 0.05));
      ctx.stroke();
    }
    ctx.restore();
  }

  // Ground shadow cast by tennis net
  drawPolygon(
    ctx,
    project,
    [
      { x: -COURT.netPostX, y: 0.003, z: 0 },
      { x: COURT.netPostX, y: 0.003, z: 0 },
      { x: COURT.netPostX, y: 0.003, z: 0.72 },
      { x: -COURT.netPostX, y: 0.003, z: 0.72 },
    ],
    'rgba(5, 14, 11, 0.3)'
  );

  drawCourtsideFurniture(ctx, project);

  // 4. Interactive tappable court sections (ZERO text/stats — lowest-error direction stands out visually!)
  const interactiveZones = computeInteractiveCourtZones(width, height, state);
  const labelMap = new Map<string, CourtZoneLabelInfo>(
    (state.zoneLabels ?? []).map((item) => [item.id, item])
  );
  const zonePulse = 0.5 + 0.5 * Math.sin(animTimeMs * 0.0068);

  if (interactiveZones.length > 0) {
    const isServe = interactiveZones[0].kind === 'serve';
    const activeId = isServe ? state.activeServeTarget : state.highlightDirection;
    const hasHover = Boolean(activeId);

    interactiveZones.forEach((zone) => {
      const info = labelMap.get(zone.id);
      const isSafest = Boolean(info?.isSafest);
      const isSelected = activeId === zone.id;
      const dimmed = hasHover && !isSelected;

      // Court surface highlight section: lowest-error direction glows boldly in optic lime
      ctx.beginPath();
      ctx.moveTo(zone.polygon[0].x, zone.polygon[0].y);
      for (let i = 1; i < zone.polygon.length; i++) {
        ctx.lineTo(zone.polygon[i].x, zone.polygon[i].y);
      }
      ctx.closePath();

      if (isSelected) {
        ctx.fillStyle = isSafest ? 'rgba(220, 242, 24, 0.44)' : 'rgba(220, 242, 24, 0.32)';
        ctx.strokeStyle = 'rgba(220, 242, 24, 0.98)';
        ctx.lineWidth = 2.8;
      } else if (isSafest) {
        ctx.fillStyle = dimmed
          ? 'rgba(220, 242, 24, 0.14)'
          : `rgba(220, 242, 24, ${0.24 + zonePulse * 0.11})`;
        ctx.strokeStyle = dimmed
          ? 'rgba(220, 242, 24, 0.45)'
          : `rgba(220, 242, 24, ${0.82 + zonePulse * 0.18})`;
        ctx.lineWidth = dimmed ? 1.8 : 2.6;
      } else {
        ctx.fillStyle = dimmed
          ? 'rgba(235, 248, 242, 0.04)'
          : `rgba(235, 248, 242, ${0.09 + zonePulse * 0.03})`;
        ctx.strokeStyle = dimmed
          ? 'rgba(235, 248, 242, 0.18)'
          : 'rgba(235, 248, 242, 0.44)';
        ctx.lineWidth = 1.4;
      }
      ctx.fill();
      ctx.stroke();

      // Subtle crisp pulsing target beacon ring inside the lowest-error court section so it stands out cleanly
      if (isSafest && !dimmed) {
        const ringR = (isCompact ? 11 : 14) + zonePulse * 4.5;
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(zone.center.x, zone.center.y, ringR, ringR * 0.42, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.55 + zonePulse * 0.35})`;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(zone.center.x, zone.center.y, ringR * 0.45, ringR * 0.19, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#DCF218';
        ctx.fill();
        ctx.restore();
      }

      // Directional trajectory arrow originating from user to far court section
      const strokeColor = isSelected
        ? 'rgba(220, 242, 24, 0.98)'
        : isSafest
          ? dimmed
            ? 'rgba(220, 242, 24, 0.46)'
            : 'rgba(220, 242, 24, 0.96)'
          : dimmed
            ? 'rgba(255, 255, 255, 0.18)'
            : 'rgba(238, 248, 242, 0.56)';
      ctx.save();
      if (!isSafest || dimmed) {
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -(animTimeMs * 0.032) % 24;
      } else {
        ctx.setLineDash([12, 4]);
        ctx.lineDashOffset = -(animTimeMs * 0.044) % 32;
      }
      ctx.beginPath();
      ctx.moveTo(zone.origin.x, zone.origin.y);
      ctx.lineTo(zone.arrowTip.x, zone.arrowTip.y);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = isSelected ? 3.2 : isSafest ? 2.9 : 1.75;
      ctx.stroke();
      ctx.restore();
      drawArrowhead(
        ctx,
        zone.origin.x,
        zone.origin.y,
        zone.arrowTip.x,
        zone.arrowTip.y,
        isSelected ? 11.5 : isSafest ? 10.5 : 8,
        strokeColor
      );
    });
  }

  // 5. Crisp white ITF court lines
  const lineColor = 'rgba(247, 249, 247, 0.93)';
  const baseW = Math.max(1.2, width * 0.0017);

  drawLine3D(ctx, project, { x: -COURT.doublesHalfWidth, y: 0, z: COURT.halfLength }, { x: COURT.doublesHalfWidth, y: 0, z: COURT.halfLength }, lineColor, baseW * 0.95);
  drawLine3D(ctx, project, { x: -COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength }, { x: COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength }, lineColor, baseW * 1.55);
  drawLine3D(ctx, project, { x: -COURT.doublesHalfWidth, y: 0, z: COURT.halfLength }, { x: -COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength }, 'rgba(247, 249, 247, 0.78)', baseW);
  drawLine3D(ctx, project, { x: COURT.doublesHalfWidth, y: 0, z: COURT.halfLength }, { x: COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength }, 'rgba(247, 249, 247, 0.78)', baseW);
  drawLine3D(ctx, project, { x: -COURT.singlesHalfWidth, y: 0, z: COURT.halfLength }, { x: -COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength }, lineColor, baseW * 1.15);
  drawLine3D(ctx, project, { x: COURT.singlesHalfWidth, y: 0, z: COURT.halfLength }, { x: COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength }, lineColor, baseW * 1.15);
  drawLine3D(ctx, project, { x: -COURT.singlesHalfWidth, y: 0, z: COURT.serviceLine }, { x: COURT.singlesHalfWidth, y: 0, z: COURT.serviceLine }, lineColor, baseW);
  drawLine3D(ctx, project, { x: -COURT.singlesHalfWidth, y: 0, z: -COURT.serviceLine }, { x: COURT.singlesHalfWidth, y: 0, z: -COURT.serviceLine }, lineColor, baseW * 1.25);
  drawLine3D(ctx, project, { x: 0, y: 0, z: COURT.serviceLine }, { x: 0, y: 0, z: -COURT.serviceLine }, lineColor, baseW * 1.1);
  drawLine3D(ctx, project, { x: 0, y: 0, z: COURT.halfLength }, { x: 0, y: 0, z: COURT.halfLength - 0.35 }, lineColor, baseW);
  drawLine3D(ctx, project, { x: 0, y: 0, z: -COURT.halfLength }, { x: 0, y: 0, z: -COURT.halfLength + 0.42 }, lineColor, baseW * 1.3);

  // 6. Expanding court bounce mark
  if (state.bounceMark && state.bounceMark.ageMs < 950) {
    const bp = project({ x: state.bounceMark.x, y: 0.01, z: state.bounceMark.z });
    if (bp.visible) {
      const progress = state.bounceMark.ageMs / 950;
      const easeOut = 1 - Math.pow(1 - progress, 2);
      const radius = Math.max(4.5, bp.scale * (0.14 + easeOut * 0.52));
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

  // Lightweight court dust & bounce skid particles (far side)
  const drawParticles = (filterFar: boolean) => {
    if (!state.particles || state.particles.length === 0) return;
    ctx.save();
    for (const p of state.particles) {
      if ((p.z > 0) !== filterFar) continue;
      const pt = project({ x: p.x, y: Math.max(0.01, p.y), z: p.z });
      if (!pt.visible) continue;
      const life = 1 - p.ageMs / p.maxAgeMs;
      if (life <= 0) continue;
      const r = Math.max(1.2, Math.min(5.5, pt.scale * p.size * life));
      ctx.globalAlpha = life * 0.65;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  drawParticles(true);

  // 7. Far AI opponent (with smooth dynamic sliding & scrambling)
  drawAthletePlayer(
    ctx,
    project,
    state.aiPos,
    state.aiVel ?? { vx: 0, vz: 0 },
    false,
    state.aiSwingProgress,
    state.aiServeTossProgress ?? 0,
    state.aiServeJump ?? 0,
    state.aiSplitStep ?? 0,
    state.ball ? state.ball.x : null,
    state.aiHandedness ?? 'Right-handed',
    getOpponentKit(state.opponentId),
    animTimeMs,
    state.aiSlide,
    state.aiScramble ?? 0,
    state.aiStridePhase
  );

  // AI serve toss ball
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

  // Impact shockwave flash helper (fast crisp ring + 6 spark streaks)
  const drawHitFlash = (filterFar: boolean) => {
    const hf = state.hitFlash;
    if (!hf || hf.ageMs >= hf.maxAgeMs) return;
    if ((hf.z > 0) !== filterFar) return;
    const pt = project({ x: hf.x, y: hf.y, z: hf.z });
    if (!pt.visible) return;

    const u = hf.ageMs / hf.maxAgeMs;
    const ease = 1 - Math.pow(1 - u, 2);
    const alpha = 1 - u;
    const ringR = Math.max(8, Math.min(isFirstPerson ? 64 : 38, pt.scale * (0.14 + ease * 0.44)));

    ctx.save();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = hf.isPlayer
      ? `rgba(220, 242, 24, ${alpha * 0.85})`
      : `rgba(255, 255, 255, ${alpha * 0.72})`;
    ctx.lineWidth = Math.max(1.5, 3 * alpha);
    ctx.stroke();

    // 6 crisp radial speed sparks
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.65})`;
    ctx.lineWidth = Math.max(1, 1.8 * alpha);
    ctx.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + 0.35;
      const r0 = ringR * 0.68;
      const r1 = ringR * 1.25;
      ctx.beginPath();
      ctx.moveTo(pt.x + Math.cos(a) * r0, pt.y + Math.sin(a) * r0);
      ctx.lineTo(pt.x + Math.cos(a) * r1, pt.y + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawHitFlash(true);

  // 8. Ball & spinning seam + speed-scaled trail
  const drawBallAndTrail = (filterFar: boolean) => {
    if (!state.ball) return;
    const isFar = state.ball.z > 0;
    if (isFar !== filterFar) return;

    const speedNorm = Math.max(0, Math.min(1, ((state.ballSpeedMph ?? 80) - 60) / 75));

    const shadow = project({ x: state.ball.x, y: 0.01, z: state.ball.z });
    if (shadow.visible) {
      const heightFade = Math.max(0.2, 1 - state.ball.y * 0.16);
      const sr = Math.max(2.2, shadow.scale * 0.092 * heightFade);
      ctx.beginPath();
      ctx.ellipse(shadow.x, shadow.y, sr * 1.28, sr * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(5, 12, 9, ${0.44 * heightFade})`;
      ctx.fill();
    }

    if (state.ballTrail.length > 1) {
      for (let i = 1; i < state.ballTrail.length; i++) {
        const seg = project.segment(state.ballTrail[i - 1], state.ballTrail[i]);
        if (!seg) continue;
        const [p0, p1] = seg;
        const frac = i / state.ballTrail.length;
        const widthMult = 0.074 + speedNorm * 0.03;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = `rgba(220, 242, 24, ${frac * (0.5 + speedNorm * 0.26)})`;
        ctx.lineWidth = Math.max(1.1, Math.min(isFirstPerson ? 18 : 11, p1.scale * widthMult * frac));
        ctx.lineCap = 'round';
        ctx.stroke();

        // Crisp hot-white inner core streak on fast serves & drives to really feel ball velocity
        if (speedNorm > 0.3 && frac > 0.38) {
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = `rgba(255, 255, 255, ${(frac - 0.35) * (0.35 + speedNorm * 0.45)})`;
          ctx.lineWidth = Math.max(0.9, Math.min(isFirstPerson ? 7 : 4, p1.scale * 0.032 * frac));
          ctx.stroke();
        }
      }
    }

    const bp = project(state.ball);
    if (bp.visible) {
      const r = Math.max(
        3.2,
        Math.min(isFirstPerson ? 24 : 13.5, bp.scale * (isFirstPerson ? 0.06 : 0.075))
      );

      ctx.beginPath();
      ctx.arc(bp.x, bp.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#DCF218';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(bp.x, bp.y, r, 0.15, Math.PI * 0.92);
      ctx.fillStyle = 'rgba(138, 162, 12, 0.36)';
      ctx.fill();

      // Animated rotating tennis ball seam showing real spin in flight!
      if (r >= 5.2) {
        const spinAngle = animTimeMs * (0.015 + speedNorm * 0.018);
        ctx.save();
        ctx.translate(bp.x, bp.y);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.rotate(spinAngle);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
        ctx.lineWidth = Math.max(0.85, r * 0.1);
        ctx.beginPath();
        ctx.arc(-r * 0.65, 0, r * 0.78, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(r * 0.65, 0, r * 0.78, Math.PI * 0.55, Math.PI * 1.45);
        ctx.stroke();
        ctx.restore();
      }

      ctx.beginPath();
      ctx.arc(bp.x - r * 0.28, bp.y - r * 0.28, r * 0.33, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.fill();
    }
  };

  drawBallAndTrail(true);

  // 9. Pro Tournament Tennis Net with subtle animated net-cord ripple
  const meshCols = 26;
  const rippleAge = state.netRippleAgeMs ?? null;
  const rippleAmp =
    rippleAge !== null && rippleAge < 480
      ? Math.sin((rippleAge / 480) * Math.PI * 4) * (1 - rippleAge / 480) * 0.032
      : 0;
  const getNetSagY = (wx: number) => {
    const base =
      COURT.netHeightCenter +
      (COURT.netHeightPost - COURT.netHeightCenter) * Math.pow(Math.abs(wx) / COURT.netPostX, 2);
    if (rippleAmp === 0) return base;
    return base + rippleAmp * Math.cos((wx / COURT.netPostX) * Math.PI * 1.5);
  };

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

  for (let i = 1; i < meshCols; i++) {
    const wx = -COURT.netPostX + (i / meshCols) * (COURT.netPostX * 2);
    drawLine3D(ctx, project, { x: wx, y: 0, z: 0 }, { x: wx, y: getNetSagY(wx), z: 0 }, 'rgba(255, 255, 255, 0.13)', 0.75);
  }

  for (let hFrac = 0.25; hFrac < 0.95; hFrac += 0.25) {
    drawLine3D(ctx, project, { x: -COURT.netPostX, y: COURT.netHeightPost * hFrac, z: 0 }, { x: COURT.netPostX, y: COURT.netHeightPost * hFrac, z: 0 }, 'rgba(255, 255, 255, 0.13)', 0.75);
  }

  // Center strap + metallic ground anchor buckle
  drawLine3D(ctx, project, { x: 0, y: 0, z: 0 }, { x: 0, y: getNetSagY(0), z: 0 }, 'rgba(248, 250, 248, 0.92)', 2.3);
  const strapBase = project({ x: 0, y: 0.04, z: 0 });
  if (strapBase.visible) {
    ctx.fillStyle = '#CFD8D2';
    ctx.fillRect(strapBase.x - 2.4, strapBase.y - 2, 4.8, 3);
  }

  // Singles sticks supporting the net along the singles sidelines
  for (const sx of [-COURT.singlesHalfWidth - 0.91, COURT.singlesHalfWidth + 0.91]) {
    drawLine3D(ctx, project, { x: sx, y: 0, z: 0 }, { x: sx, y: getNetSagY(sx), z: 0 }, 'rgba(232, 240, 236, 0.45)', 1.3);
  }

  const tapeWidth = Math.max(2.5, width * 0.0031);
  for (let i = 0; i < meshCols; i++) {
    const x0 = -COURT.netPostX + (i / meshCols) * (COURT.netPostX * 2);
    const x1 = -COURT.netPostX + ((i + 1) / meshCols) * (COURT.netPostX * 2);
    drawLine3D(ctx, project, { x: x0, y: getNetSagY(x0) - 0.032, z: 0 }, { x: x1, y: getNetSagY(x1) - 0.032, z: 0 }, 'rgba(10, 16, 14, 0.5)', tapeWidth * 0.65);
    drawLine3D(ctx, project, { x: x0, y: getNetSagY(x0), z: 0 }, { x: x1, y: getNetSagY(x1), z: 0 }, '#F7F9F7', tapeWidth);
  }

  // Steel net posts with base collars & tension winch crank on left post
  const postWidth = Math.max(3.4, width * 0.0046);
  for (const postX of [-COURT.netPostX, COURT.netPostX]) {
    drawLine3D(ctx, project, { x: postX, y: 0, z: 0 }, { x: postX, y: COURT.netHeightPost + 0.03, z: 0 }, '#0E1614', postWidth);
    drawLine3D(ctx, project, { x: postX, y: 0, z: 0 }, { x: postX, y: 0.08, z: 0 }, 'rgba(200, 214, 206, 0.5)', postWidth * 1.35);
    drawLine3D(ctx, project, { x: postX, y: COURT.netHeightPost, z: 0 }, { x: postX, y: COURT.netHeightPost + 0.055, z: 0 }, 'rgba(235, 242, 238, 0.72)', postWidth * 0.85);
  }
  drawLine3D(
    ctx,
    project,
    { x: -COURT.netPostX, y: COURT.netHeightPost - 0.14, z: 0 },
    { x: -COURT.netPostX - 0.14, y: COURT.netHeightPost - 0.2, z: 0 },
    'rgba(220, 232, 226, 0.65)',
    1.6
  );

  // 10. Near-side particles, impact flash, and ball
  drawParticles(false);
  drawHitFlash(false);
  drawBallAndTrail(false);

  // 11. Near user: True First-Person shows ONLY the detailed pro racquet; Follow/Fixed show full athlete
  if (isFirstPerson) {
    drawFirstPersonProRacket(ctx, width, height, state, animTimeMs);
  } else {
    const nearKit = state.playerRacket
      ? {
          ...NEAR_PLAYER_KIT,
          racketFrame: state.playerRacket.framePrimary,
          racketAccent: state.playerRacket.accent,
        }
      : NEAR_PLAYER_KIT;
    drawAthletePlayer(
      ctx,
      project,
      state.playerPos,
      state.playerVel ?? { vx: 0, vz: 0 },
      true,
      state.playerSwingProgress,
      0,
      0,
      state.playerSplitStep ?? 0,
      state.ball ? state.ball.x : null,
      'Right-handed',
      nearKit,
      animTimeMs,
      state.playerSlide,
      state.playerScramble ?? 0,
      state.playerStridePhase
    );
  }

  ctx.restore();
}
