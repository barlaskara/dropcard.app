import { CONFIG, type GridSize } from './config.ts';
import type { FindBestMatchResult, MatchScore, StoredDrawCode, SearchOptions } from './types.ts';
import { haversineDistanceMeters } from './geo.ts';
import {
  computeMaxShiftSimilarity,
  prepareBitmap,
  prepareQueryShifts,
  popcnt32,
  type PreparedBitmap,
} from './similarity.ts';
import { rotateBitmap, unpackBitmap, detectGridSize, resampleBitmap } from './bitmap.ts';

const preparedTargetCache = new WeakMap<object, Map<GridSize, PreparedBitmap>>();

function getPreparedTarget(rawTarget: Uint8Array, gridSize: GridSize): PreparedBitmap {
  let byGridSize = preparedTargetCache.get(rawTarget);
  if (!byGridSize) {
    byGridSize = new Map();
    preparedTargetCache.set(rawTarget, byGridSize);
  }

  const cached = byGridSize.get(gridSize);
  if (cached) return cached;

  const targetBitmap = resampleBitmap(rawTarget, gridSize);
  const prepared = (targetBitmap as any).bitRows && (targetBitmap as any).dilated
    ? (targetBitmap as any as PreparedBitmap)
    : prepareBitmap(targetBitmap, gridSize);
  byGridSize.set(gridSize, prepared);
  return prepared;
}

/**
 * Searches stored DrawCodes to find the best match for a query bitmap.
 * Enforces tAccept (0.90) and tMargin (0.12) rules.
 * Automatically resamples stored 64x64 or 128x128 codes to match query resolution.
 * Supports location-based search filtering to shrink the search space and boost accuracy.
 */
export function findBestMatch(
  queryBitmap: Uint8Array,
  storedCodes: StoredDrawCode[],
  orientationUncertain = false,
  searchOptions?: SearchOptions
): FindBestMatchResult {
  if (storedCodes.length === 0) {
    return {
      matched: false,
      bestMatch: null,
      runnerUp: null,
      margin: 0,
      topCandidates: [],
      status: 'no_match',
    };
  }

  const querySize: GridSize = detectGridSize(queryBitmap);
  const unpackedQuery =
    queryBitmap.length === (querySize === 128 ? 2048 : 512)
      ? unpackBitmap(queryBitmap, querySize)
      : queryBitmap;

  // Prepare query orientations
  const queryOrientations: { rotation: number; prep: PreparedBitmap }[] = [
    { rotation: 0, prep: prepareQueryShifts(prepareBitmap(unpackedQuery, querySize)) },
  ];

  if (orientationUncertain) {
    const rotations: (90 | 180 | 270)[] = [90, 180, 270];
    for (const deg of rotations) {
      const rot = rotateBitmap(unpackedQuery, deg, querySize);
      queryOrientations.push({
        rotation: deg,
        prep: prepareQueryShifts(prepareBitmap(rot, querySize)),
      });
    }
  }

  const topCandidates: MatchScore[] = [];

  function insertCandidate(score: MatchScore) {
    let insertIdx = topCandidates.length;
    for (let i = 0; i < topCandidates.length; i++) {
      if (score.score > topCandidates[i]!.score) {
        insertIdx = i;
        break;
      }
    }
    topCandidates.splice(insertIdx, 0, score);
    if (topCandidates.length > 5) {
      topCandidates.pop();
    }
  }

  const nonZeroQueryIndices = queryOrientations.map(({ prep }) => {
    const indices: number[] = [];
    for (let i = 0; i < prep.bitRows.length; i++) {
      if (prep.bitRows[i] !== 0) indices.push(i);
    }
    return indices;
  });

  for (let c = 0; c < storedCodes.length; c++) {
    const code = storedCodes[c];
    if (!code) continue;

    // Location filtering: Shrink search space and discard out-of-region candidates
    let distanceMeters: number | undefined;
    if (searchOptions?.location) {
      if (code.location) {
        distanceMeters = haversineDistanceMeters(searchOptions.location, code.location);
        const maxDist = searchOptions.maxDistanceMeters ?? code.location.radiusMeters;
        if (maxDist !== undefined && distanceMeters > maxDist) {
          // Candidate is outside desired radius: skip to reduce search space and false matches
          continue;
        }
      } else if (searchOptions.filterByLocationOnly) {
        // Skip unlocated global codes if search requested strictly local codes
        continue;
      }
    }

    const variants = code.variants;
    const bitmapsToTest =
      variants && variants.length > 0 && variants[0] !== code.bitmap
        ? [code.bitmap, ...variants]
        : [code.bitmap];

    let codeBestScore = 0;
    let codeBestRotation = 0;
    let codeBestDx = 0;
    let codeBestDy = 0;

    for (let b = 0; b < bitmapsToTest.length; b++) {
      const rawTarget = bitmapsToTest[b];
      if (!rawTarget) continue;
      // Auto-resample target if stored resolution differs from query
      const prepTarget = getPreparedTarget(rawTarget, querySize);
      if (prepTarget.popcnt === 0) continue;

      // Screen every permitted orientation so a rotated match is not discarded early.
      let screenRatio = 0;
      const tDilated = prepTarget.dilated;
      for (let o = 0; o < queryOrientations.length; o++) {
        const item = queryOrientations[o];
        if (!item) continue;
        const queryPrep = item.prep;
        if (queryPrep.popcnt === 0) continue;
        let overlap = 0;
        const indices = nonZeroQueryIndices[o] ?? [];
        for (const idx of indices) {
          overlap += popcnt32((queryPrep.bitRows[idx] ?? 0) & (tDilated[idx] ?? 0));
        }
        screenRatio = Math.max(screenRatio, overlap / queryPrep.popcnt);
      }

      // Pre-screen: skip obvious mismatches before doing the expensive 25-shift search.
      // With the fixed scoring formula (60% exact Dice + 40% dilated), the screening
      // threshold of 0.25 is proportional — a code with <25% one-sided overlap won't
      // reach 0.90 final score even with perfect shift alignment.
      if (screenRatio < 0.25) {
        if (screenRatio > codeBestScore) {
          codeBestScore = screenRatio * 0.5; // deflated — won't meet ACCEPT_THRESHOLD
        }
        continue;
      }

      // Candidate passed screening — evaluate across orientations and shifts
      for (let o = 0; o < queryOrientations.length; o++) {
        const item = queryOrientations[o];
        if (!item) continue;
        const { rotation, prep: queryPrep } = item;
        const res = computeMaxShiftSimilarity(queryPrep, prepTarget);

        if (res.score > codeBestScore) {
          codeBestScore = res.score;
          codeBestRotation = rotation;
          codeBestDx = res.bestDx;
          codeBestDy = res.bestDy;
        }
      }
    }

    if (codeBestScore > 0) {
      insertCandidate({
        codeId: code.id,
        score: codeBestScore,
        payload: code.payload,
        kind: code.kind,
        title: code.title,
        rotation: codeBestRotation,
        dx: codeBestDx,
        dy: codeBestDy,
        distanceMeters,
        location: code.location,
      });
    }
  }

  const bestMatch = topCandidates.length > 0 ? (topCandidates[0] ?? null) : null;
  const runnerUp = topCandidates.length > 1 ? (topCandidates[1] ?? null) : null;
  const margin =
    bestMatch && runnerUp ? bestMatch.score - runnerUp.score : bestMatch ? bestMatch.score : 0;

  let status: 'match' | 'no_match' | 'ambiguous' = 'no_match';
  let matched = false;

  if (bestMatch && bestMatch.score >= CONFIG.ACCEPT_THRESHOLD) {
    if (!runnerUp || margin >= CONFIG.MARGIN_THRESHOLD) {
      status = 'match';
      matched = true;
    } else {
      status = 'ambiguous';
      matched = false;
    }
  }

  return {
    matched,
    bestMatch,
    runnerUp,
    margin,
    topCandidates,
    status,
  };
}
