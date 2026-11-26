import type {
  LocationReverseInput,
  LocationSearchInput,
  LocationSuggestion,
} from "@dropnote/contracts";

export interface GeocoderPort {
  search(input: LocationSearchInput): Promise<LocationSuggestion[]>;
  reverse(input: LocationReverseInput): Promise<string | null>;
}
