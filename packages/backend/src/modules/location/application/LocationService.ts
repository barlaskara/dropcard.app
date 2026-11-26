import {
  locationReverseInputSchema,
  locationSearchInputSchema,
  type LocationReverseOutput,
  type LocationSearchOutput,
} from "@dropnote/contracts";
import type { GeocoderPort } from "../ports/GeocoderPort";

export class LocationService {
  constructor(private readonly geocoder: GeocoderPort) {}

  async search(rawInput: unknown): Promise<LocationSearchOutput> {
    const parsed = locationSearchInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { results: [] };
    }
    const results = await this.geocoder.search(parsed.data);
    return { results };
  }

  async reverse(rawInput: unknown): Promise<LocationReverseOutput> {
    const parsed = locationReverseInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { label: null };
    }
    const label = await this.geocoder.reverse(parsed.data);
    return { label };
  }
}
