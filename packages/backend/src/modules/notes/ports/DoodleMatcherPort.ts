import {
  checkDuplicateWithLocation as syncCheckDuplicateWithLocation,
  findBestMatch as syncFindBestMatch,
  type DrawCodeLocation,
  type FindBestMatchResult,
  type SearchOptions,
  type StoredDrawCode,
} from "@dropnote/vision-core";

export type DuplicateCheckResult = ReturnType<typeof syncCheckDuplicateWithLocation>;

export interface DoodleMatcherPort {
  findBestMatch(
    queryBitmap: Uint8Array,
    storedCodes: StoredDrawCode[],
    orientationUncertain?: boolean,
    searchOptions?: SearchOptions,
  ): Promise<FindBestMatchResult>;
  checkDuplicateWithLocation(
    candidateBitmap: Uint8Array,
    existingCodes: StoredDrawCode[],
    candidateLocation?: DrawCodeLocation,
  ): Promise<DuplicateCheckResult>;
  dispose?(): Promise<void>;
}

export class SyncDoodleMatcher implements DoodleMatcherPort {
  async findBestMatch(
    queryBitmap: Uint8Array,
    storedCodes: StoredDrawCode[],
    orientationUncertain = false,
    searchOptions?: SearchOptions,
  ): Promise<FindBestMatchResult> {
    return syncFindBestMatch(queryBitmap, storedCodes, orientationUncertain, searchOptions);
  }

  async checkDuplicateWithLocation(
    candidateBitmap: Uint8Array,
    existingCodes: StoredDrawCode[],
    candidateLocation?: DrawCodeLocation,
  ): Promise<DuplicateCheckResult> {
    return syncCheckDuplicateWithLocation(candidateBitmap, existingCodes, candidateLocation);
  }
}
