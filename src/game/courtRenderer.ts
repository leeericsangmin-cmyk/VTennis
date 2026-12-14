import type {
  CameraMode,
  CourtRenderState,
  CourtSide,
  CourtZoneLabelInfo,
  ServeZone,
  ShotDirection,
  SlideState,
  SportsmanshipState,
  Vec3,
} from '../types/tennis';
import { COURT, COURT_LEVEL_CAMERA, createProjector } from './projection';
import { resolveShotDirectionGeometry } from './engine';
import { COURT_SURFACE_PRESETS, resolveCourtPalette } from '../data/courtSurfaces';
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

interface PlayerKitPalette {
  skin: string;
  skinShadow: string;
  hair: string;
  hairStyle?: AnimeHairStyle;
  eyeColor?: string;
  bandanaTails?: boolean;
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
  skin: '#DFB08C',
  skinShadow: '#BA8763',
  hair: '#1A2120',
  hairStyle: 'spiky',
  eyeColor: '#1E6248',
  bandanaTails: true,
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
    skin: '#DAA884',
    skinShadow: '#B4805C',
    hair: '#221E1C',
    hairStyle: 'swept',
    eyeColor: '#2A5A8C',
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
    skin: '#E4BA95',
    skinShadow: '#BE916C',
    hair: '#17191E',
    hairStyle: 'spiky',
    eyeColor: '#9E2A32',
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
    skin: '#E6BC9B',
    skinShadow: '#C29371',
    hair: '#6B4F35',
    hairStyle: 'swept',
    eyeColor: '#2B6AA3',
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
    skin: '#C89067',
    skinShadow: '#9F6A44',
    hair: '#1B1715',
    hairStyle: 'long',
    eyeColor: '#7C4124',
    bandanaTails: true,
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
    skin: '#946143',
    skinShadow: '#6E432B',
    hair: '#161414',
    hairStyle: 'undercut',
    eyeColor: '#9B7628',
    bandanaTails: true,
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

export interface StandsSurfaceBoardRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes the screen rectangle of the interactive Court Surface selector mounted
 * directly inside the spectator stands above the far court.
 */
export function computeStandsSurfaceBoardRect(
  width: number,
  height: number,
  state: CourtRenderState
): StandsSurfaceBoardRect | null {
  if (state.sportsmanshipState) return null;

  const cameraMode: CameraMode = state.cameraMode ?? (state.followCamera ? 'follow' : 'fixed');
  const isFirstPerson = cameraMode === 'first_person';
  const cameraLookX = state.cameraLookX ?? 0;
  const project = buildCourtProjector(width, height, state);

  const horizonPt = project({ x: isFirstPerson ? cameraLookX : 0, y: 0, z: isFirstPerson ? 120 : 45 });
  const rawHorizonY = horizonPt.visible ? horizonPt.y : height * (isFirstPerson ? 0.42 : 0.24);
  const horizonY = Math.max(0, Math.min(height, rawHorizonY));
  const standsTopY = Math.max(0, horizonY - height * 0.17);
  const wallTopY = Math.max(0, horizonY - height * 0.078);
  const standsH = wallTopY - standsTopY;

  if (standsTopY > height * 0.72 || standsH < 14) return null;

  const isCompact = width < 560;
  const boardW = isCompact ? 132 : 174;
  const boardH = isCompact ? 30 : 34;
  const rightMargin = isCompact ? 10 : 18;
  const x = Math.max(8, width - boardW - rightMargin);

  const minTopY = isCompact ? 54 : 58;
  const standsMidY = standsTopY + standsH * 0.5;
  const preferredY =
    isCompact && state.boxGuideText
      ? Math.max(minTopY, standsTopY + 3)
      : standsMidY - boardH * 0.5;
  const maxTopY = Math.max(minTopY, wallTopY - boardH - 3);
  const y = Math.max(minTopY, Math.min(maxTopY, preferredY));

  return { x, y, width: boardW, height: boardH };
}

/**
 * Computes the screen rectangle of the in-game surface guide callout positioned
 * directly above the spectator-seats surface toggle (or cleanly to its left if
 * top HUD headroom is tight in Fixed/Follow camera on short screens).
 */
function computeSurfaceGuideCalloutRect(
  width: number,
  boardRect: StandsSurfaceBoardRect,
  text: string
): { x: number; y: number; width: number; height: number; placement: 'top' | 'left'; label: string } {
  const isCompact = width < 520;
  const label = isCompact && text.length > 30 ? 'Try switching courts to change play' : text;
  const approxCharW = isCompact ? 6.6 : 7.4;
  const padX = isCompact ? 12 : 16;
  const maxW = Math.min(width - 20, isCompact ? 248 : 340);
  const boxW = Math.min(maxW, Math.max(boardRect.width + 12, Math.ceil(label.length * approxCharW) + padX * 2));
  const boxH = isCompact ? 32 : 36;
  const gapY = isCompact ? 22 : 26;
  const minTopHudY = isCompact ? 50 : 54;

  // Prefer placing directly above the surface toggle, right-aligned cleanly within the viewport
  const topY = boardRect.y - gapY - boxH;
  if (topY >= minTopHudY) {
    const rightAlignedX = boardRect.x + boardRect.width - boxW;
    const x = Math.max(10, Math.min(width - boxW - 10, rightAlignedX));
    return { x, y: topY, width: boxW, height: boxH, placement: 'top', label };
  }

  // Fallback when Fixed/Follow camera puts the stands right beneath the top HUD: place to the left
  const gapX = 22;
  const leftX = Math.max(10, boardRect.x - gapX - boxW);
  const y = Math.max(minTopHudY, boardRect.y + (boardRect.height - boxH) * 0.5);
  return { x: leftX, y, width: boxW, height: boxH, placement: 'left', label };
}

/**
 * Generous pointer hit-test (>= 50px touch target) for the spectator-seats Court Surface board
 * and its active in-game guide callout above it.
 */
export function hitTestStandsSurfaceBoard(
  px: number,
  py: number,
  width: number,
  height: number,
  state: CourtRenderState
): boolean {
  const rect = computeStandsSurfaceBoardRect(width, height, state);
  if (!rect) return false;
  const pad = 10;
  const hitBoard =
    px >= rect.x - pad &&
    px <= rect.x + rect.width + pad &&
    py >= rect.y - pad &&
    py <= rect.y + rect.height + pad;
  if (hitBoard) return true;

  if (state.surfaceGuideText) {
    const guideRect = computeSurfaceGuideCalloutRect(width, rect, state.surfaceGuideText);
    if (
      px >= guideRect.x - 6 &&
      px <= guideRect.x + guideRect.width + 6 &&
      py >= guideRect.y - 6 &&
      py <= guideRect.y + guideRect.height + 6
    ) {
      return true;
    }
  }

  return false;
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
  ctx.save();
  ctx.translate(footX, footY);
  if (Math.abs(tiltRad) > 0.01) {
    ctx.rotate(tiltRad);
  }
  drawAnimeShoe(
    ctx,
    0,
    -h * 0.016,
    h,
    facingDir,
    isBackFoot ? kit.shortsShadow : kit.shoe,
    kit.shoeAccent,
    getAnimeInkWidth(h, 0.9)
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
  stridePhaseRad?: number,
  sportsmanship?: SportsmanshipState | null
) {
  const ground = project({ x: pos.x, y: 0, z: pos.z });
  const headTop = project({ x: pos.x, y: 1.82, z: pos.z });
  if (!ground.visible || !headTop.visible) return;

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const smoothstep = (e0: number, e1: number, x: number) => {
    const t = clamp01((x - e0) / Math.max(1e-5, e1 - e0));
    return t * t * (3 - 2 * t);
  };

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

  // Authentic multi-stage serve kinematics:
  // 0.00..0.28: Down-together & toss release
  // 0.28..0.64: Deep knee bend + coiled Trophy Position (tossing arm skyward, racquet cocked upright)
  // 0.64..0.88: Explosive leg uncoil + racquet drop ("scratch the back")
  // 0.88..1.00: Launch jump + full overhead reach into contact
  const tossActive = serveTossProgress > 0.01;
  const serveKneeBend = tossActive
    ? smoothstep(0.18, 0.56, serveTossProgress) * (1 - smoothstep(0.68, 0.92, serveTossProgress))
    : 0;
  const servePreJumpLift = tossActive ? smoothstep(0.82, 1.0, serveTossProgress) * h * 0.075 : 0;
  const serveTrophyCoil = tossActive
    ? smoothstep(0.24, 0.58, serveTossProgress) * (1 - smoothstep(0.76, 0.94, serveTossProgress))
    : 0;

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

  const isGreeting = !isNearPlayer && sportsmanship?.mode === 'greeting';
  const isHugging = !isNearPlayer && sportsmanship?.mode === 'hug';
  const hugProgress = isHugging && sportsmanship ? sportsmanship.progress : 0;
  const hugEmbrace = isHugging
    ? smoothstep(0.32, 0.62, hugProgress) * (1 - smoothstep(0.88, 1.0, hugProgress))
    : 0;

  const tossCrouch = serveKneeBend * h * 0.092;
  const serveJumpLift =
    serveJumpProgress > 0.01 ? Math.sin(serveJumpProgress * Math.PI) * h * 0.145 : 0;
  const splitHopLift =
    splitStepProgress > 0.01 ? Math.sin(splitStepProgress * Math.PI) * h * 0.044 : 0;
  const airborneLift = Math.max(serveJumpLift, servePreJumpLift, splitHopLift);

  // Smoothly eased lunge-slide crouch & athletic sprint lean (compact, well-proportioned)
  const slideDrop = slideEase * h * 0.072;
  const scrambleDrop = scrambleEase * (1 - slideEase * 0.55) * h * 0.038;
  const hugLeanDrop = hugEmbrace * h * 0.025;
  const verticalBob =
    Math.abs(strideSin) * h * 0.018 + idlePulse + tossCrouch + slideDrop + scrambleDrop + hugLeanDrop - airborneLift;
  const sprintLean = moveDirSmooth * effectiveStrideBlend * h * (0.062 + scrambleEase * 0.028);
  const slideLean = slideDir * slideEase * h * 0.088;
  const swingTwistX = isSwinging
    ? activeSwingSide * (0.06 - hitPhase * 0.115) * h
    : tossActive
      ? domHandScreenSign * (serveTrophyCoil * 0.062 - smoothstep(0.74, 1.0, serveTossProgress) * 0.03) * h
      : isGreeting && sportsmanship
        ? Math.sin(sportsmanship.progress * Math.PI * 2) * h * 0.012
        : 0;
  const torsoShiftX = sprintLean + slideLean + swingTwistX;

  const baseX = ground.x;
  const groundY = ground.y;
  const baseY = groundY - airborneLift;

  const hipY = baseY - h * 0.48 + verticalBob;
  const waistY = baseY - h * 0.56 + verticalBob;
  const shoulderY = baseY - h * 0.77 + verticalBob;
  const neckY = baseY - h * 0.81 + verticalBob;
  const tossHeadTiltLift = tossActive
    ? smoothstep(0.14, 0.58, serveTossProgress) * (1 - smoothstep(0.86, 1.0, serveTossProgress)) * h * 0.014
    : 0;
  const headY = baseY - h * 0.895 + verticalBob - tossHeadTiltLift;

  // Gaze tracking horizontally toward the ball (or warm eye-contact during net sportsmanship)
  const gazeOffset =
    isGreeting || isHugging
      ? 0
      : !isNearPlayer && ballX !== null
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

  // Deep Trophy Position pinpoint knee flex during serve loading phase
  if (serveKneeBend > 0.01) {
    const bendPush = serveKneeBend * h * 0.055;
    leftKneeX -= domHandScreenSign * bendPush * 0.65;
    rightKneeX -= domHandScreenSign * bendPush * 0.65;
    leftKneeY += serveKneeBend * h * 0.032;
    rightKneeY += serveKneeBend * h * 0.032;
    // Pinpoint back foot draws slightly closer to front foot at peak trophy load
    if (domHandScreenSign > 0) {
      rightFootX = lerp(rightFootX, baseX + h * 0.06, serveKneeBend * 0.55);
      rightShoeTilt = -0.18 * serveKneeBend;
    } else {
      leftFootX = lerp(leftFootX, baseX - h * 0.06, serveKneeBend * 0.55);
      leftShoeTilt = 0.18 * serveKneeBend;
    }
  }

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

  const animeInk = getAnimeInkWidth(h, 0.95);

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
    const skinBase = isShaded ? kit.skinShadow : kit.skin;
    const skinDeepShadow = isShaded ? 'rgba(22, 14, 10, 0.26)' : kit.skinShadow;
    const bulgeSide: 1 | -1 = footDir >= 0 ? 1 : -1;

    // Sculpted anime quadriceps & thigh musculature
    drawAnimeLimb(ctx, hx, hipY + h * 0.02, kx, ky, h * 0.056, h * 0.039, {
      baseColor: skinBase,
      shadowColor: skinDeepShadow,
      inkWidth: animeInk,
      muscleProfile: 'thigh',
      bulgeSide,
      shadowSide: 1,
      muscleLines: h > 52,
    });

    // Subtle patella / kneecap contour
    drawAnimeJointDetail(ctx, kx, ky, h * 0.038, kit.skinShadow, animeInk, bulgeSide);

    // Sculpted gastrocnemius calf tapering cleanly to ankle
    const sockTopX = kx + (fx - kx) * 0.66;
    const sockTopY = ky + (fy - ky) * 0.66;
    drawAnimeLimb(ctx, kx, ky, sockTopX, sockTopY, h * 0.038, h * 0.025, {
      baseColor: skinBase,
      shadowColor: skinDeepShadow,
      inkWidth: animeInk,
      muscleProfile: 'calf',
      bulgeSide,
      shadowSide: 1,
      muscleLines: h > 52,
    });

    // Ribbed athletic crew sock with twin sporty stripes
    drawAnimeSock(
      ctx,
      sockTopX,
      sockTopY,
      fx,
      fy - h * 0.015,
      h * 0.0265,
      h * 0.0225,
      isShaded ? '#D6DFDA' : '#F6F9F7',
      isShaded ? kit.shortsShadow : kit.jerseyTrim,
      animeInk
    );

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

  // 3. Tailored Sports-Anime Athletic Shorts (cel-shaded contour, fabric folds, side piping & crisp ink)
  const shortsTopW = h * 0.118;
  const shortsHemY = hipY + h * 0.102;
  const shortsLeftOuter = leftKneeX * 0.42 + leftHipX * 0.58 - h * 0.056;
  const shortsRightOuter = rightKneeX * 0.42 + rightHipX * 0.58 + h * 0.056;

  const traceShorts = () => {
    ctx.beginPath();
    ctx.moveTo(baseX - shortsTopW + torsoShiftX * 0.42, waistY + h * 0.014);
    ctx.lineTo(baseX + shortsTopW + torsoShiftX * 0.42, waistY + h * 0.014);
    ctx.quadraticCurveTo(shortsRightOuter + h * 0.012, hipY + h * 0.04, shortsRightOuter, shortsHemY);
    ctx.lineTo(baseX + h * 0.014 + torsoShiftX * 0.32, shortsHemY - h * 0.026);
    ctx.lineTo(baseX - h * 0.014 + torsoShiftX * 0.32, shortsHemY - h * 0.026);
    ctx.lineTo(shortsLeftOuter, shortsHemY);
    ctx.quadraticCurveTo(shortsLeftOuter - h * 0.012, hipY + h * 0.04, baseX - shortsTopW + torsoShiftX * 0.42, waistY + h * 0.014);
    ctx.closePath();
  };

  traceShorts();
  ctx.fillStyle = kit.shorts;
  ctx.fill();

  // Contoured cel-shadow plane on right leg of shorts
  ctx.beginPath();
  ctx.moveTo(baseX + torsoShiftX * 0.42, waistY + h * 0.014);
  ctx.lineTo(baseX + shortsTopW + torsoShiftX * 0.42, waistY + h * 0.014);
  ctx.quadraticCurveTo(shortsRightOuter + h * 0.012, hipY + h * 0.04, shortsRightOuter, shortsHemY);
  ctx.lineTo(baseX + h * 0.014 + torsoShiftX * 0.32, shortsHemY - h * 0.026);
  ctx.closePath();
  ctx.fillStyle = kit.shortsShadow;
  ctx.fill();

  // Athletic side-seam piping accent & dynamic anime shorts creases
  if (h > 44) {
    ctx.strokeStyle = kit.jerseyTrim;
    ctx.lineWidth = Math.max(1.1, h * 0.012);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(baseX - shortsTopW + torsoShiftX * 0.42 + h * 0.008, waistY + h * 0.028);
    ctx.lineTo(shortsLeftOuter + h * 0.008, shortsHemY - h * 0.008);
    ctx.moveTo(baseX + shortsTopW + torsoShiftX * 0.42 - h * 0.008, waistY + h * 0.028);
    ctx.lineTo(shortsRightOuter - h * 0.008, shortsHemY - h * 0.008);
    ctx.stroke();

    // Dynamic V-creases radiating from crotch seam
    ctx.strokeStyle = ANIME_INK_FAINT;
    ctx.lineWidth = Math.max(0.7, animeInk * 0.72);
    ctx.beginPath();
    ctx.moveTo(baseX + torsoShiftX * 0.34, shortsHemY - h * 0.028);
    ctx.lineTo(shortsLeftOuter + h * 0.04, hipY + h * 0.025);
    ctx.moveTo(baseX + torsoShiftX * 0.34, shortsHemY - h * 0.028);
    ctx.lineTo(shortsRightOuter - h * 0.04, hipY + h * 0.025);
    ctx.stroke();
  }

  // Crisp anime ink outline around shorts
  traceShorts();
  ctx.strokeStyle = ANIME_INK;
  ctx.lineWidth = animeInk;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Elastic waistband contrast trim
  ctx.beginPath();
  ctx.moveTo(baseX - shortsTopW + torsoShiftX * 0.44, waistY + h * 0.015);
  ctx.lineTo(baseX + shortsTopW + torsoShiftX * 0.44, waistY + h * 0.015);
  ctx.strokeStyle = kit.jerseyTrim;
  ctx.lineWidth = Math.max(1.4, h * 0.015);
  ctx.stroke();

  // Shoulder anchor points (subtle shoulder tilt during Trophy Position — back shoulder drops lower!)
  const shoulderHalf = h * 0.148;
  const trophyTiltY = serveTrophyCoil * h * 0.032;
  const leftShoulderX = baseX - shoulderHalf + torsoShiftX;
  const rightShoulderX = baseX + shoulderHalf + torsoShiftX;
  const racketShoulderX = domHandScreenSign > 0 ? rightShoulderX : leftShoulderX;
  const offShoulderX = domHandScreenSign > 0 ? leftShoulderX : rightShoulderX;
  const racketShoulderY = shoulderY + trophyTiltY;
  const offShoulderY = shoulderY - trophyTiltY * 0.8;
  const offSign = -domHandScreenSign;

  // Compute racket arm target first so two-handed backhand, Trophy Position serve & net sportsmanship look authentic!
  let elbowX: number;
  let elbowY: number;
  let handX: number;
  let handY: number;
  let racketAngle: number;

  if (isGreeting && sportsmanship) {
    // Warm friendly racquet tap / wave at the net
    const wave = Math.sin(sportsmanship.progress * Math.PI * 3.2);
    elbowX = racketShoulderX + domHandScreenSign * h * 0.1;
    elbowY = shoulderY + h * (0.04 - Math.abs(wave) * 0.02);
    handX = elbowX + domHandScreenSign * h * (0.065 + wave * 0.025);
    handY = elbowY - h * (0.055 + wave * 0.025);
    racketAngle = domHandScreenSign * (0.28 + wave * 0.18);
  } else if (isHugging && sportsmanship) {
    // Warm welcoming hug: arms open wide, then wrap forward in a close celebratory embrace with gentle patting
    const openArms = smoothstep(0.08, 0.36, hugProgress) * (1 - smoothstep(0.38, 0.62, hugProgress));
    const pat = Math.sin(hugProgress * Math.PI * 7.5) * hugEmbrace * h * 0.016;
    elbowX = racketShoulderX + domHandScreenSign * h * (0.12 + openArms * 0.08 - hugEmbrace * 0.04);
    elbowY = shoulderY + h * (0.08 - openArms * 0.05 - hugEmbrace * 0.06) + pat;
    handX = elbowX + domHandScreenSign * h * (0.05 + openArms * 0.08 - hugEmbrace * 0.12);
    handY = elbowY + h * (0.04 - openArms * 0.05 - hugEmbrace * 0.03) + pat;
    racketAngle = domHandScreenSign * (1.25 + hugEmbrace * 0.55);
  } else if (tossActive) {
    // Authentic 4-Stage Pro Serve Mechanics for the Racquet Arm:
    // 1) Down-together (0..0.28)
    // 2) Coiled Trophy Position (0.28..0.64): elbow bent ~90° at shoulder height, racquet tip straight UP
    // 3) Racquet Drop / "Scratch the Back" (0.64..0.88): elbow rises skyward while racquet drops behind back
    // 4) Explosive Extension (0.88..1.00): full overhead reach straight toward contact apex
    const u = serveTossProgress;
    if (u < 0.28) {
      const t = smoothstep(0, 0.28, u);
      elbowX = racketShoulderX + domHandScreenSign * h * lerp(0.08, 0.145, t);
      elbowY = racketShoulderY + h * lerp(0.135, 0.06, t);
      handX = elbowX + domHandScreenSign * h * lerp(0.04, 0.06, t);
      handY = elbowY + h * lerp(0.09, -0.04, t);
      racketAngle = domHandScreenSign * lerp(0.85, 0.22, t);
    } else if (u < 0.64) {
      // Iconic Trophy Position: bent elbow cocked back & racquet tip pointing straight to the sky
      const t = smoothstep(0.28, 0.64, u);
      elbowX = racketShoulderX + domHandScreenSign * h * lerp(0.145, 0.165, t);
      elbowY = racketShoulderY + h * lerp(0.06, -0.035, t);
      handX = elbowX + domHandScreenSign * h * lerp(0.06, 0.015, t);
      handY = elbowY - h * lerp(0.04, 0.145, t);
      racketAngle = domHandScreenSign * lerp(0.22, -0.06, t);
    } else if (u < 0.88) {
      // Classic Racquet Drop ("Scratch the Back"): elbow drives upward while racquet head drops deeply behind back
      const t = smoothstep(0.64, 0.88, u);
      elbowX = racketShoulderX + domHandScreenSign * h * lerp(0.165, 0.1, t);
      elbowY = racketShoulderY + h * lerp(-0.035, -0.145, t);
      handX = elbowX - domHandScreenSign * h * lerp(-0.015, 0.065, t);
      handY = elbowY + h * lerp(-0.145, 0.02, t);
      // Tip drops cleanly behind the server's shoulder/back
      racketAngle = domHandScreenSign * lerp(-0.06, -2.55, t);
    } else {
      // Explosive upward pronation launch toward overhead contact point
      const t = smoothstep(0.88, 1.0, u);
      elbowX = racketShoulderX + domHandScreenSign * h * lerp(0.1, 0.045, t);
      elbowY = racketShoulderY + h * lerp(-0.145, -0.165, t);
      handX = elbowX + domHandScreenSign * h * lerp(-0.065, 0.015, t);
      handY = elbowY + h * lerp(0.02, -0.155, t);
      racketAngle = domHandScreenSign * lerp(-2.55, 0.08, t);
    }
  } else if (serveJumpProgress > 0.05 && isSwinging) {
    // Overhead pronation contact & dynamic across-body follow-through
    const ext = Math.sin(serveJumpProgress * Math.PI);
    const snap = smoothstep(0, 0.42, hitPhase);
    const follow = smoothstep(0.32, 1.0, hitPhase);
    elbowX = racketShoulderX + domHandScreenSign * h * (0.06 - snap * 0.08 - follow * 0.12);
    elbowY = shoulderY - h * (0.15 * ext - snap * 0.14 - follow * 0.15);
    handX = elbowX + domHandScreenSign * h * (0.02 - snap * 0.08 - follow * 0.16);
    handY = elbowY - h * (0.15 * ext - snap * 0.22 - follow * 0.12);
    racketAngle = domHandScreenSign * (0.12 - snap * 1.15 - follow * 1.05);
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
  [elbowX, elbowY] = clampJoint(racketShoulderX, racketShoulderY + h * 0.022, elbowX, elbowY, h * 0.16);
  [handX, handY] = clampJoint(elbowX, elbowY, handX, handY, h * 0.15);

  // 4. Non-racket balance / serve-toss / two-handed-backhand / smooth slide counterbalance / sportsmanship arm
  let offElbowX = offShoulderX + offSign * h * 0.088 - strideCos * h * (0.042 + scrambleEase * 0.022);
  let offElbowY = offShoulderY + h * (0.125 - scrambleEase * 0.02);
  let offHandX = offElbowX + offSign * h * (0.058 + scrambleEase * 0.024);
  let offHandY = offElbowY + h * (0.082 - scrambleEase * 0.028);

  if (isGreeting && sportsmanship) {
    // Warm open-hand greeting wave
    const wave = Math.sin(sportsmanship.progress * Math.PI * 5.2);
    offElbowX = offShoulderX + offSign * h * 0.115;
    offElbowY = offShoulderY - h * 0.02;
    offHandX = offElbowX + offSign * h * (0.045 + wave * 0.042);
    offHandY = offElbowY - h * 0.115;
  } else if (isHugging && sportsmanship) {
    // Open welcoming arm sweeping forward into a warm embrace
    const openArms = smoothstep(0.08, 0.36, hugProgress) * (1 - smoothstep(0.38, 0.62, hugProgress));
    const pat = Math.cos(hugProgress * Math.PI * 7.5) * hugEmbrace * h * 0.015;
    offElbowX = offShoulderX + offSign * h * (0.12 + openArms * 0.08 - hugEmbrace * 0.03);
    offElbowY = offShoulderY + h * (0.06 - openArms * 0.07 - hugEmbrace * 0.07) + pat;
    offHandX = offElbowX + offSign * h * (0.05 + openArms * 0.08 - hugEmbrace * 0.14);
    offHandY = offElbowY + h * (0.02 - openArms * 0.05 - hugEmbrace * 0.04) + pat;
  } else if (tossActive) {
    // Realistic serve tossing arm: rises straight skyward through Trophy Position, then tucks down to drive rotation!
    const u = serveTossProgress;
    if (u < 0.66) {
      const lift = smoothstep(0.04, 0.44, u);
      offElbowX = offShoulderX + offSign * h * lerp(0.06, 0.04, lift);
      offElbowY = offShoulderY + h * lerp(0.11, -0.145, lift);
      offHandX = offElbowX + offSign * h * lerp(0.02, 0.015, lift);
      offHandY = offElbowY + h * lerp(0.08, -0.145, lift);
    } else {
      // Tossing arm tucks swiftly down toward the ribs as the hitting arm drops & whips upward
      const tuck = smoothstep(0.66, 0.96, u);
      offElbowX = offShoulderX + offSign * h * lerp(0.04, 0.085, tuck);
      offElbowY = offShoulderY + h * lerp(-0.145, 0.115, tuck);
      offHandX = offElbowX + offSign * h * lerp(0.015, -0.075, tuck);
      offHandY = offElbowY + h * lerp(-0.145, 0.045, tuck);
    }
  } else if (serveJumpProgress > 0.05 && isSwinging) {
    // Tucked balance arm braced tightly against torso during explosive overhead strike
    offElbowX = offShoulderX + offSign * h * 0.075;
    offElbowY = shoulderY + h * 0.12;
    offHandX = baseX + torsoShiftX * 0.55;
    offHandY = shoulderY + h * 0.15;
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
  [offElbowX, offElbowY] = clampJoint(offShoulderX, offShoulderY + h * 0.02, offElbowX, offElbowY, h * 0.155);
  [offHandX, offHandY] = clampJoint(offElbowX, offElbowY, offHandX, offHandY, h * 0.145);

  // Sculpted anime off-arm (deltoid/bicep + brachioradialis forearm + wristband + articulated hand)
  drawAnimeLimb(ctx, offShoulderX, offShoulderY + h * 0.02, offElbowX, offElbowY, h * 0.036, h * 0.029, {
    baseColor: kit.skin,
    shadowColor: kit.skinShadow,
    inkWidth: animeInk,
    muscleProfile: 'upperArm',
    bulgeSide: offSign >= 0 ? 1 : -1,
    shadowSide: 1,
    muscleLines: h > 56,
  });
  drawAnimeLimb(ctx, offElbowX, offElbowY, offHandX, offHandY, h * 0.028, h * 0.021, {
    baseColor: kit.skin,
    shadowColor: kit.skinShadow,
    inkWidth: animeInk,
    muscleProfile: 'forearm',
    bulgeSide: offSign >= 0 ? 1 : -1,
    shadowSide: 1,
    muscleLines: h > 56,
  });
  if (h > 46) {
    const offWristX = offElbowX + (offHandX - offElbowX) * 0.76;
    const offWristY = offElbowY + (offHandY - offElbowY) * 0.76;
    drawAnimeLimb(ctx, offWristX, offWristY, offHandX, offHandY, h * 0.024, h * 0.023, {
      baseColor: kit.headband ?? kit.jerseyTrim,
      shadowColor: 'rgba(14, 22, 20, 0.24)',
      inkWidth: animeInk * 0.85,
      muscleProfile: 'plain',
    });
  }
  const offHandAngle = Math.atan2(offHandY - offElbowY, offHandX - offElbowX);
  drawAnimeHand(
    ctx,
    offHandX,
    offHandY,
    offHandAngle,
    h * 0.03,
    kit.skin,
    kit.skinShadow,
    animeInk,
    isBackhandSwing ? 'grip' : 'open',
    offSign >= 0 ? 1 : -1
  );

  // 5. Detailed Sports-Anime Pro Tennis Jersey / Polo Torso (athletic V-taper, cel shading, folds, collar & ink)
  const torsoTopLeft = leftShoulderX;
  const torsoTopRight = rightShoulderX;
  const torsoBotLeft = baseX - h * 0.11 + torsoShiftX * 0.45;
  const torsoBotRight = baseX + h * 0.11 + torsoShiftX * 0.45;
  const chestMidLeftX = torsoTopLeft * 0.52 + torsoBotLeft * 0.48 - h * 0.008;
  const chestMidRightX = torsoTopRight * 0.52 + torsoBotRight * 0.48 + h * 0.008;
  const chestMidY = (shoulderY + waistY) * 0.5;

  const traceTorso = () => {
    ctx.beginPath();
    ctx.moveTo(torsoBotLeft, waistY + h * 0.022);
    ctx.quadraticCurveTo(baseX + torsoShiftX * 0.45, waistY + h * 0.034, torsoBotRight, waistY + h * 0.022);
    ctx.quadraticCurveTo(chestMidRightX, chestMidY, torsoTopRight, shoulderY + h * 0.01);
    ctx.quadraticCurveTo(baseX + torsoShiftX, shoulderY - h * 0.024, torsoTopLeft, shoulderY + h * 0.01);
    ctx.quadraticCurveTo(chestMidLeftX, chestMidY, torsoBotLeft, waistY + h * 0.022);
    ctx.closePath();
  };

  traceTorso();
  ctx.fillStyle = kit.jersey;
  ctx.fill();

  ctx.save();
  traceTorso();
  ctx.clip();

  // Contoured cel-shadow plane along right athletic flank
  ctx.beginPath();
  ctx.moveTo(baseX + h * 0.018 + torsoShiftX * 0.5, waistY + h * 0.035);
  ctx.lineTo(torsoBotRight + h * 0.04, waistY + h * 0.035);
  ctx.lineTo(torsoTopRight + h * 0.04, shoulderY - h * 0.01);
  ctx.lineTo(baseX + h * 0.028 + torsoShiftX * 0.92, shoulderY - h * 0.02);
  ctx.closePath();
  ctx.fillStyle = kit.jerseyShadow;
  ctx.fill();

  // Floodlight shoulder & upper-chest rim highlight
  ctx.beginPath();
  ctx.moveTo(torsoTopLeft + h * 0.012, shoulderY + h * 0.012);
  ctx.quadraticCurveTo(baseX + torsoShiftX, shoulderY - h * 0.012, torsoTopRight - h * 0.016, shoulderY + h * 0.016);
  ctx.lineTo(torsoTopRight - h * 0.04, shoulderY + h * 0.068);
  ctx.quadraticCurveTo(baseX + torsoShiftX, shoulderY + h * 0.048, torsoTopLeft + h * 0.036, shoulderY + h * 0.068);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();

  // Dynamic sports-anime side athletic racing stripes
  ctx.beginPath();
  ctx.moveTo(torsoTopLeft + h * 0.008, shoulderY + h * 0.012);
  ctx.lineTo(torsoTopLeft + h * 0.038, shoulderY + h * 0.008);
  ctx.lineTo(torsoBotLeft + h * 0.026, waistY + h * 0.024);
  ctx.lineTo(torsoBotLeft - h * 0.004, waistY + h * 0.024);
  ctx.closePath();
  ctx.fillStyle = kit.jerseyTrim;
  ctx.fill();

  if (h > 46) {
    ctx.beginPath();
    ctx.moveTo(torsoTopRight - h * 0.008, shoulderY + h * 0.012);
    ctx.lineTo(torsoTopRight - h * 0.034, shoulderY + h * 0.008);
    ctx.lineTo(torsoBotRight - h * 0.022, waistY + h * 0.024);
    ctx.lineTo(torsoBotRight + h * 0.004, waistY + h * 0.024);
    ctx.closePath();
    ctx.fillStyle = kit.jerseyTrim;
    ctx.globalAlpha *= 0.78;
    ctx.fill();
    ctx.globalAlpha = isNearPlayer ? 0.94 : 0.99;

    // Woven athletic chest crest (front) or spine ventilation stripe (back)
    if (!isNearPlayer) {
      ctx.beginPath();
      ctx.arc(baseX - h * 0.056 + torsoShiftX * 0.9, shoulderY + h * 0.072, Math.max(1.4, h * 0.012), 0, Math.PI * 2);
      ctx.fillStyle = kit.jerseyTrim;
      ctx.fill();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = Math.max(0.55, animeInk * 0.6);
      ctx.stroke();
    } else {
      ctx.strokeStyle = kit.jerseyTrim;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = Math.max(1.2, h * 0.011);
      ctx.beginPath();
      ctx.moveTo(baseX + torsoShiftX * 0.94, shoulderY + h * 0.024);
      ctx.lineTo(baseX + torsoShiftX * 0.62, waistY - h * 0.015);
      ctx.stroke();
      ctx.globalAlpha = 0.94;
    }
  }
  ctx.restore();

  // Crisp anime ink outline around jersey
  traceTorso();
  ctx.strokeStyle = ANIME_INK;
  ctx.lineWidth = animeInk;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Collarbone V-neck, polo collar trim & athletic anime cloth tension folds
  drawAnimeTorsoDetails(ctx, {
    neckX: baseX + torsoShiftX,
    neckY: shoulderY - h * 0.008,
    shLX: torsoTopLeft,
    shLY: shoulderY + h * 0.01,
    shRX: torsoTopRight,
    shRY: shoulderY + h * 0.01,
    hipLX: torsoBotLeft,
    hipLY: waistY + h * 0.022,
    hipRX: torsoBotRight,
    hipRY: waistY + h * 0.022,
    scaleH: h,
    trimColor: kit.jerseyTrim,
    shadowColor: kit.jerseyShadow,
    skinColor: kit.skin,
    facing: isNearPlayer ? 'back' : 'front',
    vNeck: true,
  });

  // Off-arm tailored short sleeve with crisp anime cuff & fold
  const offSleeveEndX = offShoulderX + (offElbowX - offShoulderX) * 0.45;
  const offSleeveEndY = offShoulderY + h * 0.015 + (offElbowY - offShoulderY) * 0.45;
  drawAnimeLimb(ctx, offShoulderX, offShoulderY + h * 0.015, offSleeveEndX, offSleeveEndY, h * 0.048, h * 0.041, {
    baseColor: kit.jersey,
    shadowColor: kit.jerseyShadow,
    inkWidth: animeInk,
    muscleProfile: 'sleeve',
    shadowSide: 1,
    hemStripeColor: h > 44 ? kit.jerseyTrim : undefined,
  });

  // 6. High-Detail Sports-Anime Head, Neck Tendons, Expressive Face, Layered Hair & Headwear
  const headCenterX = baseX + torsoShiftX * 1.04;
  const animeExpression: AnimeExpression =
    isGreeting || isHugging
      ? 'smile'
      : isSwinging || tossActive || serveJumpProgress > 0.05 || scrambleEase > 0.35
        ? 'intense'
        : moveBlend > 0.15
          ? 'focused'
          : 'calm';

  const gazeTurn = Math.max(-0.85, Math.min(0.85, gazeOffset / Math.max(1, h * 0.045)));
  drawAnimeHead(ctx, {
    x: headCenterX,
    y: headY,
    headR: h * 0.078,
    scaleH: h,
    skin: kit.skin,
    skinShadow: kit.skinShadow,
    hair: kit.hair,
    eyeColor: kit.eyeColor ?? '#1F3A52',
    facing: isNearPlayer ? 'back' : 'front',
    turn: gazeTurn,
    gazeY: tossActive ? -0.55 : isHugging ? 0.15 : 0.05,
    tilt: Math.max(-0.22, Math.min(0.22, (torsoShiftX / Math.max(1, h)) * 0.85)),
    expression: animeExpression,
    hairStyle: kit.hairStyle ?? 'spiky',
    headband: kit.headband,
    bandanaTails: kit.bandanaTails ?? false,
    hasCap: kit.hasCap ?? false,
    capColor: '#F5F7F5',
    capAccent: kit.jersey,
    drawNeck: true,
    neckTargetX: baseX + torsoShiftX,
    neckTargetY: shoulderY + h * 0.015,
    windPhase: stridePhase * 0.65 + (moveBlend + slideEase) * 2.2,
  });

  // 7. Dominant Racquet Arm (anatomical deltoid-bicep-forearm, tailored sleeve, wristband, gripping anime hand & Pro Racket)
  const domSleeveEndX = racketShoulderX + (elbowX - racketShoulderX) * 0.46;
  const domSleeveEndY = racketShoulderY + h * 0.015 + (elbowY - racketShoulderY) * 0.46;
  drawAnimeLimb(ctx, racketShoulderX, racketShoulderY + h * 0.022, elbowX, elbowY, h * 0.037, h * 0.03, {
    baseColor: kit.skin,
    shadowColor: kit.skinShadow,
    inkWidth: animeInk,
    muscleProfile: 'upperArm',
    bulgeSide: domHandScreenSign >= 0 ? 1 : -1,
    shadowSide: 1,
    muscleLines: h > 54,
  });
  drawAnimeLimb(ctx, racketShoulderX, racketShoulderY + h * 0.015, domSleeveEndX, domSleeveEndY, h * 0.049, h * 0.042, {
    baseColor: kit.jersey,
    shadowColor: kit.jerseyShadow,
    inkWidth: animeInk,
    muscleProfile: 'sleeve',
    shadowSide: 1,
    hemStripeColor: h > 44 ? kit.jerseyTrim : undefined,
  });
  drawAnimeLimb(ctx, elbowX, elbowY, handX, handY, h * 0.03, h * 0.022, {
    baseColor: kit.skin,
    shadowColor: kit.skinShadow,
    inkWidth: animeInk,
    muscleProfile: 'forearm',
    bulgeSide: domHandScreenSign >= 0 ? 1 : -1,
    shadowSide: 1,
    muscleLines: h > 54,
  });

  const wristX = elbowX + (handX - elbowX) * 0.76;
  const wristY = elbowY + (handY - elbowY) * 0.76;
  drawAnimeLimb(ctx, wristX, wristY, handX, handY, h * 0.026, h * 0.025, {
    baseColor: kit.headband ?? kit.jerseyTrim,
    shadowColor: 'rgba(14, 22, 20, 0.24)',
    inkWidth: animeInk * 0.85,
    muscleProfile: 'plain',
  });

  // During the post-match hug, hide the opponent's racquet cleanly so both hands embrace warmly
  if (!isHugging || hugProgress < 0.22) {
    const swooshStrength = isSwinging ? Math.max(0, (swingProgress - 0.3) / 0.7) : 0;
    drawProRacket(ctx, handX, handY, racketAngle, h, kit, swooshStrength, activeSwingSide);
  }

  // Crisp gripping anime hand wrapping over the racquet handle (or open hand during hug)
  const domHandAngle = Math.atan2(handY - elbowY, handX - elbowX);
  drawAnimeHand(
    ctx,
    handX,
    handY,
    domHandAngle,
    h * 0.032,
    kit.skin,
    kit.skinShadow,
    animeInk,
    isHugging && hugProgress >= 0.22 ? 'open' : 'grip',
    domHandScreenSign >= 0 ? 1 : -1
  );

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

  const isGreeting = state.sportsmanshipState?.mode === 'greeting';
  const isHugging = state.sportsmanshipState?.mode === 'hug';
  const sportProg = state.sportsmanshipState?.progress ?? 0;

  // First-Person Post-Match Congratulatory Hug: gently tuck racquet away and show warm foreground embracing arms
  if (isHugging) {
    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
    const sm = (a: number, b: number, x: number) => {
      const t = clamp01((x - a) / Math.max(1e-5, b - a));
      return t * t * (3 - 2 * t);
    };
    const embrace = sm(0.28, 0.58, sportProg) * (1 - sm(0.88, 1.0, sportProg));
    if (embrace > 0.02) {
      const pat = Math.sin(sportProg * Math.PI * 6.5) * embrace * height * 0.012;
      const fpInk = Math.max(1.8, scaleBase * 0.0045);
      ctx.save();
      ctx.globalAlpha = embrace * 0.92;
      // Left embracing anime sleeve, sculpted forearm, wristband & open hand
      const lElbX = width * (0.14 + embrace * 0.16);
      const lElbY = height * (0.8 - embrace * 0.18) + pat;
      const lHandX = width * (0.22 + embrace * 0.2);
      const lHandY = height * (0.72 - embrace * 0.2) + pat;
      drawAnimeLimb(ctx, -width * 0.04, height * 1.04, lElbX, lElbY, scaleBase * 0.095, scaleBase * 0.072, {
        baseColor: NEAR_PLAYER_KIT.jersey,
        shadowColor: NEAR_PLAYER_KIT.jerseyShadow,
        inkWidth: fpInk,
        muscleProfile: 'sleeve',
        hemStripeColor: NEAR_PLAYER_KIT.jerseyTrim,
      });
      drawAnimeLimb(ctx, lElbX, lElbY, lHandX, lHandY, scaleBase * 0.068, scaleBase * 0.052, {
        baseColor: NEAR_PLAYER_KIT.skin,
        shadowColor: NEAR_PLAYER_KIT.skinShadow,
        inkWidth: fpInk,
        muscleProfile: 'forearm',
        muscleLines: true,
      });
      drawAnimeHand(
        ctx,
        lHandX,
        lHandY,
        Math.atan2(lHandY - lElbY, lHandX - lElbX),
        scaleBase * 0.058,
        NEAR_PLAYER_KIT.skin,
        NEAR_PLAYER_KIT.skinShadow,
        fpInk,
        'open',
        1
      );
      // Right embracing anime sleeve, sculpted forearm, wristband & open hand
      const rElbX = width * (0.86 - embrace * 0.16);
      const rElbY = height * (0.8 - embrace * 0.18) - pat;
      const rHandX = width * (0.78 - embrace * 0.2);
      const rHandY = height * (0.72 - embrace * 0.2) - pat;
      drawAnimeLimb(ctx, width * 1.04, height * 1.04, rElbX, rElbY, scaleBase * 0.095, scaleBase * 0.072, {
        baseColor: NEAR_PLAYER_KIT.jersey,
        shadowColor: NEAR_PLAYER_KIT.jerseyShadow,
        inkWidth: fpInk,
        muscleProfile: 'sleeve',
        hemStripeColor: NEAR_PLAYER_KIT.jerseyTrim,
      });
      drawAnimeLimb(ctx, rElbX, rElbY, rHandX, rHandY, scaleBase * 0.068, scaleBase * 0.052, {
        baseColor: NEAR_PLAYER_KIT.skin,
        shadowColor: NEAR_PLAYER_KIT.skinShadow,
        inkWidth: fpInk,
        muscleProfile: 'forearm',
        muscleLines: true,
      });
      drawAnimeHand(
        ctx,
        rHandX,
        rHandY,
        Math.atan2(rHandY - rElbY, rHandX - rElbX),
        scaleBase * 0.058,
        NEAR_PLAYER_KIT.skin,
        NEAR_PLAYER_KIT.skinShadow,
        fpInk,
        'open',
        -1
      );
      ctx.restore();
    }
    return;
  }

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

  const pServeToss = state.playerServeTossProgress ?? 0;
  const pServeJump = state.playerServeJump ?? 0;

  if (isGreeting) {
    // Friendly First-Person greeting racquet wave/tap across the net
    const wave = Math.sin(sportProg * Math.PI * 3.0);
    anchorX = width * (isCompact ? 0.68 : 0.66) + wave * width * 0.025;
    anchorY = height * 0.9 - Math.sin(sportProg * Math.PI) * height * 0.08;
    angle = -0.42 + wave * 0.18;
  } else if (pServeToss > 0.01) {
    // Authentic First-Person Serve Mechanics:
    // Down-together (0..0.28) -> Trophy Position coiled upright (0.28..0.64) -> Back-scratch drop (0.64..0.88) -> Launch into overhead contact!
    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
    const sm = (a: number, b: number, x: number) => {
      const t = clamp01((x - a) / Math.max(1e-5, b - a));
      return t * t * (3 - 2 * t);
    };
    if (pServeToss < 0.28) {
      const t = sm(0, 0.28, pServeToss);
      anchorX = width * (0.76 + t * 0.06);
      anchorY = height * (1.02 + Math.sin(t * Math.PI) * 0.06 - t * 0.08);
      angle = -0.34 + t * 0.42;
    } else if (pServeToss < 0.64) {
      // Trophy Position: racquet held high and upright along the right periphery
      const t = sm(0.28, 0.64, pServeToss);
      anchorX = width * (0.82 + t * 0.04);
      anchorY = height * (0.94 - t * 0.22);
      angle = 0.08 - t * 0.14;
    } else if (pServeToss < 0.88) {
      // Racquet Drop ("scratch the back"): drops down & coils behind right shoulder
      const t = sm(0.64, 0.88, pServeToss);
      anchorX = width * (0.86 + t * 0.05);
      anchorY = height * (0.72 + t * 0.19);
      angle = -0.06 + t * 0.72;
    } else {
      // Explosive upward acceleration toward overhead contact
      const t = sm(0.88, 1.0, pServeToss);
      anchorX = width * (0.91 - t * 0.2);
      anchorY = height * (0.91 - t * 0.44);
      angle = 0.66 - t * 1.05;
    }
  } else if (pServeJump > 0.04 && swing > 0.01) {
    // Overhead pronation whip & cross-body follow-through after ball launch
    anchorX = width * (0.7 - hitPhase * 0.44);
    anchorY = height * (0.48 + hitPhase * 0.56);
    angle = -0.35 - hitPhase * 1.45;
  } else if (swing > 0.01) {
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

  // First-person sports-anime gripping hand & athletic wristband anchored cleanly on the lower handle
  const fpHandInk = Math.max(1.3, racketScale * 0.013);
  drawAnimeLimb(
    ctx,
    gripW * 1.55,
    racketScale * 0.28,
    gripW * 0.56,
    -handleLen * 0.26,
    gripW * 0.88,
    gripW * 0.66,
    {
      baseColor: NEAR_PLAYER_KIT.skin,
      shadowColor: NEAR_PLAYER_KIT.skinShadow,
      inkWidth: fpHandInk,
      muscleProfile: 'forearm',
      muscleLines: true,
    }
  );
  // Crisp athletic sweat wristband
  drawAnimeLimb(
    ctx,
    gripW * 1.15,
    racketScale * 0.04,
    gripW * 0.68,
    -handleLen * 0.16,
    gripW * 0.78,
    gripW * 0.72,
    {
      baseColor: '#F4F7F4',
      shadowColor: '#CFD9D2',
      inkWidth: fpHandInk,
      muscleProfile: 'plain',
      hemStripeColor: NEAR_PLAYER_KIT.headband ?? '#DCF218',
      hemStripeRatio: 0.52,
    }
  );
  // Curled anime gripping fingers wrapping around the overgrip
  drawAnimeHand(
    ctx,
    gripW * 0.12,
    -handleLen * 0.34,
    -Math.PI * 0.92,
    gripW * 1.12,
    NEAR_PLAYER_KIT.skin,
    NEAR_PLAYER_KIT.skinShadow,
    fpHandInk,
    'grip',
    1
  );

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
  // Static Seated Chair Umpire inside the elevated tournament chair (sports-anime styled)
  {
    const seatPt = project({ x: ux + 0.04, y: 1.88, z: 0 });
    const headTopPt = project({ x: ux + 0.04, y: 2.74, z: 0 });
    if (seatPt.visible && headTopPt.visible) {
      const uh = Math.max(12, seatPt.y - headTopPt.y);
      const uInk = getAnimeInkWidth(uh * 1.35, 0.85);
      const sx = seatPt.x;
      const sy = seatPt.y;
      const footPt = project({ x: ux + 0.34, y: 1.4, z: 0 });
      const kneePt = project({ x: ux + 0.36, y: 1.86, z: 0 });

      ctx.save();
      // Seated tailored trousers & crisp anime shoes on footrest
      if (kneePt.visible && footPt.visible) {
        drawAnimeLimb(ctx, sx - uh * 0.04, sy - uh * 0.02, kneePt.x, kneePt.y, uh * 0.095, uh * 0.08, {
          baseColor: '#C8BC9D',
          shadowColor: '#A99C7C',
          inkWidth: uInk,
          muscleProfile: 'thigh',
        });
        drawAnimeLimb(ctx, kneePt.x, kneePt.y, footPt.x, footPt.y, uh * 0.075, uh * 0.058, {
          baseColor: '#BEB08F',
          shadowColor: '#9E9070',
          inkWidth: uInk,
          muscleProfile: 'calf',
        });
        drawAnimeShoe(ctx, footPt.x + uh * 0.03, footPt.y + uh * 0.01, uh * 1.4, 1, '#1E2528', '#E2BD62', uInk);
      }

      // Tailored tournament navy umpire blazer / polo torso with crisp anime ink
      const shoulderY = sy - uh * 0.62;
      ctx.beginPath();
      ctx.moveTo(sx - uh * 0.16, sy);
      ctx.lineTo(sx + uh * 0.14, sy);
      ctx.lineTo(sx + uh * 0.15, shoulderY);
      ctx.lineTo(sx - uh * 0.17, shoulderY);
      ctx.closePath();
      ctx.fillStyle = '#1C324A';
      ctx.fill();

      // Subtle shaded back flank of jacket
      ctx.beginPath();
      ctx.moveTo(sx - uh * 0.16, sy);
      ctx.lineTo(sx - uh * 0.03, sy);
      ctx.lineTo(sx - uh * 0.02, shoulderY);
      ctx.lineTo(sx - uh * 0.17, shoulderY);
      ctx.closePath();
      ctx.fillStyle = '#142538';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(sx - uh * 0.16, sy);
      ctx.lineTo(sx + uh * 0.14, sy);
      ctx.lineTo(sx + uh * 0.15, shoulderY);
      ctx.lineTo(sx - uh * 0.17, shoulderY);
      ctx.closePath();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = uInk;
      ctx.stroke();

      // Crisp white collar V & lapel detail
      ctx.beginPath();
      ctx.moveTo(sx - uh * 0.02, shoulderY);
      ctx.lineTo(sx + uh * 0.08, shoulderY + uh * 0.12);
      ctx.lineTo(sx + uh * 0.13, shoulderY);
      ctx.closePath();
      ctx.fillStyle = '#F2F5F3';
      ctx.fill();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = uInk * 0.8;
      ctx.stroke();

      // Sculpted anime arm resting near scoring tablet + hand
      const elbowX = sx + uh * 0.06;
      const elbowY = shoulderY + uh * 0.28;
      const handX = sx + uh * 0.26;
      const handY = shoulderY + uh * 0.25;
      drawAnimeLimb(ctx, sx + uh * 0.03, shoulderY + uh * 0.05, elbowX, elbowY, uh * 0.072, uh * 0.06, {
        baseColor: '#1C324A',
        shadowColor: '#122234',
        inkWidth: uInk,
        muscleProfile: 'sleeve',
      });
      drawAnimeLimb(ctx, elbowX, elbowY, handX, handY, uh * 0.056, uh * 0.044, {
        baseColor: '#DFB392',
        shadowColor: '#BE916E',
        inkWidth: uInk,
        muscleProfile: 'forearm',
      });
      drawAnimeHand(
        ctx,
        handX,
        handY,
        Math.atan2(handY - elbowY, handX - elbowX),
        uh * 0.055,
        '#DFB392',
        '#BE916E',
        uInk,
        'open',
        1
      );

      // Detailed anime umpire head (3/4 profile facing court) with official tournament sun cap
      const headX = sx + uh * 0.03;
      const headY = sy - uh * 0.8;
      drawAnimeHead(ctx, {
        x: headX,
        y: headY,
        headR: uh * 0.125,
        scaleH: uh * 1.4,
        skin: '#DFB392',
        skinShadow: '#BE916E',
        hair: '#2E2A28',
        eyeColor: '#25394A',
        facing: 'front',
        turn: 0.72,
        expression: 'calm',
        hairStyle: 'slick',
        hasCap: true,
        capColor: '#182C42',
        capAccent: '#E8EEEA',
        drawNeck: true,
        neckTargetX: sx + uh * 0.01,
        neckTargetY: shoulderY + uh * 0.02,
      });
      ctx.restore();
    }
  }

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

/**
 * Draws completely static tournament human line judges behind the far court.
 */
function drawStaticBackCourtStaff(
  ctx: CanvasRenderingContext2D,
  project: ReturnType<typeof createProjector>
) {
  const drawStaticLineJudge = (
    x: number,
    z: number,
    skin: string,
    skinShadow: string,
    hair: string
  ) => {
    const ground = project({ x, y: 0, z });
    const top = project({ x, y: 1.66, z });
    if (!ground.visible || !top.visible) return;
    const h = Math.max(14, ground.y - top.y);
    const jInk = getAnimeInkWidth(h, 0.85);
    const bx = ground.x;
    const by = ground.y;

    ctx.save();
    ctx.globalAlpha = 0.95;

    // Grounded contact shadow
    ctx.beginPath();
    ctx.ellipse(bx, by + 1, h * 0.22, h * 0.055, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(5, 11, 9, 0.34)';
    ctx.fill();

    // Slightly crouched attentive line-judge stance (feet planted shoulder-width, hands on knees)
    const hipY = by - h * 0.44;
    const shoulderY = by - h * 0.72;
    const headY = by - h * 0.86;

    const lxFoot = bx - h * 0.115;
    const rxFoot = bx + h * 0.115;
    const lxKnee = bx - h * 0.125;
    const rxKnee = bx + h * 0.125;
    const kneeY = by - h * 0.23;

    // Sculpted anime navy trousers & court shoes
    drawAnimeLimb(ctx, bx - h * 0.068, hipY, lxKnee, kneeY, h * 0.052, h * 0.044, {
      baseColor: '#1E2F45',
      shadowColor: '#142030',
      inkWidth: jInk,
      muscleProfile: 'thigh',
    });
    drawAnimeLimb(ctx, lxKnee, kneeY, lxFoot, by - h * 0.02, h * 0.042, h * 0.034, {
      baseColor: '#1B2A3D',
      shadowColor: '#111B28',
      inkWidth: jInk,
      muscleProfile: 'calf',
    });
    drawAnimeLimb(ctx, bx + h * 0.068, hipY, rxKnee, kneeY, h * 0.052, h * 0.044, {
      baseColor: '#21334A',
      shadowColor: '#162333',
      inkWidth: jInk,
      muscleProfile: 'thigh',
    });
    drawAnimeLimb(ctx, rxKnee, kneeY, rxFoot, by - h * 0.02, h * 0.042, h * 0.034, {
      baseColor: '#1E2F45',
      shadowColor: '#142030',
      inkWidth: jInk,
      muscleProfile: 'calf',
    });
    drawAnimeShoe(ctx, lxFoot, by - h * 0.01, h * 0.9, -1, '#1A2226', '#E6ECE8', jInk);
    drawAnimeShoe(ctx, rxFoot, by - h * 0.01, h * 0.9, 1, '#1A2226', '#E6ECE8', jInk);

    // Official navy Grand Slam line-judge polo / jacket with crisp anime ink & collar
    ctx.beginPath();
    ctx.moveTo(bx - h * 0.12, hipY + h * 0.02);
    ctx.lineTo(bx + h * 0.12, hipY + h * 0.02);
    ctx.lineTo(bx + h * 0.15, shoulderY);
    ctx.lineTo(bx - h * 0.15, shoulderY);
    ctx.closePath();
    ctx.fillStyle = '#1E3652';
    ctx.fill();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = jInk;
    ctx.stroke();

    drawAnimeTorsoDetails(ctx, {
      neckX: bx,
      neckY: shoulderY,
      shLX: bx - h * 0.15,
      shLY: shoulderY,
      shRX: bx + h * 0.15,
      shRY: shoulderY,
      hipLX: bx - h * 0.12,
      hipLY: hipY + h * 0.02,
      hipRX: bx + h * 0.12,
      hipRY: hipY + h * 0.02,
      scaleH: h,
      trimColor: '#F2F5F3',
      shadowColor: '#132438',
      skinColor: skin,
      facing: 'front',
    });

    // Arms poised statically down to knees with sculpted anime forearms & hands
    drawAnimeLimb(ctx, bx - h * 0.14, shoulderY + h * 0.02, bx - h * 0.165, hipY - h * 0.04, h * 0.038, h * 0.032, {
      baseColor: '#1E3652',
      shadowColor: '#142438',
      inkWidth: jInk,
      muscleProfile: 'sleeve',
    });
    drawAnimeLimb(ctx, bx - h * 0.165, hipY - h * 0.04, lxKnee, kneeY - h * 0.02, h * 0.028, h * 0.022, {
      baseColor: skin,
      shadowColor: skinShadow,
      inkWidth: jInk,
      muscleProfile: 'forearm',
    });
    drawAnimeLimb(ctx, bx + h * 0.14, shoulderY + h * 0.02, bx + h * 0.165, hipY - h * 0.04, h * 0.038, h * 0.032, {
      baseColor: '#1E3652',
      shadowColor: '#142438',
      inkWidth: jInk,
      muscleProfile: 'sleeve',
    });
    drawAnimeLimb(ctx, bx + h * 0.165, hipY - h * 0.04, rxKnee, kneeY - h * 0.02, h * 0.028, h * 0.022, {
      baseColor: skin,
      shadowColor: skinShadow,
      inkWidth: jInk,
      muscleProfile: 'forearm',
    });

    // Detailed sports-anime line judge head with official tournament cap
    drawAnimeHead(ctx, {
      x: bx,
      y: headY,
      headR: h * 0.076,
      scaleH: h,
      skin,
      skinShadow,
      hair,
      eyeColor: '#1F3042',
      facing: 'front',
      turn: 0,
      expression: 'focused',
      hairStyle: 'slick',
      hasCap: true,
      capColor: '#192E47',
      capAccent: '#E6ECE8',
      drawNeck: true,
      neckTargetX: bx,
      neckTargetY: shoulderY + h * 0.015,
    });

    ctx.restore();
  };

  // Back-court static human line judges (center service line + far left & right singles lines)
  drawStaticLineJudge(0, 17.05, '#E0B596', '#C69776', '#2B221E');
  drawStaticLineJudge(-4.18, 16.95, '#C8926E', '#A87452', '#1C1816');
  drawStaticLineJudge(4.18, 16.95, '#E9C2A4', '#CCA181', '#543D2B');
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
  const rawHorizonY = horizonPt.visible ? horizonPt.y : height * (isFirstPerson ? 0.42 : 0.24);
  const horizonY = Math.max(0, Math.min(height, rawHorizonY));

  const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(10, horizonY + 14));
  skyGrad.addColorStop(0, '#070D0C');
  skyGrad.addColorStop(0.54, '#101C19');
  skyGrad.addColorStop(1, '#1A2B26');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, Math.max(0, Math.min(height, horizonY + 16)));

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

  // Resolve court surface palette (Hard, Clay, Grass + Custom Court & Apron Colors)
  const palette = resolveCourtPalette(state.surfaceSettings);
  const isClay = palette.surface === 'clay';
  const isGrass = palette.surface === 'grass';

  // Outer court apron ground fill (safe when upward serve gaze pushes horizon near viewport bottom)
  if (height > horizonY) {
    const apronGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    apronGrad.addColorStop(0, palette.apronTop);
    apronGrad.addColorStop(1, palette.apronBot);
    ctx.fillStyle = apronGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);
  }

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
    palette.apronBot
  );

  // 3. Main playing court surface (Doubles + Singles)
  const courtGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  courtGrad.addColorStop(0, palette.doublesFar);
  courtGrad.addColorStop(0.52, palette.doublesNear);
  courtGrad.addColorStop(1, palette.doublesFar);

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
  singlesGrad.addColorStop(0, palette.singlesFar);
  singlesGrad.addColorStop(0.48, palette.singlesMid);
  singlesGrad.addColorStop(1, palette.singlesNear);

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

  // Surface-specific texture details: Mowed Grass Stripes, Swept Clay Grain, or Hard-Court Acrylic Sheen
  if (isGrass) {
    const stripeCount = 12;
    const stripeLen = (COURT.halfLength * 2) / stripeCount;
    for (let s = 0; s < stripeCount; s++) {
      const z0 = -COURT.halfLength + s * stripeLen;
      const z1 = z0 + stripeLen;
      drawPolygon(
        ctx,
        project,
        [
          { x: -COURT.doublesHalfWidth, y: 0.0008, z: z1 },
          { x: COURT.doublesHalfWidth, y: 0.0008, z: z1 },
          { x: COURT.doublesHalfWidth, y: 0.0008, z: z0 },
          { x: -COURT.doublesHalfWidth, y: 0.0008, z: z0 },
        ],
        s % 2 === 0 ? 'rgba(255, 255, 255, 0.055)' : 'rgba(6, 22, 10, 0.075)'
      );
    }
  } else if (isClay) {
    // Subtle swept red-clay texture bands & warm matte mineral reflection
    const bandCount = 10;
    const bandLen = (COURT.halfLength * 2) / bandCount;
    for (let b = 0; b < bandCount; b++) {
      const z0 = -COURT.halfLength + b * bandLen;
      const z1 = z0 + bandLen * 0.55;
      drawPolygon(
        ctx,
        project,
        [
          { x: -COURT.doublesHalfWidth, y: 0.0008, z: z1 },
          { x: COURT.doublesHalfWidth, y: 0.0008, z: z1 },
          { x: COURT.doublesHalfWidth, y: 0.0008, z: z0 },
          { x: -COURT.doublesHalfWidth, y: 0.0008, z: z0 },
        ],
        b % 2 === 0 ? 'rgba(255, 214, 178, 0.048)' : 'rgba(64, 22, 8, 0.055)'
      );
    }
  } else {
    // Subtle floodlight specular reflection sheen across the center acrylic hard court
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
      sheenGrad.addColorStop(0, 'rgba(235, 248, 242, 0.095)');
      sheenGrad.addColorStop(0.55, 'rgba(235, 248, 242, 0.028)');
      sheenGrad.addColorStop(1, 'rgba(235, 248, 242, 0)');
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
  }

  // Deterministic authentic Grand Slam baseline wear patches adapted per surface
  const wearSpots = [
    { x: 0, z: -11.6, rx: 1.9, rz: 0.85 },
    { x: -3.2, z: -11.7, rx: 1.15, rz: 0.65 },
    { x: 3.2, z: -11.7, rx: 1.15, rz: 0.65 },
    { x: 0, z: 11.6, rx: 1.9, rz: 0.85 },
    { x: -3.1, z: 11.7, rx: 1.1, rz: 0.6 },
    { x: 3.1, z: 11.7, rx: 1.1, rz: 0.6 },
  ];
  ctx.save();
  ctx.fillStyle = isGrass
    ? 'rgba(182, 152, 102, 0.22)'
    : isClay
      ? 'rgba(244, 178, 134, 0.12)'
      : 'rgba(195, 224, 210, 0.045)';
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

  // Fading shoe skid marks left behind during wide slides (tinted per surface)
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
      ctx.strokeStyle = isClay
        ? `rgba(248, 178, 130, ${life * 0.36})`
        : isGrass
          ? `rgba(176, 148, 96, ${life * 0.28})`
          : `rgba(220, 238, 232, ${life * 0.22})`;
      ctx.lineWidth = Math.max(1.2, Math.min(3.8, p1.scale * (isClay ? 0.065 : 0.05)));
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

  // 4. High-Contrast Interactive Tappable Court Boxes (stands out sharply on Hard, Clay, Grass & custom colors!)
  const interactiveZones = computeInteractiveCourtZones(width, height, state);
  const labelMap = new Map<string, CourtZoneLabelInfo>(
    (state.zoneLabels ?? []).map((item) => [item.id, item])
  );
  const zonePulse = 0.5 + 0.5 * Math.sin(animTimeMs * 0.0072);

  if (interactiveZones.length > 0) {
    const isServe = interactiveZones[0].kind === 'serve';
    const activeId = isServe ? state.activeServeTarget : state.highlightDirection;
    const hasHover = Boolean(activeId);

    interactiveZones.forEach((zone) => {
      const info = labelMap.get(zone.id);
      const isSafest = Boolean(info?.isSafest);
      const isSelected = activeId === zone.id;
      const dimmed = hasHover && !isSelected;

      const tracePoly = () => {
        ctx.beginPath();
        ctx.moveTo(zone.polygon[0].x, zone.polygon[0].y);
        for (let i = 1; i < zone.polygon.length; i++) {
          ctx.lineTo(zone.polygon[i].x, zone.polygon[i].y);
        }
        ctx.closePath();
      };

      // High-contrast fill
      tracePoly();
      if (isSelected) {
        ctx.fillStyle = isSafest ? 'rgba(220, 242, 24, 0.5)' : 'rgba(220, 242, 24, 0.4)';
      } else if (isSafest) {
        ctx.fillStyle = dimmed
          ? 'rgba(220, 242, 24, 0.18)'
          : `rgba(220, 242, 24, ${0.32 + zonePulse * 0.14})`;
      } else {
        ctx.fillStyle = dimmed
          ? 'rgba(255, 255, 255, 0.08)'
          : `rgba(255, 255, 255, ${0.2 + zonePulse * 0.07})`;
      }
      ctx.fill();

      // Dark outer contrast halo stroke beneath the luminous border so boxes pop on ANY surface color
      ctx.save();
      ctx.lineJoin = 'round';
      tracePoly();
      ctx.strokeStyle = dimmed ? 'rgba(6, 12, 10, 0.35)' : 'rgba(6, 12, 10, 0.72)';
      ctx.lineWidth = isSelected ? 6.2 : isSafest ? 5.8 : 4.4;
      ctx.stroke();

      // Luminous inner box border
      tracePoly();
      if (isSelected) {
        ctx.strokeStyle = '#DCF218';
        ctx.lineWidth = 3.6;
      } else if (isSafest) {
        ctx.strokeStyle = dimmed ? 'rgba(220, 242, 24, 0.55)' : '#DCF218';
        ctx.lineWidth = dimmed ? 2.2 : 3.3;
      } else {
        ctx.strokeStyle = dimmed
          ? 'rgba(255, 255, 255, 0.35)'
          : `rgba(255, 255, 255, ${0.86 + zonePulse * 0.14})`;
        ctx.lineWidth = dimmed ? 1.6 : 2.4;
      }
      ctx.stroke();
      ctx.restore();

      // Crisp corner accent brackets on all 4 corners of each box so each tappable section reads unmistakably
      if (!dimmed && zone.polygon.length >= 4) {
        ctx.save();
        ctx.strokeStyle = isSelected || isSafest ? '#DCF218' : '#FFFFFF';
        ctx.lineWidth = isSelected || isSafest ? 3.0 : 2.3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const pts = zone.polygon;
        for (let ci = 0; ci < pts.length; ci++) {
          const prev = pts[(ci + pts.length - 1) % pts.length];
          const cur = pts[ci];
          const next = pts[(ci + 1) % pts.length];
          const f = 0.22;
          ctx.beginPath();
          ctx.moveTo(cur.x + (prev.x - cur.x) * f, cur.y + (prev.y - cur.y) * f);
          ctx.lineTo(cur.x, cur.y);
          ctx.lineTo(cur.x + (next.x - cur.x) * f, cur.y + (next.y - cur.y) * f);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Target beacon inside every tappable box (bold pulsing lime ring on safest, crisp white target ring on others)
      if (!dimmed) {
        const ringR = isSafest
          ? (isCompact ? 12 : 15.5) + zonePulse * 4.5
          : (isCompact ? 8.5 : 10.5) + zonePulse * 2.2;
        ctx.save();
        // Dark contrast backing ellipse for legibility on bright clay/grass/custom colors
        ctx.beginPath();
        ctx.ellipse(zone.center.x, zone.center.y, ringR + 2, (ringR + 2) * 0.42, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(6, 12, 10, 0.52)';
        ctx.lineWidth = isSafest ? 3.2 : 2.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(zone.center.x, zone.center.y, ringR, ringR * 0.42, 0, 0, Math.PI * 2);
        ctx.strokeStyle = isSafest || isSelected
          ? `rgba(220, 242, 24, ${0.82 + zonePulse * 0.18})`
          : `rgba(255, 255, 255, ${0.72 + zonePulse * 0.22})`;
        ctx.lineWidth = isSafest || isSelected ? 2.3 : 1.7;
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(zone.center.x, zone.center.y, ringR * 0.42, ringR * 0.18, 0, 0, Math.PI * 2);
        ctx.fillStyle = isSafest || isSelected ? '#DCF218' : '#FFFFFF';
        ctx.fill();
        ctx.restore();
      }

      // Directional trajectory arrow originating from user to far court section (with dark backing halo)
      const strokeColor = isSelected
        ? '#DCF218'
        : isSafest
          ? dimmed
            ? 'rgba(220, 242, 24, 0.48)'
            : '#DCF218'
          : dimmed
            ? 'rgba(255, 255, 255, 0.22)'
            : 'rgba(255, 255, 255, 0.85)';
      ctx.save();
      if (!isSafest || dimmed) {
        ctx.setLineDash([8, 5]);
        ctx.lineDashOffset = -(animTimeMs * 0.032) % 26;
      } else {
        ctx.setLineDash([12, 4]);
        ctx.lineDashOffset = -(animTimeMs * 0.044) % 32;
      }
      if (!dimmed) {
        ctx.beginPath();
        ctx.moveTo(zone.origin.x, zone.origin.y);
        ctx.lineTo(zone.arrowTip.x, zone.arrowTip.y);
        ctx.strokeStyle = 'rgba(6, 12, 10, 0.48)';
        ctx.lineWidth = isSelected ? 5.4 : isSafest ? 4.8 : 3.4;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(zone.origin.x, zone.origin.y);
      ctx.lineTo(zone.arrowTip.x, zone.arrowTip.y);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = isSelected ? 3.4 : isSafest ? 3.0 : 2.0;
      ctx.stroke();
      ctx.restore();
      drawArrowhead(
        ctx,
        zone.origin.x,
        zone.origin.y,
        zone.arrowTip.x,
        zone.arrowTip.y,
        isSelected ? 12 : isSafest ? 11 : 8.5,
        strokeColor
      );
    });
  }

  // 5. Crisp white ITF court lines
  const lineColor = palette.lineColor;
  const baseW = Math.max(1.2, width * 0.0017);

  drawLine3D(ctx, project, { x: -COURT.doublesHalfWidth, y: 0, z: COURT.halfLength }, { x: COURT.doublesHalfWidth, y: 0, z: COURT.halfLength }, lineColor, baseW * 0.95);
  drawLine3D(ctx, project, { x: -COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength }, { x: COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength }, lineColor, baseW * 1.55);
  drawLine3D(ctx, project, { x: -COURT.doublesHalfWidth, y: 0, z: COURT.halfLength }, { x: -COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength }, 'rgba(247, 249, 247, 0.8)', baseW);
  drawLine3D(ctx, project, { x: COURT.doublesHalfWidth, y: 0, z: COURT.halfLength }, { x: COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength }, 'rgba(247, 249, 247, 0.8)', baseW);
  drawLine3D(ctx, project, { x: -COURT.singlesHalfWidth, y: 0, z: COURT.halfLength }, { x: -COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength }, lineColor, baseW * 1.15);
  drawLine3D(ctx, project, { x: COURT.singlesHalfWidth, y: 0, z: COURT.halfLength }, { x: COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength }, lineColor, baseW * 1.15);
  drawLine3D(ctx, project, { x: -COURT.singlesHalfWidth, y: 0, z: COURT.serviceLine }, { x: COURT.singlesHalfWidth, y: 0, z: COURT.serviceLine }, lineColor, baseW);
  drawLine3D(ctx, project, { x: -COURT.singlesHalfWidth, y: 0, z: -COURT.serviceLine }, { x: COURT.singlesHalfWidth, y: 0, z: -COURT.serviceLine }, lineColor, baseW * 1.25);
  drawLine3D(ctx, project, { x: 0, y: 0, z: COURT.serviceLine }, { x: 0, y: 0, z: -COURT.serviceLine }, lineColor, baseW * 1.1);
  drawLine3D(ctx, project, { x: 0, y: 0, z: COURT.halfLength }, { x: 0, y: 0, z: COURT.halfLength - 0.35 }, lineColor, baseW);
  drawLine3D(ctx, project, { x: 0, y: 0, z: -COURT.halfLength }, { x: 0, y: 0, z: -COURT.halfLength + 0.42 }, lineColor, baseW * 1.3);

  // 5b. Static tournament line judges & ball girls poised behind the far court
  drawStaticBackCourtStaff(ctx, project);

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

  // 7. Far AI opponent (with Trophy Position serve mechanics, sliding, scrambling & sportsmanship greeting/hug)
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
    state.aiStridePhase,
    state.sportsmanshipState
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

  // 10. Near-side particles, impact flash, player serve toss ball, and ball
  drawParticles(false);
  drawHitFlash(false);
  drawBallAndTrail(false);

  if (state.playerTossBall) {
    const ptp = project(state.playerTossBall);
    if (ptp.visible) {
      const r = Math.max(4, Math.min(isFirstPerson ? 26 : 14, ptp.scale * (isFirstPerson ? 0.068 : 0.075)));
      ctx.beginPath();
      ctx.arc(ptp.x, ptp.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#DCF218';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ptp.x - r * 0.25, ptp.y - r * 0.25, r * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fill();
    }
  }

  // 11. Near user: True First-Person shows ONLY the detailed pro racquet (or warm embrace arms during hug); Follow/Fixed show full athlete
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
      state.playerServeTossProgress ?? 0,
      state.playerServeJump ?? 0,
      state.playerSplitStep ?? 0,
      state.ball ? state.ball.x : null,
      'Right-handed',
      nearKit,
      animTimeMs,
      state.playerSlide,
      state.playerScramble ?? 0,
      state.playerStridePhase,
      state.sportsmanshipState
    );
  }

  // 11b. Interactive Court Surface Selector Mounted in the Spectator Stands Above the Court
  const standsBoardRect = computeStandsSurfaceBoardRect(width, height, state);
  if (standsBoardRect) {
    const { x: bx, y: by, width: bw, height: bh } = standsBoardRect;
    const activeSurfaceKey = state.surfaceSettings?.surface ?? 'hard';
    const preset = COURT_SURFACE_PRESETS[activeSurfaceKey];
    const swatchHex = state.surfaceSettings?.customCourtColor ?? preset.courtColor;
    const hovered = Boolean(state.hoverStandsSurface);
    const guideHighlighted = Boolean(state.surfaceGuideText);
    const pulseAmt = guideHighlighted ? 0.55 + 0.45 * Math.sin(animTimeMs * 0.0062) : 0;

    ctx.save();
    // Subtle dark-aluminum support posts anchoring the signage board onto the spectator stands
    ctx.fillStyle = 'rgba(8, 14, 12, 0.72)';
    ctx.fillRect(bx + 18, by + bh - 1, 3, 7);
    ctx.fillRect(bx + bw - 21, by + bh - 1, 3, 7);

    // Outer shadow halo (plus luminous lime highlight ring while in-game nudge points to the toggle)
    if (guideHighlighted) {
      fillRoundedRect(
        ctx,
        bx - 4,
        by - 4,
        bw + 8,
        bh + 8,
        10,
        `rgba(220, 242, 24, ${(0.16 + pulseAmt * 0.16).toFixed(3)})`
      );
    }
    fillRoundedRect(ctx, bx - 1.5, by - 1.5, bw + 3, bh + 3, 8, 'rgba(4, 9, 8, 0.55)');
    // Stadium balustrade board housing
    fillRoundedRect(
      ctx,
      bx,
      by,
      bw,
      bh,
      7,
      hovered ? 'rgba(20, 34, 29, 0.96)' : 'rgba(11, 20, 17, 0.90)',
      hovered || guideHighlighted ? 'rgba(220, 242, 24, 0.95)' : 'rgba(255, 255, 255, 0.24)',
      hovered || guideHighlighted ? 1.65 : 1.15
    );

    // Subtle top rim highlight bar
    ctx.fillStyle = hovered || guideHighlighted ? 'rgba(220, 242, 24, 0.28)' : 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(bx + 8, by + 1.5, bw - 16, 1.5);

    // Active court surface color dot
    const dotR = isCompact ? 5 : 5.5;
    const dotX = bx + (isCompact ? 13 : 16);
    const dotY = by + bh * 0.5;
    ctx.beginPath();
    ctx.arc(dotX, dotY, dotR, 0, Math.PI * 2);
    ctx.fillStyle = swatchHex;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Primary surface label ("Hard Court" / "Clay Court" / "Grass Court")
    const titleFont = isCompact ? 11 : 12;
    ctx.font = `600 ${titleFont}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const primaryLabel = isCompact ? preset.label : `${preset.label} Court`;
    ctx.fillText(primaryLabel, dotX + dotR + 7, dotY + 0.5);

    // Right-aligned subtle action hint ("Switch") in electric lime
    const actionFont = isCompact ? 9.5 : 10.5;
    ctx.font = `600 ${actionFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = hovered ? '#FFFFFF' : '#DCF218';
    ctx.textAlign = 'right';
    ctx.fillText('SWITCH', bx + bw - (isCompact ? 9 : 11), dotY + 0.5);

    // In-game pointer callout appearing above the surface toggle (matching the highlighted-box guide style)
    if (state.surfaceGuideText) {
      const guide = computeSurfaceGuideCalloutRect(width, standsBoardRect, state.surfaceGuideText);
      const gFontSize = isCompact ? 12 : 13;
      ctx.font = `600 ${gFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const measuredW = Math.ceil(ctx.measureText(guide.label).width);
      const padX = isCompact ? 12 : 16;
      const gW = Math.min(width - 20, Math.max(bw, measuredW + padX * 2));
      const gH = guide.height;
      const gX =
        guide.placement === 'top'
          ? Math.max(10, Math.min(width - gW - 10, bx + bw - gW))
          : Math.max(10, bx - 22 - gW);
      const gY = guide.y;

      const bobPx = Math.sin(animTimeMs * 0.0068) * 2.8;
      let startX: number;
      let startY: number;
      let targetX: number;
      let targetY: number;

      if (guide.placement === 'top') {
        startX = Math.max(gX + 18, Math.min(gX + gW - 18, bx + bw * 0.5));
        startY = gY + gH + 1;
        targetX = bx + bw * 0.5;
        targetY = by - 5 + bobPx;
      } else {
        startX = gX + gW + 1;
        startY = gY + gH * 0.5;
        targetX = bx - 5 + bobPx;
        targetY = by + bh * 0.5;
      }

      // Dark outer halo for arrow legibility
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(targetX, targetY);
      ctx.strokeStyle = 'rgba(6, 12, 10, 0.65)';
      ctx.lineWidth = 4.8;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Animated dashed lime indicator shaft pointing directly to the surface toggle
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(targetX, targetY);
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -(animTimeMs * 0.032) % 20;
      ctx.strokeStyle = '#DCF218';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();

      drawArrowhead(ctx, startX, startY, targetX, targetY, 9.5, '#DCF218');

      // Matching high-contrast stadium callout box
      fillRoundedRect(ctx, gX - 2, gY - 2, gW + 4, gH + 4, 11, 'rgba(5, 11, 9, 0.52)');
      fillRoundedRect(ctx, gX, gY, gW, gH, 9, 'rgba(13, 21, 18, 0.94)');

      ctx.beginPath();
      ctx.roundRect(gX, gY, gW, gH, 9);
      ctx.strokeStyle = 'rgba(220, 242, 24, 0.88)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(guide.label, gX + gW * 0.5, gY + gH * 0.5 + 0.5, gW - padX * 1.4);
    }

    ctx.restore();
  }

  // 12. Unobstructed Stadium-Stands Tap Guide + Animated Indicator Arrows pointing to Highlighted Boxes
  if (state.boxGuideText && interactiveZones.length > 0) {
    ctx.save();
    const labelText = state.boxGuideText;
    const fontSize = isCompact ? 12.5 : 14;
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const textMetrics = ctx.measureText(labelText);
    const padX = isCompact ? 14 : 18;
    const boxW = Math.min(width - 24, Math.ceil(textMetrics.width) + padX * 2);
    const boxH = isCompact ? 34 : 38;
    const boxX = (width - boxW) * 0.5;

    // Place cleanly inside the stadium stands band (above backwall & far court, safely below top HUD/countdown & surface sign)
    const minTopY =
      isCompact && standsBoardRect
        ? Math.max(86, standsBoardRect.y + standsBoardRect.height + 6)
        : isCompact
          ? 86
          : 92;
    const standsMidY = standsTopY + Math.max(0, wallTopY - standsTopY) * 0.52;
    const maxTopY = Math.max(minTopY, wallTopY - boxH * 0.65);
    const boxY = Math.max(minTopY, Math.min(maxTopY, standsMidY - boxH * 0.5));
    const boxBottomY = boxY + boxH;

    // Sort highlighted zones left-to-right so indicator arrows fan smoothly without crossing
    const sortedZones = [...interactiveZones].sort((a, b) => a.center.x - b.center.x);
    const bobPx = Math.sin(animTimeMs * 0.0068) * 3.2;

    sortedZones.forEach((zone, idx) => {
      const info = labelMap.get(zone.id);
      const isSafest = Boolean(info?.isSafest);

      // Anchor each arrow evenly along the bottom edge of the stands text box
      const frac = sortedZones.length === 1 ? 0.5 : (idx + 0.5) / sortedZones.length;
      const startX = boxX + boxW * (0.2 + frac * 0.6);
      const startY = boxBottomY + 2;

      // Target the top-center boundary of each highlighted box so arrows never cover the box interior
      let topY = Infinity;
      for (const pt of zone.polygon) {
        if (pt.y < topY) topY = pt.y;
      }
      const targetX = zone.center.x;
      const targetY = Math.max(startY + 26, (Number.isFinite(topY) ? topY : zone.center.y) - 8 + bobPx);

      // Gentle quadratic curve fanning cleanly out from the stands text box down to the highlighted box
      const ctrlX = startX + (targetX - startX) * 0.58;
      const ctrlY = startY + (targetY - startY) * 0.32;

      // Dark outer halo for effortless readability across wall, crowd & court lines
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, targetX, targetY);
      ctx.strokeStyle = 'rgba(6, 12, 10, 0.62)';
      ctx.lineWidth = isSafest ? 5.2 : 4.0;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Luminous dashed indicator shaft animated smoothly downward toward the highlighted box
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, targetX, targetY);
      ctx.setLineDash(isSafest ? [8, 5] : [6, 5]);
      ctx.lineDashOffset = -(animTimeMs * 0.036) % 26;
      ctx.strokeStyle = isSafest ? '#DCF218' : 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = isSafest ? 2.8 : 2.1;
      ctx.stroke();
      ctx.restore();

      // Crisp arrowhead aligned to the tangent at the tip of the quadratic curve
      const tanX = targetX - ctrlX;
      const tanY = targetY - ctrlY;
      const tipTailX = targetX - tanX * 0.2;
      const tipTailY = targetY - tanY * 0.2;
      drawArrowhead(
        ctx,
        tipTailX,
        tipTailY,
        targetX,
        targetY,
        isSafest ? 11 : 9,
        isSafest ? '#DCF218' : '#FFFFFF'
      );
    });

    // Crisp stadium-stands callout box
    fillRoundedRect(ctx, boxX - 2, boxY - 2, boxW + 4, boxH + 4, 11, 'rgba(5, 11, 9, 0.52)');
    fillRoundedRect(ctx, boxX, boxY, boxW, boxH, 9, 'rgba(13, 21, 18, 0.93)');

    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 9);
    ctx.strokeStyle = 'rgba(220, 242, 24, 0.82)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, boxX + boxW * 0.5, boxY + boxH * 0.5 + 0.5, boxW - padX * 1.4);
    ctx.restore();
  }

  ctx.restore();
}
