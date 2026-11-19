export interface LocationGateInfo {
  reason: "location_required" | "out_of_range";
  radiusM: number;
  distanceM?: number | null;
  locationLabel?: string | null;
}

export interface MatchedCandidate {
  codeId?: string;
  title?: string;
  message?: string;
  score: number;
  rotation: number;
  bitmap?: Uint8Array;
  location?: {
    lat?: number;
    lng?: number;
    radiusM?: number;
    distanceM?: number | null;
    locationLabel?: string | null;
  };
}
