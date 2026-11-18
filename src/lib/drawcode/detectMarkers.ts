import { CONFIG } from './config';
import { MatTracker, withMatTracker, type OpenCVInstance } from './matTracker';
import { evaluateImageQuality, type ImageQualityMetrics } from './sharpness';
import type { MarkerCandidate, MarkerDetectionResult, Point } from './types';

// Precomputed unit-circle sampling tables (zero trig in per-contour hot loops)
const COS16 = new Float32Array(16);
const SIN16 = new Float32Array(16);
for (let i = 0; i < 16; i++) {
  const a = (i * Math.PI * 2) / 16;
  COS16[i] = Math.cos(a);
  SIN16[i] = Math.sin(a);
}

const COS12 = new Float32Array(12);
const SIN12 = new Float32Array(12);
for (let i = 0; i < 12; i++) {
  const a = (i * Math.PI * 2) / 12;
  COS12[i] = Math.cos(a);
  SIN12[i] = Math.sin(a);
}

// Dense triangular corner-pocket coordinates in normalized (u, v) space for Corner 0 (TL).
// Strictly inside the drawn border (u >= 0.045, v >= 0.045) and strictly outside the inner 68%
// drawing crop (where u >= 0.16 && v >= 0.16 => u + v >= 0.32).
// Every sample satisfies u + v <= 0.26, with 45 dense points covering thin slashes, dots, or shaded triangles.
const CORNER_POCKET_SAMPLES: Array<[number, number]> = [];
for (let ui = 0; ui < 10; ui++) {
  const u = 0.045 + ui * 0.02; // 0.045 .. 0.225
  for (let vi = 0; vi < 10; vi++) {
    const v = 0.045 + vi * 0.02;
    if (u + v <= 0.26) {
      CORNER_POCKET_SAMPLES.push([u, v]);
    }
  }
}

// Fast angle thresholds without Math.acos / Math.atan2:
// |cos(angle)| <= cos(48°) => angle in [48°, 132°]
const MAX_ABS_COS_CORNER = Math.cos((48 * Math.PI) / 180);
// |cos(edgeA, edgeB)| >= cos(40°) => acute angle diff <= 40°
const MIN_ABS_COS_PARALLEL = Math.cos((40 * Math.PI) / 180);

interface InternalCandidate extends MarkerCandidate {
  x: number;
  y: number;
  equivDiam: number;
  inkVal: number;
  haloClearance: number;
  localContrast: number;
  hasTopologicalHole: boolean;
  coreRingRatio: number;
  rankScore: number;
}

function dist(p1: Point, p2: Point): number {
  const dx = p1.x - p2.x;
  const dy = p1.y - p2.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function polygonArea4(p0: Point, p1: Point, p2: Point, p3: Point): number {
  const a =
    p0.x * p1.y - p1.x * p0.y +
    p1.x * p2.y - p2.x * p1.y +
    p2.x * p3.y - p3.x * p2.y +
    p3.x * p0.y - p0.x * p3.y;
  return Math.abs(a) * 0.5;
}

/**
 * Monotonic clockwise pseudo-angle in screen coords (+x right, +y down).
 * Gives exact cyclic clockwise order (TL -> TR -> BR -> BL) with zero trig calls.
 */
function pseudoAngleCW(dx: number, dy: number): number {
  const p = dx / (Math.abs(dx) + Math.abs(dy) + 1e-9);
  return dy < 0 ? p - 1 : 1 - p;
}

function sortPointsClockwise4(pts: [Point, Point, Point, Point]): [Point, Point, Point, Point] {
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;
  const arr = [pts[0], pts[1], pts[2], pts[3]];
  const ang = [
    pseudoAngleCW(arr[0].x - cx, arr[0].y - cy),
    pseudoAngleCW(arr[1].x - cx, arr[1].y - cy),
    pseudoAngleCW(arr[2].x - cx, arr[2].y - cy),
    pseudoAngleCW(arr[3].x - cx, arr[3].y - cy),
  ];
  for (let a = 1; a < 4; a++) {
    const ka = ang[a];
    const kp = arr[a];
    let b = a - 1;
    while (b >= 0 && ang[b] > ka) {
      ang[b + 1] = ang[b];
      arr[b + 1] = arr[b];
      b--;
    }
    ang[b + 1] = ka;
    arr[b + 1] = kp;
  }
  return [arr[0], arr[1], arr[2], arr[3]];
}

/**
 * Extracts 4 perspective-accurate corners from a convex hull Mat.
 * 1. Tries approxPolyDP first for crisp straight-edged boxes.
 * 2. Falls back to snapping the 4 rotated minAreaRect corners onto the closest convex hull
 *    vertices — handles wobbly hand-drawn lines and rounded corners at ANY rotation (0-360°),
 *    never failing when approxPolyDP jumps from 5 vertices straight to 3.
 */
function fitQuadFromConvexHull(
  cv: OpenCVInstance,
  hull: OpenCVInstance,
  hullPerim: number
): [Point, Point, Point, Point] | null {
  const epsList = [0.02, 0.03, 0.04, 0.055];
  for (let e = 0; e < epsList.length; e++) {
    const approx = new cv.Mat();
    cv.approxPolyDP(hull, approx, epsList[e] * hullPerim, true);
    if (approx.rows === 4) {
      const d = approx.data32S;
      const pts: [Point, Point, Point, Point] = [
        { x: d[0], y: d[1] },
        { x: d[2], y: d[3] },
        { x: d[4], y: d[5] },
        { x: d[6], y: d[7] },
      ];
      approx.delete();
      return pts;
    }
    approx.delete();
  }

  // Fallback for rounded/wobbly hand-drawn corners: rotated minAreaRect snapped to hull vertices
  const hullRows = hull.rows;
  if (hullRows < 4) return null;

  const minRect = cv.minAreaRect(hull);
  const rcx = minRect.center.x;
  const rcy = minRect.center.y;
  const hw = minRect.size.width * 0.5;
  const hh = minRect.size.height * 0.5;
  if (hw <= 4 || hh <= 4) return null;

  let rectCorners: [Point, Point, Point, Point];
  if (cv.RotatedRect && typeof cv.RotatedRect.points === 'function') {
    const rPts = cv.RotatedRect.points(minRect);
    rectCorners = [
      { x: rPts[0].x, y: rPts[0].y },
      { x: rPts[1].x, y: rPts[1].y },
      { x: rPts[2].x, y: rPts[2].y },
      { x: rPts[3].x, y: rPts[3].y },
    ];
  } else {
    const rad = (minRect.angle * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    rectCorners = [
      { x: rcx + (-hw * cosA - -hh * sinA), y: rcy + (-hw * sinA + -hh * cosA) },
      { x: rcx + (hw * cosA - -hh * sinA), y: rcy + (hw * sinA + -hh * cosA) },
      { x: rcx + (hw * cosA - hh * sinA), y: rcy + (hw * sinA + hh * cosA) },
      { x: rcx + (-hw * cosA - hh * sinA), y: rcy + (-hw * sinA + hh * cosA) },
    ];
  }

  const hData = hull.data32S;
  const snapped: Point[] = [];
  const usedIdx = new Set<number>();

  for (let c = 0; c < 4; c++) {
    const target = rectCorners[c];
    let bestIdx = -1;
    let bestD2 = Infinity;
    for (let v = 0; v < hullRows; v++) {
      if (usedIdx.has(v)) continue;
      const hx = hData[v * 2];
      const hy = hData[v * 2 + 1];
      const dx = hx - target.x;
      const dy = hy - target.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = v;
      }
    }
    if (bestIdx < 0) return null;
    usedIdx.add(bestIdx);
    snapped.push({ x: hData[bestIdx * 2], y: hData[bestIdx * 2 + 1] });
  }

  return [snapped[0], snapped[1], snapped[2], snapped[3]];
}

/**
 * Checks 4 clockwise-ordered points for:
 * 1. Strict convexity
 * 2. Internal angles in [48°, 132°]
 * 3. Opposite-edge parallelism within 40°
 * 4. Diagonal ratio >= 0.54
 */
function validateTrapezoidalQuadFast(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point
): { valid: boolean; maxCosDev: number } {
  const e0x = p1.x - p0.x;
  const e0y = p1.y - p0.y;
  const e1x = p2.x - p1.x;
  const e1y = p2.y - p1.y;
  const e2x = p3.x - p2.x;
  const e2y = p3.y - p2.y;
  const e3x = p0.x - p3.x;
  const e3y = p0.y - p3.y;

  if (
    e0x * e1y - e0y * e1x <= 0 ||
    e1x * e2y - e1y * e2x <= 0 ||
    e2x * e3y - e2y * e3x <= 0 ||
    e3x * e0y - e3y * e0x <= 0
  ) {
    return { valid: false, maxCosDev: 1 };
  }

  const l0 = Math.sqrt(e0x * e0x + e0y * e0y);
  const l1 = Math.sqrt(e1x * e1x + e1y * e1y);
  const l2 = Math.sqrt(e2x * e2x + e2y * e2y);
  const l3 = Math.sqrt(e3x * e3x + e3y * e3y);
  if (l0 <= 4 || l1 <= 4 || l2 <= 4 || l3 <= 4) {
    return { valid: false, maxCosDev: 1 };
  }

  const c0 = Math.abs(e3x * e0x + e3y * e0y) / (l3 * l0);
  const c1 = Math.abs(e0x * e1x + e0y * e1y) / (l0 * l1);
  const c2 = Math.abs(e1x * e2x + e1y * e2y) / (l1 * l2);
  const c3 = Math.abs(e2x * e3x + e2y * e3y) / (l2 * l3);

  const maxCosDev = Math.max(c0, c1, c2, c3);
  if (maxCosDev > MAX_ABS_COS_CORNER) {
    return { valid: false, maxCosDev };
  }

  const parTopBot = Math.abs(e0x * e2x + e0y * e2y) / (l0 * l2);
  const parLeftRight = Math.abs(e1x * e3x + e1y * e3y) / (l1 * l3);
  if (parTopBot < MIN_ABS_COS_PARALLEL || parLeftRight < MIN_ABS_COS_PARALLEL) {
    return { valid: false, maxCosDev };
  }

  const d1 = dist(p0, p2);
  const d2 = dist(p1, p3);
  if (d1 <= 0 || d2 <= 0) {
    return { valid: false, maxCosDev };
  }
  const diagRatio = d1 < d2 ? d1 / d2 : d2 / d1;
  if (diagRatio < 0.54) {
    return { valid: false, maxCosDev };
  }

  return { valid: true, maxCosDev };
}

function bilinearPoint(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  u: number,
  v: number
): [number, number] {
  const omv = 1 - v;
  const lx = p0.x * omv + p3.x * v;
  const ly = p0.y * omv + p3.y * v;
  const rx = p1.x * omv + p2.x * v;
  const ry = p1.y * omv + p2.y * v;
  return [lx + (rx - lx) * u, ly + (ry - ly) * u];
}

/**
 * Verifies the 3-band signature of a drawn ink border on paper:
 * 1) Dark ink ON all 4 border edges (tolerates hand-drawn wobble via perpendicular band)
 * 2) Clean bright paper JUST INSIDE all 4 border edges (rejects solid dark objects & text blocks)
 * 3) Bright paper JUST OUTSIDE at least 3 of the 4 border edges (rejects white sticky-note / paper
 *    edges sitting on a dark desk, which have dark desk outside instead of bright paper!)
 */
function verifyDrawnBorderBands(
  borderData: Uint8Array,
  inkData: Uint8Array,
  normData: Uint8Array,
  cols: number,
  rows: number,
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point
): {
  avgEdgeCoverage: number;
  minEdgeCoverage: number;
  innerMarginClear: number;
  outerClearSides: number;
  outerBrightContrast: number;
  innerBrightContrast: number;
} {
  const edges: [Point, Point][] = [
    [p0, p1],
    [p1, p2],
    [p2, p3],
    [p3, p0],
  ];
  const quadCx = (p0.x + p1.x + p2.x + p3.x) * 0.25;
  const quadCy = (p0.y + p1.y + p2.y + p3.y) * 0.25;

  let totalEdgeRatio = 0;
  let minEdgeRatio = 1;
  let innerClearHits = 0;
  let innerClearTotal = 0;
  let outerClearSides = 0;

  let borderGraySum = 0;
  let borderGrayCount = 0;
  let innerGraySum = 0;
  let innerGrayCount = 0;
  let outerGraySum = 0;
  let outerGrayCount = 0;

  for (let e = 0; e < 4; e++) {
    const a = edges[e][0];
    const b = edges[e][1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;

    // Outward unit normal pointing AWAY from quad centroid
    let nx = -dy / len;
    let ny = dx / len;
    const midX = (a.x + b.x) * 0.5;
    const midY = (a.y + b.y) * 0.5;
    if (nx * (midX - quadCx) + ny * (midY - quadCy) < 0) {
      nx = -nx;
      ny = -ny;
    }

    const band = Math.max(3, Math.min(7, Math.round(len * 0.032)));
    const innerOff = Math.max(6, Math.min(18, Math.round(len * 0.075)));
    const outerOffNear = 5;
    const outerOffFar = Math.max(9, Math.min(15, Math.round(len * 0.055)));

    let edgeHits = 0;
    const samples = 14;
    let sideOuterClear = 0;
    let sideOuterTotal = 0;

    for (let s = 0; s < samples; s++) {
      const t = 0.07 + (s / (samples - 1)) * 0.86;
      const bx = a.x + dx * t;
      const by = a.y + dy * t;

      // 1. Border ink check across perpendicular wobble band & locate actual stroke center offset
      let foundInk = false;
      let minLineGray = 255;
      let bestOff = 0;
      for (let off = -band; off <= band; off++) {
        const sx = Math.round(bx + nx * off);
        const sy = Math.round(by + ny * off);
        if (sx >= 0 && sx < cols && sy >= 0 && sy < rows) {
          const idx = sy * cols + sx;
          if (borderData[idx] > 0) foundInk = true;
          const gv = normData[idx];
          if (gv < minLineGray) {
            minLineGray = gv;
            bestOff = off;
          }
        }
      }
      if (foundInk) edgeHits++;
      if (minLineGray < 255) {
        borderGraySum += minLineGray;
        borderGrayCount++;
      }

      // 2 & 3. Sample inner & outer paper bands anchored to the actual stroke center (bestOff)
      // along middle 60% (staying clear of TL corner mark)
      if (t >= 0.22 && t <= 0.78) {
        const ix = Math.round(bx + nx * (bestOff - innerOff));
        const iy = Math.round(by + ny * (bestOff - innerOff));
        if (ix >= 0 && ix < cols && iy >= 0 && iy < rows) {
          const idx = iy * cols + ix;
          innerClearTotal++;
          if (inkData[idx] === 0) innerClearHits++;
          innerGraySum += normData[idx];
          innerGrayCount++;
        }

        // Check +5px and +9..15px outside the stroke center:
        // - Box drawn even 7-10px from a small sticky note's edge sees bright paper at +5px!
        // - Blank white sticky note on a dark desk (no drawn border) is dark at BOTH +5px and +9px!
        let bestOuterGray = -1;
        let outerIsClear = false;
        const ox1 = Math.round(bx + nx * (bestOff + outerOffNear));
        const oy1 = Math.round(by + ny * (bestOff + outerOffNear));
        if (ox1 >= 0 && ox1 < cols && oy1 >= 0 && oy1 < rows) {
          const idx1 = oy1 * cols + ox1;
          bestOuterGray = normData[idx1];
          if (inkData[idx1] === 0) outerIsClear = true;
        }
        const ox2 = Math.round(bx + nx * (bestOff + outerOffFar));
        const oy2 = Math.round(by + ny * (bestOff + outerOffFar));
        if (ox2 >= 0 && ox2 < cols && oy2 >= 0 && oy2 < rows) {
          const idx2 = oy2 * cols + ox2;
          if (normData[idx2] > bestOuterGray) bestOuterGray = normData[idx2];
          if (inkData[idx2] === 0) outerIsClear = true;
        }
        if (bestOuterGray >= 0) {
          sideOuterTotal++;
          if (outerIsClear) sideOuterClear++;
          outerGraySum += bestOuterGray;
          outerGrayCount++;
        }
      }
    }

    const edgeRatio = edgeHits / samples;
    totalEdgeRatio += edgeRatio;
    if (edgeRatio < minEdgeRatio) minEdgeRatio = edgeRatio;

    if (sideOuterTotal === 0 || sideOuterClear / sideOuterTotal >= 0.55) {
      outerClearSides++;
    }
  }

  const borderMean = borderGrayCount > 0 ? borderGraySum / borderGrayCount : 128;
  const innerMean = innerGrayCount > 0 ? innerGraySum / innerGrayCount : 128;
  const outerMean = outerGrayCount > 0 ? outerGraySum / outerGrayCount : innerMean;

  return {
    avgEdgeCoverage: totalEdgeRatio * 0.25,
    minEdgeCoverage: minEdgeRatio,
    innerMarginClear: innerClearTotal > 0 ? innerClearHits / innerClearTotal : 0,
    outerClearSides,
    outerBrightContrast: outerMean - borderMean,
    innerBrightContrast: innerMean - borderMean,
  };
}

/**
 * Measures ink ratio inside the inner 56%x56% drawing zone of a quad.
 */
function sampleInnerDrawingInk(
  inkData: Uint8Array,
  cols: number,
  rows: number,
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point
): number {
  let innerInk = 0;
  let innerTotal = 0;

  for (let vi = 0; vi < 9; vi++) {
    const v = 0.22 + vi * 0.07;
    const oneMinusV = 1 - v;
    const lx = p0.x * oneMinusV + p3.x * v;
    const ly = p0.y * oneMinusV + p3.y * v;
    const rx = p1.x * oneMinusV + p2.x * v;
    const ry = p1.y * oneMinusV + p2.y * v;
    const spanX = rx - lx;
    const spanY = ry - ly;

    for (let ui = 0; ui < 9; ui++) {
      const u = 0.22 + ui * 0.07;
      const sx = Math.round(lx + spanX * u);
      const sy = Math.round(ly + spanY * u);
      if (sx >= 0 && sx < cols && sy >= 0 && sy < rows) {
        innerTotal++;
        if (inkData[sy * cols + sx] > 0) innerInk++;
      }
    }
  }

  return innerTotal > 0 ? innerInk / innerTotal : 0;
}

/**
 * Samples the 4 dense triangular corner pockets inside a drawn box border to locate
 * the single marked Top-Left corner (shaded corner triangle ◤, diagonal slash /, or corner dot ●).
 * Uses a 5-pixel cross lookup per sample so even thin 1-2px diagonal pen slashes never slip between grid points.
 */
function sampleBorderCornerPockets(
  inkData: Uint8Array,
  cols: number,
  rows: number,
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point
): [number, number, number, number] {
  const scores: [number, number, number, number] = [0, 0, 0, 0];

  for (let corner = 0; corner < 4; corner++) {
    let hits = 0;
    let total = 0;

    for (let s = 0; s < CORNER_POCKET_SAMPLES.length; s++) {
      const su = CORNER_POCKET_SAMPLES[s][0];
      const sv = CORNER_POCKET_SAMPLES[s][1];

      let u = su;
      let v = sv;
      if (corner === 1) {
        u = 1 - su;
        v = sv;
      } else if (corner === 2) {
        u = 1 - su;
        v = 1 - sv;
      } else if (corner === 3) {
        u = su;
        v = 1 - sv;
      }

      const [fx, fy] = bilinearPoint(p0, p1, p2, p3, u, v);
      const sx = Math.round(fx);
      const sy = Math.round(fy);
      if (sx >= 1 && sx < cols - 1 && sy >= 1 && sy < rows - 1) {
        total++;
        const idx = sy * cols + sx;
        if (
          inkData[idx] > 0 ||
          inkData[idx - 1] > 0 ||
          inkData[idx + 1] > 0 ||
          inkData[idx - cols] > 0 ||
          inkData[idx + cols] > 0
        ) {
          hits++;
        }
      }
    }

    scores[corner] = total > 0 ? hits / total : 0;
  }

  return scores;
}

/**
 * Samples edge-margin clearance (middle 56% of each edge) for legacy 4-marker slips.
 */
function sampleMarkerEdgeClearance(
  inkData: Uint8Array,
  cols: number,
  rows: number,
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point
): number {
  const edges: [Point, Point][] = [
    [p0, p1],
    [p1, p2],
    [p2, p3],
    [p3, p0],
  ];
  let edgeClear = 0;
  let edgeTotal = 0;

  for (let e = 0; e < 4; e++) {
    const a = edges[e][0];
    const b = edges[e][1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    for (let s = 0; s < 9; s++) {
      const t = 0.22 + s * 0.07;
      const sx = Math.round(a.x + dx * t);
      const sy = Math.round(a.y + dy * t);
      if (sx >= 0 && sx < cols && sy >= 0 && sy < rows) {
        edgeTotal++;
        if (inkData[sy * cols + sx] === 0) edgeClear++;
      }
    }
  }

  return edgeTotal > 0 ? edgeClear / edgeTotal : 0;
}

/**
 * PASS 1 (Primary): Detects a hand-drawn or printed Closed Square Box Border (□)
 * with a Top-Left Corner Anchor Mark (◤ shaded corner triangle, diagonal slash /, or ● dot).
 *
 * Key robustness features:
 * - Tolerates rounded corners & hand-drawn wobble via hull + rotated minAreaRect snapping.
 * - Tolerates small pen gaps at corners (both via 7x7 close AND open-perimeter hull fallback).
 * - Rejects solid dark objects, paper edges on dark desks, empty boxes, inner doodles,
 *   and tiny outside artifacts via the 3-band drawn-border signature (bright paper outside,
 *   dark ink border, bright paper margin inside, doodle ink in center).
 */
function detectBorderFrame(
  cv: OpenCVInstance,
  tracker: MatTracker,
  borderMask: OpenCVInstance,
  inkData: Uint8Array,
  normData: Uint8Array,
  cols: number,
  rows: number,
  imgArea: number,
  maxTilt: number
): {
  found: boolean;
  corners: [Point, Point, Point, Point] | null;
  confidence: number;
  orientationUncertain: boolean;
  contourCandidates: number;
} {
  const borderData: Uint8Array = borderMask.data;
  const contours = tracker.track(new cv.MatVector());
  const hierarchy = tracker.track(new cv.Mat());
  cv.findContours(borderMask, contours, hierarchy, cv.RETR_TREE, cv.CHAIN_APPROX_SIMPLE);

  const hData: Int32Array = hierarchy.data32S;
  const totalContours = contours.size();

  const minFrameArea = imgArea * 0.04;
  const maxFrameArea = imgArea * 0.88;

  let bestQuad: [Point, Point, Point, Point] | null = null;
  let bestTLIdx = 0;
  let bestScore = 0;
  let bestUncertain = false;
  let validFrameCandidates = 0;

  for (let i = 0; i < totalContours; i++) {
    const cnt = contours.get(i);
    const outerArea = cv.contourArea(cnt);

    // Quick lower bound on raw contour area (even a thin open-frame stroke has >= 0.4% ink area)
    if (outerArea < imgArea * 0.004 || outerArea > maxFrameArea) {
      cnt.delete();
      continue;
    }

    // Compute convex hull so slightly gapped or wobbly hand-drawn squares still form a clean box
    const hull = new cv.Mat();
    cv.convexHull(cnt, hull);
    const hullArea = cv.contourArea(hull);
    const hullPerim = cv.arcLength(hull, true);
    cnt.delete();

    if (hullArea < minFrameArea || hullArea > maxFrameArea || hullPerim <= 0) {
      hull.delete();
      continue;
    }

    const solidity = outerArea / hullArea;

    // Determine whether contour is:
    // (a) A closed hollow frame (has a large white interior child hole), OR
    // (b) A slightly-gapped open perimeter frame (thin stroke outline: solidity < 0.42).
    // Solid dark objects (phone/book/shadow) have NO hole AND high solidity -> rejected!
    const firstChild = hData[i * 4 + 2];
    let isHollowClosed = false;
    if (firstChild >= 0) {
      let maxHoleArea = 0;
      let childIdx = firstChild;
      while (childIdx >= 0) {
        const childCnt = contours.get(childIdx);
        const hArea = cv.contourArea(childCnt);
        childCnt.delete();
        if (hArea > maxHoleArea) maxHoleArea = hArea;
        childIdx = hData[childIdx * 4 + 0];
      }
      const holeRatio = outerArea > 0 ? maxHoleArea / outerArea : 0;
      if (holeRatio >= 0.40 && holeRatio <= 0.97 && solidity >= 0.70) {
        isHollowClosed = true;
      }
    }

    const isOpenPerimeter = !isHollowClosed && solidity <= 0.42;
    if (!isHollowClosed && !isOpenPerimeter) {
      hull.delete();
      continue;
    }

    const quadPts = fitQuadFromConvexHull(cv, hull, hullPerim);
    hull.delete();
    if (!quadPts) continue;

    const sorted = sortPointsClockwise4(quadPts);
    const [p0, p1, p2, p3] = sorted;

    const qArea = polygonArea4(p0, p1, p2, p3);
    if (qArea < minFrameArea || qArea > maxFrameArea) continue;

    // Ensure hull faithfully matches a 4-sided quadrilateral (rejects circles ~0.64 & triangles)
    const quadFit = Math.min(hullArea, qArea) / Math.max(hullArea, qArea);
    if (quadFit < 0.82) continue;

    const trapCheck = validateTrapezoidalQuadFast(p0, p1, p2, p3);
    if (!trapCheck.valid) continue;

    const s0 = dist(p0, p1);
    const s1 = dist(p1, p2);
    const s2 = dist(p2, p3);
    const s3 = dist(p3, p0);

    const tilt1 = s0 > s2 ? s0 / s2 : s2 / s0;
    const tilt2 = s1 > s3 ? s1 / s3 : s3 / s1;
    if (tilt1 > maxTilt || tilt2 > maxTilt) continue;

    const avgW = (s0 + s2) * 0.5;
    const avgH = (s1 + s3) * 0.5;
    const squareness = avgW < avgH ? avgW / avgH : avgH / avgW;
    if (squareness < 0.52) continue;

    // 3-Band Drawn-Border Verification:
    // 1) Ink on all 4 border edges, 2) Clean white paper just inside, 3) Bright paper outside
    const bands = verifyDrawnBorderBands(
      borderData,
      inkData,
      normData,
      cols,
      rows,
      p0,
      p1,
      p2,
      p3
    );

    if (bands.avgEdgeCoverage < 0.70 || bands.minEdgeCoverage < 0.50) continue;
    if (bands.innerMarginClear < 0.62) continue;
    // Reject paper/sticky-note edges on dark desks (dark outside instead of bright paper on both sides)
    if (bands.outerClearSides < 3 || bands.innerBrightContrast < 10 || bands.outerBrightContrast < 8) {
      continue;
    }

    // Verify actual drawing ink exists inside the inner 68% zone (rejects empty boxes)
    const innerInkRatio = sampleInnerDrawingInk(inkData, cols, rows, p0, p1, p2, p3);
    if (innerInkRatio < 0.012 || innerInkRatio > 0.74) continue;

    // Locate the Top-Left Corner Anchor Mark (◤ shaded triangle, diagonal slash /, or ● dot)
    const pockets = sampleBorderCornerPockets(inkData, cols, rows, p0, p1, p2, p3);
    let maxIdx = 0;
    let maxVal = pockets[0];
    let secondVal = -1;
    for (let c = 1; c < 4; c++) {
      if (pockets[c] > maxVal) {
        secondVal = maxVal;
        maxVal = pockets[c];
        maxIdx = c;
      } else if (pockets[c] > secondVal) {
        secondVal = pockets[c];
      }
    }

    // Reject boxes where 3+ corners are heavily cluttered/filled
    let filledCorners = 0;
    for (let c = 0; c < 4; c++) {
      if (pockets[c] >= 0.30) filledCorners++;
    }
    if (filledCorners >= 3) continue;

    const clearAnchor = maxVal >= 0.12 && maxVal >= secondVal * 1.65 + 0.04;
    // Allow high-confidence drawn boxes even if the TL mark is faint/missing (uses 4-angle matching)
    const strongPlainBox =
      bands.avgEdgeCoverage >= 0.80 &&
      bands.minEdgeCoverage >= 0.65 &&
      bands.innerMarginClear >= 0.72 &&
      bands.outerBrightContrast >= 14;

    if (!clearAnchor && !strongPlainBox) continue;

    const uncertain = !clearAnchor;
    validFrameCandidates++;

    const quadAreaRatio = qArea / imgArea;
    const sizeScore = Math.min(1, quadAreaRatio / 0.28);
    const angleScore = Math.max(0, 1 - trapCheck.maxCosDev / 0.5);
    const anchorContrast = Math.min(1, Math.max(0, maxVal - secondVal) / 0.30);
    const innerInkScore =
      innerInkRatio >= 0.03 && innerInkRatio <= 0.55
        ? 1.0
        : innerInkRatio < 0.03
          ? innerInkRatio / 0.03
          : Math.max(0, 1 - (innerInkRatio - 0.55) / 0.22);

    const frameScore =
      quadFit * 0.15 +
      bands.avgEdgeCoverage * 0.18 +
      bands.innerMarginClear * 0.12 +
      (isHollowClosed ? 0.06 : 0.02) +
      sizeScore * 0.18 +
      squareness * 0.07 +
      angleScore * 0.07 +
      innerInkScore * 0.05 +
      anchorContrast * 0.08 +
      (clearAnchor ? 0.14 : 0.02);

    if (frameScore > bestScore) {
      bestScore = frameScore;
      bestQuad = sorted;
      bestTLIdx = maxIdx;
      bestUncertain = uncertain;
    }
  }

  if (!bestQuad || bestScore < 0.45) {
    return {
      found: false,
      corners: null,
      confidence: 0,
      orientationUncertain: false,
      contourCandidates: validFrameCandidates,
    };
  }

  const ordered: [Point, Point, Point, Point] = [
    bestQuad[bestTLIdx],
    bestQuad[(bestTLIdx + 1) % 4],
    bestQuad[(bestTLIdx + 2) % 4],
    bestQuad[(bestTLIdx + 3) % 4],
  ];

  return {
    found: true,
    corners: ordered,
    confidence: Math.min(1, bestScore),
    orientationUncertain: bestUncertain,
    contourCandidates: validFrameCandidates,
  };
}

/**
 * PASS 2 (Strict Legacy Fallback): Detects legacy 4-corner marker slips (○ Donut TL + 3 ●).
 * Strictly requires a verified Donut/Square anchor so 4 random blobs / inner doodle parts /
 * tiny outside specks can NEVER falsely lock.
 */
function detectLegacyCornerMarkers(
  cv: OpenCVInstance,
  tracker: MatTracker,
  inkMask: OpenCVInstance,
  normData: Uint8Array,
  cols: number,
  rows: number,
  imgArea: number,
  maxTilt: number
): {
  found: boolean;
  corners: [Point, Point, Point, Point] | null;
  confidence: number;
  isDonutTL: boolean;
  orientationUncertain: boolean;
  candidatesCount: number;
} {
  const kernel3 = tracker.track(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3)));
  const closed = tracker.track(new cv.Mat());
  cv.morphologyEx(inkMask, closed, cv.MORPH_CLOSE, kernel3);
  const closedData: Uint8Array = closed.data;

  const contours = tracker.track(new cv.MatVector());
  const hierarchy = tracker.track(new cv.Mat());
  cv.findContours(closed, contours, hierarchy, cv.RETR_CCOMP, cv.CHAIN_APPROX_SIMPLE);

  const hData: Int32Array = hierarchy.data32S;
  const totalContours = contours.size();

  const candidates: InternalCandidate[] = [];
  const minMarkerArea = Math.max(45, imgArea * 0.00035);
  const maxMarkerArea = imgArea * 0.05;

  for (let i = 0; i < totalContours; i++) {
    if (hData[i * 4 + 3] !== -1) continue;

    const cnt = contours.get(i);
    const area = cv.contourArea(cnt);
    if (area < minMarkerArea || area > maxMarkerArea) {
      cnt.delete();
      continue;
    }

    const perimeter = cv.arcLength(cnt, true);
    if (perimeter <= 0) {
      cnt.delete();
      continue;
    }

    const circularity = (4 * Math.PI * area) / (perimeter * perimeter);
    if (circularity < 0.34) {
      cnt.delete();
      continue;
    }

    const minRect = cv.minAreaRect(cnt);
    const minRectArea = minRect.size.width * minRect.size.height;
    if (minRectArea <= 0) {
      cnt.delete();
      continue;
    }

    const extent = area / minRectArea;
    if (extent < 0.44) {
      cnt.delete();
      continue;
    }

    const dimMax = Math.max(minRect.size.width, minRect.size.height);
    const dimMin = Math.min(minRect.size.width, minRect.size.height);
    const aspectRatio = dimMin > 0 ? dimMax / dimMin : 999;
    if (aspectRatio > 2.2) {
      cnt.delete();
      continue;
    }

    const hull = new cv.Mat();
    cv.convexHull(cnt, hull);
    const hullArea = cv.contourArea(hull);
    hull.delete();

    const solidity = hullArea > 0 ? area / hullArea : 0;
    if (solidity < 0.60) {
      cnt.delete();
      continue;
    }

    const m = cv.moments(cnt);
    if (m.m00 === 0) {
      cnt.delete();
      continue;
    }
    const cx = m.m10 / m.m00;
    const cy = m.m01 / m.m00;
    const equivRadius = Math.sqrt(area / Math.PI);
    const equivDiam = equivRadius * 2;

    const rHalo = Math.max(dimMax * 0.72 + 2.5, equivRadius * 1.50 + 2.5);
    let haloClearCount = 0;
    let haloGraySum = 0;
    let haloSamples = 0;

    for (let a = 0; a < 16; a++) {
      const hx = Math.round(cx + rHalo * COS16[a]);
      const hy = Math.round(cy + rHalo * SIN16[a]);
      if (hx >= 0 && hx < cols && hy >= 0 && hy < rows) {
        const idx = hy * cols + hx;
        haloSamples++;
        if (closedData[idx] === 0) haloClearCount++;
        haloGraySum += normData[idx];
      }
    }

    if (haloSamples < 8) {
      cnt.delete();
      continue;
    }

    const haloClearance = haloClearCount / haloSamples;
    if (haloClearance < 0.55) {
      cnt.delete();
      continue;
    }
    const haloBrightness = haloGraySum / haloSamples;

    const rCore = Math.max(1.5, Math.min(8, dimMin * 0.22));
    const rCoreSq = rCore * rCore;
    let coreSum = 0;
    let coreCount = 0;
    const startX = Math.max(0, Math.floor(cx - rCore));
    const endX = Math.min(cols - 1, Math.ceil(cx + rCore));
    const startY = Math.max(0, Math.floor(cy - rCore));
    const endY = Math.min(rows - 1, Math.ceil(cy + rCore));

    for (let py = startY; py <= endY; py++) {
      const dy = py - cy;
      const rowOff = py * cols;
      for (let px = startX; px <= endX; px++) {
        const dx = px - cx;
        if (dx * dx + dy * dy <= rCoreSq) {
          coreSum += normData[rowOff + px];
          coreCount++;
        }
      }
    }
    const coreMean =
      coreCount > 0 ? coreSum / coreCount : normData[Math.round(cy) * cols + Math.round(cx)];

    const rRing = Math.max(2, dimMin * 0.36);
    let ringSum = 0;
    let ringCount = 0;
    let ringMin = 255;
    for (let a = 0; a < 12; a++) {
      const rx = Math.round(cx + rRing * COS12[a]);
      const ry = Math.round(cy + rRing * SIN12[a]);
      if (rx >= 0 && rx < cols && ry >= 0 && ry < rows) {
        const v = normData[ry * cols + rx];
        ringSum += v;
        ringCount++;
        if (v < ringMin) ringMin = v;
      }
    }
    const ringMean = ringCount > 0 ? ringSum / ringCount : coreMean;
    const inkVal = Math.min(coreMean, ringMean, ringMin);
    const localContrast = haloBrightness - inkVal;

    if (localContrast < 18 || inkVal > 180) {
      cnt.delete();
      continue;
    }

    let hasTopologicalHole = false;
    let childIdx = hData[i * 4 + 2];
    while (childIdx >= 0) {
      const childCnt = contours.get(childIdx);
      const holeArea = cv.contourArea(childCnt);
      childCnt.delete();
      const holeRatio = holeArea / area;
      if (holeRatio >= 0.08 && holeRatio <= 0.65) {
        hasTopologicalHole = true;
        break;
      }
      childIdx = hData[childIdx * 4 + 0];
    }

    const ringContrast = Math.max(1, haloBrightness - ringMean);
    const coreRingRatio = (coreMean - ringMean) / ringContrast;

    const isDonut =
      ((hasTopologicalHole && coreRingRatio >= 0.22) || coreRingRatio >= 0.40) &&
      circularity >= 0.46 &&
      aspectRatio <= 1.95;

    let isSquare = false;
    let isCircle = false;
    if (!isDonut) {
      const approx = new cv.Mat();
      cv.approxPolyDP(cnt, approx, 0.045 * perimeter, true);
      const vertices = approx.rows;
      approx.delete();

      isSquare = (vertices === 4 && extent >= 0.74) || (extent >= 0.80 && circularity < 0.78);
      isCircle = !isSquare && circularity >= 0.64 && extent < 0.88;
    }

    const rankScore =
      solidity * 0.26 +
      (1 / aspectRatio) * 0.18 +
      haloClearance * 0.30 +
      Math.min(1, localContrast / 90) * 0.12 +
      (isDonut ? 0.16 : isCircle ? 0.08 : 0.02);

    candidates.push({
      center: { x: cx, y: cy },
      x: cx,
      y: cy,
      area,
      perimeter,
      aspectRatio,
      circularity,
      solidity,
      isDonut,
      isSquare,
      isCircle,
      haloClearance,
      equivDiam,
      inkVal,
      localContrast,
      hasTopologicalHole,
      coreRingRatio,
      rankScore,
    });

    cnt.delete();
  }

  if (candidates.length < 4) {
    return {
      found: false,
      corners: null,
      confidence: 0,
      isDonutTL: false,
      orientationUncertain: false,
      candidatesCount: candidates.length,
    };
  }

  const hasAnchor = candidates.some((c) => c.isDonut || (c.isSquare && !c.isCircle));
  if (!hasAnchor) {
    return {
      found: false,
      corners: null,
      confidence: 0,
      isDonutTL: false,
      orientationUncertain: false,
      candidatesCount: candidates.length,
    };
  }

  candidates.sort((a, b) => b.rankScore - a.rankScore);
  const pool = candidates.slice(0, 18);
  const poolLen = pool.length;

  let bestQuad: [Point, Point, Point, Point] | null = null;
  let bestTLIndex = 0;
  let bestIsDonut = false;
  let bestConfidence = 0;

  const minTriangleArea2 = imgArea * 0.012;
  const ord: InternalCandidate[] = [pool[0], pool[0], pool[0], pool[0]];
  const ang = new Float64Array(4);

  for (let i = 0; i < poolLen - 3; i++) {
    const ci = pool[i];
    for (let j = i + 1; j < poolLen - 2; j++) {
      const cj = pool[j];
      const minA2 = ci.area < cj.area ? ci.area : cj.area;
      const maxA2 = ci.area > cj.area ? ci.area : cj.area;
      if (minA2 < maxA2 * 0.18) continue;
      if (Math.abs(ci.inkVal - cj.inkVal) > 95) continue;

      const dxij = cj.x - ci.x;
      const dyij = cj.y - ci.y;
      const minSepIJ = (ci.equivDiam + cj.equivDiam) * 1.6;
      if (dxij * dxij + dyij * dyij < minSepIJ * minSepIJ) continue;

      for (let k = j + 1; k < poolLen - 1; k++) {
        const ck = pool[k];
        const minA3 = ck.area < minA2 ? ck.area : minA2;
        const maxA3 = ck.area > maxA2 ? ck.area : maxA2;
        if (minA3 < maxA3 * 0.18) continue;

        const minInk3 = Math.min(ci.inkVal, cj.inkVal, ck.inkVal);
        const maxInk3 = Math.max(ci.inkVal, cj.inkVal, ck.inkVal);
        if (maxInk3 - minInk3 > 95) continue;

        const dxik = ck.x - ci.x;
        const dyik = ck.y - ci.y;
        const minSepIK = (ci.equivDiam + ck.equivDiam) * 1.6;
        if (dxik * dxik + dyik * dyik < minSepIK * minSepIK) continue;

        const dxjk = ck.x - cj.x;
        const dyjk = ck.y - cj.y;
        const minSepJK = (cj.equivDiam + ck.equivDiam) * 1.6;
        if (dxjk * dxjk + dyjk * dyjk < minSepJK * minSepJK) continue;

        if (Math.abs(dxij * dyik - dyij * dxik) < minTriangleArea2) continue;

        for (let l = k + 1; l < poolLen; l++) {
          const cl = pool[l];
          const minA = cl.area < minA3 ? cl.area : minA3;
          const maxA = cl.area > maxA3 ? cl.area : maxA3;
          const areaConsistency = minA / maxA;
          if (areaConsistency < 0.20) continue;

          const minInk = cl.inkVal < minInk3 ? cl.inkVal : minInk3;
          const maxInk = cl.inkVal > maxInk3 ? cl.inkVal : maxInk3;
          if (maxInk - minInk > 95) continue;

          const dxil = cl.x - ci.x;
          const dyil = cl.y - ci.y;
          const minSepIL = (ci.equivDiam + cl.equivDiam) * 1.6;
          if (dxil * dxil + dyil * dyil < minSepIL * minSepIL) continue;

          const dxjl = cl.x - cj.x;
          const dyjl = cl.y - cj.y;
          const minSepJL = (cj.equivDiam + cl.equivDiam) * 1.6;
          if (dxjl * dxjl + dyjl * dyjl < minSepJL * minSepJL) continue;

          const dxkl = cl.x - ck.x;
          const dykl = cl.y - ck.y;
          const minSepKL = (ck.equivDiam + cl.equivDiam) * 1.6;
          if (dxkl * dxkl + dykl * dykl < minSepKL * minSepKL) continue;

          let donutCount = 0;
          let squareCount = 0;
          if (ci.isDonut) donutCount++;
          else if (ci.isSquare && !ci.isCircle) squareCount++;
          if (cj.isDonut) donutCount++;
          else if (cj.isSquare && !cj.isCircle) squareCount++;
          if (ck.isDonut) donutCount++;
          else if (ck.isSquare && !ck.isCircle) squareCount++;
          if (cl.isDonut) donutCount++;
          else if (cl.isSquare && !cl.isCircle) squareCount++;

          const validAnchor = donutCount === 1 || (donutCount === 0 && squareCount === 1);
          if (!validAnchor) continue;

          const mcx = (ci.x + cj.x + ck.x + cl.x) * 0.25;
          const mcy = (ci.y + cj.y + ck.y + cl.y) * 0.25;

          ord[0] = ci; ang[0] = pseudoAngleCW(ci.x - mcx, ci.y - mcy);
          ord[1] = cj; ang[1] = pseudoAngleCW(cj.x - mcx, cj.y - mcy);
          ord[2] = ck; ang[2] = pseudoAngleCW(ck.x - mcx, ck.y - mcy);
          ord[3] = cl; ang[3] = pseudoAngleCW(cl.x - mcx, cl.y - mcy);

          for (let a = 1; a < 4; a++) {
            const keyAng = ang[a];
            const keyCand = ord[a];
            let b = a - 1;
            while (b >= 0 && ang[b] > keyAng) {
              ang[b + 1] = ang[b];
              ord[b + 1] = ord[b];
              b--;
            }
            ang[b + 1] = keyAng;
            ord[b + 1] = keyCand;
          }

          const p0 = ord[0].center;
          const p1 = ord[1].center;
          const p2 = ord[2].center;
          const p3 = ord[3].center;

          const trapCheck = validateTrapezoidalQuadFast(p0, p1, p2, p3);
          if (!trapCheck.valid) continue;

          const qArea = polygonArea4(p0, p1, p2, p3);
          const quadAreaRatio = qArea / imgArea;
          if (quadAreaRatio < 0.035) continue;

          const s0 = dist(p0, p1);
          const s1 = dist(p1, p2);
          const s2 = dist(p2, p3);
          const s3 = dist(p3, p0);

          const tilt1 = s0 > s2 ? s0 / s2 : s2 / s0;
          const tilt2 = s1 > s3 ? s1 / s3 : s3 / s1;
          if (tilt1 > maxTilt || tilt2 > maxTilt) continue;

          const avgW = (s0 + s2) * 0.5;
          const avgH = (s1 + s3) * 0.5;
          const squareness = avgW < avgH ? avgW / avgH : avgH / avgW;
          if (squareness < 0.54) continue;

          const avgSide = (avgW + avgH) * 0.5;
          const avgDiam =
            (ord[0].equivDiam + ord[1].equivDiam + ord[2].equivDiam + ord[3].equivDiam) * 0.25;
          const diamRatio = avgDiam / avgSide;
          if (diamRatio < 0.045 || diamRatio > 0.24) continue;

          let tlIdx = 0;
          const isDonutTL = donutCount === 1;
          for (let idx = 0; idx < 4; idx++) {
            if (isDonutTL ? ord[idx].isDonut : ord[idx].isSquare && !ord[idx].isCircle) {
              tlIdx = idx;
              break;
            }
          }

          // The 3 non-TL markers must be consistent solid circles (allow slight pen specular glare <= 0.34)
          let minSolidA = Infinity;
          let maxSolidA = 0;
          let solidCount = 0;
          for (let idx = 0; idx < 4; idx++) {
            if (idx === tlIdx) continue;
            const ca = ord[idx].area;
            if (ca < minSolidA) minSolidA = ca;
            if (ca > maxSolidA) maxSolidA = ca;
            if (!ord[idx].isDonut && ord[idx].coreRingRatio < 0.34) solidCount++;
          }
          const solidConsistency = maxSolidA > 0 ? minSolidA / maxSolidA : 0;
          if (solidConsistency < 0.24 || solidCount < 3) continue;

          const edgeClearRatio = sampleMarkerEdgeClearance(closedData, cols, rows, p0, p1, p2, p3);
          if (edgeClearRatio < 0.62) continue;

          const innerInkRatio = sampleInnerDrawingInk(closedData, cols, rows, p0, p1, p2, p3);
          if (innerInkRatio < 0.015 || innerInkRatio > 0.72) continue;

          const avgSolidity =
            (ord[0].solidity + ord[1].solidity + ord[2].solidity + ord[3].solidity) * 0.25;
          const avgHalo =
            (ord[0].haloClearance +
              ord[1].haloClearance +
              ord[2].haloClearance +
              ord[3].haloClearance) *
            0.25;
          const sizeScore = Math.min(1, quadAreaRatio / 0.20);
          const angleScore = Math.max(0, 1 - trapCheck.maxCosDev / 0.5);

          const quadScore =
            solidConsistency * 0.16 +
            areaConsistency * 0.10 +
            avgSolidity * 0.12 +
            avgHalo * 0.18 +
            edgeClearRatio * 0.18 +
            sizeScore * 0.12 +
            angleScore * 0.08 +
            (isDonutTL ? 0.14 : 0.08);

          if (quadScore > bestConfidence) {
            bestConfidence = quadScore;
            bestQuad = [p0, p1, p2, p3];
            bestTLIndex = tlIdx;
            bestIsDonut = isDonutTL;
          }
        }
      }
    }
  }

  if (!bestQuad || bestConfidence < 0.50) {
    return {
      found: false,
      corners: null,
      confidence: 0,
      isDonutTL: false,
      orientationUncertain: false,
      candidatesCount: candidates.length,
    };
  }

  const ordered: [Point, Point, Point, Point] = [
    bestQuad[bestTLIndex],
    bestQuad[(bestTLIndex + 1) % 4],
    bestQuad[(bestTLIndex + 2) % 4],
    bestQuad[(bestTLIndex + 3) % 4],
  ];

  return {
    found: true,
    corners: ordered,
    confidence: Math.min(1, bestConfidence),
    isDonutTL: bestIsDonut,
    orientationUncertain: false,
    candidatesCount: candidates.length,
  };
}

/**
 * Dual-mode DrawCode detector:
 * - Primary: Closed/hand-drawn Square Box Border (□) + Top-Left Corner Anchor Mark (◤ / ●)
 *   Uses crisp unblurred adaptive thresholding (preserves thin 1px ballpoint pen strokes),
 *   7x7 gap-bridging close, rotated minAreaRect-to-hull 4-corner fitting (handles rounded corners),
 *   and 3-band bright-paper verification (rejects desk clutter, paper edges, & inner doodles).
 * - Strict Fallback: Legacy 4-corner marker slips (○ Donut TL + 3 ● Solid Circles).
 */
export function detectMarkers(
  cv: OpenCVInstance,
  srcMat: OpenCVInstance,
  precomputedQuality?: ImageQualityMetrics
): MarkerDetectionResult {
  return withMatTracker((tracker: MatTracker) => {
    const cols = srcMat.cols;
    const rows = srcMat.rows;
    const imgArea = cols * rows;
    const minDim = Math.min(cols, rows);

    let grayMat: OpenCVInstance;
    if (srcMat.channels() === 1) {
      grayMat = srcMat;
    } else if (srcMat.channels() === 4) {
      grayMat = tracker.track(new cv.Mat());
      cv.cvtColor(srcMat, grayMat, cv.COLOR_RGBA2GRAY);
    } else {
      grayMat = tracker.track(new cv.Mat());
      cv.cvtColor(srcMat, grayMat, cv.COLOR_RGB2GRAY);
    }

    const quality = precomputedQuality ?? evaluateImageQuality(cv, grayMat);
    const hints: string[] = [...quality.hints];

    // Measure substrate polarity in the CENTER 50% of the viewfinder (where the slip sits),
    // NOT the outer 2% frame rim (which is usually a dark desk/table/phone bezel around a white paper slip!).
    // Using the 75th-percentile sample identifies the bright paper substrate even with heavy ink inside.
    const grayData: Uint8Array = grayMat.data;
    const cxStart = Math.floor(cols * 0.25);
    const cxEnd = Math.floor(cols * 0.75);
    const cyStart = Math.floor(rows * 0.25);
    const cyEnd = Math.floor(rows * 0.75);
    const stepX = Math.max(1, Math.floor((cxEnd - cxStart) / 14));
    const stepY = Math.max(1, Math.floor((cyEnd - cyStart) / 14));
    const centerSamples: number[] = [];

    for (let y = cyStart; y <= cyEnd; y += stepY) {
      const rowOff = y * cols;
      for (let x = cxStart; x <= cxEnd; x += stepX) {
        centerSamples.push(grayData[rowOff + x]);
      }
    }
    centerSamples.sort((a, b) => a - b);
    const centerP75 =
      centerSamples.length > 0
        ? centerSamples[Math.floor(centerSamples.length * 0.75)]
        : 255;
    const isDarkBackground = centerP75 < 105;

    let grayNorm = grayMat;
    if (isDarkBackground) {
      grayNorm = tracker.track(new cv.Mat());
      cv.bitwise_not(grayMat, grayNorm);
    }
    const normData: Uint8Array = grayNorm.data;

    // Threshold directly on sharp grayNorm (no pre-blur that weakens thin 1px ballpoint lines!)
    // A compact local window (~5% of minDim, 21..29px) with C=11 tracks pen strokes (1-8px wide)
    // crisply while ignoring broad phone/hand shadow edges cast across half the paper.
    let blockSize = Math.max(19, Math.min(29, Math.round(minDim * 0.052)));
    if ((blockSize & 1) === 0) blockSize += 1;

    const binAdaptive = tracker.track(new cv.Mat());
    cv.adaptiveThreshold(
      grayNorm,
      binAdaptive,
      255,
      cv.ADAPTIVE_THRESH_MEAN_C,
      cv.THRESH_BINARY_INV,
      blockSize,
      9
    );

    // Build clean high-contrast ink mask: binAdaptive AND binDarkInk.
    // Intersecting local adaptive contrast with dark-ink Otsu simultaneously removes:
    //  - Faint notebook ruled/grid lines (locally dark, but brighter than real pen ink!)
    //  - Broad uniform dark desks around sticky notes (globally dark, but zero local contrast!)
    // while keeping 100% of genuine pen/marker strokes sharp and unmerged.
    const binOtsuTmp = tracker.track(new cv.Mat());
    const otsuThresh = cv.threshold(
      grayNorm,
      binOtsuTmp,
      0,
      255,
      cv.THRESH_BINARY_INV + cv.THRESH_OTSU
    );
    const substrateBright = isDarkBackground ? 255 - centerP75 : centerP75;
    const darkInkCeiling = Math.max(105, Math.min(165, Math.min(otsuThresh * 1.04, substrateBright * 0.72)));
    const binDarkInk = tracker.track(new cv.Mat());
    cv.threshold(grayNorm, binDarkInk, darkInkCeiling, 255, cv.THRESH_BINARY_INV);

    const inkMaskClean = tracker.track(new cv.Mat());
    cv.bitwise_and(binAdaptive, binDarkInk, inkMaskClean);
    const cleanInkData: Uint8Array = inkMaskClean.data;
    const adaptiveInkData: Uint8Array = binAdaptive.data;

    const maxTilt = CONFIG.MAX_TILT_RATIO || 2.2;

    // PASS 1A (Primary, Clean): Drawn Box Border (□ + ◤ TL) with separable 7x7 RECT close
    const kernel7 = tracker.track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7)));
    const borderMaskClean7 = tracker.track(new cv.Mat());
    cv.morphologyEx(inkMaskClean, borderMaskClean7, cv.MORPH_CLOSE, kernel7);

    let borderRes = detectBorderFrame(
      cv,
      tracker,
      borderMaskClean7,
      cleanInkData,
      normData,
      cols,
      rows,
      imgArea,
      maxTilt
    );

    // PASS 1B (Gapped Hand-Drawn Box Fallback): asymmetric separable dilate(11x11) + erode(7x7)
    // bridges L-shaped 90° corner pen gaps up to 10px without eroding away the diagonal corner neck.
    if (!borderRes.found) {
      const kernelDil11 = tracker.track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(11, 11)));
      const kernelEro7 = tracker.track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7)));
      const tmpDil = tracker.track(new cv.Mat());
      const borderMaskBridged = tracker.track(new cv.Mat());
      cv.dilate(inkMaskClean, tmpDil, kernelDil11);
      cv.erode(tmpDil, borderMaskBridged, kernelEro7);
      borderRes = detectBorderFrame(
        cv,
        tracker,
        borderMaskBridged,
        cleanInkData,
        normData,
        cols,
        rows,
        imgArea,
        maxTilt
      );
    }

    // PASS 1C (Faint Pencil / Harsh Half-Page Shadow Fallback): pure local adaptive mask
    if (!borderRes.found) {
      const kernel9 = tracker.track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(9, 9)));
      const borderMaskSens = tracker.track(new cv.Mat());
      cv.morphologyEx(binAdaptive, borderMaskSens, cv.MORPH_CLOSE, kernel9);
      borderRes = detectBorderFrame(
        cv,
        tracker,
        borderMaskSens,
        adaptiveInkData,
        normData,
        cols,
        rows,
        imgArea,
        maxTilt
      );
    }

    if (borderRes.found && borderRes.corners) {
      const orderedCorners = borderRes.corners;
      const quadAreaRatio =
        polygonArea4(orderedCorners[0], orderedCorners[1], orderedCorners[2], orderedCorners[3]) /
        imgArea;
      if (quadAreaRatio < 0.10) {
        hints.push('Move closer');
      }

      const wTop = dist(orderedCorners[0], orderedCorners[1]);
      const wBottom = dist(orderedCorners[3], orderedCorners[2]);
      const hLeft = dist(orderedCorners[0], orderedCorners[3]);
      const hRight = dist(orderedCorners[1], orderedCorners[2]);
      const tiltW = Math.max(wTop, wBottom) / Math.min(wTop, wBottom);
      const tiltH = Math.max(hLeft, hRight) / Math.min(hLeft, hRight);
      if (tiltW > 1.6 || tiltH > 1.6) {
        hints.push('Tilt less — hold camera parallel to paper');
      }
      if (borderRes.orientationUncertain) {
        hints.push('Shade top-left corner (◤) for instant angle lock');
      }

      const markerCenters = orderedCorners.map((p, idx) => ({
        point: p,
        label: idx === 0 ? 'TL (Mark)' : idx === 1 ? 'TR' : idx === 2 ? 'BR' : 'BL',
        isSquare: idx === 0,
        isDonut: false,
        isCornerMark: idx === 0,
      }));

      return {
        found: true,
        mode: 'border',
        corners: orderedCorners,
        orientationUncertain: borderRes.orientationUncertain,
        confidence: borderRes.confidence,
        hints,
        sharpness: quality.sharpness,
        brightness: quality.brightness,
        candidatesCount: borderRes.contourCandidates,
        isDarkBackground,
        overlay: {
          quadPoints: orderedCorners,
          markerCenters,
          statusText: borderRes.orientationUncertain
            ? 'Box frame locked (testing 4 angles)'
            : 'Box frame locked (TL mark found)',
        },
      };
    }

    // PASS 2 (Strict Legacy Fallback): ○ Donut TL + 3 ● Solid Circles
    let legacyRes = detectLegacyCornerMarkers(
      cv,
      tracker,
      inkMaskClean,
      normData,
      cols,
      rows,
      imgArea,
      maxTilt
    );
    if (!legacyRes.found) {
      legacyRes = detectLegacyCornerMarkers(
        cv,
        tracker,
        binAdaptive,
        normData,
        cols,
        rows,
        imgArea,
        maxTilt
      );
    }

    if (legacyRes.found && legacyRes.corners) {
      const orderedCorners = legacyRes.corners;
      const quadAreaRatio =
        polygonArea4(orderedCorners[0], orderedCorners[1], orderedCorners[2], orderedCorners[3]) /
        imgArea;
      if (quadAreaRatio < 0.08) {
        hints.push('Move closer');
      }

      const wTop = dist(orderedCorners[0], orderedCorners[1]);
      const wBottom = dist(orderedCorners[3], orderedCorners[2]);
      const hLeft = dist(orderedCorners[0], orderedCorners[3]);
      const hRight = dist(orderedCorners[1], orderedCorners[2]);
      const tiltW = Math.max(wTop, wBottom) / Math.min(wTop, wBottom);
      const tiltH = Math.max(hLeft, hRight) / Math.min(hLeft, hRight);
      if (tiltW > 1.6 || tiltH > 1.6) {
        hints.push('Tilt less — hold camera parallel to paper');
      }

      const markerCenters = orderedCorners.map((p, idx) => {
        const isTL = idx === 0;
        return {
          point: p,
          label: isTL
            ? legacyRes.isDonutTL
              ? 'TL (Donut)'
              : 'TL (Square)'
            : idx === 1
              ? 'TR (Circle)'
              : idx === 2
                ? 'BR (Circle)'
                : 'BL (Circle)',
          isSquare: isTL && !legacyRes.isDonutTL,
          isDonut: isTL && legacyRes.isDonutTL,
          isCornerMark: false,
        };
      });

      return {
        found: true,
        mode: 'markers',
        corners: orderedCorners,
        orientationUncertain: legacyRes.orientationUncertain,
        confidence: legacyRes.confidence,
        hints,
        sharpness: quality.sharpness,
        brightness: quality.brightness,
        candidatesCount: legacyRes.candidatesCount,
        isDarkBackground,
        overlay: {
          quadPoints: orderedCorners,
          markerCenters,
          statusText: legacyRes.isDonutTL
            ? 'DrawCode locked (Donut TL found)'
            : 'DrawCode locked (Square TL found)',
        },
      };
    }

    return {
      found: false,
      corners: null,
      orientationUncertain: false,
      confidence: 0,
      hints,
      sharpness: quality.sharpness,
      brightness: quality.brightness,
      candidatesCount: legacyRes.candidatesCount,
      isDarkBackground,
      overlay: {
        statusText: 'Fit drawn box (□ + ◤ TL) inside square',
      },
    };
  });
}
