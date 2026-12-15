/**
 * Stylized 2.5D Vector Illustration & Cel-Shaded 3D Character Art Engine
 * Minimalist modern motion-graphics aesthetic: simplified geometric character forms,
 * solid flat skin & kit tones (zero photorealistic texture), hard-edged cel shadows,
 * chunky rounded fingers, and clean thin uniform outlines.
 * Pure Canvas 2D vector primitives (zero shadowBlur) for locked 60fps performance.
 */

export const GEO_INK = '#1A2326';
export const GEO_INK_SOFT = 'rgba(26, 35, 38, 0.42)';

export type GeometricLimbProfile =
  | 'thigh'
  | 'calf'
  | 'upperArm'
  | 'forearm'
  | 'sleeve'
  | 'shortsLeg'
  | 'plain';

export type GeometricHairStyle =
  | 'quiff'
  | 'swept'
  | 'long'
  | 'braids'
  | 'slick'
  | 'undercut'
  | 'ponytail';

export type GeometricExpression = 'focused' | 'intense' | 'smile' | 'calm';

/**
 * Clean, thin, uniform motion-graphics outline weight scaled smoothly by character height.
 */
export function getGeoInkWidth(scaleHeight: number, multiplier = 1): number {
  return Math.max(0.75, Math.min(1.9, scaleHeight * 0.0064 * multiplier));
}

export interface GeometricLimbOptions {
  baseColor: string;
  shadowColor: string;
  highlightColor?: string;
  inkWidth: number;
  inkColor?: string;
  profile?: GeometricLimbProfile;
  /** +1 puts hard-edged cel shadow on +normal side, -1 on -normal side */
  shadowSide?: 1 | -1;
  /** Optional flat geometric cuff/hem stripe near distal end */
  hemStripeColor?: string;
  hemStripeRatio?: number;
}

/**
 * Draws a simplified 2.5D geometric limb capsule or garment cylinder with solid flat tones,
 * one crisp hard-edged cel shadow plane, optional clean rim highlight strip, and a clean thin outline.
 */
export function drawGeometricLimb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r1: number,
  r2: number,
  opts: GeometricLimbOptions
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.8) return;

  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const profile = opts.profile ?? 'plain';
  const sSide = opts.shadowSide ?? 1;
  const inkColor = opts.inkColor ?? GEO_INK;
  const isGarment = profile === 'sleeve' || profile === 'shortsLeg';

  // Clean geometric tapered radii (minimalist simplified silhouette, zero noisy muscle bumps)
  const p1Ax = x1 + nx * r1;
  const p1Ay = y1 + ny * r1;
  const p2Ax = x2 + nx * r2;
  const p2Ay = y2 + ny * r2;
  const p2Bx = x2 - nx * r2;
  const p2By = y2 - ny * r2;
  const p1Bx = x1 - nx * r1;
  const p1By = y1 - ny * r1;

  const traceCapsule = () => {
    ctx.beginPath();
    ctx.moveTo(p1Ax, p1Ay);
    ctx.lineTo(p2Ax, p2Ay);
    if (isGarment) {
      // Crisp 2.5D cylindrical garment hem arc
      ctx.quadraticCurveTo(x2 + ux * r2 * 0.24, y2 + uy * r2 * 0.24, p2Bx, p2By);
    } else {
      // Smooth geometric semicircular rounded capsule end cap
      const endAng = Math.atan2(ny, nx);
      ctx.arc(x2, y2, r2, endAng, endAng + Math.PI, false);
    }
    ctx.lineTo(p1Bx, p1By);
    // Smooth geometric semicircular proximal cap
    const startAng = Math.atan2(-ny, -nx);
    ctx.arc(x1, y1, r1, startAng, startAng + Math.PI, false);
    ctx.closePath();
  };

  // 1. Solid flat base fill
  traceCapsule();
  ctx.fillStyle = opts.baseColor;
  ctx.fill();

  // 2. Clipped hard-edged 2.5D cel-shadow plane + flat highlight edge + optional geometric cuff stripe
  ctx.save();
  traceCapsule();
  ctx.clip();

  // Razor-sharp hard-edged cel shadow plane splitting the cylinder cleanly
  const splitOffset1 = r1 * 0.14;
  const splitOffset2 = r2 * 0.14;
  ctx.beginPath();
  ctx.moveTo(x1 - ux * r1 * 1.1 + nx * sSide * splitOffset1, y1 - uy * r1 * 1.1 + ny * sSide * splitOffset1);
  ctx.lineTo(x2 + ux * r2 * 1.1 + nx * sSide * splitOffset2, y2 + uy * r2 * 1.1 + ny * sSide * splitOffset2);
  ctx.lineTo(x2 + ux * r2 * 1.1 + nx * sSide * r2 * 1.5, y2 + uy * r2 * 1.1 + ny * sSide * r2 * 1.5);
  ctx.lineTo(x1 - ux * r1 * 1.1 + nx * sSide * r1 * 1.5, y1 - uy * r1 * 1.1 + ny * sSide * r1 * 1.5);
  ctx.closePath();
  ctx.fillStyle = opts.shadowColor;
  ctx.fill();

  // Clean minimalist 2.5D lit rim highlight bar on opposite side
  if (len > 9 && r1 >= 2.6) {
    const lSide = -sSide;
    ctx.beginPath();
    ctx.moveTo(x1 + ux * len * 0.12 + nx * lSide * r1 * 0.68, y1 + uy * len * 0.12 + ny * lSide * r1 * 0.68);
    ctx.lineTo(x1 + ux * len * 0.86 + nx * lSide * r2 * 0.66, y1 + uy * len * 0.86 + ny * lSide * r2 * 0.66);
    ctx.strokeStyle = opts.highlightColor ?? 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = Math.max(0.85, Math.min(r1, r2) * 0.24);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Flat geometric garment cuff / hem stripe
  if (opts.hemStripeColor) {
    const bandT = opts.hemStripeRatio ?? 0.82;
    const bx = x1 + ux * len * bandT;
    const by = y1 + uy * len * bandT;
    ctx.beginPath();
    ctx.moveTo(bx - nx * r2 * 1.4, by - ny * r2 * 1.4);
    ctx.lineTo(bx + nx * r2 * 1.4, by + ny * r2 * 1.4);
    ctx.strokeStyle = opts.hemStripeColor;
    ctx.lineWidth = Math.max(1.3, len * 0.12);
    ctx.stroke();
  }

  ctx.restore();

  // 3. Clean thin geometric outline
  traceCapsule();
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = opts.inkWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

/**
 * Draws a minimalist geometric 2.5D joint cel-accent (subtle flat knee/elbow shadow crescent,
 * keeping limbs clean and graphic without anatomical scratch lines).
 */
export function drawGeometricJoint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  shadowColor: string,
  facingDir = 1
) {
  if (radius < 2.6) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + facingDir * radius * 0.1, y + radius * 0.08, radius * 0.44, 0.15, Math.PI - 0.15);
  ctx.strokeStyle = shadowColor;
  ctx.lineWidth = Math.max(0.9, radius * 0.22);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

/**
 * Helper to trace a clean geometric rounded capsule (pill) aligned along local X from xStart to xEnd.
 */
function tracePill(
  ctx: CanvasRenderingContext2D,
  xStart: number,
  xEnd: number,
  cy: number,
  halfH: number
) {
  const r = Math.min(halfH, Math.abs(xEnd - xStart) * 0.5);
  const left = Math.min(xStart, xEnd);
  const right = Math.max(xStart, xEnd);
  ctx.beginPath();
  ctx.moveTo(left + r, cy - halfH);
  ctx.lineTo(right - r, cy - halfH);
  ctx.arc(right - r, cy, halfH, -Math.PI * 0.5, Math.PI * 0.5, false);
  ctx.lineTo(left + r, cy + halfH);
  ctx.arc(left + r, cy, halfH, Math.PI * 0.5, -Math.PI * 0.5, false);
  ctx.closePath();
}

/**
 * Draws a stylized geometric athletic hand with signature CHUNKY ROUNDED FINGERS,
 * solid flat skin tone, hard-edged cel shadows, and clean thin vector outlines.
 */
export function drawGeometricHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  skinColor: string,
  skinShadow: string,
  inkWidth: number,
  pose: 'grip' | 'open' | 'fist' = 'grip',
  mirror = 1
) {
  if (scale < 1.6) return;
  const thinInk = Math.max(0.65, inkWidth * 0.88);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, mirror);

  if (pose === 'grip' || pose === 'fist') {
    // 1. Rounded geometric palm block (base beneath chunky curled fingers)
    const tracePalm = () => {
      ctx.beginPath();
      ctx.roundRect(-scale * 0.62, -scale * 0.56, scale * 1.12, scale * 1.12, scale * 0.42);
    };
    tracePalm();
    ctx.fillStyle = skinColor;
    ctx.fill();

    // Hard-edged cel shadow on bottom half of palm
    ctx.save();
    tracePalm();
    ctx.clip();
    ctx.fillStyle = skinShadow;
    ctx.fillRect(-scale * 0.7, scale * 0.04, scale * 1.5, scale * 0.7);
    ctx.restore();

    tracePalm();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = thinInk;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 2. Signature CHUNKY ROUNDED FINGERS curled around grip (4 stacked capsules at medium/high LOD, 3 at compact LOD)
    const fingerCount = scale >= 4.2 ? 4 : 3;
    const totalSpan = scale * 1.06;
    const fingerH = (totalSpan / fingerCount) * 0.56;

    for (let i = 0; i < fingerCount; i++) {
      const frac = i / (fingerCount - 1) - 0.5;
      const fy = frac * (totalSpan - fingerH * 1.65);
      // Slight rounded arc stagger so fingers feel chunky and natural
      const fLen = scale * (0.86 - Math.abs(frac) * 0.16);
      const fStart = scale * 0.06;
      const fEnd = fStart + fLen;

      tracePill(ctx, fStart, fEnd, fy, fingerH);
      ctx.fillStyle = skinColor;
      ctx.fill();

      // Hard-edged cel shadow strip on bottom half of each chunky finger
      ctx.save();
      tracePill(ctx, fStart, fEnd, fy, fingerH);
      ctx.clip();
      ctx.fillStyle = skinShadow;
      ctx.fillRect(fStart - fingerH, fy + fingerH * 0.08, fLen + fingerH * 2, fingerH * 1.2);
      ctx.restore();

      tracePill(ctx, fStart, fEnd, fy, fingerH);
      ctx.strokeStyle = GEO_INK;
      ctx.lineWidth = Math.max(0.6, thinInk * 0.85);
      ctx.stroke();
    }

    // 3. Chunky rounded pill thumb locking across the top-front of the grip
    ctx.save();
    ctx.translate(scale * 0.08, -scale * 0.46);
    ctx.rotate(-0.18);
    const thumbHalfH = scale * 0.23;
    tracePill(ctx, -scale * 0.36, scale * 0.48, 0, thumbHalfH);
    ctx.fillStyle = skinColor;
    ctx.fill();

    ctx.save();
    tracePill(ctx, -scale * 0.36, scale * 0.48, 0, thumbHalfH);
    ctx.clip();
    ctx.fillStyle = skinShadow;
    ctx.fillRect(-scale * 0.5, thumbHalfH * 0.12, scale * 1.2, thumbHalfH * 1.2);
    ctx.restore();

    tracePill(ctx, -scale * 0.36, scale * 0.48, 0, thumbHalfH);
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = Math.max(0.65, thinInk * 0.9);
    ctx.stroke();
    ctx.restore();
  } else {
    // Open geometric hand with distinct chunky rounded fanned fingers + chunky thumb
    const traceOpenPalm = () => {
      ctx.beginPath();
      ctx.roundRect(-scale * 0.56, -scale * 0.48, scale * 1.02, scale * 0.96, scale * 0.4);
    };

    // Draw chunky fanned fingers first so palm overlaps cleanly at knuckle base
    const fingers =
      scale >= 3.2
        ? [
            { ang: -0.22, yOff: -scale * 0.28, len: scale * 0.86, halfH: scale * 0.155 },
            { ang: -0.05, yOff: -scale * 0.08, len: scale * 0.96, halfH: scale * 0.16 },
            { ang: 0.1, yOff: scale * 0.12, len: scale * 0.9, halfH: scale * 0.155 },
            { ang: 0.25, yOff: scale * 0.3, len: scale * 0.74, halfH: scale * 0.145 },
          ]
        : [
            { ang: -0.14, yOff: -scale * 0.18, len: scale * 0.88, halfH: scale * 0.19 },
            { ang: 0.04, yOff: scale * 0.04, len: scale * 0.94, halfH: scale * 0.19 },
            { ang: 0.2, yOff: scale * 0.24, len: scale * 0.78, halfH: scale * 0.175 },
          ];

    for (const f of fingers) {
      ctx.save();
      ctx.translate(scale * 0.26, f.yOff);
      ctx.rotate(f.ang);
      tracePill(ctx, -scale * 0.1, f.len, 0, f.halfH);
      ctx.fillStyle = skinColor;
      ctx.fill();

      ctx.save();
      tracePill(ctx, -scale * 0.1, f.len, 0, f.halfH);
      ctx.clip();
      ctx.fillStyle = skinShadow;
      ctx.fillRect(-scale * 0.2, f.halfH * 0.12, f.len + scale * 0.4, f.halfH * 1.2);
      ctx.restore();

      tracePill(ctx, -scale * 0.1, f.len, 0, f.halfH);
      ctx.strokeStyle = GEO_INK;
      ctx.lineWidth = Math.max(0.6, thinInk * 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // Chunky rounded pill thumb angled naturally out
    ctx.save();
    ctx.translate(scale * 0.04, -scale * 0.38);
    ctx.rotate(-0.72);
    const thHalfH = scale * 0.185;
    tracePill(ctx, -scale * 0.12, scale * 0.68, 0, thHalfH);
    ctx.fillStyle = skinColor;
    ctx.fill();

    ctx.save();
    tracePill(ctx, -scale * 0.12, scale * 0.68, 0, thHalfH);
    ctx.clip();
    ctx.fillStyle = skinShadow;
    ctx.fillRect(-scale * 0.2, thHalfH * 0.15, scale * 1.0, thHalfH * 1.2);
    ctx.restore();

    tracePill(ctx, -scale * 0.12, scale * 0.68, 0, thHalfH);
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = Math.max(0.6, thinInk * 0.85);
    ctx.stroke();
    ctx.restore();

    // Rounded geometric palm cushion on top of knuckle joints
    traceOpenPalm();
    ctx.fillStyle = skinColor;
    ctx.fill();

    ctx.save();
    traceOpenPalm();
    ctx.clip();
    ctx.fillStyle = skinShadow;
    ctx.fillRect(-scale * 0.62, scale * 0.06, scale * 1.25, scale * 0.52);
    ctx.restore();

    traceOpenPalm();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = thinInk;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws a crisp flat geometric crew sock with twin sporty stripes & clean thin outline.
 */
export function drawGeometricSock(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r1: number,
  r2: number,
  sockColor: string,
  stripeColor: string,
  inkWidth: number
) {
  drawGeometricLimb(ctx, x1, y1, x2, y2, r1, r2, {
    baseColor: sockColor,
    shadowColor: 'rgba(22, 32, 36, 0.16)',
    inkWidth: inkWidth * 0.92,
    profile: 'plain',
    shadowSide: 1,
  });

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 3.5) return;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  ctx.save();
  ctx.strokeStyle = stripeColor;
  ctx.lineWidth = Math.max(1.0, len * 0.11);
  ctx.lineCap = 'butt';
  for (const t of [0.18, 0.36]) {
    const sx = x1 + ux * len * t;
    const sy = y1 + uy * len * t;
    const rw = r1 * (1 - t) + r2 * t;
    ctx.beginPath();
    ctx.moveTo(sx - nx * rw * 0.92, sy - ny * rw * 0.92);
    ctx.lineTo(sx + nx * rw * 0.92, sy + ny * rw * 0.92);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a minimalist 2.5D geometric court sneaker with flat color-blocked panels,
 * hard-edged cel shadow, crisp midsole bar, and clean thin outline.
 */
export function drawGeometricShoe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scaleH: number,
  dir: number,
  shoeColor: string,
  accentColor: string,
  inkWidth?: number
) {
  const s = scaleH * 0.044;
  if (s < 1.2) return;
  const ink = inkWidth ?? getGeoInkWidth(scaleH, 0.92);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir >= 0 ? 1 : -1, 1);

  // Clean flat geometric ground shadow disc
  ctx.beginPath();
  ctx.ellipse(s * 0.42, s * 0.8, s * 1.92, s * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 22, 24, 0.22)';
  ctx.fill();

  // Simplified rounded geometric sneaker upper
  const traceUpper = () => {
    ctx.beginPath();
    ctx.moveTo(-s * 1.24, s * 0.46);
    ctx.lineTo(-s * 1.1, -s * 0.48);
    ctx.quadraticCurveTo(-s * 0.56, -s * 0.66, -s * 0.08, -s * 0.46);
    ctx.lineTo(s * 0.26, -s * 0.64);
    ctx.quadraticCurveTo(s * 1.02, -s * 0.42, s * 1.72, -s * 0.12);
    ctx.quadraticCurveTo(s * 2.24, s * 0.06, s * 2.16, s * 0.48);
    ctx.closePath();
  };

  traceUpper();
  ctx.fillStyle = shoeColor;
  ctx.fill();

  // Clipped flat geometric panels & hard-edged cel shadow
  ctx.save();
  traceUpper();
  ctx.clip();

  // Clean hard-edged lower cel shadow bar
  ctx.fillStyle = 'rgba(18, 28, 32, 0.14)';
  ctx.fillRect(-s * 1.4, s * 0.1, s * 3.8, s * 0.5);

  // Minimalist geometric color-block midfoot stripe
  ctx.beginPath();
  ctx.moveTo(-s * 0.78, s * 0.48);
  ctx.lineTo(s * 0.12, -s * 0.24);
  ctx.lineTo(s * 0.74, -s * 0.12);
  ctx.lineTo(-s * 0.18, s * 0.48);
  ctx.closePath();
  ctx.fillStyle = accentColor;
  ctx.fill();

  // Geometric heel counter block
  ctx.fillStyle = accentColor;
  ctx.fillRect(-s * 1.35, -s * 0.55, s * 0.64, s * 1.1);

  // Minimalist pill lace accents at large LOD
  if (s >= 3.8) {
    ctx.strokeStyle = 'rgba(26, 35, 38, 0.38)';
    ctx.lineWidth = Math.max(0.75, ink * 0.75);
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const lx = s * (0.42 + i * 0.36);
      const ly = -s * (0.4 - i * 0.12);
      ctx.beginPath();
      ctx.moveTo(lx - s * 0.1, ly - s * 0.06);
      ctx.lineTo(lx + s * 0.14, ly + s * 0.06);
      ctx.stroke();
    }
  }
  ctx.restore();

  traceUpper();
  ctx.strokeStyle = GEO_INK;
  ctx.lineWidth = ink;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Clean flat geometric midsole bar + crisp outsole line
  ctx.beginPath();
  ctx.roundRect(-s * 1.32, s * 0.44, s * 3.52, s * 0.34, s * 0.14);
  ctx.fillStyle = '#F4F7F6';
  ctx.fill();
  ctx.strokeStyle = GEO_INK;
  ctx.lineWidth = ink * 0.9;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-s * 1.18, s * 0.76);
  ctx.lineTo(s * 2.02, s * 0.76);
  ctx.strokeStyle = '#1E282C';
  ctx.lineWidth = Math.max(1.1, s * 0.18);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

export interface GeometricHeadOptions {
  x: number;
  y: number;
  headR: number;
  scaleH: number;
  skin: string;
  skinShadow: string;
  hair: string;
  hairHighlight?: string;
  eyeColor?: string;
  facing: 'front' | 'back';
  /** -1 = looking left, 0 = dead center, +1 = looking right */
  turn?: number;
  /** Vertical gaze offset -1..+1 */
  gazeY?: number;
  tilt?: number;
  expression?: GeometricExpression;
  hairStyle?: GeometricHairStyle;
  headband?: string | null;
  bandanaTails?: boolean;
  hasCap?: boolean;
  capColor?: string;
  capAccent?: string;
  drawNeck?: boolean;
  neckTargetX?: number;
  neckTargetY?: number;
  windPhase?: number;
  feminine?: boolean;
}

/**
 * Draws a stylized 2.5D geometric character head with solid flat skin tones,
 * hard-edged cel shadows, minimalist modern motion-graphics eyes/nose/mouth,
 * sculptural flat geometric hair volumes, and clean thin outlines.
 */
export function drawGeometricHead(ctx: CanvasRenderingContext2D, opts: GeometricHeadOptions) {
  const {
    x,
    y,
    headR: r,
    scaleH,
    skin,
    skinShadow,
    hair,
    facing,
    expression = 'focused',
    hairStyle = 'quiff',
    headband = null,
    bandanaTails = false,
    hasCap = false,
    drawNeck = true,
    windPhase = 0,
    feminine = false,
  } = opts;

  if (r < 1.5) return;

  const turn = Math.max(-1, Math.min(1, opts.turn ?? 0));
  const gazeY = Math.max(-0.8, Math.min(0.8, opts.gazeY ?? 0));
  const tilt = opts.tilt ?? 0;
  const ink = getGeoInkWidth(scaleH, 0.92);
  const hairHighlight = opts.hairHighlight ?? 'rgba(255, 255, 255, 0.22)';

  // 1. Simplified geometric cylinder neck + crisp hard-edged cast chin shadow
  if (drawNeck) {
    const nx = opts.neckTargetX ?? x;
    const ny = opts.neckTargetY ?? y + r * 1.46;
    const neckRTop = r * (feminine ? 0.34 : 0.42);
    const neckRBot = r * (feminine ? 0.4 : 0.48);

    drawGeometricLimb(ctx, x, y + r * 0.56, nx, ny, neckRTop, neckRBot, {
      baseColor: skin,
      shadowColor: skinShadow,
      inkWidth: ink * 0.92,
      profile: 'plain',
      shadowSide: 1,
    });

    // Clean hard-edged geometric curved cast shadow directly beneath the chin
    if (r >= 4.4) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x + turn * r * 0.06, y + r * 0.88, neckRTop * 0.96, r * 0.24, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fillStyle = skinShadow;
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  const flutter = Math.sin(windPhase) * r * 0.14;
  const flutter2 = Math.cos(windPhase * 1.15) * r * 0.12;

  // 2. Back hair geometric volume (clean flat shapes + hard-edged shadow plane)
  if (hairStyle === 'long') {
    const traceLongBack = () => {
      ctx.beginPath();
      ctx.moveTo(-r * 0.98, -r * 0.14);
      ctx.bezierCurveTo(-r * 1.18, r * 0.72, -r * 1.12 + flutter, r * 1.66, -r * 0.72 + flutter, r * 2.12);
      ctx.quadraticCurveTo(flutter * 0.5, r * 2.28, r * 0.72 + flutter, r * 2.12);
      ctx.bezierCurveTo(r * 1.12 + flutter, r * 1.66, r * 1.18, r * 0.72, r * 0.98, -r * 0.14);
      ctx.closePath();
    };
    traceLongBack();
    ctx.fillStyle = hair;
    ctx.fill();

    // Hard-edged shadow plane on right side of back hair
    ctx.save();
    traceLongBack();
    ctx.clip();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(r * 0.15, -r * 0.2, r * 1.4, r * 2.6);
    ctx.restore();

    traceLongBack();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = ink;
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else if (hairStyle === 'braids') {
    // Stylized geometric stacked rounded beads/capsules
    for (const side of [-1, 1]) {
      const bx = side * r * 0.8;
      for (let b = 0; b < 4; b++) {
        const t = b / 3;
        const cx = bx + side * r * (0.12 - t * 0.04) + flutter * t * 0.8;
        const cy = r * (0.34 + b * 0.44);
        const beadR = r * (0.24 - t * 0.03);
        ctx.beginPath();
        ctx.ellipse(cx, cy, beadR, beadR * 1.18, side * 0.12, 0, Math.PI * 2);
        ctx.fillStyle = hair;
        ctx.fill();
        ctx.strokeStyle = GEO_INK;
        ctx.lineWidth = ink * 0.9;
        ctx.stroke();

        if (b === 3 && r >= 4.5) {
          ctx.beginPath();
          ctx.roundRect(cx - beadR * 0.85, cy + beadR * 0.7, beadR * 1.7, beadR * 0.55, beadR * 0.25);
          ctx.fillStyle = headband ?? '#F4F7F6';
          ctx.fill();
          ctx.strokeStyle = GEO_INK;
          ctx.lineWidth = ink * 0.75;
          ctx.stroke();
        }
      }
    }
  } else if (hairStyle === 'ponytail') {
    const tailDir = turn >= 0 ? -1 : 1;
    const traceTail = () => {
      ctx.beginPath();
      ctx.moveTo(tailDir * r * 0.52, -r * 0.24);
      ctx.bezierCurveTo(
        tailDir * r * 1.38 + flutter,
        -r * 0.18,
        tailDir * r * 1.54 + flutter,
        r * 0.84,
        tailDir * r * 0.98 + flutter * 1.1,
        r * 1.54
      );
      ctx.quadraticCurveTo(
        tailDir * r * 0.82 + flutter * 0.65,
        r * 0.88,
        tailDir * r * 0.44,
        r * 0.16
      );
      ctx.closePath();
    };
    traceTail();
    ctx.fillStyle = hair;
    ctx.fill();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = ink;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Clean geometric hair tie capsule
    ctx.beginPath();
    ctx.ellipse(tailDir * r * 0.72, -r * 0.04, r * 0.16, r * 0.24, tailDir * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = headband ?? '#F4F7F6';
    ctx.fill();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = ink * 0.85;
    ctx.stroke();
  }

  // Clean geometric fluttering bandana ribbons
  if (headband && bandanaTails) {
    const tailSide = facing === 'back' ? 1 : turn >= 0 ? -1 : 1;
    ctx.save();
    for (const [yOff, lenMul, dropY, flt] of [
      [-r * 0.26, 1.72, r * 0.26, flutter],
      [-r * 0.16, 1.46, r * 0.66, flutter2],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(tailSide * r * 0.62, yOff - r * 0.09);
      ctx.quadraticCurveTo(
        tailSide * r * 1.2 + flt,
        yOff + dropY * 0.32,
        tailSide * r * lenMul + flt * 1.2,
        yOff + dropY
      );
      ctx.lineTo(tailSide * r * (lenMul - 0.12) + flt * 1.2, yOff + dropY + r * 0.16);
      ctx.quadraticCurveTo(
        tailSide * r * 1.15 + flt,
        yOff + dropY * 0.44 + r * 0.14,
        tailSide * r * 0.6,
        yOff + r * 0.11
      );
      ctx.closePath();
      ctx.fillStyle = headband;
      ctx.fill();
      ctx.strokeStyle = GEO_INK;
      ctx.lineWidth = ink * 0.88;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Simplified geometric semicircular ears
  const leftEarVis = facing === 'back' ? 1 : Math.max(0.28, 1 - Math.max(0, -turn) * 0.7);
  const rightEarVis = facing === 'back' ? 1 : Math.max(0.28, 1 - Math.max(0, turn) * 0.7);
  for (const [side, vis] of [
    [-1, leftEarVis],
    [1, rightEarVis],
  ] as const) {
    const ex = side * r * 0.91;
    const ey = r * 0.08;
    const erx = r * 0.22 * vis;
    const ery = r * 0.27;
    ctx.beginPath();
    ctx.ellipse(ex, ey, erx, ery, 0, 0, Math.PI * 2);
    ctx.fillStyle = side > 0 ? skinShadow : skin;
    ctx.fill();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = ink * 0.9;
    ctx.stroke();

    // Minimalist geometric inner-ear shadow dot
    if (r >= 6 && vis > 0.55) {
      ctx.beginPath();
      ctx.arc(ex - side * erx * 0.1, ey + ery * 0.06, erx * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = side > 0 ? 'rgba(26, 35, 38, 0.16)' : skinShadow;
      ctx.fill();
    }
  }

  // 4. Simplified Geometric 2.5D Head Silhouette (smooth rounded pill-oval cranium & friendly rounded chin)
  const jawShift = facing === 'front' ? turn * r * 0.12 : 0;
  const chinY = r * (feminine ? 1.03 : 1.06);
  const headW = r * (feminine ? 0.9 : 0.93);

  const traceHeadShape = () => {
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.02);
    ctx.bezierCurveTo(headW * 0.88, -r * 1.02, headW * 1.04, -r * 0.38, headW * 0.98, r * 0.16);
    ctx.bezierCurveTo(headW * 0.92, r * 0.76, r * 0.5 + jawShift * 0.45, chinY, jawShift, chinY);
    ctx.bezierCurveTo(-r * 0.5 + jawShift * 0.45, chinY, -headW * 0.92, r * 0.76, -headW * 0.98, r * 0.16);
    ctx.bezierCurveTo(-headW * 1.04, -r * 0.38, -headW * 0.88, -r * 1.02, 0, -r * 1.02);
    ctx.closePath();
  };

  // Solid flat skin tone (zero gradients, zero photorealistic texture)
  traceHeadShape();
  ctx.fillStyle = skin;
  ctx.fill();

  // Hard-edged 2.5D cel shadow crescent along shadow cheek & chin
  ctx.save();
  traceHeadShape();
  ctx.clip();

  ctx.beginPath();
  ctx.moveTo(r * 0.34 + jawShift * 0.35, -r * 1.1);
  ctx.quadraticCurveTo(r * 0.66 + jawShift * 0.25, r * 0.18, r * 0.08 + jawShift * 0.6, chinY + r * 0.06);
  ctx.lineTo(r * 1.25, chinY + r * 0.1);
  ctx.lineTo(r * 1.25, -r * 1.1);
  ctx.closePath();
  ctx.fillStyle = skinShadow;
  ctx.fill();

  // Minimalist flat geometric cheek discs when facing front
  if (facing === 'front' && r >= 6.4) {
    const faceCx = turn * r * 0.24;
    ctx.fillStyle = 'rgba(226, 114, 102, 0.2)';
    ctx.beginPath();
    ctx.ellipse(faceCx - r * 0.42, r * 0.32, r * 0.14, r * 0.09, 0, 0, Math.PI * 2);
    ctx.ellipse(faceCx + r * 0.42, r * 0.32, r * 0.14, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Clean thin outline around head
  traceHeadShape();
  ctx.strokeStyle = GEO_INK;
  ctx.lineWidth = ink;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 5. Minimalist Modern Motion-Graphics Facial Features (Front / 3-4 View)
  if (facing === 'front' && r >= 3.2) {
    const faceCx = turn * r * 0.26;
    const eyeY = r * (0.08 + gazeY * 0.11);
    const eyeSpan = r * (0.33 - Math.abs(turn) * 0.04);
    const leftEyeScaleX = 1 - Math.max(0, -turn) * 0.3;
    const rightEyeScaleX = 1 - Math.max(0, turn) * 0.3;

    const drawMinimalEye = (side: -1 | 1, sx: number) => {
      const ex = faceCx + side * eyeSpan;
      const ew = r * 0.115 * sx;
      const eh = r * (expression === 'intense' ? 0.13 : 0.155);

      ctx.save();
      ctx.translate(ex, eyeY);

      // Clean geometric vertical pill / capsule eye (solid ink fill, zero anime clutter)
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(0.9, ew), Math.max(1.1, eh), 0, 0, Math.PI * 2);
      ctx.fillStyle = GEO_INK;
      ctx.fill();

      // Tiny crisp flat white circular dot catchlight (modern 2.5D motion-graphics sparkle)
      if (r >= 5.2) {
        ctx.beginPath();
        ctx.arc(-ew * 0.32, -eh * 0.32, Math.max(0.65, ew * 0.36), 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      }

      // Clean thick rounded-bar geometric eyebrow
      const browTilt =
        expression === 'intense'
          ? 0.32
          : expression === 'focused'
            ? 0.16
            : expression === 'smile'
              ? -0.14
              : 0.0;
      const browW = r * 0.22 * sx;
      const browY = -eh * (expression === 'smile' ? 2.05 : 1.75);
      ctx.beginPath();
      ctx.moveTo(-browW, browY - side * browW * browTilt);
      ctx.lineTo(browW, browY + side * browW * browTilt);
      ctx.strokeStyle = hair;
      ctx.lineWidth = Math.max(1.0, r * (feminine ? 0.095 : 0.12));
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.restore();
    };

    drawMinimalEye(-1, leftEyeScaleX);
    drawMinimalEye(1, rightEyeScaleX);

    // Minimalist 2.5D geometric wedge nose (flat cel-shadow triangle + tiny clean highlight edge)
    const noseX = faceCx + turn * r * 0.08;
    const noseY = r * 0.31;
    if (r >= 4.8) {
      const noseDir = turn >= 0 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(noseX, noseY - r * 0.12);
      ctx.lineTo(noseX + noseDir * r * 0.11, noseY + r * 0.08);
      ctx.lineTo(noseX - noseDir * r * 0.04, noseY + r * 0.1);
      ctx.closePath();
      ctx.fillStyle = skinShadow;
      ctx.fill();
    }

    // Minimalist modern geometric mouth
    const mouthX = faceCx + turn * r * 0.04;
    const mouthY = r * 0.62;
    const mouthW = r * 0.26;
    ctx.save();
    if (expression === 'smile') {
      // Crisp flat D-shaped geometric smile
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW, mouthY - r * 0.03);
      ctx.lineTo(mouthX + mouthW, mouthY - r * 0.03);
      ctx.arc(mouthX, mouthY - r * 0.03, mouthW, 0, Math.PI, false);
      ctx.closePath();
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = GEO_INK;
      ctx.lineWidth = Math.max(0.75, ink * 0.85);
      ctx.lineJoin = 'round';
      ctx.stroke();
    } else if (expression === 'intense') {
      // Clean rounded capsule determined grit
      ctx.beginPath();
      ctx.roundRect(mouthX - mouthW * 0.9, mouthY - r * 0.08, mouthW * 1.8, r * 0.2, r * 0.09);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = GEO_INK;
      ctx.lineWidth = Math.max(0.75, ink * 0.85);
      ctx.stroke();
    } else {
      // Clean minimalist geometric smile/focused arc
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW * 0.72, mouthY + r * 0.02);
      ctx.quadraticCurveTo(mouthX, mouthY + r * 0.12, mouthX + mouthW * 0.78, mouthY - r * 0.02);
      ctx.strokeStyle = GEO_INK;
      ctx.lineWidth = Math.max(0.85, ink * 0.9);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Sculptural Flat Geometric Hair Crown (cel-shaded 3D vector silhouette, zero jagged anime spikes)
  const drawGeometricHairCrown = () => {
    const traceCrown = () => {
      if (facing === 'back') {
        ctx.beginPath();
        ctx.moveTo(-r * 0.98, r * 0.14);
        ctx.bezierCurveTo(-r * 1.1, -r * 0.68, -r * 0.74, -r * 1.2, 0, -r * 1.2);
        ctx.bezierCurveTo(r * 0.74, -r * 1.2, r * 1.1, -r * 0.68, r * 0.98, r * 0.14);
        // Clean geometric scalloped nape curve
        ctx.quadraticCurveTo(r * 0.72, r * 0.62, r * 0.28, r * 0.58);
        ctx.quadraticCurveTo(0, r * 0.68, -r * 0.28, r * 0.58);
        ctx.quadraticCurveTo(-r * 0.72, r * 0.62, -r * 0.98, r * 0.14);
        ctx.closePath();
      } else {
        const bangShift = turn * r * 0.12;
        ctx.beginPath();
        ctx.moveTo(-r * 0.95, r * 0.06);
        // Clean geometric rounded sideburns
        ctx.lineTo(-r * 0.84, r * 0.34);
        ctx.quadraticCurveTo(-r * 0.74, -r * 0.06, -r * 0.66, -r * 0.22);

        if (hairStyle === 'slick' || hairStyle === 'undercut') {
          // Clean smooth arched hairline
          ctx.quadraticCurveTo(bangShift, -r * 0.56, r * 0.66, -r * 0.22);
        } else if (hairStyle === 'swept' || hairStyle === 'long' || hairStyle === 'ponytail' || hairStyle === 'braids') {
          // Sleek sweeping geometric motion-graphics side-part bangs
          ctx.quadraticCurveTo(-r * 0.16 + bangShift, -r * 0.12, r * 0.18 + bangShift, -r * 0.48);
          ctx.quadraticCurveTo(r * 0.46 + bangShift, -r * 0.38, r * 0.66, -r * 0.22);
        } else {
          // Modern sculpted geometric wave quiff across forehead
          ctx.quadraticCurveTo(-r * 0.32 + bangShift, -r * 0.18, -r * 0.08 + bangShift, -r * 0.42);
          ctx.quadraticCurveTo(r * 0.22 + bangShift, -r * 0.14, r * 0.66, -r * 0.22);
        }

        ctx.quadraticCurveTo(r * 0.74, -r * 0.06, r * 0.84, r * 0.34);
        ctx.lineTo(r * 0.95, r * 0.06);

        // Sculptural geometric top silhouette
        if (hairStyle === 'quiff') {
          ctx.bezierCurveTo(r * 1.12, -r * 0.66, r * 0.72, -r * 1.24, r * 0.12, -r * 1.26);
          ctx.quadraticCurveTo(-r * 0.34, -r * 1.38 + flutter * 0.12, -r * 0.72, -r * 1.04);
          ctx.bezierCurveTo(-r * 1.12, -r * 0.7, -r * 1.08, -r * 0.24, -r * 0.95, r * 0.06);
        } else if (hairStyle === 'undercut') {
          // Crisp flat geometric architectural top block
          ctx.quadraticCurveTo(r * 1.06, -r * 0.62, r * 0.82, -r * 1.12);
          ctx.quadraticCurveTo(0, -r * 1.28, -r * 0.82, -r * 1.12);
          ctx.quadraticCurveTo(-r * 1.06, -r * 0.62, -r * 0.95, r * 0.06);
        } else {
          ctx.bezierCurveTo(r * 1.1, -r * 0.66, r * 0.74, -r * 1.22, 0, -r * 1.22);
          ctx.bezierCurveTo(-r * 0.74, -r * 1.22, -r * 1.1, -r * 0.66, -r * 0.95, r * 0.06);
        }
        ctx.closePath();
      }
    };

    traceCrown();
    ctx.fillStyle = hair;
    ctx.fill();

    // Clipped hard-edged 2.5D cel shadow plane + crisp curved flat highlight band
    ctx.save();
    traceCrown();
    ctx.clip();

    ctx.beginPath();
    ctx.moveTo(r * 0.24, -r * 1.45);
    ctx.quadraticCurveTo(r * 0.62, -r * 0.45, r * 0.34, r * 0.85);
    ctx.lineTo(r * 1.35, r * 0.85);
    ctx.lineTo(r * 1.35, -r * 1.45);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fill();

    // Crisp flat curved geometric specular highlight arc
    if (r >= 4.2 && !hasCap) {
      ctx.beginPath();
      ctx.arc(-r * 0.08, -r * 0.32, r * 0.64, -Math.PI * 0.76, -Math.PI * 0.32);
      ctx.strokeStyle = hairHighlight;
      ctx.lineWidth = Math.max(1.2, r * 0.14);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();

    traceCrown();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = ink;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  drawGeometricHairCrown();

  // 7. Flat Geometric Athletic Headband
  if (headband && !hasCap) {
    ctx.save();
    const traceBand = () => {
      ctx.beginPath();
      ctx.moveTo(-r * 0.98, -r * 0.34);
      ctx.quadraticCurveTo(0, -r * 0.52, r * 0.98, -r * 0.34);
      ctx.lineTo(r * 0.95, -r * 0.12);
      ctx.quadraticCurveTo(0, -r * 0.28, -r * 0.95, -r * 0.12);
      ctx.closePath();
    };
    traceBand();
    ctx.fillStyle = headband;
    ctx.fill();

    // Hard-edged shadow split on right third of headband
    ctx.save();
    traceBand();
    ctx.clip();
    ctx.fillStyle = 'rgba(18, 28, 32, 0.18)';
    ctx.fillRect(r * 0.28, -r * 0.6, r * 0.8, r * 0.6);
    ctx.restore();

    traceBand();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = ink * 0.9;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // 8. Minimalist 2.5D Geometric Athletic Cap
  if (hasCap) {
    const capCol = opts.capColor ?? headband ?? '#F4F7F6';
    const capAcc = opts.capAccent ?? GEO_INK;
    ctx.save();

    const traceCapDome = () => {
      ctx.beginPath();
      ctx.moveTo(-r * 1.0, -r * 0.32);
      ctx.bezierCurveTo(-r * 1.04, -r * 1.14, r * 1.04, -r * 1.14, r * 1.0, -r * 0.32);
      ctx.quadraticCurveTo(0, -r * 0.46, -r * 1.0, -r * 0.32);
      ctx.closePath();
    };
    traceCapDome();
    ctx.fillStyle = capCol;
    ctx.fill();

    // Hard-edged shadow side of cap dome
    ctx.save();
    traceCapDome();
    ctx.clip();
    ctx.fillStyle = 'rgba(18, 28, 32, 0.18)';
    ctx.fillRect(r * 0.22, -r * 1.25, r * 0.95, r * 1.0);
    ctx.restore();

    traceCapDome();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = ink;
    ctx.stroke();

    // Crisp curved geometric cap visor brim
    const brimDir = facing === 'back' ? -0.35 : turn;
    ctx.beginPath();
    ctx.moveTo(-r * 0.94, -r * 0.32);
    ctx.quadraticCurveTo(
      brimDir * r * 0.52,
      -r * (facing === 'back' ? 0.44 : 0.1),
      r * 0.94 + brimDir * r * 0.3,
      -r * (facing === 'back' ? 0.32 : 0.24)
    );
    ctx.quadraticCurveTo(
      brimDir * r * 0.44,
      -r * (facing === 'back' ? 0.24 : 0.5),
      -r * 0.94,
      -r * 0.32
    );
    ctx.closePath();
    ctx.fillStyle = facing === 'front' ? capCol : capAcc;
    ctx.fill();
    ctx.strokeStyle = GEO_INK;
    ctx.lineWidth = ink;
    ctx.stroke();

    // Hard-edged visor cast shadow beneath brim
    if (facing === 'front') {
      ctx.beginPath();
      ctx.moveTo(-r * 0.82, -r * 0.28);
      ctx.quadraticCurveTo(brimDir * r * 0.28, -r * 0.15, r * 0.84, -r * 0.25);
      ctx.strokeStyle = 'rgba(20, 28, 32, 0.34)';
      ctx.lineWidth = Math.max(1.0, r * 0.1);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws minimalist geometric torso detailing: clean flat collar ring/V-cutout
 * and subtle flat color-block yoke highlight (zero sketchy cloth creases).
 */
export function drawGeometricTorsoDetails(
  ctx: CanvasRenderingContext2D,
  opts: {
    neckX: number;
    neckY: number;
    shLX: number;
    shLY: number;
    shRX: number;
    shRY: number;
    hipLX: number;
    hipLY: number;
    hipRX: number;
    hipRY: number;
    scaleH: number;
    trimColor: string;
    shadowColor: string;
    skinColor: string;
    facing: 'front' | 'back';
    vNeck?: boolean;
  }
) {
  const {
    neckX,
    neckY,
    shLX,
    shLY,
    shRX,
    shRY,
    hipLX,
    hipLY,
    hipRX,
    hipRY,
    scaleH,
    trimColor,
    skinColor,
    facing,
    vNeck = true,
  } = opts;
  const ink = getGeoInkWidth(scaleH, 0.88);
  const shSpan = Math.hypot(shRX - shLX, shRY - shLY);
  const torsoH = Math.hypot((hipLX + hipRX) * 0.5 - neckX, (hipLY + hipRY) * 0.5 - neckY);
  if (torsoH < 8) return;

  ctx.save();

  const collarW = shSpan * 0.27;
  const collarDepth = torsoH * (facing === 'front' ? (vNeck ? 0.19 : 0.13) : 0.08);
  const ux = (shRX - shLX) / Math.max(1e-4, shSpan);
  const uy = (shRY - shLY) / Math.max(1e-4, shSpan);
  const dxDown = ((hipLX + hipRX) * 0.5 - neckX) / Math.max(1e-4, torsoH);
  const dyDown = ((hipLY + hipRY) * 0.5 - neckY) / Math.max(1e-4, torsoH);

  const cLX = neckX - ux * collarW;
  const cLY = neckY - uy * collarW;
  const cRX = neckX + ux * collarW;
  const cRY = neckY + uy * collarW;
  const cTipX = neckX + dxDown * collarDepth;
  const cTipY = neckY + dyDown * collarDepth;

  // Flat solid skin collar opening (zero noisy clavicle scratch lines)
  if (facing === 'front') {
    ctx.beginPath();
    ctx.moveTo(cLX, cLY);
    ctx.quadraticCurveTo(cTipX, cTipY + collarDepth * 0.24, cRX, cRY);
    ctx.closePath();
    ctx.fillStyle = skinColor;
    ctx.fill();
  }

  // Crisp geometric collar trim band + clean thin ink stroke
  ctx.beginPath();
  ctx.moveTo(cLX, cLY);
  ctx.quadraticCurveTo(cTipX, cTipY + collarDepth * 0.24, cRX, cRY);
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = Math.max(1.5, scaleH * 0.015);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.strokeStyle = GEO_INK;
  ctx.lineWidth = Math.max(0.65, ink * 0.78);
  ctx.stroke();

  ctx.restore();
}
