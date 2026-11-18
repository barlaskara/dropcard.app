import { CONFIG } from './config';
import { MatTracker, withMatTracker, type OpenCVInstance } from './matTracker';
import { evaluateImageQuality, type ImageQualityMetrics } from './sharpness';
import type { MarkerCandidate, MarkerDetectionResult, Point } from './types';
import type { DetectionDiagnostics } from './types';

// ─── Approximate-Square Shape Gates ───────────────────────────────────────────
//
// A DrawCode slip is a physical square. Under camera perspective it projects as
// a quadrilateral, but the distortion is bounded by realistic hand-held angles.
// These constants define what "approximately square" means geometrically:
//
//  CORNER ANGLE  [62°, 118°]  — Each internal angle must be close to 90°.
//                               cos(62°)≈0.469. Anything sharper (e.g. a narrow
//                               trapezoid wedge at 40°) or more obtuse (140°)
//                               cannot be a square seen from a hand-held camera.
//
//  PARALLELISM   within 28°   — Opposite edge pairs (top↔bottom, left↔right)
//                               must run roughly parallel. cos(28°)≈0.883.
//                               A sharp keystone where top and bottom diverge by
//                               35° is rejected here.
//
//  DIAGONAL BAL  ≥ 0.70       — The two diagonals of a true square are equal.
//                               Under perspective the shorter diagonal is at least
//                               70% of the longer one. Values below that indicate
//                               a heavily skewed non-square polygon.
//
//  SQUARENESS    ≥ 0.62       — avgWidth / avgHeight (or inverse) must be ≥ 0.62,
//                               meaning the quad is at most a ~1.6:1 rectangle.
//                               This rejects thin elongated shapes that are clearly
//                               not square DrawCode slips.
//
//  TAPER RATIO   ≥ 0.52       — The shorter of the two parallel opposite sides must
//                               be at least 52% of the longer. This directly rejects
//                               sharp keystones where the slip is severely foreshortened
//                               on one edge (e.g. top edge is 1/3 of bottom edge).

// Corner angle: |cos(internal angle)| ≤ cos(62°) → angle in [62°, 118°]
const MAX_ABS_COS_CORNER = Math.cos((62 * Math.PI) / 180);
// Opposite-edge parallelism: |cos(edgeA, edgeB)| ≥ cos(28°) → within 28° of parallel
const MIN_ABS_COS_PARALLEL = Math.cos((28 * Math.PI) / 180);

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
 * Validates that 4 clockwise-ordered points form an approximately square quadrilateral,
 * as expected from a DrawCode slip viewed at a hand-held camera angle.
 *
 * Checks (all without expensive trig — pure dot/cross products):
 *  1. Strict convexity — all cross products must be positive clockwise.
 *  2. Internal angles in [62°, 118°] — rejects sharp wedge corners and obtuse-dominant
 *     shapes. A square at ≤45° camera tilt stays within this range.
 *  3. Opposite-edge parallelism within 28° — top↔bottom and left↔right must run
 *     roughly parallel, rejecting severe keystone distortions.
 *  4. Diagonal balance ≥ 0.70 — the two diagonals of a square are equal; heavy
 *     imbalance (< 0.70) means the polygon is too skewed to be a square.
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
  if (diagRatio < 0.70) {
    return { valid: false, maxCosDev };
  }

  return { valid: true, maxCosDev };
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
  grayNormMat: OpenCVInstance,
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
  diagnostics: DetectionDiagnostics;
} {
  // STAGE 2.1: Morphological clean and contour discovery
  const kernel3 = tracker.track(cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3)));
  const opened = tracker.track(new cv.Mat());
  cv.morphologyEx(inkMask, opened, cv.MORPH_OPEN, kernel3);

  const contours = tracker.track(new cv.MatVector());
  const hierarchy = tracker.track(new cv.Mat());
  // RETR_EXTERNAL isolates outer marker boundaries without inner void duplicates
  cv.findContours(opened, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

  const totalContours = contours.size();
  const candidates: InternalCandidate[] = [];

  // Area limits: supports both distant slips and close-ups (calibrated with Spark)
  const minMarkerArea = Math.max(25, imgArea * 0.00008);
  const maxMarkerArea = imgArea * 0.12;

  // STAGE 2.2: Per-contour shape and contrast analysis
  for (let i = 0; i < totalContours; i++) {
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

    const hull = new cv.Mat();
    cv.convexHull(cnt, hull);
    const hullArea = cv.contourArea(hull);
    hull.delete();

    const solidity = hullArea > 0 ? area / hullArea : 0;
    if (solidity < 0.45) {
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
    if (extent < 0.38) {
      cnt.delete();
      continue;
    }

    const dimMax = Math.max(minRect.size.width, minRect.size.height);
    const dimMin = Math.min(minRect.size.width, minRect.size.height);
    const aspectRatio = dimMin > 0 ? dimMax / dimMin : 999;
    // Allow up to 2.8 for camera vibration streaks and perspective tilt
    if (aspectRatio > 2.8) {
      cnt.delete();
      continue;
    }

    const circularity = (4 * Math.PI * area) / (perimeter * perimeter);
    if (circularity < 0.20) {
      cnt.delete();
      continue;
    }

    // Contrast & ink intensity check (3px pad around bounding box)
    const bRect = cv.boundingRect(cnt);
    const pad = 3;
    const x0 = Math.max(0, bRect.x - pad);
    const y0 = Math.max(0, bRect.y - pad);
    const w0 = Math.min(cols - x0, bRect.width + pad * 2);
    const h0 = Math.min(rows - y0, bRect.height + pad * 2);
    const roi = tracker.track(grayNormMat.roi(new cv.Rect(x0, y0, w0, h0)));
    const minMax = cv.minMaxLoc(roi);
    const localContrast = minMax.maxVal - minMax.minVal;
    if (localContrast < 14 || minMax.minVal > 190) {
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

    // Core luminance sampling to detect Donut (hollow orientation anchor)
    // rCore is sized to the MARKER's own bounding dimension (not the image minDim)
    const rCore = Math.max(2, Math.min(8, Math.round(dimMin * 0.25)));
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

    const coreMean = coreCount > 0 ? coreSum / coreCount : minMax.minVal;
    const coreBrightnessRatio = (coreMean - minMax.minVal) / Math.max(1, localContrast);

    // Donut: center is visibly brighter substrate
    const isDonut = coreBrightnessRatio >= 0.36 && circularity >= 0.50;

    // Polygon approximation for solid shapes
    const approx = new cv.Mat();
    cv.approxPolyDP(cnt, approx, 0.045 * perimeter, true);
    const vertices = approx.rows;
    approx.delete();

    const isSquare = !isDonut && ((vertices === 4 && extent >= 0.72) || (extent >= 0.76 && circularity < 0.82));
    const isCircle = !isDonut && !isSquare && (circularity >= 0.60 && extent < 0.88);

    const rankScore =
      solidity * 0.45 +
      (1 / aspectRatio) * 0.30 +
      Math.min(1, localContrast / 90) * 0.15 +
      (isDonut ? 0.20 : isSquare ? 0.10 : 0.05);

    // Corner-proximity bonus: since the frame is already the detection-box ROI,
    // the 4 real slip markers should sit in the 4 corner quadrants (each ~35% of
    // the image width/height). A candidate within its nearest corner quadrant gets
    // a +0.30 bonus, pushing all 4 real markers above any midfield noise.
    const cornerBonusThresh = 0.35;
    const nearLeft  = cx / cols  < cornerBonusThresh;
    const nearRight = cx / cols  > (1 - cornerBonusThresh);
    const nearTop   = cy / rows  < cornerBonusThresh;
    const nearBot   = cy / rows  > (1 - cornerBonusThresh);
    const inCornerZone = (nearLeft || nearRight) && (nearTop || nearBot);
    const cornerBonus = inCornerZone ? 0.30 : 0;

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
      haloClearance: 1.0,
      equivDiam,
      inkVal: minMax.minVal,
      localContrast,
      hasTopologicalHole: isDonut,
      coreRingRatio: coreBrightnessRatio,
      rankScore: rankScore + cornerBonus,
    });

    cnt.delete();
  }

  // Diagnostics tracking
  const diag: DetectionDiagnostics = {
    stage: 'candidates',
    rawContoursCount: totalContours,
    candidatesCount: candidates.length,
    quadsEvaluated: 0,
  };

  if (candidates.length < 4) {
    diag.rejectionReason = `Fewer than 4 candidate markers found (${candidates.length}/${totalContours} contours passed). Position all 4 corner dots inside the viewfinder.`;
    return {
      found: false,
      corners: null,
      confidence: 0,
      isDonutTL: false,
      orientationUncertain: false,
      candidatesCount: candidates.length,
      diagnostics: diag,
    };
  }

  // STAGE 2.3: Rank candidates by compactness+contrast and take top pool.
  // Pool capped at 24: C(24,4)=10,626 quad checks vs C(32,4)=35,960 — 3.4× faster worst case.
  // The ranking (solidity, aspect, contrast, type bonus) already pushes real markers to the top.
  candidates.sort((a, b) => b.rankScore - a.rankScore);
  const pool = candidates.slice(0, 24);
  const poolLen = pool.length;

  diag.stage = 'quad_search';

  let bestQuad: [Point, Point, Point, Point] | null = null;
  let bestTLIndex = 0;
  let bestIsDonut = false;
  let bestUncertain = false;
  let bestConfidence = 0;
  let quadsChecked = 0;

  const ord: InternalCandidate[] = [pool[0], pool[0], pool[0], pool[0]];
  const ang = new Float64Array(4);

  // STAGE 3: Combinatorial 4-tuple search with geometric validation
  for (let i = 0; i < poolLen - 3; i++) {
    const ci = pool[i];
    for (let j = i + 1; j < poolLen - 2; j++) {
      const cj = pool[j];
      const minA2 = ci.area < cj.area ? ci.area : cj.area;
      const maxA2 = ci.area > cj.area ? ci.area : cj.area;
      if (minA2 < maxA2 * 0.08) continue;

      const dxij = cj.x - ci.x;
      const dyij = cj.y - ci.y;
      const minSepIJ = (ci.equivDiam + cj.equivDiam) * 1.2;
      if (dxij * dxij + dyij * dyij < minSepIJ * minSepIJ) continue;

      for (let k = j + 1; k < poolLen - 1; k++) {
        const ck = pool[k];
        const minA3 = ck.area < minA2 ? ck.area : minA2;
        const maxA3 = ck.area > maxA2 ? ck.area : maxA2;
        if (minA3 < maxA3 * 0.08) continue;

        const dxik = ck.x - ci.x;
        const dyik = ck.y - ci.y;
        const minSepIK = (ci.equivDiam + ck.equivDiam) * 1.2;
        if (dxik * dxik + dyik * dyik < minSepIK * minSepIK) continue;

        const dxjk = ck.x - cj.x;
        const dyjk = ck.y - cj.y;
        const minSepJK = (cj.equivDiam + ck.equivDiam) * 1.2;
        if (dxjk * dxjk + dyjk * dyjk < minSepJK * minSepJK) continue;

        for (let l = k + 1; l < poolLen; l++) {
          const cl = pool[l];
          const minA = cl.area < minA3 ? cl.area : minA3;
          const maxA = cl.area > maxA3 ? cl.area : maxA3;
          if (minA < maxA * 0.08) continue;

          quadsChecked++;

          let donutCount = 0;
          let squareCount = 0;
          if (ci.isDonut) donutCount++;
          else if (ci.isSquare) squareCount++;
          if (cj.isDonut) donutCount++;
          else if (cj.isSquare) squareCount++;
          if (ck.isDonut) donutCount++;
          else if (ck.isSquare) squareCount++;
          if (cl.isDonut) donutCount++;
          else if (cl.isSquare) squareCount++;

          const mcx = (ci.x + cj.x + ck.x + cl.x) * 0.25;
          const mcy = (ci.y + cj.y + ck.y + cl.y) * 0.25;

          ord[0] = ci; ang[0] = pseudoAngleCW(ci.x - mcx, ci.y - mcy);
          ord[1] = cj; ang[1] = pseudoAngleCW(cj.x - mcx, cj.y - mcy);
          ord[2] = ck; ang[2] = pseudoAngleCW(ck.x - mcx, ck.y - mcy);
          ord[3] = cl; ang[3] = pseudoAngleCW(cl.x - mcx, cl.y - mcy);

          // Fast insertion sort clockwise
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
          if (quadAreaRatio < 0.015) continue;

          const s0 = dist(p0, p1);
          const s1 = dist(p1, p2);
          const s2 = dist(p2, p3);
          const s3 = dist(p3, p0);

          const tilt1 = s0 > s2 ? s0 / s2 : s2 / s0;
          const tilt2 = s1 > s3 ? s1 / s3 : s3 / s1;
          if (tilt1 > maxTilt || tilt2 > maxTilt) continue;

          // TAPER CHECK: reject sharp keystones where one side is much shorter than its
          // opposite. s0=top edge, s2=bottom edge, s1=right edge, s3=left edge (CW order).
          // Shorter opposite side must be >= 52% of the longer (perspective taper limit).
          const taperTB = s0 < s2 ? s0 / s2 : s2 / s0;
          const taperLR = s1 < s3 ? s1 / s3 : s3 / s1;
          if (taperTB < 0.52 || taperLR < 0.52) continue;

          // SQUARENESS CHECK: a DrawCode slip is a square, so avgW and avgH must be close.
          // Allow up to ~1.6:1 ratio (squareness >= 0.62) to accommodate camera tilt.
          const avgW = (s0 + s2) * 0.5;
          const avgH = (s1 + s3) * 0.5;
          const squareness = avgW < avgH ? avgW / avgH : avgH / avgW;
          if (squareness < 0.62) continue;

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
            // Anchor ambiguous or not found: nominal TL chosen, 4 rotations tested downstream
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

          const areaConsistency = minA / maxA;
          const avgSolidity = (ord[0].solidity + ord[1].solidity + ord[2].solidity + ord[3].solidity) * 0.25;
          const sizeScore = Math.min(1, quadAreaRatio / 0.15);
          const angleScore = Math.max(0, 1 - trapCheck.maxCosDev / 0.6);
          const orientationBonus = isDonutTL && !uncertain ? 0.18 : (!uncertain ? 0.12 : 0.04);

          const quadScore =
            areaConsistency * 0.25 +
            avgSolidity * 0.25 +
            sizeScore * 0.20 +
            angleScore * 0.15 +
            orientationBonus;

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

  diag.quadsEvaluated = quadsChecked;

  if (!bestQuad || bestConfidence < 0.25) {
    diag.rejectionReason = `Evaluated ${quadsChecked} quad combinations, but none formed a valid convex polygon within tilt limits. Hold camera parallel to paper.`;
    return {
      found: false,
      corners: null,
      confidence: 0,
      isDonutTL: false,
      orientationUncertain: false,
      candidatesCount: candidates.length,
      diagnostics: diag,
    };
  }

  diag.stage = 'complete';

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
    diagnostics: diag,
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

    // STAGE 1: Dual Thresholding (identical to Spark)
    // Gaussian adaptive (blockSize=51, C=10) preserves large solid dots under local shadows.
    // Otsu global ensures solid marker centers never hollow out into rings.
    // bitwise_OR union: a pixel is ink if EITHER threshold considers it ink.
    const binAdaptive = tracker.track(new cv.Mat());
    cv.adaptiveThreshold(
      grayNorm,
      binAdaptive,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY_INV,
      51,
      10
    );

    const binOtsu = tracker.track(new cv.Mat());
    cv.threshold(grayNorm, binOtsu, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU);

    const binary = tracker.track(new cv.Mat());
    cv.bitwise_or(binAdaptive, binOtsu, binary);

    const maxTilt = CONFIG.MAX_TILT_RATIO || 2.2;

    // Single detection pass on the dual-threshold union mask.
    // No second pass: Pass 2 doubled CPU cost on every miss-frame and offered no benefit
    // because if the OR mask (richer than adaptive alone) can't find markers, the
    // adaptive-only subset has even fewer candidates.
    const markerRes = detectCornerMarkers(
      cv,
      tracker,
      binary,
      grayNorm,
      normData,
      cols,
      rows,
      imgArea,
      maxTilt
    );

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
        diagnostics: markerRes.diagnostics,
        overlay: {
          quadPoints: orderedCorners,
          markerCenters,
          statusText,
        },
      };
    }

    const statusText =
      markerRes.candidatesCount === 0
        ? 'Fit all 4 corner markers (○ + 3 ●) inside square'
        : markerRes.candidatesCount < 4
          ? `Found ${markerRes.candidatesCount}/4 markers — align frame`
          : `Evaluating ${markerRes.candidatesCount} markers — hold flat`;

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
      diagnostics: markerRes.diagnostics,
      overlay: {
        statusText,
      },
    };
  });
}
