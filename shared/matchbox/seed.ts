import type { AppState, MatchPool } from "./types";

export const OPEN_POOL: MatchPool = {
  id: "open",
  name: "Open · nearby",
  kind: "gps",
  blurb: "Everyone sharing presence within your nearby radius.",
  hostedByMe: false,
  active: true,
  createdAt: 0,
};

export const LEGACY_SAMPLE_POOL_IDS = new Set(["cafe-linden", "folk-meadow", "uni-quad"]);

export function createInitialState(theme: AppState["theme"] = "playful"): AppState {
  return {
    version: 1,
    blocked: [],
    reports: [],
    theme,
    onboarded: false,
    identity: null,
    presence: {
      pool: "open",
      joinedSpaceIds: ["open"],
      activeSpaceIds: ["open"],
      view: "auto",
      caption: "",
      anonymity: 0.35,
      showPhoto: false,
      checkedInAt: 0,
    },
    pools: [{ ...OPEN_POOL }],
    peers: [],
    waves: [],
    matches: [],
    redeemedOfferKeys: [],
  };
}
