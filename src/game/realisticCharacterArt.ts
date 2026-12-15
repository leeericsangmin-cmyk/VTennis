/**
 * Hyper-Realistic Unreal Engine / MetaHuman-inspired PBR Character Art Engine
 * Pure Canvas 2D vector + multi-stop cylindrical/volumetric gradients (zero shadowBlur)
 * for photorealistic lighting, subsurface scattering (SSS) skin warmth, ambient occlusion,
 * anisotropic hair sheen, sculpted athletic musculature, and locked 60fps performance.
 */

export type RealisticMuscleProfile =
  | 'thigh'
  | 'calf'
  | 'upperArm'
  | 'forearm'
  | 'sleeve'
  | 'shortsLeg'
  | 'plain';

export type RealisticHairStyle =
  | 'textured_crop'
  | 'swept_pro'
  | 'long'
  | 'braids'
  | 'slick'
  | 'undercut'
  | 'ponytail';

export type RealisticExpression = 'focused' | 'intense' | 'smile' | 'calm';

interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface PbrToneSet {
  spec: string;
  lit: string;
  base: string;
  sss: string;
  shadow: string;
  ao: string;
  rimBounce: string;
}

const TONE_CACHE = new Map<string, PbrToneSet>();

function clamp255(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function parseHexColor(hex: string): Rgb {
  const clean = hex.trim();
  if (clean.startsWith('#')) {
    const h = clean.slice(1);
    if (h.length === 3) {
      return {
        r: parseInt(h[0] + h[0], 16) || 160,
        g: parseInt(h[1] + h[1], 16) || 140,
        b: parseInt(h[2] + h[2], 16) || 120,
      };
    }
    if (h.length >= 6) {
      return {
        r: parseInt(h.slice(0, 2), 16) || 0,
        g: parseInt(h.slice(2, 4), 16) || 0,
        b: parseInt(h.slice(4, 6), 16) || 0,
      };
    }
  }
  return { r: 196, g: 152, b: 122 };
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  if (a < 0.999) {
    return `rgba(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)}, ${a.toFixed(3)})`;
  }
  return `rgb(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)})`;
}

/**
 * Derives physically plausible PBR shading stops from a base hex albedo.
 * When `isSkin` is true, injects warm subsurface scattering (SSS) blood-flow shift
 * right along the shadow terminator and subtle cool stadium sky bounce on the rim.
 */
export function derivePbrTones(baseHex: string, isSkin = false): PbrToneSet {
  const key = `${baseHex}|${isSkin ? '1' : '0'}`;
  const cached = TONE_CACHE.get(key);
  if (cached) return cached;

  const { r, g, b } = parseHexColor(baseHex);
  const spec = rgbStr(
    r + (255 - r) * (isSkin ? 0.34 : 0.28),
    g + (255 - g) * (isSkin ? 0.31 : 0.27),
    b + (255 - b) * (isSkin ? 0.26 : 0.26)
  );
  const lit = rgbStr(
    r + (255 - r) * (isSkin ? 0.14 : 0.12),
    g + (255 - g) * (isSkin ? 0.12 : 0.12),
    b + (255 - b) * (isSkin ? 0.09 : 0.12)
  );
  const sss = isSkin
    ? // Warm terracotta subsurface scatter at light-to-shadow terminator
      rgbStr(r * 0.89 + 14, g * 0.74, b * 0.68)
    : rgbStr(r * 0.84, g * 0.85, b * 0.87);
  const shadow = isSkin
    ? rgbStr(r * 0.64, g * 0.56, b * 0.54)
    : rgbStr(r * 0.62, g * 0.64, b * 0.68);
  const ao = isSkin
    ? rgbStr(r * 0.42, g * 0.34, b * 0.34)
    : rgbStr(r * 0.40, g * 0.42, b * 0.46);
  // Subtle cool-warm stadium sky/court ambient rim reflection on shadow edge
  const rimBounce = rgbStr(
    r * 0.76 + 34,
    g * 0.78 + 42,
    b * 0.82 + 48
  );

  const toneSet: PbrToneSet = {
    spec,
    lit,
    base: rgbStr(r, g, b),
    sss,
    shadow,
    ao,
    rimBounce,
  };
  TONE_CACHE.set(key, toneSet);
  return toneSet;
}

export interface RealisticLimbOptions {
  baseColor: string;
  shadowColor?: string;
  isSkin?: boolean;
  muscleProfile?: RealisticMuscleProfile;
  /** +1 puts anterior/outer bulge on +normal side, -1 flips it */
  bulgeSide?: 1 | -1;
  /** Light direction side (-1 = key light from left/top-left, +1 = from right) */
  lightSide?: 1 | -1;
  /** Render subtle sculpted muscular relief highlights & tendon troughs */
  muscleDetail?: boolean;
  /** Optional cuff/hem stripe near distal end for sleeves/shorts/socks */
  hemStripeColor?: string;
  hemStripeRatio?: number;
  /** Draw soft ambient occlusion gradient at proximal start (e.g., under sleeve or shorts hem) */
  proximalAO?: boolean;
  /** Extra shading factor for rear/occluded limbs (0..1, 0 = normal, 0.35 = deeper back-limb shade) */
  depthShade?: number;
}

/**
 * Renders a photorealistic 3D-lit anatomical limb or garment sleeve with cylindrical PBR gradient,
 * subsurface scattering terminator, sculpted muscular volumetric highlights, soft ambient occlusion,
 * and cool stadium rim bounce — completely free of flat cartoon outlines.
 */
export function drawRealisticLimb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r1: number,
  r2: number,
  opts: RealisticLimbOptions
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.8) return;

  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const profile = opts.muscleProfile ?? 'plain';
  const isSkin = opts.isSkin ?? (profile !== 'sleeve' && profile !== 'shortsLeg' && profile !== 'plain');
  const bSide = opts.bulgeSide ?? 1;
  const lSide = opts.lightSide ?? -1;
  const depthShade = opts.depthShade ?? 0;

  let bulgeA1 = 1.0;
  let bulgeA2 = 1.0;
  let bulgeB1 = 1.0;
  let bulgeB2 = 1.0;

  if (profile === 'thigh') {
    const ant1 = 1.22;
    const ant2 = 1.07;
    const post1 = 1.11;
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
    const gastro1 = 1.3;
    const gastro2 = 0.85;
    const shin1 = 1.03;
    const shin2 = 0.93;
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
    const bic1 = 1.18;
    const bic2 = 1.1;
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
    bulgeA1 = 1.2;
    bulgeA2 = 0.91;
    bulgeB1 = 1.15;
    bulgeB2 = 0.9;
  } else if (profile === 'sleeve' || profile === 'shortsLeg') {
    bulgeA1 = 1.06;
    bulgeA2 = 1.09;
    bulgeB1 = 1.06;
    bulgeB2 = 1.09;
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
      const hemBulge = r2 * 0.24;
      ctx.quadraticCurveTo(x2 + ux * hemBulge, y2 + uy * hemBulge, p2Bx, p2By);
    } else {
      ctx.quadraticCurveTo(x2 + ux * r2 * 0.74, y2 + uy * r2 * 0.74, p2Bx, p2By);
    }
    ctx.bezierCurveTo(c2Bx, c2By, c1Bx, c1By, p1Bx, p1By);
    ctx.quadraticCurveTo(x1 - ux * r1 * 0.66, y1 - uy * r1 * 0.66, p1Ax, p1Ay);
    ctx.closePath();
  };

  const tones = derivePbrTones(opts.baseColor, isSkin);
  const midX = (x1 + x2) * 0.5;
  const midY = (y1 + y2) * 0.5;
  const avgR = Math.max(1.5, (r1 + r2) * 0.58);

  // 1. Cylindrical 5-stop PBR gradient (key light -> diffuse -> SSS terminator -> core shadow -> sky bounce rim)
  const gx1 = midX + nx * lSide * avgR * 1.12;
  const gy1 = midY + ny * lSide * avgR * 1.12;
  const gx2 = midX - nx * lSide * avgR * 1.12;
  const gy2 = midY - ny * lSide * avgR * 1.12;
  const cylGrad = ctx.createLinearGradient(gx1, gy1, gx2, gy2);
  cylGrad.addColorStop(0, tones.spec);
  cylGrad.addColorStop(0.24, tones.lit);
  cylGrad.addColorStop(0.52, tones.base);
  cylGrad.addColorStop(0.74, tones.sss);
  cylGrad.addColorStop(0.92, opts.shadowColor ?? tones.shadow);
  cylGrad.addColorStop(1, tones.rimBounce);

  traceContour();
  ctx.fillStyle = cylGrad;
  ctx.fill();

  // 2. Clipped interior PBR micro-details (muscular relief, proximal AO, garment folds & stitched hems)
  ctx.save();
  traceContour();
  ctx.clip();

  // Optional rear-limb ambient occlusion depth tint
  if (depthShade > 0.01) {
    ctx.fillStyle = `rgba(14, 18, 22, ${Math.min(0.45, depthShade).toFixed(3)})`;
    ctx.fillRect(
      Math.min(x1, x2) - avgR * 2.2,
      Math.min(y1, y2) - avgR * 2.2,
      Math.abs(dx) + avgR * 4.4,
      Math.abs(dy) + avgR * 4.4
    );
  }

  // Soft proximal ambient occlusion cast by overhanging shorts/sleeve onto skin
  if (opts.proximalAO && len > 6) {
    const aoGrad = ctx.createLinearGradient(x1, y1, x1 + ux * len * 0.28, y1 + uy * len * 0.28);
    aoGrad.addColorStop(0, 'rgba(14, 14, 18, 0.34)');
    aoGrad.addColorStop(1, 'rgba(14, 14, 18, 0)');
    ctx.fillStyle = aoGrad;
    ctx.fill();
  }

  // Sculpted volumetric muscular anatomy (soft specular muscle bellies + inter-muscular shadow grooves)
  if (opts.muscleDetail && !isGarment && len > 11 && r1 > 2.3) {
    ctx.lineCap = 'round';
    if (profile === 'thigh') {
      // Sunlit rectus femoris / vastus lateralis ridge
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.16 + nx * bSide * r1 * 0.34, y1 + uy * len * 0.16 + ny * bSide * r1 * 0.34);
      ctx.quadraticCurveTo(
        x1 + ux * len * 0.48 + nx * bSide * rMid1 * 0.48,
        y1 + uy * len * 0.48 + ny * bSide * rMid1 * 0.48,
        x1 + ux * len * 0.8 + nx * bSide * r2 * 0.26,
        y1 + uy * len * 0.8 + ny * bSide * r2 * 0.26
      );
      ctx.strokeStyle = 'rgba(255, 245, 232, 0.24)';
      ctx.lineWidth = Math.max(1.2, avgR * 0.34);
      ctx.stroke();

      // Vastus/hamstring separation shadow trough
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.22 - nx * bSide * r1 * 0.08, y1 + uy * len * 0.22 - ny * bSide * r1 * 0.08);
      ctx.quadraticCurveTo(
        x1 + ux * len * 0.56 - nx * bSide * rMid1 * 0.14,
        y1 + uy * len * 0.56 - ny * bSide * rMid1 * 0.14,
        x1 + ux * len * 0.84 - nx * bSide * r2 * 0.04,
        y1 + uy * len * 0.84 - ny * bSide * r2 * 0.04
      );
      ctx.strokeStyle = 'rgba(34, 18, 12, 0.18)';
      ctx.lineWidth = Math.max(0.9, avgR * 0.22);
      ctx.stroke();
    } else if (profile === 'calf') {
      // Sunlit tibia shin ridge
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.14 + nx * bSide * r1 * 0.46, y1 + uy * len * 0.14 + ny * bSide * r1 * 0.46);
      ctx.lineTo(x1 + ux * len * 0.86 + nx * bSide * r2 * 0.36, y1 + uy * len * 0.86 + ny * bSide * r2 * 0.36);
      ctx.strokeStyle = 'rgba(255, 246, 234, 0.28)';
      ctx.lineWidth = Math.max(1.0, avgR * 0.24);
      ctx.stroke();

      // Sculpted gastrocnemius calf belly shadow contour
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.16 - nx * bSide * r1 * 0.18, y1 + uy * len * 0.16 - ny * bSide * r1 * 0.18);
      ctx.quadraticCurveTo(
        x1 + ux * len * 0.42 - nx * bSide * rMid1 * 0.42,
        y1 + uy * len * 0.42 - ny * bSide * rMid1 * 0.42,
        x1 + ux * len * 0.64 - nx * bSide * r2 * 0.12,
        y1 + uy * len * 0.64 - ny * bSide * r2 * 0.12
      );
      ctx.strokeStyle = 'rgba(34, 18, 12, 0.20)';
      ctx.lineWidth = Math.max(0.9, avgR * 0.24);
      ctx.stroke();
    } else if (profile === 'upperArm') {
      // Rounded deltoid cap specular highlight
      ctx.beginPath();
      ctx.ellipse(
        x1 + ux * len * 0.16 + nx * lSide * r1 * 0.22,
        y1 + uy * len * 0.16 + ny * lSide * r1 * 0.22,
        r1 * 0.56,
        r1 * 0.34,
        Math.atan2(dy, dx),
        0,
        Math.PI * 2
      );
      ctx.fillStyle = 'rgba(255, 246, 236, 0.22)';
      ctx.fill();

      // Deltoid-to-bicep groove & brachial shadow
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.3 - nx * bSide * r1 * 0.36, y1 + uy * len * 0.3 - ny * bSide * r1 * 0.36);
      ctx.quadraticCurveTo(
        x1 + ux * len * 0.4 + nx * bSide * r1 * 0.08,
        y1 + uy * len * 0.4 + ny * bSide * r1 * 0.08,
        x1 + ux * len * 0.78 + nx * bSide * r2 * 0.05,
        y1 + uy * len * 0.78 + ny * bSide * r2 * 0.05
      );
      ctx.strokeStyle = 'rgba(34, 18, 12, 0.19)';
      ctx.lineWidth = Math.max(0.85, avgR * 0.2);
      ctx.stroke();
    } else if (profile === 'forearm') {
      // Brachioradialis specular tendon highlight
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.16 + nx * lSide * r1 * 0.3, y1 + uy * len * 0.16 + ny * lSide * r1 * 0.3);
      ctx.lineTo(x1 + ux * len * 0.8 + nx * lSide * r2 * 0.18, y1 + uy * len * 0.8 + ny * lSide * r2 * 0.18);
      ctx.strokeStyle = 'rgba(255, 246, 236, 0.24)';
      ctx.lineWidth = Math.max(0.9, avgR * 0.24);
      ctx.stroke();

      // Flexor/extensor tendon relief shadow
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.22 - nx * lSide * r1 * 0.12, y1 + uy * len * 0.22 - ny * lSide * r1 * 0.12);
      ctx.lineTo(x1 + ux * len * 0.78 - nx * lSide * r2 * 0.06, y1 + uy * len * 0.78 - ny * lSide * r2 * 0.06);
      ctx.strokeStyle = 'rgba(34, 18, 12, 0.17)';
      ctx.lineWidth = Math.max(0.8, avgR * 0.18);
      ctx.stroke();
    }
  }

  // Garment cuff trim, stitched seam, and soft cloth drape fold
  if (isGarment) {
    if (opts.hemStripeColor) {
      const bandT = opts.hemStripeRatio ?? 0.84;
      const bx = x1 + ux * len * bandT;
      const by = y1 + uy * len * bandT;
      ctx.beginPath();
      ctx.moveTo(bx - nx * r2 * 1.35, by - ny * r2 * 1.35);
      ctx.lineTo(bx + nx * r2 * 1.35, by + ny * r2 * 1.35);
      ctx.strokeStyle = opts.hemStripeColor;
      ctx.lineWidth = Math.max(1.2, len * 0.12);
      ctx.stroke();
    }
    if (len > 10) {
      // Soft realistic cloth tension ridge (shadow + lit parallel highlight)
      ctx.beginPath();
      ctx.moveTo(x1 + ux * len * 0.24 + nx * lSide * r1 * 0.28, y1 + uy * len * 0.24 + ny * lSide * r1 * 0.28);
      ctx.quadraticCurveTo(
        x1 + ux * len * 0.56 - nx * lSide * rMid1 * 0.08,
        y1 + uy * len * 0.56 - ny * lSide * rMid1 * 0.08,
        x1 + ux * len * 0.86 - nx * lSide * r2 * 0.42,
        y1 + uy * len * 0.86 - ny * lSide * r2 * 0.42
      );
      ctx.strokeStyle = 'rgba(10, 14, 18, 0.20)';
      ctx.lineWidth = Math.max(1.0, avgR * 0.22);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Distal cuff rim ambient occlusion
      ctx.beginPath();
      ctx.moveTo(p2Ax, p2Ay);
      ctx.quadraticCurveTo(x2 + ux * r2 * 0.24, y2 + uy * r2 * 0.24, p2Bx, p2By);
      ctx.strokeStyle = 'rgba(8, 12, 16, 0.34)';
      ctx.lineWidth = Math.max(0.85, r2 * 0.16);
      ctx.stroke();
    }
  }

  ctx.restore();

  // Ultra-subtle optical edge anti-aliasing (NO heavy cartoon ink outline!)
  traceContour();
  ctx.strokeStyle = 'rgba(14, 18, 22, 0.22)';
  ctx.lineWidth = Math.max(0.55, Math.min(1.05, avgR * 0.075));
  ctx.stroke();
}

/**
 * Draws realistic 3D kneecap (patella) or elbow volumetric highlight & joint dimple shading.
 */
export function drawRealisticJoint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  baseSkin: string,
  facingDir = 1
) {
  if (radius < 2.2) return;
  const tones = derivePbrTones(baseSkin, true);
  ctx.save();
  // Soft patella top specular catchlight
  const patGrad = ctx.createRadialGradient(
    x - facingDir * radius * 0.14,
    y - radius * 0.16,
    radius * 0.08,
    x,
    y,
    radius * 0.82
  );
  patGrad.addColorStop(0, 'rgba(255, 246, 236, 0.28)');
  patGrad.addColorStop(0.55, 'rgba(255, 246, 236, 0)');
  patGrad.addColorStop(1, 'rgba(28, 16, 12, 0.16)');
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.82, 0, Math.PI * 2);
  ctx.fillStyle = patGrad;
  ctx.fill();

  // Subtle infrapatellar crease shadow
  ctx.beginPath();
  ctx.arc(x + facingDir * radius * 0.08, y + radius * 0.14, radius * 0.48, 0.25, Math.PI - 0.25);
  ctx.strokeStyle = tones.shadow;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = Math.max(0.75, radius * 0.2);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a photorealistic 3D-lit athletic hand with volumetric palm gradient,
 * sculpted knuckle highlights, shaded finger valleys, and opposable thumb.
 */
export function drawRealisticHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  skinColor: string,
  pose: 'grip' | 'open' | 'fist' = 'grip',
  mirror = 1
) {
  if (scale < 1.8) return;
  const tones = derivePbrTones(skinColor, true);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, mirror);

  const grad = ctx.createLinearGradient(0, -scale * 0.72, 0, scale * 0.72);
  grad.addColorStop(0, tones.spec);
  grad.addColorStop(0.32, tones.lit);
  grad.addColorStop(0.65, tones.sss);
  grad.addColorStop(1, tones.shadow);

  if (pose === 'grip' || pose === 'fist') {
    const tracePalm = () => {
      ctx.beginPath();
      ctx.moveTo(-scale * 0.56, -scale * 0.5);
      ctx.bezierCurveTo(-scale * 0.08, -scale * 0.74, scale * 0.54, -scale * 0.64, scale * 0.82, -scale * 0.36);
      ctx.bezierCurveTo(scale * 1.04, -scale * 0.04, scale * 0.96, scale * 0.36, scale * 0.68, scale * 0.56);
      ctx.bezierCurveTo(scale * 0.18, scale * 0.74, -scale * 0.28, scale * 0.66, -scale * 0.58, scale * 0.42);
      ctx.closePath();
    };
    tracePalm();
    ctx.fillStyle = grad;
    ctx.fill();

    // Knuckle ridge specular highlights & recessed inter-finger AO grooves
    if (scale >= 3.0) {
      ctx.save();
      tracePalm();
      ctx.clip();
      for (let f = -1; f <= 1; f++) {
        const fy = f * scale * 0.25;
        // Soft finger crease AO shadow
        ctx.beginPath();
        ctx.moveTo(scale * 0.14, fy - scale * 0.03);
        ctx.lineTo(scale * 0.86, fy + scale * 0.02);
        ctx.strokeStyle = 'rgba(28, 16, 12, 0.34)';
        ctx.lineWidth = Math.max(0.75, scale * 0.085);
        ctx.lineCap = 'round';
        ctx.stroke();

        // Warm knuckle specular dot
        ctx.beginPath();
        ctx.ellipse(scale * 0.44, fy - scale * 0.11, scale * 0.18, scale * 0.075, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 246, 236, 0.26)';
        ctx.fill();
      }
      ctx.restore();

      // Sculpted opposable thumb wrapping across grip with its own cylindrical shading
      const thumbGrad = ctx.createLinearGradient(-scale * 0.1, -scale * 0.68, scale * 0.1, -scale * 0.22);
      thumbGrad.addColorStop(0, tones.spec);
      thumbGrad.addColorStop(0.55, tones.base);
      thumbGrad.addColorStop(1, tones.shadow);
      ctx.beginPath();
      ctx.ellipse(0, -scale * 0.44, scale * 0.46, scale * 0.21, -0.22, 0, Math.PI * 2);
      ctx.fillStyle = thumbGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 14, 12, 0.28)';
      ctx.lineWidth = Math.max(0.55, scale * 0.06);
      ctx.stroke();
    }

    tracePalm();
    ctx.strokeStyle = 'rgba(20, 14, 12, 0.24)';
    ctx.lineWidth = Math.max(0.55, scale * 0.06);
    ctx.stroke();
  } else {
    const traceOpen = () => {
      ctx.beginPath();
      ctx.moveTo(-scale * 0.52, -scale * 0.38);
      ctx.quadraticCurveTo(scale * 0.06, -scale * 0.54, scale * 0.44, -scale * 0.34);
      ctx.lineTo(scale * 1.18, -scale * 0.4);
      ctx.quadraticCurveTo(scale * 1.32, -scale * 0.14, scale * 1.16, scale * 0.04);
      ctx.lineTo(scale * 1.04, scale * 0.42);
      ctx.quadraticCurveTo(scale * 0.52, scale * 0.6, -scale * 0.48, scale * 0.42);
      ctx.closePath();
    };
    traceOpen();
    ctx.fillStyle = grad;
    ctx.fill();

    if (scale >= 2.8) {
      // Sculpted thumb + shaded inter-finger ambient occlusion
      ctx.beginPath();
      ctx.moveTo(-scale * 0.08, -scale * 0.4);
      ctx.quadraticCurveTo(scale * 0.35, -scale * 0.92, scale * 0.68, -scale * 0.6);
      ctx.quadraticCurveTo(scale * 0.45, -scale * 0.32, scale * 0.1, -scale * 0.3);
      ctx.closePath();
      ctx.fillStyle = tones.lit;
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 14, 12, 0.24)';
      ctx.lineWidth = Math.max(0.55, scale * 0.055);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(28, 16, 12, 0.28)';
      ctx.lineWidth = Math.max(0.6, scale * 0.065);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(scale * 0.54, -scale * 0.14);
      ctx.lineTo(scale * 1.12, -scale * 0.15);
      ctx.moveTo(scale * 0.52, scale * 0.12);
      ctx.lineTo(scale * 1.02, scale * 0.14);
      ctx.stroke();
    }

    traceOpen();
    ctx.strokeStyle = 'rgba(20, 14, 12, 0.22)';
    ctx.lineWidth = Math.max(0.55, scale * 0.055);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws a photorealistic knit ribbed athletic crew sock with soft fabric lighting,
 * twin woven cuff bands, and ankle-to-shoe ambient occlusion.
 */
export function drawRealisticSock(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r1: number,
  r2: number,
  sockColor: string,
  stripeColor: string,
  depthShade = 0
) {
  drawRealisticLimb(ctx, x1, y1, x2, y2, r1, r2, {
    baseColor: sockColor,
    isSkin: false,
    muscleProfile: 'plain',
    depthShade,
  });

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 3.2) return;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  ctx.save();
  ctx.strokeStyle = stripeColor;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = Math.max(1.0, len * 0.1);
  for (const t of [0.16, 0.34]) {
    const sx = x1 + ux * len * t;
    const sy = y1 + uy * len * t;
    const rw = r1 * (1 - t) + r2 * t;
    ctx.beginPath();
    ctx.moveTo(sx - nx * rw * 0.96, sy - ny * rw * 0.96);
    ctx.lineTo(sx + nx * rw * 0.96, sy + ny * rw * 0.96);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a hyper-realistic multi-material pro court sneaker (breathable engineered mesh upper,
 * glossy TPU stability wing, reinforced toe-drag guard, sculpted EVA cushioning midsole,
 * herringbone rubber outsole, recessed laces, and soft ground contact AO).
 */
export function drawRealisticShoe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scaleH: number,
  dir: number,
  shoeColor: string,
  accentColor: string,
  depthShade = 0
) {
  const s = scaleH * 0.044;
  if (s < 1.2) return;

  const upperTones = derivePbrTones(shoeColor, false);
  const accentTones = derivePbrTones(accentColor, false);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir >= 0 ? 1 : -1, 1);

  // Soft dual-layer contact ambient occlusion under outsole
  ctx.beginPath();
  ctx.ellipse(s * 0.45, s * 0.82, s * 2.08, s * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 14, 12, 0.24)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(s * 0.42, s * 0.8, s * 1.65, s * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6, 10, 9, 0.38)';
  ctx.fill();

  const traceUpper = () => {
    ctx.beginPath();
    ctx.moveTo(-s * 1.28, s * 0.46);
    ctx.lineTo(-s * 1.12, -s * 0.56);
    ctx.quadraticCurveTo(-s * 0.62, -s * 0.72, -s * 0.16, -s * 0.42);
    ctx.lineTo(s * 0.25, -s * 0.72);
    ctx.quadraticCurveTo(s * 0.96, -s * 0.46, s * 1.72, -s * 0.14);
    ctx.quadraticCurveTo(s * 2.26, s * 0.04, s * 2.18, s * 0.48);
    ctx.lineTo(-s * 1.28, s * 0.46);
    ctx.closePath();
  };

  // Sculpted 3D vertical lighting gradient on engineered mesh upper
  const upperGrad = ctx.createLinearGradient(0, -s * 0.75, 0, s * 0.55);
  upperGrad.addColorStop(0, upperTones.spec);
  upperGrad.addColorStop(0.42, upperTones.base);
  upperGrad.addColorStop(0.84, upperTones.shadow);
  upperGrad.addColorStop(1, upperTones.ao);

  traceUpper();
  ctx.fillStyle = upperGrad;
  ctx.fill();

  ctx.save();
  traceUpper();
  ctx.clip();

  // Glossy synthetic toe-drag bumper guard
  const toeGrad = ctx.createLinearGradient(s * 1.2, -s * 0.18, s * 2.2, s * 0.5);
  toeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
  toeGrad.addColorStop(0.55, 'rgba(20, 26, 28, 0.12)');
  toeGrad.addColorStop(1, 'rgba(12, 16, 18, 0.32)');
  ctx.beginPath();
  ctx.moveTo(s * 1.24, s * 0.55);
  ctx.quadraticCurveTo(s * 1.38, -s * 0.18, s * 2.26, -s * 0.1);
  ctx.lineTo(s * 2.3, s * 0.55);
  ctx.closePath();
  ctx.fillStyle = toeGrad;
  ctx.fill();

  // Molded TPU midfoot stability cage with specular highlight
  const wingGrad = ctx.createLinearGradient(-s * 0.8, -s * 0.25, s * 0.6, s * 0.45);
  wingGrad.addColorStop(0, accentTones.spec);
  wingGrad.addColorStop(0.5, accentTones.base);
  wingGrad.addColorStop(1, accentTones.shadow);
  ctx.beginPath();
  ctx.moveTo(-s * 0.96, s * 0.34);
  ctx.lineTo(s * 0.08, -s * 0.24);
  ctx.lineTo(s * 0.78, -s * 0.04);
  ctx.lineTo(-s * 0.32, s * 0.44);
  ctx.closePath();
  ctx.fillStyle = wingGrad;
  ctx.fill();

  // External sculpted heel counter cup
  ctx.beginPath();
  ctx.moveTo(-s * 1.34, -s * 0.44);
  ctx.quadraticCurveTo(-s * 0.72, -s * 0.4, -s * 0.58, s * 0.46);
  ctx.lineTo(-s * 1.34, s * 0.46);
  ctx.closePath();
  ctx.fillStyle = accentTones.shadow;
  ctx.globalAlpha = 0.72;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Recessed eyestay shadow + crisp 3D shoelaces
  if (s >= 3.0) {
    ctx.strokeStyle = 'rgba(12, 16, 20, 0.36)';
    ctx.lineWidth = Math.max(0.9, s * 0.12);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const lx = s * (0.28 + i * 0.31);
      const ly = -s * (0.48 - i * 0.11);
      ctx.beginPath();
      ctx.moveTo(lx - s * 0.1, ly - s * 0.1);
      ctx.lineTo(lx + s * 0.17, ly + s * 0.09);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = Math.max(0.65, s * 0.08);
      ctx.beginPath();
      ctx.moveTo(lx - s * 0.12, ly - s * 0.12);
      ctx.lineTo(lx + s * 0.15, ly + s * 0.07);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(12, 16, 20, 0.36)';
      ctx.lineWidth = Math.max(0.9, s * 0.12);
    }
  }

  if (depthShade > 0.01) {
    ctx.fillStyle = `rgba(10, 14, 18, ${Math.min(0.4, depthShade).toFixed(3)})`;
    ctx.fillRect(-s * 1.6, -s * 0.9, s * 4.2, s * 1.8);
  }
  ctx.restore();

  // Sculpted 3D EVA foam midsole with specular top bevel & subtle bottom reflection
  const soleGrad = ctx.createLinearGradient(0, s * 0.42, 0, s * 0.8);
  soleGrad.addColorStop(0, '#FFFFFF');
  soleGrad.addColorStop(0.55, '#DCE2DE');
  soleGrad.addColorStop(1, '#A9B4AE');
  ctx.beginPath();
  ctx.moveTo(-s * 1.34, s * 0.44);
  ctx.lineTo(s * 2.22, s * 0.46);
  ctx.quadraticCurveTo(s * 2.26, s * 0.74, s * 1.98, s * 0.78);
  ctx.lineTo(-s * 1.24, s * 0.78);
  ctx.quadraticCurveTo(-s * 1.4, s * 0.66, -s * 1.34, s * 0.44);
  ctx.closePath();
  ctx.fillStyle = soleGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(14, 18, 22, 0.24)';
  ctx.lineWidth = Math.max(0.5, s * 0.06);
  ctx.stroke();

  // Outsole rubber tread band
  ctx.beginPath();
  ctx.moveTo(-s * 1.22, s * 0.76);
  ctx.lineTo(s * 2.02, s * 0.76);
  ctx.strokeStyle = '#18201E';
  ctx.lineWidth = Math.max(1.2, s * 0.21);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

export interface RealisticHeadOptions {
  x: number;
  y: number;
  headR: number;
  scaleH: number;
  skin: string;
  skinShadow?: string;
  hair: string;
  eyeColor?: string;
  facing: 'front' | 'back';
  /** -1 = left profile, 0 = front, +1 = right profile */
  turn?: number;
  /** Vertical gaze offset -1..+1 */
  gazeY?: number;
  tilt?: number;
  expression?: RealisticExpression;
  hairStyle?: RealisticHairStyle;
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
 * Renders a hyper-realistic MetaHuman-proportioned head with 3D volumetric skin shading,
 * warm subsurface scattering (SSS), sculpted brow ridge & orbital socket ambient occlusion,
 * natural realistic eyes/nose/lips/cheekbones, sternocleidomastoid neck tendons,
 * anisotropic Kajiya-Kay hair highlights, and realistic cloth headwear/caps.
 */
export function drawRealisticHead(ctx: CanvasRenderingContext2D, opts: RealisticHeadOptions) {
  const {
    x,
    y,
    headR: r,
    skin,
    hair,
    facing,
    expression = 'focused',
    hairStyle = 'textured_crop',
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
  const skinTones = derivePbrTones(skin, true);
  const hairTones = derivePbrTones(hair, false);
  const eyeColor = opts.eyeColor ?? '#344B5E';

  // 1. Sculpted 3D Neck with Trapezius slope, SCM tendons & smooth cast jaw shadow
  if (drawNeck) {
    const nx = opts.neckTargetX ?? x;
    const ny = opts.neckTargetY ?? y + r * 1.48;
    const neckRTop = r * (feminine ? 0.35 : 0.43);
    const neckRBot = r * (feminine ? 0.45 : 0.56);

    drawRealisticLimb(ctx, x, y + r * 0.52, nx, ny, neckRTop, neckRBot, {
      baseColor: skin,
      isSkin: true,
      muscleProfile: 'plain',
      proximalAO: true,
    });

    if (r >= 4.8) {
      ctx.save();
      // Soft realistic cast shadow from mandible onto upper neck
      const chinAoGrad = ctx.createLinearGradient(x, y + r * 0.65, x, y + r * 1.32);
      chinAoGrad.addColorStop(0, 'rgba(26, 14, 10, 0.44)');
      chinAoGrad.addColorStop(0.55, 'rgba(34, 18, 12, 0.16)');
      chinAoGrad.addColorStop(1, 'rgba(34, 18, 12, 0)');
      ctx.beginPath();
      ctx.moveTo(x - neckRTop * 1.02, y + r * 0.68);
      ctx.quadraticCurveTo(x + turn * r * 0.16, y + r * 1.38, x + neckRTop * 1.02, y + r * 0.68);
      ctx.closePath();
      ctx.fillStyle = chinAoGrad;
      ctx.fill();

      // Subtle sternocleidomastoid (SCM) muscle ridges & suprasternal notch shadow
      if (facing === 'front' && r >= 6.8) {
        ctx.strokeStyle = 'rgba(255, 244, 232, 0.22)';
        ctx.lineWidth = Math.max(0.8, r * 0.08);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - neckRTop * 0.62, y + r * 0.95);
        ctx.lineTo(nx - neckRBot * 0.16, ny - r * 0.04);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(32, 18, 12, 0.22)';
        ctx.beginPath();
        ctx.moveTo(x + neckRTop * 0.62, y + r * 0.95);
        ctx.lineTo(nx + neckRBot * 0.16, ny - r * 0.04);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  const flutter = Math.sin(windPhase) * r * 0.13;
  const flutter2 = Math.cos(windPhase * 1.15) * r * 0.11;

  // 2. Back hair volume (long hair, woven braids, athletic ponytail) with smooth 3D shading
  if (hairStyle === 'long') {
    const backHairGrad = ctx.createLinearGradient(-r * 1.1, -r * 0.2, r * 1.1, r * 2.1);
    backHairGrad.addColorStop(0, hairTones.lit);
    backHairGrad.addColorStop(0.45, hairTones.base);
    backHairGrad.addColorStop(1, hairTones.ao);
    ctx.beginPath();
    ctx.moveTo(-r * 0.92, -r * 0.22);
    ctx.bezierCurveTo(-r * 1.18, r * 0.68, -r * 1.12 + flutter, r * 1.68, -r * 0.72 + flutter, r * 2.12);
    ctx.quadraticCurveTo(0 + flutter * 0.5, r * 2.34, r * 0.72 + flutter, r * 2.1);
    ctx.bezierCurveTo(r * 1.12 + flutter, r * 1.65, r * 1.16, r * 0.68, r * 0.92, -r * 0.22);
    ctx.closePath();
    ctx.fillStyle = backHairGrad;
    ctx.fill();

    // Soft layered hair strand flow lines
    if (r >= 5.5) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = Math.max(0.7, r * 0.06);
      for (const frac of [-0.62, -0.25, 0.25, 0.62]) {
        ctx.beginPath();
        ctx.moveTo(frac * r * 0.92, r * 0.2);
        ctx.quadraticCurveTo(frac * r * 1.05 + flutter * 0.6, r * 1.12, frac * r * 0.75 + flutter, r * 1.98);
        ctx.stroke();
      }
    }
  } else if (hairStyle === 'braids') {
    for (const side of [-1, 1]) {
      const bx = side * r * 0.76;
      ctx.beginPath();
      ctx.moveTo(bx, r * 0.08);
      ctx.quadraticCurveTo(bx + side * r * 0.22 + flutter * 0.5, r * 1.1, bx + side * r * 0.12 + flutter, r * 2.02);
      ctx.strokeStyle = hairTones.shadow;
      ctx.lineWidth = r * 0.38;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = hairTones.lit;
      ctx.lineWidth = r * 0.18;
      ctx.stroke();

      if (r >= 4.8) {
        ctx.fillStyle = headband ?? '#ECEFEA';
        for (let b = 0; b < 3; b++) {
          const t = 0.34 + b * 0.28;
          ctx.beginPath();
          ctx.ellipse(
            bx + side * r * (0.14 - b * 0.02) + flutter * t,
            r * (0.38 + b * 0.56),
            r * 0.16,
            r * 0.075,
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
    const pGrad = ctx.createLinearGradient(tailDir * r * 0.5, -r * 0.2, tailDir * r * 1.5, r * 1.6);
    pGrad.addColorStop(0, hairTones.lit);
    pGrad.addColorStop(0.5, hairTones.base);
    pGrad.addColorStop(1, hairTones.ao);
    ctx.beginPath();
    ctx.moveTo(tailDir * r * 0.5, -r * 0.22);
    ctx.bezierCurveTo(
      tailDir * r * 1.32 + flutter,
      -r * 0.12,
      tailDir * r * 1.56 + flutter,
      r * 0.85,
      tailDir * r * 0.98 + flutter * 1.15,
      r * 1.62
    );
    ctx.quadraticCurveTo(tailDir * r * 0.82 + flutter * 0.6, r * 0.92, tailDir * r * 0.44, r * 0.16);
    ctx.closePath();
    ctx.fillStyle = pGrad;
    ctx.fill();
  }

  // Fluttering bandana tails behind head
  if (headband && bandanaTails) {
    const bandTones = derivePbrTones(headband, false);
    const tailSide = facing === 'back' ? 1 : turn >= 0 ? -1 : 1;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = bandTones.shadow;
    ctx.lineWidth = Math.max(2.0, r * 0.25);
    ctx.beginPath();
    ctx.moveTo(tailSide * r * 0.62, -r * 0.28);
    ctx.quadraticCurveTo(
      tailSide * r * 1.32 + flutter,
      -r * 0.18 + flutter2,
      tailSide * r * 1.82 + flutter * 1.25,
      r * 0.32 + flutter2
    );
    ctx.moveTo(tailSide * r * 0.6, -r * 0.18);
    ctx.quadraticCurveTo(
      tailSide * r * 1.16 + flutter2,
      r * 0.18 + flutter,
      tailSide * r * 1.58 + flutter2 * 1.15,
      r * 0.74 + flutter
    );
    ctx.stroke();

    ctx.strokeStyle = bandTones.lit;
    ctx.lineWidth = Math.max(1.1, r * 0.12);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Anatomically sculpted ears (helix rim highlight + recessed concha AO)
  const leftEarVis = facing === 'back' ? 1 : Math.max(0.24, 1 - Math.max(0, -turn) * 0.76);
  const rightEarVis = facing === 'back' ? 1 : Math.max(0.24, 1 - Math.max(0, turn) * 0.76);
  for (const [side, vis] of [
    [-1, leftEarVis],
    [1, rightEarVis],
  ] as const) {
    const ex = side * r * 0.87;
    const ey = r * 0.08;
    const erx = r * 0.19 * vis;
    const ery = r * 0.3;
    ctx.beginPath();
    ctx.ellipse(ex, ey, erx, ery, side * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = side > 0 ? skinTones.sss : skinTones.lit;
    ctx.fill();
    if (r >= 5.5 && vis > 0.5) {
      ctx.beginPath();
      ctx.ellipse(ex - side * erx * 0.12, ey + ery * 0.04, erx * 0.48, ery * 0.55, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(32, 16, 12, 0.24)';
      ctx.fill();
    }
  }

  // 4. Photorealistic Human Cranium, Zygomatic Cheekbones & Mandible Contour
  const jawShift = facing === 'front' ? turn * r * 0.14 : 0;
  const chinY = r * (feminine ? 1.07 : 1.12);
  const chinW = r * (feminine ? 0.22 : 0.29);
  const jawW = r * (feminine ? 0.74 : 0.82);

  const traceHead = () => {
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.04);
    ctx.bezierCurveTo(r * 0.76, -r * 1.04, r * 0.94, -r * 0.44, r * 0.88, r * 0.12);
    // Natural human cheekbone & defined athletic jawline (rounded chin pad, NOT anime point)
    ctx.bezierCurveTo(r * 0.86, r * 0.52, jawW + jawShift * 0.18, r * 0.86, jawShift + chinW, chinY - r * 0.06);
    ctx.quadraticCurveTo(jawShift, chinY + r * 0.04, jawShift - chinW, chinY - r * 0.06);
    ctx.bezierCurveTo(-jawW + jawShift * 0.18, r * 0.86, -r * 0.86, r * 0.52, -r * 0.88, r * 0.12);
    ctx.bezierCurveTo(-r * 0.94, -r * 0.44, -r * 0.76, -r * 1.04, 0, -r * 1.04);
    ctx.closePath();
  };

  // True 3D spherical/ellipsoidal PBR skin lighting gradient with warm SSS terminator
  const headGrad = ctx.createRadialGradient(
    -r * 0.34 + jawShift * 0.4,
    -r * 0.36,
    r * 0.14,
    r * 0.14,
    r * 0.16,
    r * 1.38
  );
  headGrad.addColorStop(0, skinTones.spec);
  headGrad.addColorStop(0.32, skinTones.lit);
  headGrad.addColorStop(0.62, skinTones.base);
  headGrad.addColorStop(0.82, skinTones.sss);
  headGrad.addColorStop(1, skinTones.shadow);

  traceHead();
  ctx.fillStyle = headGrad;
  ctx.fill();

  // Subtle 3D rim bounce light & cheek sculpting clipped inside head silhouette
  ctx.save();
  traceHead();
  ctx.clip();

  // Cool stadium sky rim bounce along right temple/jaw shadow edge
  ctx.beginPath();
  ctx.arc(r * 0.1, 0, r * 0.95, -0.45, 0.85);
  ctx.strokeStyle = 'rgba(205, 228, 244, 0.20)';
  ctx.lineWidth = Math.max(1.2, r * 0.14);
  ctx.stroke();

  if (facing === 'front' && r >= 5.2) {
    const faceCx = turn * r * 0.25;
    // Soft hollow cheek sculpting beneath zygomatic arches
    ctx.fillStyle = 'rgba(42, 20, 14, 0.12)';
    ctx.beginPath();
    ctx.ellipse(faceCx - r * 0.5, r * 0.44, r * 0.2, r * 0.26, -0.35, 0, Math.PI * 2);
    ctx.ellipse(faceCx + r * 0.5, r * 0.44, r * 0.2, r * 0.26, 0.35, 0, Math.PI * 2);
    ctx.fill();

    // Warm sunlit cheekbone specular planes
    ctx.fillStyle = 'rgba(255, 245, 234, 0.18)';
    ctx.beginPath();
    ctx.ellipse(faceCx - r * 0.36, r * 0.22, r * 0.19, r * 0.11, -0.18, 0, Math.PI * 2);
    ctx.ellipse(faceCx + r * 0.36, r * 0.22, r * 0.16, r * 0.09, 0.18, 0, Math.PI * 2);
    ctx.fill();

    // Forehead stadium floodlight sheen
    ctx.fillStyle = 'rgba(255, 246, 236, 0.16)';
    ctx.beginPath();
    ctx.ellipse(faceCx - r * 0.12, -r * 0.42, r * 0.38, r * 0.16, -0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Ultra-subtle optical silhouette edge
  traceHead();
  ctx.strokeStyle = 'rgba(22, 16, 14, 0.20)';
  ctx.lineWidth = Math.max(0.5, r * 0.045);
  ctx.stroke();

  // 5. Photorealistic MetaHuman Facial Anatomy (Front / 3-4 View)
  if (facing === 'front' && r >= 3.2) {
    const faceCx = turn * r * 0.26;
    const eyeY = r * (0.04 + gazeY * 0.1);
    const eyeSpan = r * (0.33 - Math.abs(turn) * 0.04);
    const leftEyeScaleX = 1 - Math.max(0, -turn) * 0.34;
    const rightEyeScaleX = 1 - Math.max(0, turn) * 0.34;
    // Realistic human eye proportions (sleek natural almond, NOT oversized anime!)
    const eyeW = r * (feminine ? 0.185 : 0.175);
    const eyeH = r * (feminine ? 0.108 : 0.092);

    const drawRealisticEye = (side: -1 | 1, sx: number) => {
      const ex = faceCx + side * eyeSpan;
      const ew = eyeW * sx;
      const eh = eyeH;

      ctx.save();
      ctx.translate(ex, eyeY);

      // Soft orbital eye-socket ambient occlusion beneath brow ridge (creates instant 3D facial depth!)
      const orbGrad = ctx.createRadialGradient(0, -eh * 0.25, eh * 0.3, 0, -eh * 0.1, ew * 1.42);
      orbGrad.addColorStop(0, 'rgba(34, 18, 12, 0.28)');
      orbGrad.addColorStop(0.65, 'rgba(34, 18, 12, 0.10)');
      orbGrad.addColorStop(1, 'rgba(34, 18, 12, 0)');
      ctx.beginPath();
      ctx.ellipse(0, -eh * 0.18, ew * 1.38, eh * 1.75, 0, 0, Math.PI * 2);
      ctx.fillStyle = orbGrad;
      ctx.fill();

      if (r >= 5.2) {
        // Natural almond sclera with subtle top eyelid shadow
        ctx.beginPath();
        ctx.moveTo(-ew, 0);
        ctx.quadraticCurveTo(0, -eh * 1.08, ew, -eh * 0.08);
        ctx.quadraticCurveTo(0, eh * 0.96, -ew, 0);
        ctx.closePath();
        ctx.fillStyle = '#ECEFED';
        ctx.fill();

        ctx.save();
        ctx.clip();
        const irisX = turn * ew * 0.2;
        const irisY = gazeY * eh * 0.18;
        const irisR = eh * 0.88;

        // Outer dark limbal ring + detailed iris + pupil
        ctx.beginPath();
        ctx.arc(irisX, irisY, irisR, 0, Math.PI * 2);
        ctx.fillStyle = '#182024';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(irisX, irisY, irisR * 0.82, 0, Math.PI * 2);
        ctx.fillStyle = eyeColor;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(irisX, irisY, irisR * 0.44, 0, Math.PI * 2);
        ctx.fillStyle = '#0D1214';
        ctx.fill();

        // Upper eyelid ambient shadow across top of eyeball
        ctx.fillStyle = 'rgba(18, 14, 14, 0.28)';
        ctx.fillRect(-ew, -eh * 1.2, ew * 2, eh * 0.65);

        // Pinpoint realistic stadium cornea catchlight
        ctx.beginPath();
        ctx.arc(irisX - irisR * 0.28, irisY - irisR * 0.25, Math.max(0.55, irisR * 0.22), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.fill();
        ctx.restore();

        // Natural tapered upper lash line
        ctx.beginPath();
        ctx.moveTo(-ew * 1.04, eh * 0.04);
        ctx.quadraticCurveTo(0, -eh * 1.12, ew * 1.05, -eh * 0.08);
        ctx.strokeStyle = 'rgba(22, 16, 14, 0.82)';
        ctx.lineWidth = Math.max(0.8, r * (feminine ? 0.068 : 0.056));
        ctx.lineCap = 'round';
        ctx.stroke();

        // Soft upper eyelid crease & sunlit lower lid rim
        if (r >= 7.0) {
          ctx.beginPath();
          ctx.moveTo(-ew * 0.78, -eh * 1.02);
          ctx.quadraticCurveTo(0, -eh * 1.56, ew * 0.78, -eh * 1.05);
          ctx.strokeStyle = 'rgba(34, 18, 12, 0.26)';
          ctx.lineWidth = Math.max(0.5, r * 0.032);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(-ew * 0.55, eh * 0.96);
          ctx.quadraticCurveTo(0, eh * 1.18, ew * 0.58, eh * 0.92);
          ctx.strokeStyle = 'rgba(255, 245, 234, 0.28)';
          ctx.lineWidth = Math.max(0.5, r * 0.035);
          ctx.stroke();
        }
      } else {
        // Crisp photorealistic eye socket + dark iris dot at far distance
        ctx.beginPath();
        ctx.ellipse(0, 0, ew * 0.82, eh * 0.76, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(24, 18, 16, 0.72)';
        ctx.fill();
      }

      // Natural sculpted eyebrow following brow ridge bone
      const browTilt =
        expression === 'intense'
          ? 0.28
          : expression === 'focused'
            ? 0.14
            : expression === 'smile'
              ? -0.1
              : 0.03;
      const browY = -eh * (expression === 'smile' ? 2.35 : 2.02);
      ctx.beginPath();
      ctx.moveTo(-ew * 1.12, browY - side * ew * browTilt);
      ctx.quadraticCurveTo(0, browY - eh * 0.55, ew * 1.1, browY + side * ew * browTilt);
      ctx.strokeStyle = hairTones.shadow;
      ctx.lineWidth = Math.max(0.85, r * (feminine ? 0.068 : 0.095));
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.restore();
    };

    drawRealisticEye(-1, leftEyeScaleX);
    drawRealisticEye(1, rightEyeScaleX);

    // 3D Sculpted Nose (shadowed lateral plane, sunlit dorsal bridge, tip highlight & cast nostril shadow)
    const noseX = faceCx + turn * r * 0.09;
    const noseTopY = eyeY + r * 0.04;
    const noseTipY = r * 0.36;
    if (r >= 4.6) {
      // Lateral nose bridge shadow plane (opposite key light)
      ctx.beginPath();
      ctx.moveTo(noseX + r * 0.02, noseTopY);
      ctx.lineTo(noseX + r * 0.13, noseTipY);
      ctx.lineTo(noseX - r * 0.02, noseTipY + r * 0.04);
      ctx.closePath();
      ctx.fillStyle = 'rgba(34, 18, 12, 0.22)';
      ctx.fill();

      // Sunlit nose bridge ridge + rounded nasal tip specular highlight
      ctx.beginPath();
      ctx.moveTo(noseX - r * 0.02, noseTopY + r * 0.02);
      ctx.lineTo(noseX + turn * r * 0.04, noseTipY - r * 0.02);
      ctx.strokeStyle = 'rgba(255, 246, 236, 0.36)';
      ctx.lineWidth = Math.max(0.75, r * 0.065);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Underside septum shadow + subtle nostrils
      ctx.beginPath();
      ctx.ellipse(noseX + turn * r * 0.04, noseTipY + r * 0.035, r * 0.11, r * 0.042, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(34, 18, 12, 0.30)';
      ctx.fill();
    }

    // Photorealistic Lips & Mouth (darker upper lip, sunlit lower lip + labiomental chin shadow)
    const mouthX = faceCx + turn * r * 0.05;
    const mouthY = r * 0.64;
    const mouthW = r * (feminine ? 0.25 : 0.28);
    ctx.save();
    if (expression === 'smile') {
      // Warm athletic smile with subtly shaded teeth & natural cheek-corner creases
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW * 1.08, mouthY - r * 0.03);
      ctx.quadraticCurveTo(mouthX, mouthY + r * 0.04, mouthX + mouthW * 1.08, mouthY - r * 0.03);
      ctx.quadraticCurveTo(mouthX, mouthY + r * 0.27, mouthX - mouthW * 1.08, mouthY - r * 0.03);
      ctx.closePath();
      ctx.fillStyle = '#EAECEB';
      ctx.fill();
      ctx.strokeStyle = 'rgba(84, 42, 34, 0.52)';
      ctx.lineWidth = Math.max(0.6, r * 0.04);
      ctx.stroke();

      // Lower lip soft highlight below smile
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW * 0.65, mouthY + r * 0.22);
      ctx.quadraticCurveTo(mouthX, mouthY + r * 0.29, mouthX + mouthW * 0.65, mouthY + r * 0.22);
      ctx.strokeStyle = 'rgba(255, 232, 224, 0.32)';
      ctx.lineWidth = Math.max(0.7, r * 0.055);
      ctx.stroke();
    } else if (expression === 'intense') {
      // Determined athletic grit / clenched jaw during high-velocity serve or strike
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW * 0.94, mouthY);
      ctx.quadraticCurveTo(mouthX, mouthY - r * 0.06, mouthX + mouthW * 0.94, mouthY);
      ctx.quadraticCurveTo(mouthX, mouthY + r * 0.16, mouthX - mouthW * 0.94, mouthY);
      ctx.closePath();
      ctx.fillStyle = '#DCDFD9';
      ctx.fill();
      ctx.strokeStyle = 'rgba(64, 30, 24, 0.68)';
      ctx.lineWidth = Math.max(0.65, r * 0.045);
      ctx.stroke();
    } else {
      // Realistic closed lips: upper lip darker tone, lower lip warm sunlit fullness
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW * 0.92, mouthY);
      ctx.quadraticCurveTo(mouthX, mouthY - r * 0.085, mouthX + mouthW * 0.92, mouthY);
      ctx.quadraticCurveTo(mouthX, mouthY + r * 0.03, mouthX - mouthW * 0.92, mouthY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(92, 46, 38, 0.42)';
      ctx.fill();

      // Lip parting crease
      ctx.beginPath();
      ctx.moveTo(mouthX - mouthW * 0.88, mouthY + r * 0.005);
      ctx.quadraticCurveTo(mouthX, mouthY + r * 0.03, mouthX + mouthW * 0.88, mouthY - r * 0.005);
      ctx.strokeStyle = 'rgba(46, 22, 18, 0.56)';
      ctx.lineWidth = Math.max(0.55, r * 0.038);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Sunlit lower lip cushion + labiomental shadow directly below
      if (r >= 6.4) {
        ctx.beginPath();
        ctx.ellipse(mouthX, mouthY + r * 0.095, mouthW * 0.58, r * 0.052, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 226, 214, 0.24)';
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(mouthX - mouthW * 0.42, mouthY + r * 0.19);
        ctx.quadraticCurveTo(mouthX, mouthY + r * 0.24, mouthX + mouthW * 0.42, mouthY + r * 0.19);
        ctx.strokeStyle = 'rgba(34, 18, 12, 0.26)';
        ctx.lineWidth = Math.max(0.65, r * 0.045);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 6. Volumetric Realistic Hair with Anisotropic Specular Sheen & Soft Hairline AO
  const drawRealisticHair = () => {
    const hairGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.65, r * 0.12, r * 0.1, -r * 0.25, r * 1.35);
    hairGrad.addColorStop(0, hairTones.spec);
    hairGrad.addColorStop(0.28, hairTones.lit);
    hairGrad.addColorStop(0.62, hairTones.base);
    hairGrad.addColorStop(1, hairTones.ao);

    if (facing === 'back') {
      // Natural tapered athletic back haircut with realistic nape fade
      ctx.beginPath();
      ctx.moveTo(-r * 0.94, r * 0.16);
      ctx.bezierCurveTo(-r * 1.06, -r * 0.64, -r * 0.72, -r * 1.14, 0, -r * 1.14);
      ctx.bezierCurveTo(r * 0.72, -r * 1.14, r * 1.06, -r * 0.64, r * 0.94, r * 0.16);
      ctx.quadraticCurveTo(r * 0.78, r * 0.58, r * 0.42, r * 0.66);
      ctx.quadraticCurveTo(0, r * 0.74, -r * 0.42, r * 0.66);
      ctx.quadraticCurveTo(-r * 0.78, r * 0.58, -r * 0.94, r * 0.16);
      ctx.closePath();
      ctx.fillStyle = hairGrad;
      ctx.fill();
    } else {
      // Soft hairline cast shadow on forehead
      ctx.beginPath();
      ctx.ellipse(turn * r * 0.12, -r * 0.44, r * 0.82, r * 0.28, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(26, 16, 12, 0.20)';
      ctx.fill();

      // Sculpted volumetric athletic haircut (natural contoured crown, temples & textured fringe)
      const fringeShift = turn * r * 0.15;
      ctx.beginPath();
      ctx.moveTo(-r * 0.91, r * 0.05);
      // Natural tapered sideburn
      ctx.lineTo(-r * 0.85, r * 0.28);
      ctx.lineTo(-r * 0.76, -r * 0.12);

      if (hairStyle === 'slick' || hairStyle === 'undercut') {
        ctx.quadraticCurveTo(-r * 0.35 + fringeShift, -r * 0.62, fringeShift, -r * 0.52);
        ctx.quadraticCurveTo(r * 0.42 + fringeShift, -r * 0.62, r * 0.76, -r * 0.12);
      } else if (hairStyle === 'swept_pro') {
        ctx.quadraticCurveTo(-r * 0.42 + fringeShift, -r * 0.44, -r * 0.06 + fringeShift, -r * 0.28);
        ctx.quadraticCurveTo(r * 0.34 + fringeShift, -r * 0.48, r * 0.76, -r * 0.12);
      } else {
        // Textured modern pro tennis crop (natural layered locks, NOT cartoon spikes)
        ctx.quadraticCurveTo(-r * 0.54 + fringeShift, -r * 0.36, -r * 0.24 + fringeShift, -r * 0.26);
        ctx.quadraticCurveTo(r * 0.04 + fringeShift, -r * 0.4, r * 0.32 + fringeShift, -r * 0.24);
        ctx.quadraticCurveTo(r * 0.56 + fringeShift, -r * 0.36, r * 0.76, -r * 0.12);
      }

      ctx.lineTo(r * 0.85, r * 0.28);
      ctx.lineTo(r * 0.91, r * 0.05);
      // Natural fuller athletic crown silhouette
      const crownHeight = hairStyle === 'textured_crop' || hairStyle === 'swept_pro' ? 1.2 : 1.14;
      ctx.bezierCurveTo(r * 1.06, -r * 0.62, r * 0.74, -r * crownHeight, 0, -r * crownHeight);
      ctx.bezierCurveTo(-r * 0.74, -r * crownHeight, -r * 1.06, -r * 0.62, -r * 0.91, r * 0.05);
      ctx.closePath();
      ctx.fillStyle = hairGrad;
      ctx.fill();
    }

    // Anisotropic Kajiya-Kay realistic curved hair specular sheen + fine directional strand texture
    if (r >= 4.2 && !hasCap) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(-r * 0.12, -r * 0.72, r * 0.58, r * 0.15, -0.18, 0, Math.PI * 2);
      const sheenGrad = ctx.createLinearGradient(-r * 0.65, -r * 0.72, r * 0.5, -r * 0.72);
      sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      sheenGrad.addColorStop(0.35, 'rgba(255, 252, 245, 0.22)');
      sheenGrad.addColorStop(0.65, 'rgba(255, 252, 245, 0.12)');
      sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheenGrad;
      ctx.fill();

      // Subtle sculpted strand highlights across the crown
      if (r >= 6.5) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = Math.max(0.55, r * 0.045);
        ctx.lineCap = 'round';
        for (let s = -2; s <= 2; s++) {
          const sx = s * r * 0.24;
          ctx.beginPath();
          ctx.moveTo(sx - r * 0.06, -r * 0.95 + Math.abs(s) * r * 0.06);
          ctx.quadraticCurveTo(sx + r * 0.04, -r * 0.66, sx + r * 0.12, -r * 0.38);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  };

  drawRealisticHair();

  // 7. Realistic Woven Athletic Headband (cylindrical cloth gradient + cast brow shadow)
  if (headband && !hasCap) {
    const bandTones = derivePbrTones(headband, false);
    const bGrad = ctx.createLinearGradient(-r, -r * 0.3, r, -r * 0.3);
    bGrad.addColorStop(0, bandTones.lit);
    bGrad.addColorStop(0.42, bandTones.spec);
    bGrad.addColorStop(0.75, bandTones.base);
    bGrad.addColorStop(1, bandTones.shadow);

    ctx.save();
    // Cast AO shadow beneath headband onto brow
    ctx.beginPath();
    ctx.moveTo(-r * 0.93, -r * 0.16);
    ctx.quadraticCurveTo(0, -r * 0.32, r * 0.93, -r * 0.16);
    ctx.strokeStyle = 'rgba(20, 14, 12, 0.34)';
    ctx.lineWidth = Math.max(1.0, r * 0.09);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-r * 0.96, -r * 0.42);
    ctx.quadraticCurveTo(0, -r * 0.58, r * 0.96, -r * 0.42);
    ctx.lineTo(r * 0.94, -r * 0.2);
    ctx.quadraticCurveTo(0, -r * 0.35, -r * 0.94, -r * 0.2);
    ctx.closePath();
    ctx.fillStyle = bGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(14, 18, 20, 0.22)';
    ctx.lineWidth = Math.max(0.5, r * 0.04);
    ctx.stroke();
    ctx.restore();
  }

  // 8. Sculpted 6-Panel Pro Tournament Visor Cap with realistic brim shadow across brow
  if (hasCap) {
    const capCol = opts.capColor ?? headband ?? '#F4F7F4';
    const capAcc = opts.capAccent ?? '#1B2A3A';
    const capTones = derivePbrTones(capCol, false);

    ctx.save();
    // Realistic cast shadow of cap visor across upper forehead & brow
    if (facing === 'front') {
      const visorShadow = ctx.createLinearGradient(0, -r * 0.34, 0, r * 0.08);
      visorShadow.addColorStop(0, 'rgba(12, 14, 18, 0.44)');
      visorShadow.addColorStop(1, 'rgba(12, 14, 18, 0)');
      ctx.beginPath();
      ctx.ellipse(turn * r * 0.16, -r * 0.18, r * 0.84, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fillStyle = visorShadow;
      ctx.fill();
    }

    const crownGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.75, r * 0.1, 0, -r * 0.5, r * 1.15);
    crownGrad.addColorStop(0, capTones.spec);
    crownGrad.addColorStop(0.5, capTones.base);
    crownGrad.addColorStop(1, capTones.shadow);

    ctx.beginPath();
    ctx.moveTo(-r * 0.98, -r * 0.34);
    ctx.bezierCurveTo(-r * 1.04, -r * 1.16, r * 1.04, -r * 1.16, r * 0.98, -r * 0.34);
    ctx.quadraticCurveTo(0, -r * 0.48, -r * 0.98, -r * 0.34);
    ctx.closePath();
    ctx.fillStyle = crownGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(14, 18, 22, 0.22)';
    ctx.lineWidth = Math.max(0.55, r * 0.045);
    ctx.stroke();

    // Panel seam line
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.04);
    ctx.lineTo(turn * r * 0.16, -r * 0.42);
    ctx.strokeStyle = 'rgba(14, 18, 22, 0.18)';
    ctx.lineWidth = Math.max(0.55, r * 0.04);
    ctx.stroke();

    // Sculpted curved visor brim
    const brimDir = facing === 'back' ? -0.35 : turn;
    ctx.beginPath();
    ctx.moveTo(-r * 0.94, -r * 0.34);
    ctx.quadraticCurveTo(
      brimDir * r * 0.55,
      -r * (facing === 'back' ? 0.46 : 0.12),
      r * 0.94 + brimDir * r * 0.32,
      -r * (facing === 'back' ? 0.32 : 0.26)
    );
    ctx.quadraticCurveTo(
      brimDir * r * 0.45,
      -r * (facing === 'back' ? 0.24 : 0.52),
      -r * 0.94,
      -r * 0.34
    );
    ctx.closePath();
    ctx.fillStyle = facing === 'front' ? capTones.lit : capAcc;
    ctx.fill();
    ctx.strokeStyle = 'rgba(14, 18, 22, 0.28)';
    ctx.lineWidth = Math.max(0.55, r * 0.045);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Adds photorealistic athletic torso shading details: anatomical collarbone / clavicle relief,
 * realistic fabric collar with interior shadow, subtle pectoral / latissimus / core volume planes,
 * and soft naturalistic jersey drape folds.
 */
export function drawRealisticTorsoDetails(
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
    jerseyColor: string;
    trimColor: string;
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
    jerseyColor,
    trimColor,
    skinColor,
    facing,
    vNeck = true,
  } = opts;

  const shSpan = Math.hypot(shRX - shLX, shRY - shLY);
  const torsoH = Math.hypot((hipLX + hipRX) * 0.5 - neckX, (hipLY + hipRY) * 0.5 - neckY);
  if (torsoH < 8) return;

  const skinTones = derivePbrTones(skinColor, true);
  const jerseyTones = derivePbrTones(jerseyColor, false);

  const ux = (shRX - shLX) / Math.max(1e-4, shSpan);
  const uy = (shRY - shLY) / Math.max(1e-4, shSpan);
  const dxDown = ((hipLX + hipRX) * 0.5 - neckX) / Math.max(1e-4, torsoH);
  const dyDown = ((hipLY + hipRY) * 0.5 - neckY) / Math.max(1e-4, torsoH);

  ctx.save();

  // 1. Sculpted athletic chest/pectoral or upper-back scapula 3D relief
  if (torsoH >= 16) {
    const chestY = neckY + dyDown * torsoH * 0.28;
    const chestX = neckX + dxDown * torsoH * 0.28;
    // Soft highlight across upper chest / deltoid yoke
    const yokeGrad = ctx.createRadialGradient(
      chestX - ux * shSpan * 0.14,
      chestY - dyDown * torsoH * 0.08,
      shSpan * 0.05,
      chestX,
      chestY,
      shSpan * 0.54
    );
    yokeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    yokeGrad.addColorStop(0.65, 'rgba(255, 255, 255, 0.04)');
    yokeGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.beginPath();
    ctx.ellipse(chestX, chestY, shSpan * 0.44, torsoH * 0.22, Math.atan2(uy, ux), 0, Math.PI * 2);
    ctx.fillStyle = yokeGrad;
    ctx.fill();

    // Naturalistic diagonal fabric tension folds (soft shadow trough + adjacent highlight crest)
    const drawClothFold = (fStart: number, fEnd: number, sideL: number, sideR: number, strength: number) => {
      const p1X = shLX * (1 - fStart) + hipLX * fStart + ux * shSpan * sideL;
      const p1Y = shLY * (1 - fStart) + hipLY * fStart + uy * shSpan * sideL;
      const p2X = shRX * (1 - fEnd) + hipRX * fEnd - ux * shSpan * sideR;
      const p2Y = shRY * (1 - fEnd) + hipRY * fEnd - uy * shSpan * sideR;
      const ctrlX = (p1X + p2X) * 0.5;
      const ctrlY = (p1Y + p2Y) * 0.5 + torsoH * 0.045;

      ctx.beginPath();
      ctx.moveTo(p1X, p1Y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, p2X, p2Y);
      ctx.strokeStyle = `rgba(10, 14, 18, ${(0.22 * strength).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.1, scaleH * 0.011);
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(p1X, p1Y - torsoH * 0.025);
      ctx.quadraticCurveTo(ctrlX, ctrlY - torsoH * 0.025, p2X, p2Y - torsoH * 0.025);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.12 * strength).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.8, scaleH * 0.007);
      ctx.stroke();
    };

    drawClothFold(0.32, 0.62, 0.16, 0.22, 1.0);
    drawClothFold(0.68, 0.84, 0.14, 0.16, 0.85);

    // Subtle raglan shoulder seam stitching
    ctx.strokeStyle = jerseyTones.shadow;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = Math.max(0.7, scaleH * 0.0055);
    ctx.beginPath();
    ctx.moveTo(neckX - ux * shSpan * 0.26, neckY - uy * shSpan * 0.26);
    ctx.lineTo(shLX + ux * shSpan * 0.06 + dxDown * torsoH * 0.26, shLY + uy * shSpan * 0.06 + dyDown * torsoH * 0.26);
    ctx.moveTo(neckX + ux * shSpan * 0.26, neckY + uy * shSpan * 0.26);
    ctx.lineTo(shRX - ux * shSpan * 0.06 + dxDown * torsoH * 0.26, shRY - uy * shSpan * 0.06 + dyDown * torsoH * 0.26);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // 2. Sculpted Athletic Collar & Realistic Clavicle / Collarbone Relief
  const collarW = shSpan * 0.28;
  const collarDepth = torsoH * (facing === 'front' ? (vNeck ? 0.2 : 0.13) : 0.08);
  const cLX = neckX - ux * collarW;
  const cLY = neckY - uy * collarW;
  const cRX = neckX + ux * collarW;
  const cRY = neckY + uy * collarW;
  const cTipX = neckX + dxDown * collarDepth;
  const cTipY = neckY + dyDown * collarDepth;

  if (facing === 'front') {
    const vGrad = ctx.createLinearGradient(cLX, cLY, cRX, cTipY);
    vGrad.addColorStop(0, skinTones.lit);
    vGrad.addColorStop(0.55, skinTones.base);
    vGrad.addColorStop(1, skinTones.shadow);
    ctx.beginPath();
    ctx.moveTo(cLX, cLY);
    ctx.quadraticCurveTo(cTipX, cTipY + collarDepth * 0.24, cRX, cRY);
    ctx.closePath();
    ctx.fillStyle = vGrad;
    ctx.fill();

    // Subtle anatomical clavicle highlights + suprasternal hollow shadow
    if (torsoH >= 22) {
      ctx.strokeStyle = 'rgba(255, 245, 234, 0.34)';
      ctx.lineWidth = Math.max(0.75, scaleH * 0.0055);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(neckX - ux * collarW * 0.65 + dxDown * collarDepth * 0.32, neckY - uy * collarW * 0.65 + dyDown * collarDepth * 0.32);
      ctx.lineTo(neckX - ux * collarW * 0.14 + dxDown * collarDepth * 0.48, neckY - uy * collarW * 0.14 + dyDown * collarDepth * 0.48);
      ctx.moveTo(neckX + ux * collarW * 0.65 + dxDown * collarDepth * 0.32, neckY + uy * collarW * 0.65 + dyDown * collarDepth * 0.32);
      ctx.lineTo(neckX + ux * collarW * 0.14 + dxDown * collarDepth * 0.48, neckY + uy * collarW * 0.14 + dyDown * collarDepth * 0.48);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(neckX + dxDown * collarDepth * 0.42, neckY + dyDown * collarDepth * 0.42, Math.max(1.0, collarW * 0.14), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(34, 18, 12, 0.22)';
      ctx.fill();
    }
  }

  // Soft ribbed collar rim + subtle ambient occlusion seam
  ctx.beginPath();
  ctx.moveTo(cLX, cLY);
  ctx.quadraticCurveTo(cTipX, cTipY + collarDepth * 0.24, cRX, cRY);
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = Math.max(1.4, scaleH * 0.015);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.strokeStyle = 'rgba(12, 16, 20, 0.26)';
  ctx.lineWidth = Math.max(0.6, scaleH * 0.005);
  ctx.stroke();

  ctx.restore();
}
