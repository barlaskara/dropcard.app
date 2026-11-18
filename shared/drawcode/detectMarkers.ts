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
 * Samples edge-margin clearance (middle 56% of each edge) between the 4 corner markers.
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
 * Detects 4-corner marker slips:
 * - Top-Left Anchor: Hollow Donut (○) or Filled Square (■)
 * - Other 3 Corners: Solid Circles / Dots (●)
 *
 * Uses white-halo isolation, local ink contrast, edge-margin clearance, and inner doodle
 * verification so inner doodle strokes or tiny outside specks cannot falsely lock as corners.
 */
function detectCornerMarkers(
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
  const minMarkerArea = Math.max(36, imgArea * 0.00028);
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

  candidates.sort((a, b) => b.rankScore - a.rankScore);
  const pool = candidates.slice(0, 18);
  const poolLen = pool.length;

  let bestQuad: [Point, Point, Point, Point] | null = null;
  let bestTLIndex = 0;
  let bestIsDonut = false;
  let bestUncertain = false;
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
          if (diamRatio < 0.038 || diamRatio > 0.26) continue;

          let tlIdx = 0;
          let isDonutTL = false;
          let uncertain = false;

          if (donutCount === 1) {
            isDonutTL = true;
            uncertain = false;
            for (let idx = 0; idx < 4; idx++) {
              if (ord[idx].isDonut) {
                tlIdx = idx;
                break;
              }
            }
          } else if (donutCount === 0 && squareCount === 1) {
            isDonutTL = false;
            uncertain = false;
            for (let idx = 0; idx < 4; idx++) {
              if (ord[idx].isSquare && !ord[idx].isCircle) {
                tlIdx = idx;
                break;
              }
            }
          } else {
            // Anchor ambiguous or not found (e.g. 4 hand-drawn dots or rounded corners)
            // Allow quad detection with orientationUncertain = true so downstream can test 4 rotations
            isDonutTL = donutCount > 0;
            uncertain = true;
            let minCirc = 999;
            for (let idx = 0; idx < 4; idx++) {
              if (ord[idx].circularity < minCirc) {
                minCirc = ord[idx].circularity;
                tlIdx = idx;
              }
            }
          }

          // The 3 non-TL markers should be consistent solid circles (allow slight pen specular glare <= 0.46)
          let minSolidA = Infinity;
          let maxSolidA = 0;
          let solidCount = 0;
          for (let idx = 0; idx < 4; idx++) {
            if (idx === tlIdx) continue;
            const ca = ord[idx].area;
            if (ca < minSolidA) minSolidA = ca;
            if (ca > maxSolidA) maxSolidA = ca;
            if (!ord[idx].isDonut && ord[idx].coreRingRatio < 0.46) solidCount++;
          }
          const solidConsistency = maxSolidA > 0 ? minSolidA / maxSolidA : 0;
          const minRequiredSolids = uncertain ? 2 : (donutCount === 1 || squareCount === 1 ? 2 : 3);
          if (solidConsistency < 0.16 || solidCount < minRequiredSolids) continue;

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
            (isDonutTL && !uncertain ? 0.14 : (!uncertain ? 0.08 : 0.04));

          if (quadScore > bestConfidence) {
            bestConfidence = quadScore;
            bestQuad = [p0, p1, p2, p3];
            bestTLIndex = tlIdx;
            bestIsDonut = isDonutTL;
            bestUncertain = uncertain;
          }
        }
      }
    }
  }

  if (!bestQuad || bestConfidence < 0.38) {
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
    orientationUncertain: bestUncertain,
    candidatesCount: candidates.length,
  };
}

/**
 * 4-Corner Marker DrawCode detector:
 * - Top-Left Anchor: Hollow Donut (○) or Filled Square (■)
 * - Other 3 Corners: Solid Dots / Circles (●)
 *
 * Uses center-region substrate polarity detection, dark-ink Otsu intersection (suppressing
 * notebook lines & uniform desk backgrounds) with pure local adaptive fallback for faint pencil
 * or shadows, and strict halo/edge/inner-ink geometry checks.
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

    // Measure substrate polarity in the CENTER 50% of the viewfinder (where the slip sits)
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

    const maxTilt = CONFIG.MAX_TILT_RATIO || 2.2;

    // Pass 1: Clean dark-ink mask (suppresses faint notebook grids & dark desk shadows)
    let markerRes = detectCornerMarkers(
      cv,
      tracker,
      inkMaskClean,
      normData,
      cols,
      rows,
      imgArea,
      maxTilt
    );

    // Pass 2: Pure local adaptive fallback (handles faint pencil or heavy shadow gradients)
    if (!markerRes.found) {
      markerRes = detectCornerMarkers(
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

    if (markerRes.found && markerRes.corners) {
      const orderedCorners = markerRes.corners;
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
            ? markerRes.orientationUncertain
              ? 'TL (Uncertain)'
              : markerRes.isDonutTL
                ? 'TL (Donut)'
                : 'TL (Square)'
            : idx === 1
              ? 'TR (Circle)'
              : idx === 2
                ? 'BR (Circle)'
                : 'BL (Circle)',
          isSquare: isTL && !markerRes.isDonutTL && !markerRes.orientationUncertain,
          isDonut: isTL && markerRes.isDonutTL && !markerRes.orientationUncertain,
          isCornerMark: false,
        };
      });

      const statusText = markerRes.orientationUncertain
        ? 'DrawCode locked (testing 4 angles)'
        : markerRes.isDonutTL
          ? 'DrawCode locked (Donut TL found)'
          : 'DrawCode locked (Square TL found)';

      return {
        found: true,
        mode: 'markers',
        corners: orderedCorners,
        orientationUncertain: markerRes.orientationUncertain,
        confidence: markerRes.confidence,
        hints,
        sharpness: quality.sharpness,
        brightness: quality.brightness,
        candidatesCount: markerRes.candidatesCount,
        isDarkBackground,
        overlay: {
          quadPoints: orderedCorners,
          markerCenters,
          statusText,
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
      candidatesCount: markerRes.candidatesCount,
      isDarkBackground,
      overlay: {
        statusText: 'Fit all 4 corner markers (○ + 3 ●) inside square',
      },
    };
  });
}
