import type { CameraMode, CourtRenderState, CourtSide, ServeZone, ShotDirection, Vec3 } from '../types/tennis';
import { COURT, COURT_LEVEL_CAMERA, createProjector } from './projection';
import { resolveShotDirectionGeometry } from './engine';

/**
 * Configures a canvas backing store for ultra-high-definition supersampled rendering
 * while respecting platform GPU memory ceilings (preventing blank canvases on iOS/mobile).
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

  // Aggressive supersampling for ultra-crisp vector edges (higher ceiling on desktop, safe GPU cap on mobile)
  let targetDpr = isMobile
    ? Math.min(5, Math.max(nativeDpr * 1.5, 3.5))
    : Math.min(6, Math.max(nativeDpr * 2.5, 4));

  const maxDim = isMobile ? 4096 : 7680;
  const maxPixels = isMobile ? 12_500_000 : 24_000_000;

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
    // Graceful fallback if backing store exceeded GPU limit
    const fallbackDpr = Math.min(2, nativeDpr);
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
  fillStyle: string,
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

function getServeZoneBounds(side: CourtSide, zone: ServeZone, forPlayerServe = false): [number, number] {
  // Receiving box on near court (AI serving) vs far court (Player serving)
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

function drawMinimalPlayer(
  ctx: CanvasRenderingContext2D,
  project: ReturnType<typeof createProjector>,
  pos: { x: number; z: number },
  isNearPlayer: boolean,
  swingProgress: number,
  ballX: number | null
) {
  const ground = project({ x: pos.x, y: 0, z: pos.z });
  const headTop = project({ x: pos.x, y: 1.78, z: pos.z });
  if (!ground.visible || !headTop.visible) return;

  const h = Math.max(22, ground.y - headTop.y);
  const scale = h / 1.78;

  // Ground contact shadow
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(ground.x, ground.y + 1, h * 0.24, h * 0.055, 0, 0, Math.PI * 2);
  ctx.fillStyle = isNearPlayer ? 'rgba(8, 16, 13, 0.34)' : 'rgba(8, 16, 13, 0.28)';
  ctx.fill();

  // Subtle transparency for near player so ball visibility is never obstructed
  ctx.globalAlpha = isNearPlayer ? 0.86 : 0.96;

  const swingSide = ballX !== null && ballX < pos.x ? -1 : 1;
  const swingArc = Math.sin(swingProgress * Math.PI);
  const torsoTilt = swingSide * swingArc * h * 0.06;

  const hipY = ground.y - h * 0.48;
  const shoulderY = ground.y - h * 0.77;
  const headY = ground.y - h * 0.89;

  const primaryColor = isNearPlayer ? '#F8FAF8' : '#141B18';
  const secondaryColor = isNearPlayer ? '#CBD5CE' : '#2C3A34';
  const accentStroke = isNearPlayer ? 'rgba(20, 24, 22, 0.45)' : 'rgba(248, 250, 248, 0.35)';

  // Legs (athletic split stance)
  ctx.strokeStyle = primaryColor;
  ctx.lineWidth = Math.max(2, scale * 0.095);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const stanceWidth = h * 0.14;
  ctx.beginPath();
  ctx.moveTo(ground.x - stanceWidth, ground.y);
  ctx.lineTo(ground.x - stanceWidth * 0.65, ground.y - h * 0.25);
  ctx.lineTo(ground.x - stanceWidth * 0.32 + torsoTilt * 0.3, hipY);
  ctx.moveTo(ground.x + stanceWidth, ground.y);
  ctx.lineTo(ground.x + stanceWidth * 0.65, ground.y - h * 0.25);
  ctx.lineTo(ground.x + stanceWidth * 0.32 + torsoTilt * 0.3, hipY);
  ctx.stroke();

  // Torso (minimal geometric athletic taper)
  ctx.beginPath();
  ctx.moveTo(ground.x - h * 0.11 + torsoTilt * 0.4, hipY);
  ctx.lineTo(ground.x + h * 0.11 + torsoTilt * 0.4, hipY);
  ctx.lineTo(ground.x + h * 0.145 + torsoTilt, shoulderY);
  ctx.lineTo(ground.x - h * 0.145 + torsoTilt, shoulderY);
  ctx.closePath();
  ctx.fillStyle = primaryColor;
  ctx.fill();
  ctx.strokeStyle = accentStroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Head
  ctx.beginPath();
  ctx.arc(ground.x + torsoTilt, headY, h * 0.082, 0, Math.PI * 2);
  ctx.fillStyle = primaryColor;
  ctx.fill();

  // Non-racket balance arm
  const offSide = -swingSide;
  ctx.strokeStyle = secondaryColor;
  ctx.lineWidth = Math.max(1.8, scale * 0.07);
  ctx.beginPath();
  ctx.moveTo(ground.x + offSide * h * 0.13 + torsoTilt, shoulderY + h * 0.03);
  ctx.lineTo(ground.x + offSide * h * 0.22 + torsoTilt, shoulderY + h * 0.17);
  ctx.stroke();

  // Racket arm + crisp minimal racket frame
  const shoulderX = ground.x + swingSide * h * 0.13 + torsoTilt;
  const handX =
    shoulderX + swingSide * h * (0.14 + swingArc * 0.18) - swingSide * swingArc * h * 0.08;
  const handY = shoulderY + h * (0.16 - swingArc * 0.22);

  ctx.strokeStyle = primaryColor;
  ctx.lineWidth = Math.max(2, scale * 0.075);
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY + h * 0.03);
  ctx.lineTo(handX, handY);
  ctx.stroke();

  // Racket shaft & oval head
  const racketAngle = swingSide * (0.55 - swingArc * 1.15);
  const shaftLen = h * 0.14;
  const headCenterX = handX + Math.sin(racketAngle) * shaftLen;
  const headCenterY = handY - Math.cos(racketAngle) * shaftLen;

  ctx.strokeStyle = isNearPlayer ? '#D4EC00' : '#E2E8E4';
  ctx.lineWidth = Math.max(1.4, scale * 0.032);
  ctx.beginPath();
  ctx.moveTo(handX, handY);
  ctx.lineTo(headCenterX, headCenterY);
  ctx.stroke();

  ctx.save();
  ctx.translate(headCenterX, headCenterY);
  ctx.rotate(racketAngle);
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.07, h * 0.058, h * 0.082, 0, 0, Math.PI * 2);
  ctx.fillStyle = isNearPlayer ? 'rgba(212, 236, 0, 0.14)' : 'rgba(226, 232, 228, 0.12)';
  ctx.fill();
  ctx.stroke();
  ctx.restore();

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
  const swingArc = Math.sin(swingProgress * Math.PI);
  const isBackhand = ballX !== null && ballX < playerX - 0.15;
  const sideSign = isBackhand ? -1 : 1;

  // Compact, unobtrusive foreground racket silhouette that sweeps crisply on impact
  const unit = Math.min(width, height);
  const idleX = width * 0.84;
  const idleY = height * 1.03;
  const swingX = isBackhand
    ? width * (0.18 + swingProgress * 0.62)
    : width * (0.84 - swingProgress * 0.56);
  const swingY = height * (1.02 - swingArc * 0.23);

  const gripX = swingProgress > 0.01 ? swingX : idleX;
  const gripY = swingProgress > 0.01 ? swingY : idleY;
  const angle =
    swingProgress > 0.01
      ? sideSign * (0.48 - swingProgress * 1.38)
      : -0.32;

  const shaftLen = unit * 0.145;
  const headRx = unit * 0.056;
  const headRy = unit * 0.082;

  ctx.save();
  ctx.globalAlpha = swingProgress > 0.01 ? 0.58 + swingArc * 0.34 : 0.42;
  ctx.translate(gripX, gripY);
  ctx.rotate(angle);

  // Subtle swing swoosh trail when striking
  if (swingArc > 0.12) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, -shaftLen - headRy * 0.7, unit * 0.13, -Math.PI * 0.75, -Math.PI * 0.25);
    ctx.strokeStyle = `rgba(220, 242, 24, ${swingArc * 0.32})`;
    ctx.lineWidth = Math.max(2, unit * 0.008);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Grip & throat shaft
  ctx.strokeStyle = '#E8EFE9';
  ctx.lineWidth = Math.max(3, unit * 0.01);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, unit * 0.04);
  ctx.lineTo(0, -shaftLen);
  ctx.stroke();

  // Translucent stringbed + crisp minimal hoop
  const headCenterY = -shaftLen - headRy * 0.82;
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(220, 242, 24, 0.08)';
  ctx.fill();

  // Subtle stringbed grid clipped to hoop
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(247, 249, 247, 0.28)';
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
  ctx.restore();

  // Outer frame rim
  ctx.beginPath();
  ctx.ellipse(0, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#DCF218';
  ctx.lineWidth = Math.max(2.2, unit * 0.0068);
  ctx.stroke();

  ctx.restore();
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

  const project = createProjector(
    width,
    height,
    COURT_LEVEL_CAMERA,
    state.cameraFocus,
    Boolean(state.followCamera),
    cameraMode,
    cameraLookX
  );

  // 1. Minimalist architectural stadium backdrop (calm matte slate-forest gradient)
  const horizonPt = project({ x: isFirstPerson ? cameraLookX : 0, y: 0, z: isFirstPerson ? 120 : 45 });
  const horizonY = horizonPt.visible ? horizonPt.y : height * (isFirstPerson ? 0.42 : 0.24);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
  skyGrad.addColorStop(0, '#101514');
  skyGrad.addColorStop(1, '#18211F');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, Math.max(0, horizonY + 14));

  // Subtle architectural backwall band behind the far court
  const wallTopY = Math.max(0, horizonY - height * 0.09);
  ctx.fillStyle = '#152420';
  ctx.fillRect(0, wallTopY, width, Math.max(0, horizonY - wallTopY + 12));

  // Clean horizontal architectural sightline divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, wallTopY);
  ctx.lineTo(width, wallTopY);
  ctx.stroke();

  // Outer court apron ground fill
  const apronGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  apronGrad.addColorStop(0, '#162722');
  apronGrad.addColorStop(1, '#121C19');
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
    '#1A2E28'
  );

  // 3. Main playing court surface (classic minimalist tournament green)
  drawPolygon(
    ctx,
    project,
    [
      { x: -COURT.doublesHalfWidth, y: 0, z: COURT.halfLength },
      { x: COURT.doublesHalfWidth, y: 0, z: COURT.halfLength },
      { x: COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength },
      { x: -COURT.doublesHalfWidth, y: 0, z: -COURT.halfLength },
    ],
    '#205441'
  );

  // Subtle tonal depth inside singles court
  drawPolygon(
    ctx,
    project,
    [
      { x: -COURT.singlesHalfWidth, y: 0, z: COURT.halfLength },
      { x: COURT.singlesHalfWidth, y: 0, z: COURT.halfLength },
      { x: COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength },
      { x: -COURT.singlesHalfWidth, y: 0, z: -COURT.halfLength },
    ],
    '#235C47'
  );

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

      // Draw incoming serve trajectory arrow during DIRECTION_CONFIRM preview
      if (isPreview) {
        const laneCenterX = (x0 + x1) * 0.5;
        const seg = project.segment(
          { x: state.aiPos.x, y: 0.04, z: 11.4 },
          { x: laneCenterX, y: 0.02, z: -4.2 }
        );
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

  // Multi-direction full court preview during DIRECTION_CONFIRM (shows every possible ball path)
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
  const lineColor = 'rgba(247, 249, 247, 0.92)';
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

  // 6. Expanding court bounce mark (on court surface)
  if (state.bounceMark && state.bounceMark.ageMs < 950) {
    const bp = project({ x: state.bounceMark.x, y: 0.01, z: state.bounceMark.z });
    if (bp.visible) {
      const progress = state.bounceMark.ageMs / 950;
      const radius = Math.max(4.5, bp.scale * (0.14 + progress * 0.48));
      const dotR = Math.max(2.2, bp.scale * 0.055);
      ctx.save();
      // Subtle court-contact point dot so in-court landing spot reads clearly
      ctx.beginPath();
      ctx.ellipse(bp.x, bp.y, dotR, dotR * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(220, 242, 24, ${(1 - progress) * 0.78})`;
      ctx.fill();
      // Expanding bounce ring
      ctx.beginPath();
      ctx.ellipse(bp.x, bp.y, radius, radius * 0.34, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(218, 240, 20, ${(1 - progress) * 0.9})`;
      ctx.lineWidth = 1.75;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 7. Far AI opponent (drawn behind net)
  drawMinimalPlayer(
    ctx,
    project,
    state.aiPos,
    false,
    state.aiSwingProgress,
    state.ball ? state.ball.x : null
  );

  // AI serve toss ball (when tossing behind far baseline)
  if (state.aiTossBall) {
    const tp = project(state.aiTossBall);
    if (tp.visible) {
      const r = Math.max(2.6, tp.scale * 0.075);
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#D8EE10';
      ctx.fill();
    }
  }

  // 8. Ball if currently on the FAR side of the net (z > 0)
  const drawBallAndTrail = (filterFar: boolean) => {
    if (!state.ball) return;
    const isFar = state.ball.z > 0;
    if (isFar !== filterFar) return;

    // Ground shadow
    const shadow = project({ x: state.ball.x, y: 0.01, z: state.ball.z });
    if (shadow.visible) {
      const heightFade = Math.max(0.2, 1 - state.ball.y * 0.18);
      const sr = Math.max(2.2, shadow.scale * 0.09 * heightFade);
      ctx.beginPath();
      ctx.ellipse(shadow.x, shadow.y, sr * 1.25, sr * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(5, 12, 9, ${0.42 * heightFade})`;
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
        ctx.strokeStyle = `rgba(218, 240, 20, ${frac * 0.42})`;
        ctx.lineWidth = Math.max(1, Math.min(isFirstPerson ? 14 : 9, p1.scale * 0.065 * frac));
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    // Crisp optic-yellow tennis ball
    const bp = project(state.ball);
    if (bp.visible) {
      const r = Math.max(
        3.2,
        Math.min(isFirstPerson ? 22 : 13, bp.scale * (isFirstPerson ? 0.056 : 0.072))
      );
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#DCF218';
      ctx.fill();

      // Subtle rim highlight
      ctx.beginPath();
      ctx.arc(bp.x - r * 0.25, bp.y - r * 0.25, r * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fill();
    }
  };

  drawBallAndTrail(true);

  // 9. Minimalist Tennis Net (at z = 0) — segmented with near-plane clipping so close-up net volleys stay crisp
  const meshCols = 26;
  const getNetSagY = (wx: number) =>
    COURT.netHeightCenter +
    (COURT.netHeightPost - COURT.netHeightCenter) * Math.pow(Math.abs(wx) / COURT.netPostX, 2);

  // Translucent net body (built from clipped vertical strips so it never vanishes at close net range)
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
      'rgba(12, 20, 17, 0.34)'
    );
  }

  // Fine minimal net mesh verticals
  for (let i = 1; i < meshCols; i++) {
    const wx = -COURT.netPostX + (i / meshCols) * (COURT.netPostX * 2);
    drawLine3D(
      ctx,
      project,
      { x: wx, y: 0, z: 0 },
      { x: wx, y: getNetSagY(wx), z: 0 },
      'rgba(255, 255, 255, 0.12)',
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
      'rgba(255, 255, 255, 0.12)',
      0.75
    );
  }

  // Center net strap
  drawLine3D(
    ctx,
    project,
    { x: 0, y: 0, z: 0 },
    { x: 0, y: COURT.netHeightCenter, z: 0 },
    'rgba(248, 250, 248, 0.85)',
    2
  );

  // Crisp white top net tape (segmented along natural net sag curve)
  const tapeWidth = Math.max(2.2, width * 0.0028);
  for (let i = 0; i < meshCols; i++) {
    const x0 = -COURT.netPostX + (i / meshCols) * (COURT.netPostX * 2);
    const x1 = -COURT.netPostX + ((i + 1) / meshCols) * (COURT.netPostX * 2);
    drawLine3D(
      ctx,
      project,
      { x: x0, y: getNetSagY(x0), z: 0 },
      { x: x1, y: getNetSagY(x1), z: 0 },
      '#F7F9F7',
      tapeWidth
    );
  }

  // Minimal dark net posts
  const postWidth = Math.max(3, width * 0.004);
  drawLine3D(
    ctx,
    project,
    { x: -COURT.netPostX, y: 0, z: 0 },
    { x: -COURT.netPostX, y: COURT.netHeightPost + 0.03, z: 0 },
    '#0D1311',
    postWidth
  );
  drawLine3D(
    ctx,
    project,
    { x: COURT.netPostX, y: 0, z: 0 },
    { x: COURT.netPostX, y: COURT.netHeightPost + 0.03, z: 0 },
    '#0D1311',
    postWidth
  );

  // 10. Ball if currently on the NEAR side of the net (z <= 0)
  drawBallAndTrail(false);

  // 11. Near foreground player (hidden in First-Person POV; replaced with subtle foreground racket)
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
    drawMinimalPlayer(
      ctx,
      project,
      state.playerPos,
      true,
      state.playerSwingProgress,
      state.ball ? state.ball.x : null
    );
  }

  ctx.restore();
}
