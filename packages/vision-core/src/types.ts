export interface Point {
  x: number;
  y: number;
}

export type CornerRole = 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left';

export interface MarkerCandidate {
  center: Point;
  area: number;
  perimeter: number;
  aspectRatio: number;
  circularity: number;
  solidity: number;
  isSquare: boolean;
  isCircle: boolean;
  isDonut?: boolean;
  haloClearance?: number;
  boxPoints?: Point[];
}

export type CornerQuad = [Point, Point, Point, Point]; // TL, TR, BR, BL

export interface DetectionDiagnostics {
  stage: 'quality' | 'threshold' | 'candidates' | 'quad_search' | 'complete';
  rawContoursCount: number;
  candidatesCount: number;
  quadsEvaluated: number;
  rejectionReason?: string;
  isDarkBackground?: boolean;
}

export interface MarkerDetectionResult {
  found: boolean;
  /** Detection mode ('markers' = 4-corner Donut/Square TL + 3 solid dots) */
  mode?: 'markers';
  // 4 corners ordered clockwise: [Top-Left, Top-Right, Bottom-Right, Bottom-Left]
  corners: [Point, Point, Point, Point] | null;
  orientationUncertain: boolean;
  confidence: number; // 0 to 1
  hints: string[];
  sharpness: number;
  brightness: number;
  candidatesCount: number;
  isDarkBackground?: boolean;
  diagnostics?: DetectionDiagnostics;
  // Overlay metadata for debug and UI rendering
  overlay?: {
    quadPoints?: Point[];
    markerCenters?: {
      point: Point;
      label: string;
      isSquare: boolean;
      isDonut?: boolean;
      isCornerMark?: boolean;
    }[];
    statusText?: string;
  };
}

export type GridSize = 64 | 128;

export interface NormalizationResult {
  success: boolean;
  bitmap?: Uint8Array; // binary (4096 bytes for 64x64 or 16384 bytes for 128x128 with values 0 or 1)
  unpacked?: Uint8Array; // alias for bitmap
  packed?: Uint8Array; // packed bits (512 bytes for 64x64 or 2048 bytes for 128x128)
  gridSize?: GridSize;
  inkRatio?: number;
  sharpness?: number; // Laplacian sharpness variance score
  error?: string;
}

export interface LuckyFrameCandidate {
  index: number;
  sharpness: number;
  bitmap: Uint8Array;
  packed: Uint8Array;
  inkRatio: number;
}

export interface BurstNormalizationResult {
  success: boolean;
  bestBitmap?: Uint8Array;
  consensusBitmap?: Uint8Array;
  candidatesCount: number;
  bestSharpness?: number;
  gridSize?: GridSize;
  error?: string;
}

export interface DrawCodeLocation {
  latitude: number;
  longitude: number;
  radiusMeters?: number; // e.g. 5000 (5km) default search/validity radius
  name?: string; // Optional place name e.g. "Paris Office", "Central Park"
  accuracyMeters?: number; // GPS accuracy if recorded
}

export interface StoredDrawCode {
  id: string;
  title?: string;
  grid_size?: GridSize; // 64 (default for legacy) or 128
  bitmap: Uint8Array; // 512 bytes (64x64) or 2048 bytes (128x128) packed
  variants?: Uint8Array[]; // registration scans
  payload: string;
  kind: 'url' | 'text';
  scan_count: number;
  location?: DrawCodeLocation; // Geolocation metadata for spatial search & duplicate filtering
  created_at: string;
  updated_at: string;
}

export interface MatchScore {
  codeId: string;
  score: number;
  payload: string;
  kind: 'url' | 'text';
  title?: string;
  rotation: number;
  dx: number;
  dy: number;
  distanceMeters?: number; // Distance in meters from query location if available
  location?: DrawCodeLocation;
}

export interface SearchOptions {
  location?: DrawCodeLocation;
  maxDistanceMeters?: number;
  filterByLocationOnly?: boolean; // When true, ignore codes outside maxDistanceMeters
}

export interface FindBestMatchResult {
  matched: boolean;
  bestMatch: MatchScore | null;
  runnerUp: MatchScore | null;
  margin: number;
  topCandidates: MatchScore[];
  status: 'match' | 'no_match' | 'ambiguous';
}

export interface DrawCodeRecord {
  id: string;
  title?: string;
  bitmap: Uint8Array;
  variants?: Uint8Array[];
  payload: string;
  kind: 'drop' | 'contact' | 'text' | 'url';
  created_at: string;
}

export interface SimilarityResult {
  score: number;
  hammingDistance: number;
  bestRotation: 0 | 90 | 180 | 270;
  dx: number;
  dy: number;
}
