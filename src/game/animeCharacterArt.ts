export const ANIME_INK = '#141B19';
export const ANIME_INK_SOFT = 'rgba(20, 27, 25, 0.54)';
export const ANIME_INK_FAINT = 'rgba(20, 27, 25, 0.30)';

export type AnimeMuscleProfile =
  | 'thigh'
  | 'calf'
  | 'upperArm'
  | 'forearm'
  | 'sleeve'
  | 'shortsLeg'
  | 'plain';

export type AnimeHairStyle =
  | 'spiky'
  | 'swept'
  | 'long'
  | 'braids'
  | 'slick'
  | 'undercut'
  | 'ponytail';

export type AnimeExpression = 'focused' | 'intense' | 'smile' | 'calm';

export function getAnimeInkWidth(scaleHeight: number, multiplier = 1): number {
  return Math.max(0.75, Math.min(2.8, scaleHeight * 0.0085 * multiplier));
}

export interface AnimeLimbOptions {
  baseColor: string;
  shadowColor: string;
  highlightColor?: string;
  inkWidth: number;
  inkColor?: string;
  muscleProfile?: AnimeMuscleProfile;
  /** +1 puts primary anterior/outer bulge on +normal side, -1 flips it */
  bulgeSide?: 1 | -1;
  /** +1 puts cel-shadow on +normal side, -1 on -normal side */
  shadowSide?: 1 | -1;
  /** Draw subtle internal muscle definition lines when limb is large enough */
  muscleLines?: boolean;
  /** Optional cuff/hem accent stripe near end */
  hemStripeColor?: string;
  hemStripeRatio?: number;
}

/**
 * Draws a sculpted, anatomically contoured sports-anime limb segment with
 * cel-shaded lighting planes, optional muscle definition lines, and crisp ink linework.
 * Pure vector Canvas 2D (zero shadowBlur) for locked 60fps on mobile & desktop.
 */
export function drawAnimeLimb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r1: number,
  r2: number,
  opts: AnimeLimbOptions
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.8) return;

  const ux = dx / len;
  const uy = dy / len;
  // Normal pointing to the "right" of the segment direction
  const nx = -uy;
  const ny = ux;

  const profile = opts.muscleProfile ?? 'plain';
  const bSide = opts.bulgeSide ?? 1;
  const sSide = opts.shadowSide ?? 1;
  const inkColor = opts.inkColor ?? ANIME_INK;

  // Profile control multipliers along the two sides (sideA = +n, sideB = -n)
  let bulgeA1 = 1.0;
  let bulgeA2 = 1.0;
  let bulgeB1 = 1.0;
  let bulgeB2 = 1.0;

  if (profile === 'thigh') {
    // Pronounced anterior quadriceps curve + subtle posterior hamstring sweep
    const ant1 = 1.24;
    const ant2 = 1.08;
    const post1 = 1.1;
    const post2 = 0.96;
    if (bSide > 0) {
      bulgeA1 = ant1;
      bulgeA2 = ant2;
      bulgeB1 = post1;
      bulgeB2 = post2;
    } else {
      bulgeA1 = post1;
      bulgeA2 = post2;
      bulgeB1 = ant1;
      bulgeB2 = ant2;
    }
  } else if (profile === 'calf') {
    // Crisp gastrocnemius calf belly high on the back + sleek Achilles taper to ankle
    const gastro1 = 1.32;
    const gastro2 = 0.84;
    const shin1 = 1.04;
    const shin2 = 0.92;
    if (bSide > 0) {
      bulgeA1 = shin1;
      bulgeA2 = shin2;
      bulgeB1 = gastro1;
      bulgeB2 = gastro2;
    } else {
      bulgeA1 = gastro1;
      bulgeA2 = gastro2;
      bulgeB1 = shin1;
      bulgeB2 = shin2;
    }
  } else if (profile === 'upperArm') {
    // Sculpted deltoid-to-bicep front swell + tricep back curve
    const bic1 = 1.18;
    const bic2 = 1.12;
    const tri1 = 1.16;
    const tri2 = 0.96;
    if (bSide > 0) {
      bulgeA1 = bic1;
      bulgeA2 = bic2;
      bulgeB1 = tri1;
      bulgeB2 = tri2;
    } else {
      bulgeA1 = tri1;
      bulgeA2 = tri2;
      bulgeB1 = bic1;
      bulgeB2 = bic2;
    }
  } else if (profile === 'forearm') {
    // Brachioradialis swell near elbow tapering cleanly to athletic wrist
    bulgeA1 = 1.22;
    bulgeA2 = 0.92;
    bulgeB1 = 1.16;
    bulgeB2 = 0.9;
  } else if (profile === 'sleeve' || profile === 'shortsLeg') {
    // Crisp athletic garment cut with slight dynamic hem flare
    bulgeA1 = 1.05;
    bulgeA2 = 1.08;
    bulgeB1 = 1.05;
    bulgeB2 = 1.08;
  }

  const p1Ax = x1 + nx * r1;
  const p1Ay = y1 + ny * r1;
  const p2Ax = x2 + nx * r2;
  const p2Ay = y2 + ny * r2;
  const p2Bx = x2 - nx * r2;
  const p2By = y2 - ny * r2;
  const p1Bx = x1 - nx * r1;
  const p1By = y1 - ny * r1;

  const rMid1 = r1 * 0.68 + r2 * 0.32;
  const rMid2 = r1 * 0.3 + r2 * 0.7;

  const c1Ax = x1 + ux * len * 0.33 + nx * rMid1 * bulgeA1;
  const c1Ay = y1 + uy * len * 0.33 + ny * rMid1 * bulgeA1;
  const c2Ax = x1 + ux * len * 0.7 + nx * rMid2 * bulgeA2;
  const c2Ay = y1 + uy * len * 0.7 + ny * rMid2 * bulgeA2;

  const c2Bx = x1 + ux * len * 0.7 - nx * rMid2 * bulgeB2;
  const c2By = y1 + uy * len * 0.7 - ny * rMid2 * bulgeB2;
  const c1Bx = x1 + ux * len * 0.33 - nx * rMid1 * bulgeB1;
  const c1By = y1 + uy * len * 0.33 - ny * rMid1 * bulgeB1;

  const isGarment = profile === 'sleeve' || profile === 'shortsLeg';

  const traceContour = () => {
    ctx.beginPath();
    ctx.moveTo(p1Ax, p1Ay);
    ctx.bezierCurveTo(c1Ax, c1Ay, c2Ax, c2Ay, p2Ax, p2Ay);
    if (isGarment) {
      // Crisp fabric cuff curve
      const hemBulge = r2 * 0.22;
      ctx.quadraticCurveTo(x2 + ux * hemBulge, y2 + uy * hemBulge, p2Bx, p2By);
    } else {
      // Rounded joint cap at distal end
      ctx.quadraticCurveTo(x2 + ux * r2 * 0.75, y2 + uy * r2 * 0.75, p2Bx, p2By);
    }
    ctx.bezierCurveTo(c2Bx, c2By, c1Bx, c1By, p1Bx, p1By);
    // Rounded proximal joint cap
    ctx.quadraticCurveTo(x1 - ux * r1 * 0.68, y1 - uy * r1 * 0.68, p1Ax, p1Ay);
    ctx.closePath();
  };

  // 1. Base cel fill
  traceContour();
  ctx.fillStyle = opts.baseColor;
  ctx.fill();

  // 2. Clipped cel-shading shadow plane + rim highlight + optional cuff stripe + muscle anatomy
  ctx.save();
  traceContour();
  ctx.clip();

  // Crisp hard-edged cel shadow plane on shadow side
  const sSign = sSide;
  const sC1Mul = sSign > 0 ? bulgeA1 : bulgeB1;
  const sC2Mul = sSign > 0 ? bulgeA2 : bulgeB2;
  ctx.beginPath();
  ctx.moveTo(x1 + nx * sSign * r1 * 0.14, y1 + ny * sSign * r1 * 0.14);
  ctx.bezierCurveTo(
    x1 + ux * len * 0.33 + nx * sSign * rMid1 * 0.22,
    y1 + uy * len * 0.33 + ny * sSign * rMid1 * 0.22,
    x1 + ux * len * 0.7 + nx * sSign * rMid2 * 0.16,
    y1 + uy * len * 0.7 + ny * sSign * rMid2 * 0.16,
    x2 + nx * sSign * r2 * 0.08,
    y2 + ny * sSign * r2 * 0.08
  );
  ctx.lineTo(x2 + nx * sSign * r2 * 1.45, y2 + ny * sSign * r2 * 1.45);
  ctx.bezierCurveTo(
    x1 + ux * len * 0.7 + nx * sSign * rMid2 * sC2Mul * 1.35,
    y1 + uy * len * 0.7 + ny * sSign * rMid2 * sC2Mul * 1.35,
    x1 + ux * len * 0.33 + nx * sSign * rMid1 * sC1Mul * 1.35,
    y1 + uy * len * 0.33 + ny * sSign * rMid1 * sC1Mul * 1.35,
    x1 + nx * sSign * r1 * 1.45,
    y1 + ny * sSign * r1 * 1.45
  );
  ctx.closePath();
  ctx.fillStyle = opts.shadowColor;
  ctx.fill();

  // Crisp light rim highlight on lit edge
  if (len > 8) {
    const lSign = -sSign;
    ctx.beginPath();
    ctx.moveTo(x1 + ux * len * 0.12 + nx * lSign * r1 * 0.64, y1 + uy * len * 0.12 + ny * lSign * r1 * 0.64);
    ctx.quadraticCurveTo(
      x1 + ux * len * 0.48 + nx * lSign * rMid1 * 0.76,
      y1 + uy * len * 0.48 + ny * lSign * rMid1 * 0.76,
      x1 + ux * len * 0.84 + nx * lSign * r2 * 0.58,
      y1 + uy * len * 0.84 + ny * lSign * r2 * 0.58
    );
    ctx.strokeStyle = opts.highlightColor ?? 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = Math.max(0.8, Math.min(r1, r2) * 0.26);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Optional athletic garment hem stripe & fabric tension fold
  if (isGarment && opts.hemStripeColor) {
    const bandT = opts.hemStripeRatio ?? 0.82;
    const bx = x1 + ux * len * bandT;
    const by = y1 + uy * len * bandT;
    ctx.beginPath();
    ctx.moveTo(bx - nx * r2 * 1.3, by - ny * r2 * 1.3);
    ctx.lineTo(bx + nx * r2 * 1.3, by + ny * r2 * 1.3);
    ctx.strokeStyle = opts.hemStripeColor;
    ctx.lineWidth = Math.max(1.2, len * 0.12);
    ctx.stroke();
  }

  if (isGarment && len > 11) {
    // Crisp anime clothing tension crease
    ctx.beginPath();
    ctx.moveTo(x1 + ux * len * 0.26 - nx * r1 * 0.25, y1 + uy * len * 0.26 - ny * r1 * 0.25);
    ctx.quadraticCurveTo(
      x1 + ux * len * 0.54 + nx * sSign * rMid1 * 0.12,
      y1 + uy * len * 0.54 + ny * sSign * rMid1 * 0.12,
      x1 + ux * len * 0.82 + nx * sSign * r2 * 0.42,
      y1 + uy * len * 0.82 + ny * sSign * r2 * 0.42
    );
    ctx.strokeStyle = ANIME_INK_FAINT;
    ctx.lineWidth = Math.max(0.65, opts.inkWidth * 0.7);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Subtle internal anime anatomical musculature linework (LOD gated by limb length)
  if (opts.muscleLines && !isGarment && len > 11 && r1 > 2.4) {
    ctx.strokeStyle = ANIME_INK_FAINT;
    ctx.lineWidth = Math.max(0.6, opts.inkWidth * 0.68);
    ctx.lineCap = 'round';

    if (profile === 'thigh') {
      // Quadriceps vastus lateralis / teardrop separation line
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.22 + nx * bSide * r1 * 0.22, y1 + uy * len * 0.22 + ny * bSide * r1 * 0.22);
      ctx.quadraticCurveTo(
        x1 + ux * len * 0.56 + nx * bSide * rMid1 * 0.34,
        y1 + uy * len * 0.56 + ny * bSide * rMid1 * 0.34,
        x1 + ux * len * 0.84 + nx * bSide * r2 * 0.12,
        y1 + uy * len * 0.84 + ny * bSide * r2 * 0.12
      );
      ctx.stroke();
    } else if (profile === 'calf') {
      // Gastrocnemius split & shin ridge line
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.2 - nx * bSide * r1 * 0.22, y1 + uy * len * 0.2 - ny * bSide * r1 * 0.22);
      ctx.quadraticCurveTo(
        x1 + ux * len * 0.45 - nx * bSide * rMid1 * 0.38,
        y1 + uy * len * 0.45 - ny * bSide * rMid1 * 0.38,
        x1 + ux * len * 0.66 - nx * bSide * r2 * 0.1,
        y1 + uy * len * 0.66 - ny * bSide * r2 * 0.1
      );
      ctx.stroke();
    } else if (profile === 'upperArm') {
      // Deltoid cap groove + bicep/tricep separation line
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.24 - nx * bSide * r1 * 0.42, y1 + uy * len * 0.24 - ny * bSide * r1 * 0.42);
      ctx.quadraticCurveTo(
        x1 + ux * len * 0.36 + nx * bSide * r1 * 0.08,
        y1 + uy * len * 0.36 + ny * bSide * r1 * 0.08,
        x1 + ux * len * 0.28 + nx * bSide * r1 * 0.48,
        y1 + uy * len * 0.28 + ny * bSide * r1 * 0.48
      );
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.38 + nx * bSide * rMid1 * 0.12, y1 + uy * len * 0.38 + ny * bSide * rMid1 * 0.12);
      ctx.lineTo(x1 + ux * len * 0.78 + nx * bSide * r2 * 0.08, y1 + uy * len * 0.78 + ny * bSide * r2 * 0.08);
      ctx.stroke();
    } else if (profile === 'forearm') {
      // Brachioradialis tendon line running cleanly to wrist
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.18 + nx * r1 * 0.18, y1 + uy * len * 0.18 + ny * r1 * 0.18);
      ctx.lineTo(x1 + ux * len * 0.76 - nx * r2 * 0.05, y1 + uy * len * 0.76 - ny * r2 * 0.05);
      ctx.stroke();
    }
  }

  ctx.restore();

  // 3. Crisp sports-anime ink outline
  traceContour();
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = opts.inkWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

/**
 * Draws subtle anime knee cap (patella) or elbow joint detail so limbs look sculpted rather than tubular.
 */
export function drawAnimeJointDetail(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  shadowColor: string,
  inkWidth: number,
  facingDir = 1
) {
  if (radius < 2.1) return;
  ctx.save();
  // Subtle patella shadow wedge
  ctx.beginPath();
  ctx.arc(x + facingDir * radius * 0.12, y + radius * 0.1, radius * 0.56, 0.2, Math.PI - 0.2);
  ctx.strokeStyle = shadowColor;
  ctx.lineWidth = Math.max(0.8, radius * 0.24);
  ctx.lineCap = 'round';
  ctx.stroke();

  // Crisp anime knee/elbow notch line
  ctx.beginPath();
  ctx.moveTo(x - radius * 0.34, y - radius * 0.06);
  ctx.quadraticCurveTo(x + facingDir * radius * 0.1, y - radius * 0.26, x + radius * 0.36, y - radius * 0.04);
  ctx.strokeStyle = ANIME_INK_FAINT;
  ctx.lineWidth = Math.max(0.6, inkWidth * 0.7);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a detailed sports-anime athletic hand (gripping a racquet, clenched fist, or open balancing/waving fingers).
 */
export function drawAnimeHand(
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
  if (scale < 1.8) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, mirror);

  if (pose === 'grip' || pose === 'fist') {
    // Sculpted palm + wrapped knuckles + thumb lock
    ctx.beginPath();
    ctx.moveTo(-scale * 0.55, -scale * 0.52);
    ctx.quadraticCurveTo(scale * 0.15, -scale * 0.72, scale * 0.78, -scale * 0.42);
    ctx.quadraticCurveTo(scale * 1.02, 0, scale * 0.72, scale * 0.56);
    ctx.quadraticCurveTo(scale * 0.05, scale * 0.74, -scale * 0.58, scale * 0.44);
    ctx.closePath();
    ctx.fillStyle = skinColor;
    ctx.fill();

    // Lower palm cel shadow
    ctx.beginPath();
    ctx.moveTo(-scale * 0.48, scale * 0.08);
    ctx.quadraticCurveTo(scale * 0.2, scale * 0.18, scale * 0.76, scale * 0.12);
    ctx.quadraticCurveTo(scale * 0.68, scale * 0.54, -scale * 0.52, scale * 0.42);
    ctx.closePath();
    ctx.fillStyle = skinShadow;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-scale * 0.55, -scale * 0.52);
    ctx.quadraticCurveTo(scale * 0.15, -scale * 0.72, scale * 0.78, -scale * 0.42);
    ctx.quadraticCurveTo(scale * 1.02, 0, scale * 0.72, scale * 0.56);
    ctx.quadraticCurveTo(scale * 0.05, scale * 0.74, -scale * 0.58, scale * 0.44);
    ctx.closePath();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = Math.max(0.7, inkWidth * 0.9);
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Curled finger separation ink lines & thumb overlap when large enough
    if (scale >= 3.2) {
      ctx.strokeStyle = ANIME_INK_SOFT;
      ctx.lineWidth = Math.max(0.6, inkWidth * 0.65);
      ctx.lineCap = 'round';
      for (let f = -1; f <= 1; f++) {
        const fy = f * scale * 0.26;
        ctx.beginPath();
        ctx.moveTo(scale * 0.16, fy - scale * 0.04);
        ctx.lineTo(scale * 0.78, fy);
        ctx.stroke();
      }
      // Thumb wrapping cleanly over top-front
      ctx.beginPath();
      ctx.ellipse(-scale * 0.04, -scale * 0.44, scale * 0.44, scale * 0.2, -0.25, 0, Math.PI * 2);
      ctx.fillStyle = skinColor;
      ctx.fill();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = Math.max(0.65, inkWidth * 0.8);
      ctx.stroke();
    }
  } else {
    // Open athletic hand (for ball toss, balance arm, or greeting wave)
    ctx.beginPath();
    ctx.moveTo(-scale * 0.52, -scale * 0.4);
    ctx.quadraticCurveTo(scale * 0.05, -scale * 0.56, scale * 0.44, -scale * 0.36);
    ctx.lineTo(scale * 1.18, -scale * 0.44);
    ctx.quadraticCurveTo(scale * 1.32, -scale * 0.14, scale * 1.15, 0.04 * scale);
    ctx.lineTo(scale * 1.04, scale * 0.44);
    ctx.quadraticCurveTo(scale * 0.55, scale * 0.62, -scale * 0.46, scale * 0.44);
    ctx.closePath();
    ctx.fillStyle = skinColor;
    ctx.fill();

    // Palm cel-shadow
    ctx.beginPath();
    ctx.moveTo(-scale * 0.4, scale * 0.04);
    ctx.quadraticCurveTo(scale * 0.3, scale * 0.18, scale * 0.96, scale * 0.16);
    ctx.lineTo(scale * 0.86, scale * 0.46);
    ctx.lineTo(-scale * 0.42, scale * 0.4);
    ctx.closePath();
    ctx.fillStyle = skinShadow;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-scale * 0.52, -scale * 0.4);
    ctx.quadraticCurveTo(scale * 0.05, -scale * 0.56, scale * 0.44, -scale * 0.36);
    ctx.lineTo(scale * 1.18, -scale * 0.44);
    ctx.quadraticCurveTo(scale * 1.32, -scale * 0.14, scale * 1.15, 0.04 * scale);
    ctx.lineTo(scale * 1.04, scale * 0.44);
    ctx.quadraticCurveTo(scale * 0.55, scale * 0.62, -scale * 0.46, scale * 0.44);
    ctx.closePath();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = Math.max(0.7, inkWidth * 0.88);
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Thumb & subtle finger grooves
    if (scale >= 3.0) {
      ctx.beginPath();
      ctx.moveTo(-scale * 0.08, -scale * 0.42);
      ctx.quadraticCurveTo(scale * 0.35, -scale * 0.94, scale * 0.68, -scale * 0.62);
      ctx.quadraticCurveTo(scale * 0.45, -scale * 0.34, scale * 0.1, -scale * 0.32);
      ctx.fillStyle = skinColor;
      ctx.fill();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = Math.max(0.65, inkWidth * 0.8);
      ctx.stroke();

      ctx.strokeStyle = ANIME_INK_SOFT;
      ctx.lineWidth = Math.max(0.55, inkWidth * 0.62);
      ctx.beginPath();
      ctx.moveTo(scale * 0.55, -scale * 0.14);
      ctx.lineTo(scale * 1.12, -scale * 0.16);
      ctx.moveTo(scale * 0.52, scale * 0.12);
      ctx.lineTo(scale * 1.02, scale * 0.14);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Draws an athletic ribbed crew sock with twin sporty stripes & crisp anime ink cuff.
 */
export function drawAnimeSock(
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
  drawAnimeLimb(ctx, x1, y1, x2, y2, r1, r2, {
    baseColor: sockColor,
    shadowColor: 'rgba(20, 30, 26, 0.18)',
    inkWidth: inkWidth * 0.9,
    muscleProfile: 'plain',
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
    ctx.moveTo(sx - nx * rw * 0.94, sy - ny * rw * 0.94);
    ctx.lineTo(sx + nx * rw * 0.94, sy + ny * rw * 0.94);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a crisp, multi-panel sports-anime court sneaker with sculpted EVA midsole,
 * toe bumper, accent wing panel, laces, cel-shading, and dark ink contour.
 */
export function drawAnimeShoe(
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
  const ink = inkWidth ?? getAnimeInkWidth(scaleH, 0.92);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir >= 0 ? 1 : -1, 1);

  // Subtle court contact drop shadow
  ctx.beginPath();
  ctx.ellipse(s * 0.45, s * 0.8, s * 1.95, s * 0.38, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 18, 15, 0.24)';
  ctx.fill();

  const traceUpper = () => {
    ctx.beginPath();
    ctx.moveTo(-s * 1.28, s * 0.48);
    ctx.lineTo(-s * 1.12, -s * 0.56);
    // Ankle collar notch + tongue peak
    ctx.quadraticCurveTo(-s * 0.62, -s * 0.72, -s * 0.18, -s * 0.42);
    ctx.lineTo(s * 0.24, -s * 0.72);
    // Laced vamp slope down to sculpted toe box
    ctx.quadraticCurveTo(s * 0.95, -s * 0.48, s * 1.72, -s * 0.16);
    ctx.quadraticCurveTo(s * 2.26, s * 0.02, s * 2.18, s * 0.5);
    ctx.lineTo(-s * 1.28, s * 0.48);
    ctx.closePath();
  };

  // Base shoe upper
  traceUpper();
  ctx.fillStyle = shoeColor;
  ctx.fill();

  // Clipped interior sneaker panels & cel-shadow
  ctx.save();
  traceUpper();
  ctx.clip();

  // Lower heel & quarter cel-shadow
  ctx.fillStyle = 'rgba(18, 28, 26, 0.16)';
  ctx.fillRect(-s * 1.4, s * 0.04, s * 3.8, s * 0.6);

  // Toe cap synthetic overlay
  ctx.beginPath();
  ctx.moveTo(s * 1.25, s * 0.55);
  ctx.quadraticCurveTo(s * 1.38, -s * 0.18, s * 2.25, -s * 0.1);
  ctx.lineTo(s * 2.3, s * 0.55);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fill();

  // Dynamic diagonal sports-anime midfoot wing stripe
  ctx.beginPath();
  ctx.moveTo(-s * 0.95, s * 0.34);
  ctx.lineTo(s * 0.08, -s * 0.24);
  ctx.lineTo(s * 0.76, -s * 0.06);
  ctx.lineTo(-s * 0.36, s * 0.44);
  ctx.closePath();
  ctx.fillStyle = accentColor;
  ctx.fill();

  // Heel stabilizer counter
  ctx.beginPath();
  ctx.moveTo(-s * 1.35, -s * 0.48);
  ctx.lineTo(-s * 0.74, -s * 0.44);
  ctx.lineTo(-s * 0.56, s * 0.46);
  ctx.lineTo(-s * 1.35, s * 0.46);
  ctx.closePath();
  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.78;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Crisscross shoelaces (visible at medium/high LOD)
  if (s >= 3.2) {
    ctx.strokeStyle = ANIME_INK_SOFT;
    ctx.lineWidth = Math.max(0.75, ink * 0.75);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const lx = s * (0.28 + i * 0.32);
      const ly = -s * (0.48 - i * 0.11);
      ctx.beginPath();
      ctx.moveTo(lx - s * 0.12, ly - s * 0.12);
      ctx.lineTo(lx + s * 0.16, ly + s * 0.08);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Crisp upper ink outline
  traceUpper();
  ctx.strokeStyle = ANIME_INK;
  ctx.lineWidth = ink;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Sculpted white EVA midsole + dark herringbone rubber outsole
  ctx.beginPath();
  ctx.moveTo(-s * 1.34, s * 0.44);
  ctx.lineTo(s * 2.22, s * 0.46);
  ctx.quadraticCurveTo(s * 2.26, s * 0.74, s * 1.98, s * 0.78);
  ctx.lineTo(-s * 1.24, s * 0.78);
  ctx.quadraticCurveTo(-s * 1.4, s * 0.66, -s * 1.34, s * 0.44);
  ctx.closePath();
  ctx.fillStyle = '#F3F6F4';
  ctx.fill();
  ctx.strokeStyle = ANIME_INK;
  ctx.lineWidth = ink * 0.92;
  ctx.stroke();

  // Bottom outsole tread lip
  ctx.beginPath();
  ctx.moveTo(-s * 1.22, s * 0.76);
  ctx.lineTo(s * 2.02, s * 0.76);
  ctx.strokeStyle = '#17201E';
  ctx.lineWidth = Math.max(1.2, s * 0.22);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

export interface AnimeHeadOptions {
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
  expression?: AnimeExpression;
  hairStyle?: AnimeHairStyle;
  headband?: string | null;
  bandanaTails?: boolean;
  hasCap?: boolean;
  capColor?: string;
  capAccent?: string;
  /** Draw neck + sternocleidomastoid tendons + chin shadow */
  drawNeck?: boolean;
  neckTargetX?: number;
  neckTargetY?: number;
  /** Hair/bandana flutter animation phase */
  windPhase?: number;
  /** Slight feminine jawline/lash refinement for dress/female champions */
  feminine?: boolean;
}

/**
 * Draws a high-detail sports-anime head with sculpted angular jawline, neck tendons,
 * expressive anime eyes (iris, catchlights, lashes, brows), nose/mouth, layered spiky/flowing
 * hair with glossy anime highlight halo, and athletic headwear (headband/bandana/cap).
 */
export function drawAnimeHead(ctx: CanvasRenderingContext2D, opts: AnimeHeadOptions) {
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
    hairStyle = 'spiky',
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
  const ink = getAnimeInkWidth(scaleH, 0.92);
  const eyeColor = opts.eyeColor ?? '#1F3A52';
  const hairHighlight = opts.hairHighlight ?? 'rgba(255, 255, 255, 0.25)';

  // 1. Optional sculpted neck & chin cast shadow (in parent coordinates before head tilt)
  if (drawNeck) {
    const nx = opts.neckTargetX ?? x;
    const ny = opts.neckTargetY ?? y + r * 1.48;
    const neckRTop = r * (feminine ? 0.34 : 0.41);
    const neckRBot = r * (feminine ? 0.42 : 0.52);

    drawAnimeLimb(ctx, x, y + r * 0.56, nx, ny, neckRTop, neckRBot, {
      baseColor: skin,
      shadowColor: skinShadow,
      inkWidth: ink * 0.9,
      muscleProfile: 'plain',
      shadowSide: 1,
    });

    // Crisp V-shaped anime cast shadow under chin + sternocleidomastoid neck tendons
    if (r >= 4.8) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x - neckRTop * 0.92, y + r * 0.72);
      ctx.quadraticCurveTo(x + turn * r * 0.14, y + r * 1.24, x + neckRTop * 0.92, y + r * 0.72);
      ctx.closePath();
      ctx.fillStyle = skinShadow;
      ctx.fill();

      if (facing === 'front' && r >= 6.8) {
        ctx.strokeStyle = ANIME_INK_FAINT;
        ctx.lineWidth = Math.max(0.6, ink * 0.62);
        ctx.lineCap = 'round';
        // Subtle sternocleidomastoid V-lines
        ctx.beginPath();
        ctx.moveTo(x - neckRTop * 0.62, y + r * 0.92);
        ctx.lineTo(nx - neckRBot * 0.14, ny - r * 0.06);
        ctx.moveTo(x + neckRTop * 0.62, y + r * 0.92);
        ctx.lineTo(nx + neckRBot * 0.14, ny - r * 0.06);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  const flutter = Math.sin(windPhase) * r * 0.16;
  const flutter2 = Math.cos(windPhase * 1.18) * r * 0.14;

  // 2. Back hair layer (behind head & ears: long flowing hair, twin braids, ponytail, or nape locks)
  if (hairStyle === 'long') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.96, -r * 0.18);
    ctx.bezierCurveTo(-r * 1.24, r * 0.75, -r * 1.18 + flutter, r * 1.75, -r * 0.68 + flutter, r * 2.25);
    ctx.lineTo(-r * 0.24 + flutter * 0.7, r * 1.85);
    ctx.lineTo(0 + flutter * 0.5, r * 2.38);
    ctx.lineTo(r * 0.32 + flutter * 0.7, r * 1.88);
    ctx.lineTo(r * 0.72 + flutter, r * 2.22);
    ctx.bezierCurveTo(r * 1.18 + flutter, r * 1.7, r * 1.22, r * 0.75, r * 0.96, -r * 0.18);
    ctx.closePath();
    ctx.fillStyle = hair;
    ctx.fill();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = ink;
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else if (hairStyle === 'braids') {
    for (const side of [-1, 1]) {
      const bx = side * r * 0.78;
      ctx.beginPath();
      ctx.moveTo(bx, r * 0.1);
      ctx.quadraticCurveTo(bx + side * r * 0.22 + flutter * 0.6, r * 1.15, bx + side * r * 0.1 + flutter, r * 2.05);
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = r * 0.42 + ink;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.strokeStyle = hair;
      ctx.lineWidth = r * 0.34;
      ctx.stroke();

      // Woven braid bead ties
      if (r >= 5) {
        ctx.fillStyle = headband ?? '#F4F7F4';
        for (let b = 0; b < 3; b++) {
          const t = 0.32 + b * 0.28;
          ctx.beginPath();
          ctx.ellipse(
            bx + side * r * (0.14 - b * 0.02) + flutter * t,
            r * (0.38 + b * 0.56),
            r * 0.17,
            r * 0.08,
            side * 0.2,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }
    }
  } else if (hairStyle === 'ponytail') {
    const tailDir = turn >= 0 ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(tailDir * r * 0.52, -r * 0.22);
    ctx.bezierCurveTo(
      tailDir * r * 1.38 + flutter,
      -r * 0.12,
      tailDir * r * 1.62 + flutter,
      r * 0.88,
      tailDir * r * 1.04 + flutter * 1.2,
      r * 1.66
    );
    ctx.quadraticCurveTo(
      tailDir * r * 0.88 + flutter * 0.7,
      r * 0.94,
      tailDir * r * 0.46,
      r * 0.18
    );
    ctx.closePath();
    ctx.fillStyle = hair;
    ctx.fill();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = ink;
    ctx.stroke();
  }

  // Bandana tails fluttering behind head if active
  if (headband && bandanaTails) {
    const tailSide = facing === 'back' ? 1 : turn >= 0 ? -1 : 1;
    ctx.save();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = Math.max(2.2, r * 0.28) + ink;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tailSide * r * 0.64, -r * 0.28);
    ctx.quadraticCurveTo(
      tailSide * r * 1.35 + flutter,
      -r * 0.18 + flutter2,
      tailSide * r * 1.88 + flutter * 1.3,
      r * 0.34 + flutter2
    );
    ctx.moveTo(tailSide * r * 0.62, -r * 0.18);
    ctx.quadraticCurveTo(
      tailSide * r * 1.2 + flutter2,
      r * 0.18 + flutter,
      tailSide * r * 1.64 + flutter2 * 1.2,
      r * 0.78 + flutter
    );
    ctx.stroke();

    ctx.strokeStyle = headband;
    ctx.lineWidth = Math.max(1.8, r * 0.22);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Sculpted ears (with inner-ear line at medium/high LOD)
  const leftEarVis = facing === 'back' ? 1 : Math.max(0.28, 1 - Math.max(0, -turn) * 0.72);
  const rightEarVis = facing === 'back' ? 1 : Math.max(0.28, 1 - Math.max(0, turn) * 0.72);
  for (const [side, vis] of [
    [-1, leftEarVis],
    [1, rightEarVis],
  ] as const) {
    const ex = side * r * 0.9;
    const ey = r * 0.1;
    const erx = r * 0.2 * vis;
    const ery = r * 0.29;
    ctx.beginPath();
    ctx.ellipse(ex, ey, erx, ery, side * 0.14, 0, Math.PI * 2);
    ctx.fillStyle = side > 0 ? skinShadow : skin;
    ctx.fill();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = ink * 0.85;
    ctx.stroke();

    if (r >= 6 && vis > 0.55) {
      ctx.beginPath();
      ctx.arc(ex - side * erx * 0.12, ey, erx * 0.45, -0.8, 1.3);
      ctx.strokeStyle = ANIME_INK_FAINT;
      ctx.lineWidth = Math.max(0.55, ink * 0.58);
      ctx.stroke();
    }
  }

  // 4. Sculpted anime head / jawline contour
  const jawShift = facing === 'front' ? turn * r * 0.16 : 0;
  const chinY = r * (feminine ? 1.07 : 1.11);
  const jawW = r * (feminine ? 0.74 : 0.81);

  const traceHeadShape = () => {
    ctx.beginPath();
    // Top cranium
    ctx.moveTo(0, -r * 1.02);
    ctx.bezierCurveTo(r * 0.78, -r * 1.02, r * 0.96, -r * 0.42, r * 0.91, r * 0.14);
    // Right cheek & crisp anime jawline tapering to pointed chin
    ctx.quadraticCurveTo(jawW + jawShift * 0.22, r * 0.72, jawShift, chinY);
    // Left jawline up to left temple
    ctx.quadraticCurveTo(-jawW + jawShift * 0.22, r * 0.72, -r * 0.91, r * 0.14);
    ctx.bezierCurveTo(-r * 0.96, -r * 0.42, -r * 0.78, -r * 1.02, 0, -r * 1.02);
    ctx.closePath();
  };

  traceHeadShape();
  ctx.fillStyle = skin;
  ctx.fill();

  // Subtle face cel-shadow along shadow cheek + jaw
  ctx.save();
  traceHeadShape();
  ctx.clip();

  ctx.beginPath();
  ctx.moveTo(r * 0.28 + jawShift * 0.4, -r * 1.1);
  ctx.quadraticCurveTo(r * 0.62 + jawShift * 0.3, r * 0.16, r * 0.04 + jawShift * 0.7, chinY + r * 0.08);
  ctx.lineTo(r * 1.2, chinY + r * 0.1);
  ctx.lineTo(r * 1.2, -r * 1.1);
  ctx.closePath();
  ctx.fillStyle = skinShadow;
  ctx.globalAlpha = facing === 'back' ? 0.55 : 0.36;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Soft anime athletic cheek warmth when facing front
  if (facing === 'front' && r >= 6.5) {
    const faceCx = turn * r * 0.24;
    ctx.fillStyle = 'rgba(218, 102, 92, 0.14)';
    ctx.beginPath();
    ctx.ellipse(faceCx - r * 0.38, r * 0.34, r * 0.17, r * 0.09, 0, 0, Math.PI * 2);
    ctx.ellipse(faceCx + r * 0.38, r * 0.34, r * 0.17, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Crisp anime jaw & head ink contour
  traceHeadShape();
  ctx.strokeStyle = ANIME_INK;
  ctx.lineWidth = ink;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 5. Detailed Sports-Anime Facial Features (Front / 3-4 View)
  if (facing === 'front' && r >= 3.4) {
    const faceCx = turn * r * 0.26;
    const eyeY = r * (0.08 + gazeY * 0.12);
    const eyeSpan = r * (0.34 - Math.abs(turn) * 0.04);
    const leftEyeScaleX = 1 - Math.max(0, -turn) * 0.32;
    const rightEyeScaleX = 1 - Math.max(0, turn) * 0.32;
    const eyeW = r * (feminine ? 0.25 : 0.23);
    const eyeH = r * (feminine ? 0.21 : 0.175);

    const drawAnimeEye = (side: -1 | 1, sx: number) => {
      const ex = faceCx + side * eyeSpan;
      const ew = eyeW * sx;
      const eh = eyeH;

      ctx.save();
      ctx.translate(ex, eyeY);

      if (r >= 5.2) {
        // Crisp white anime sclera
        ctx.beginPath();
        ctx.moveTo(-ew, -eh * 0.12);
        ctx.quadraticCurveTo(0, -eh * 1.05, ew, -eh * 0.25);
        ctx.quadraticCurveTo(ew * 0.65, eh * 0.72, 0, eh * 0.68);
        ctx.quadraticCurveTo(-ew * 0.72, eh * 0.62, -ew, -eh * 0.12);
        ctx.closePath();
        ctx.fillStyle = '#FAFCFB';
        ctx.fill();

        // Colored iris + dark pupil + anime specular catchlight
        ctx.save();
        ctx.clip();
        const irisX = turn * ew * 0.18;
        const irisY = gazeY * eh * 0.18;
        const irisRx = ew * 0.56;
        const irisRy = eh * 0.78;

        ctx.beginPath();
        ctx.ellipse(irisX, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
        ctx.fillStyle = eyeColor;
        ctx.fill();

        // Upper iris shadow band (gives glossy anime eye depth)
        ctx.beginPath();
        ctx.rect(irisX - irisRx, irisY - irisRy, irisRx * 2, irisRy * 0.85);
        ctx.fillStyle = 'rgba(12, 18, 22, 0.34)';
        ctx.fill();

        // Pupil core
        ctx.beginPath();
        ctx.ellipse(irisX, irisY + irisRy * 0.04, irisRx * 0.48, irisRy * 0.48, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#0F1517';
        ctx.fill();

        // Lower-right iris bounce light crescent
        if (r >= 7.5) {
          ctx.beginPath();
          ctx.arc(irisX, irisY + irisRy * 0.34, irisRx * 0.42, 0.2, Math.PI - 0.2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
          ctx.lineWidth = Math.max(0.7, r * 0.045);
          ctx.stroke();
        }

        // Crisp anime white upper-left specular catchlight dot
        ctx.beginPath();
        ctx.arc(irisX - irisRx * 0.34, irisY - irisRy * 0.3, Math.max(0.85, irisRx * 0.32), 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.restore();

        // Bold winged upper anime eyelash line
        ctx.beginPath();
        ctx.moveTo(-ew * 1.06, -eh * 0.06);
        ctx.quadraticCurveTo(0, -eh * 1.15, ew * 1.12, -eh * (feminine ? 0.32 : 0.16));
        ctx.strokeStyle = ANIME_INK;
        ctx.lineWidth = Math.max(1.1, r * (feminine ? 0.13 : 0.115));
        ctx.lineCap = 'round';
        ctx.stroke();

        // Subtle lower lash accent + eyelid fold crease
        if (r >= 6.8) {
          ctx.beginPath();
          ctx.moveTo(-ew * 0.55, eh * 0.68);
          ctx.quadraticCurveTo(0, eh * 0.82, ew * 0.62, eh * 0.62);
          ctx.strokeStyle = ANIME_INK_SOFT;
          ctx.lineWidth = Math.max(0.55, ink * 0.55);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(-ew * 0.68, -eh * 0.92);
          ctx.quadraticCurveTo(0, -eh * 1.38, ew * 0.65, -eh * 0.98);
          ctx.strokeStyle = ANIME_INK_FAINT;
          ctx.lineWidth = Math.max(0.5, ink * 0.5);
          ctx.stroke();
        }
      } else {
        // Distant crisp anime eye dash (clean readable silhouette at far court)
        ctx.beginPath();
        ctx.ellipse(0, 0, ew * 0.72, eh * 0.68, 0, 0, Math.PI * 2);
        ctx.fillStyle = ANIME_INK;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-ew * 0.22, -eh * 0.22, Math.max(0.55, ew * 0.24), 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      }

      // Expressive sports-anime eyebrow
      const browTilt =
        expression === 'intense'
          ? 0.34
          : expression === 'focused'
            ? 0.18
            : expression === 'smile'
              ? -0.14
              : 0.02;
      const browY = -eh * (expression === 'smile' ? 1.85 : 1.55);
      ctx.beginPath();
      ctx.moveTo(-ew * 0.95, browY - side * ew * browTilt);
      ctx.quadraticCurveTo(0, browY - eh * 0.35, ew * 0.95, browY + side * ew * browTilt);
      ctx.strokeStyle = hair;
      ctx.lineWidth = Math.max(0.9, r * (feminine ? 0.08 : 0.105));
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.restore();
    };

    drawAnimeEye(-1, leftEyeScaleX);
    drawAnimeEye(1, rightEyeScaleX);

    // Crisp anime nose bridge + tiny shadow wedge
    const noseX = faceCx + turn * r * 0.08;
    const noseY = r * 0.34;
    if (r >= 5.2) {
      ctx.beginPath();
      ctx.moveTo(noseX, noseY - r * 0.14);
      ctx.lineTo(noseX + (turn >= 0 ? 1 : -1) * r * 0.075, noseY + r * 0.05);
      ctx.lineTo(noseX - (turn >= 0 ? 1 : -1) * r * 0.03, noseY + r * 0.09);
      ctx.strokeStyle = ANIME_INK_SOFT;
      ctx.lineWidth = Math.max(0.65, ink * 0.68);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Expressive sports-anime mouth
    const mouthX = faceCx + turn * r * 0.04;
    const mouthY = r * 0.64;
    const mouthW = r * 0.28;
    ctx.save();
    if (expression === 'smile') {
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW * 1.05, mouthY - r * 0.04);
      ctx.quadraticCurveTo(mouthX, mouthY + r * 0.06, mouthX + mouthW * 1.05, mouthY - r * 0.04);
      ctx.quadraticCurveTo(mouthX, mouthY + r * 0.34, mouthX - mouthW * 1.05, mouthY - r * 0.04);
      ctx.closePath();
      ctx.fillStyle = '#FAFCFB';
      ctx.fill();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = Math.max(0.75, ink * 0.78);
      ctx.stroke();
    } else if (expression === 'intense') {
      // Gritted competitive sports-anime determination
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW * 0.95, mouthY - r * 0.02);
      ctx.quadraticCurveTo(mouthX, mouthY - r * 0.09, mouthX + mouthW * 0.95, mouthY - r * 0.02);
      ctx.quadraticCurveTo(mouthX + mouthW * 0.75, mouthY + r * 0.18, mouthX, mouthY + r * 0.15);
      ctx.quadraticCurveTo(mouthX - mouthW * 0.75, mouthY + r * 0.18, mouthX - mouthW * 0.95, mouthY - r * 0.02);
      ctx.closePath();
      ctx.fillStyle = '#FAFCFB';
      ctx.fill();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = Math.max(0.75, ink * 0.78);
      ctx.stroke();
    } else {
      // Determined focused athletic smirk / composed line
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW * 0.78, mouthY + r * 0.03);
      ctx.quadraticCurveTo(mouthX + r * 0.04, mouthY + r * 0.08, mouthX + mouthW * 0.84, mouthY - r * 0.04);
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = Math.max(0.75, ink * 0.8);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Tiny anime lower-lip shadow tick
      if (r >= 7.2) {
        ctx.beginPath();
        ctx.moveTo(mouthX - mouthW * 0.25, mouthY + r * 0.15);
        ctx.lineTo(mouthX + mouthW * 0.25, mouthY + r * 0.15);
        ctx.strokeStyle = skinShadow;
        ctx.lineWidth = Math.max(0.7, r * 0.06);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 6. Layered Sports-Anime Hair Crown, Sideburns, Front Bangs & Glossy Highlight Band
  const drawHairMass = () => {
    if (facing === 'back') {
      // Full layered back hair volume with crisp anime spiky nape locks
      ctx.beginPath();
      ctx.moveTo(-r * 0.98, r * 0.18);
      ctx.bezierCurveTo(-r * 1.15, -r * 0.65, -r * 0.75, -r * 1.24, 0, -r * 1.22);
      ctx.bezierCurveTo(r * 0.78, -r * 1.24, r * 1.15, -r * 0.65, r * 0.98, r * 0.18);
      // Dynamic layered nape hair lock tips
      ctx.lineTo(r * 0.78, r * 0.66);
      ctx.lineTo(r * 0.48, r * 0.44);
      ctx.lineTo(r * 0.26, r * 0.78);
      ctx.lineTo(0, r * 0.5);
      ctx.lineTo(-r * 0.28, r * 0.78);
      ctx.lineTo(-r * 0.5, r * 0.44);
      ctx.lineTo(-r * 0.78, r * 0.66);
      ctx.closePath();
      ctx.fillStyle = hair;
      ctx.fill();

      // Crisp spiky crown tufts for spiky/swept anime silhouettes
      if (hairStyle === 'spiky' || hairStyle === 'swept') {
        ctx.beginPath();
        ctx.moveTo(-r * 0.72, -r * 0.78);
        ctx.lineTo(-r * 0.95 + flutter * 0.3, -r * 1.28);
        ctx.lineTo(-r * 0.32, -r * 1.04);
        ctx.lineTo(-r * 0.1 + flutter * 0.3, -r * 1.44);
        ctx.lineTo(r * 0.24, -r * 1.06);
        ctx.lineTo(r * 0.72 + flutter * 0.3, -r * 1.34);
        ctx.lineTo(r * 0.74, -r * 0.74);
        ctx.closePath();
        ctx.fillStyle = hair;
        ctx.fill();
        ctx.strokeStyle = ANIME_INK;
        ctx.lineWidth = ink;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }

      // Re-stroke base back crown
      ctx.beginPath();
      ctx.moveTo(-r * 0.98, r * 0.18);
      ctx.bezierCurveTo(-r * 1.15, -r * 0.65, -r * 0.75, -r * 1.24, 0, -r * 1.22);
      ctx.bezierCurveTo(r * 0.78, -r * 1.24, r * 1.15, -r * 0.65, r * 0.98, r * 0.18);
      ctx.lineTo(r * 0.78, r * 0.66);
      ctx.lineTo(r * 0.48, r * 0.44);
      ctx.lineTo(r * 0.26, r * 0.78);
      ctx.lineTo(0, r * 0.5);
      ctx.lineTo(-r * 0.28, r * 0.78);
      ctx.lineTo(-r * 0.5, r * 0.44);
      ctx.lineTo(-r * 0.78, r * 0.66);
      ctx.closePath();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = ink;
      ctx.lineJoin = 'round';
      ctx.stroke();
    } else {
      // Front/3-4 sculpted anime hair crown + sideburn framing locks + layered dynamic bangs
      ctx.beginPath();
      ctx.moveTo(-r * 0.96, r * 0.08);
      // Left sideburn lock tapering sharply along cheek
      ctx.lineTo(-r * 0.86, r * 0.48);
      ctx.lineTo(-r * 0.72, -r * 0.04);

      if (hairStyle === 'slick' || hairStyle === 'undercut') {
        // Swept-back athletic fringe with crisp central lock
        ctx.quadraticCurveTo(-r * 0.32, -r * 0.54, -r * 0.08, -r * 0.24);
        ctx.lineTo(r * 0.12, -r * 0.52);
        ctx.quadraticCurveTo(r * 0.48, -r * 0.46, r * 0.72, -r * 0.04);
      } else {
        // Dynamic layered spiky/swept sports-anime bangs over forehead
        const bangShift = turn * r * 0.14;
        ctx.lineTo(-r * 0.5 + bangShift, -r * 0.12);
        ctx.lineTo(-r * 0.34 + bangShift, -r * 0.42);
        ctx.lineTo(-r * 0.08 + bangShift, -r * 0.02);
        ctx.lineTo(r * 0.14 + bangShift, -r * 0.44);
        ctx.lineTo(r * 0.38 + bangShift, -r * 0.06);
        ctx.lineTo(r * 0.58 + bangShift, -r * 0.36);
        ctx.lineTo(r * 0.72, -r * 0.04);
      }

      // Right sideburn lock
      ctx.lineTo(r * 0.86, r * 0.48);
      ctx.lineTo(r * 0.96, r * 0.08);

      // Volumetric anime hair crown with energetic top spikes
      if (hairStyle === 'spiky' || hairStyle === 'swept') {
        ctx.quadraticCurveTo(r * 1.18, -r * 0.56, r * 0.84, -r * 0.96);
        ctx.lineTo(r * 1.02 + flutter * 0.28, -r * 1.22);
        ctx.lineTo(r * 0.46, -r * 1.06);
        ctx.lineTo(r * 0.24 + flutter * 0.32, -r * 1.42);
        ctx.lineTo(-r * 0.14, -r * 1.12);
        ctx.lineTo(-r * 0.58 + flutter * 0.25, -r * 1.36);
        ctx.lineTo(-r * 0.72, -r * 0.96);
        ctx.quadraticCurveTo(-r * 1.18, -r * 0.54, -r * 0.96, r * 0.08);
      } else {
        ctx.bezierCurveTo(r * 1.14, -r * 0.68, r * 0.74, -r * 1.24, 0, -r * 1.22);
        ctx.bezierCurveTo(-r * 0.74, -r * 1.24, -r * 1.14, -r * 0.68, -r * 0.96, r * 0.08);
      }
      ctx.closePath();
      ctx.fillStyle = hair;
      ctx.fill();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = ink;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Classic glossy anime zig-zag specular hair highlight halo
    if (r >= 4.2 && !hasCap) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, -r * 0.66);
      ctx.lineTo(-r * 0.28, -r * 0.82);
      ctx.lineTo(-r * 0.06, -r * 0.68);
      ctx.lineTo(r * 0.24, -r * 0.84);
      ctx.lineTo(r * 0.54, -r * 0.66);
      ctx.strokeStyle = hairHighlight;
      ctx.lineWidth = Math.max(1.1, r * 0.15);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }
  };

  drawHairMass();

  // 7. Athletic Headband (wrapped cleanly over brow & bangs)
  if (headband && !hasCap) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-r * 0.98, -r * 0.34);
    ctx.quadraticCurveTo(0, -r * 0.54, r * 0.98, -r * 0.34);
    ctx.lineTo(r * 0.95, -r * 0.12);
    ctx.quadraticCurveTo(0, -r * 0.3, -r * 0.95, -r * 0.12);
    ctx.closePath();
    ctx.fillStyle = headband;
    ctx.fill();

    // Subtle fabric fold + dark anime ink borders
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = ink * 0.88;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Tiny anime hair tips peeking dynamically over the headband
    if (facing === 'front' && r >= 5.0) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, -r * 0.42);
      ctx.lineTo(-r * 0.14, -r * 0.08);
      ctx.lineTo(r * 0.02, -r * 0.38);
      ctx.lineTo(r * 0.22, -r * 0.1);
      ctx.lineTo(r * 0.34, -r * 0.38);
      ctx.fillStyle = hair;
      ctx.fill();
      ctx.strokeStyle = ANIME_INK;
      ctx.lineWidth = ink * 0.72;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 8. Detailed 6-Panel Athletic Tennis Cap
  if (hasCap) {
    const capCol = opts.capColor ?? headband ?? '#F4F7F4';
    const capAcc = opts.capAccent ?? ANIME_INK;
    ctx.save();

    // Sculpted cap crown
    ctx.beginPath();
    ctx.moveTo(-r * 1.0, -r * 0.32);
    ctx.bezierCurveTo(-r * 1.06, -r * 1.15, r * 1.06, -r * 1.15, r * 1.0, -r * 0.32);
    ctx.quadraticCurveTo(0, -r * 0.48, -r * 1.0, -r * 0.32);
    ctx.closePath();
    ctx.fillStyle = capCol;
    ctx.fill();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = ink;
    ctx.stroke();

    // Crown center seam & emblem
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.04);
    ctx.lineTo(turn * r * 0.16, -r * 0.4);
    ctx.strokeStyle = ANIME_INK_FAINT;
    ctx.lineWidth = Math.max(0.6, ink * 0.65);
    ctx.stroke();

    // Curved cap visor brim (pointing forward/turned or subtly angled on back)
    const brimDir = facing === 'back' ? -0.35 : turn;
    ctx.beginPath();
    ctx.moveTo(-r * 0.94, -r * 0.32);
    ctx.quadraticCurveTo(
      brimDir * r * 0.55,
      -r * (facing === 'back' ? 0.46 : 0.1),
      r * 0.94 + brimDir * r * 0.32,
      -r * (facing === 'back' ? 0.32 : 0.24)
    );
    ctx.quadraticCurveTo(
      brimDir * r * 0.45,
      -r * (facing === 'back' ? 0.24 : 0.52),
      -r * 0.94,
      -r * 0.32
    );
    ctx.closePath();
    ctx.fillStyle = facing === 'front' ? capCol : capAcc;
    ctx.fill();
    ctx.strokeStyle = ANIME_INK;
    ctx.lineWidth = ink;
    ctx.stroke();

    // Brim underside shadow when facing front
    if (facing === 'front') {
      ctx.beginPath();
      ctx.moveTo(-r * 0.82, -r * 0.29);
      ctx.quadraticCurveTo(brimDir * r * 0.3, -r * 0.14, r * 0.85, -r * 0.26);
      ctx.strokeStyle = 'rgba(16, 22, 20, 0.45)';
      ctx.lineWidth = Math.max(1.0, r * 0.11);
      ctx.stroke();
    }

    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws crisp sports-anime torso detailing (athletic collar, clavicle/collarbone V-lines,
 * chest/torso cel-shading, dynamic cloth tension folds, and shoulder seams) over a jersey polygon.
 */
export function drawAnimeTorsoDetails(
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
    sleeveless?: boolean;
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
    shadowColor,
    skinColor,
    facing,
    vNeck = true,
  } = opts;
  const ink = getAnimeInkWidth(scaleH, 0.85);
  const shSpan = Math.hypot(shRX - shLX, shRY - shLY);
  const torsoH = Math.hypot((hipLX + hipRX) * 0.5 - neckX, (hipLY + hipRY) * 0.5 - neckY);
  if (torsoH < 8) return;

  ctx.save();

  // 1. Athletic collar & collarbone V-cutout (when facing front)
  const collarW = shSpan * 0.28;
  const collarDepth = torsoH * (facing === 'front' ? (vNeck ? 0.21 : 0.13) : 0.08);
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

  if (facing === 'front') {
    ctx.beginPath();
    ctx.moveTo(cLX, cLY);
    ctx.quadraticCurveTo(cTipX, cTipY + collarDepth * 0.25, cRX, cRY);
    ctx.closePath();
    ctx.fillStyle = skinColor;
    ctx.fill();

    // Subtle clavicle / collarbone lines inside the V-neck when close enough
    if (torsoH >= 24) {
      ctx.strokeStyle = ANIME_INK_FAINT;
      ctx.lineWidth = Math.max(0.55, ink * 0.62);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(neckX - ux * collarW * 0.68 + dxDown * collarDepth * 0.34, neckY - uy * collarW * 0.68 + dyDown * collarDepth * 0.34);
      ctx.lineTo(neckX - ux * collarW * 0.14 + dxDown * collarDepth * 0.5, neckY - uy * collarW * 0.14 + dyDown * collarDepth * 0.5);
      ctx.moveTo(neckX + ux * collarW * 0.68 + dxDown * collarDepth * 0.34, neckY + uy * collarW * 0.68 + dyDown * collarDepth * 0.34);
      ctx.lineTo(neckX + ux * collarW * 0.14 + dxDown * collarDepth * 0.5, neckY + uy * collarW * 0.14 + dyDown * collarDepth * 0.5);
      ctx.stroke();
    }
  }

  // Crisp contrasting anime collar trim
  ctx.beginPath();
  ctx.moveTo(cLX, cLY);
  ctx.quadraticCurveTo(cTipX, cTipY + collarDepth * 0.25, cRX, cRY);
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = Math.max(1.4, scaleH * 0.015);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.strokeStyle = ANIME_INK;
  ctx.lineWidth = Math.max(0.65, ink * 0.72);
  ctx.stroke();

  // 2. Sculpted athletic cloth tension folds (classic sports-anime jersey creases)
  if (torsoH >= 15) {
    ctx.strokeStyle = shadowColor;
    ctx.lineWidth = Math.max(0.95, scaleH * 0.0085);
    ctx.lineCap = 'round';

    // Diagonal tension fold from left chest/armpit toward right waist
    const p1X = shLX * 0.65 + hipLX * 0.35 + ux * shSpan * 0.16;
    const p1Y = shLY * 0.65 + hipLY * 0.35 + uy * shSpan * 0.16;
    const p2X = shRX * 0.32 + hipRX * 0.68 - ux * shSpan * 0.24;
    const p2Y = shRY * 0.32 + hipRY * 0.68 - uy * shSpan * 0.24;
    ctx.beginPath();
    ctx.moveTo(p1X, p1Y);
    ctx.quadraticCurveTo((p1X + p2X) * 0.5, (p1Y + p2Y) * 0.5 + torsoH * 0.06, p2X, p2Y);
    ctx.stroke();

    // Secondary waist gather fold
    const w1X = shLX * 0.22 + hipLX * 0.78 + ux * shSpan * 0.14;
    const w1Y = shLY * 0.22 + hipLY * 0.78 + uy * shSpan * 0.14;
    const w2X = shRX * 0.18 + hipRX * 0.82 - ux * shSpan * 0.16;
    const w2Y = shRY * 0.18 + hipRY * 0.82 - uy * shSpan * 0.16;
    ctx.beginPath();
    ctx.moveTo(w1X, w1Y);
    ctx.quadraticCurveTo((w1X + w2X) * 0.5, (w1Y + w2Y) * 0.5 - torsoH * 0.04, w2X, w2Y);
    ctx.stroke();

    // Subtle pectoral / scapula contour ink accent
    ctx.strokeStyle = ANIME_INK_FAINT;
    ctx.lineWidth = Math.max(0.6, ink * 0.65);
    ctx.beginPath();
    ctx.moveTo(p1X, p1Y);
    ctx.quadraticCurveTo((p1X + p2X) * 0.5, (p1Y + p2Y) * 0.5 + torsoH * 0.06, p2X, p2Y);
    ctx.stroke();
  }

  ctx.restore();
}
