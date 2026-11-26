import type {
  LocationReverseInput,
  LocationReverseOutput,
  LocationSearchInput,
  LocationSearchOutput,
} from "@dropnote/contracts";
import type { HttpTransport } from "../ports/platform";

export interface ApiClientOptions {
  transport: HttpTransport;
  baseUrl?: string;
}

function joinUrl(baseUrl: string, path: string): string {
  if (!baseUrl) return path;
  return `${baseUrl.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

export function createApiClient(options: ApiClientOptions) {
  const { transport, baseUrl = "" } = options;

  return {
    location: {
      search(input: LocationSearchInput): Promise<LocationSearchOutput> {
        return transport.get<LocationSearchOutput>(joinUrl(baseUrl, "/api/location/search"), {
          query: input.query,
          biasLat: input.biasLat,
          biasLng: input.biasLng,
        });
      },
      reverse(input: LocationReverseInput): Promise<LocationReverseOutput> {
        return transport.get<LocationReverseOutput>(joinUrl(baseUrl, "/api/location/reverse"), {
          lat: input.lat,
          lng: input.lng,
        });
      },
    },
  };
}

export type DropNoteApiClient = ReturnType<typeof createApiClient>;
