import type {
  LocationReverseInput,
  LocationSearchInput,
  LocationSuggestion,
} from "@dropnote/contracts";
import type { GeocoderPort } from "../ports/GeocoderPort";

export class InMemoryGeocoder implements GeocoderPort {
  private suggestions: LocationSuggestion[] = [];
  private reverseLabel: string | null = null;

  seedSuggestions(items: LocationSuggestion[]): void {
    this.suggestions = [...items];
  }

  seedReverseLabel(label: string | null): void {
    this.reverseLabel = label;
  }

  async search(input: LocationSearchInput): Promise<LocationSuggestion[]> {
    const q = input.query.trim().toLowerCase();
    return this.suggestions
      .filter(
        (s) =>
          s.label.toLowerCase().includes(q) || s.subtitle.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }

  async reverse(_input: LocationReverseInput): Promise<string | null> {
    return this.reverseLabel;
  }
}
