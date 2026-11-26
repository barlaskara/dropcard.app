import type {
  LocationReverseInput,
  LocationReverseOutput,
  LocationSearchInput,
  LocationSearchOutput,
  NoteClaimInput,
  NoteClaimOutput,
  NoteCreateInput,
  NoteCreateOutput,
  NoteMatchInput,
  NoteMatchOutput,
  NoteUpdateInput,
  NoteUpdateOutput,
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
    notes: {
      create(input: NoteCreateInput): Promise<NoteCreateOutput> {
        return transport.post<NoteCreateOutput>(
          joinUrl(baseUrl, "/api/sparks/create"),
          input as unknown as Record<string, unknown>,
        );
      },
      match(input: NoteMatchInput): Promise<NoteMatchOutput> {
        return transport.post<NoteMatchOutput>(
          joinUrl(baseUrl, "/api/sparks/match"),
          input as unknown as Record<string, unknown>,
        );
      },
      claim(input: NoteClaimInput): Promise<NoteClaimOutput> {
        return transport.post<NoteClaimOutput>(
          joinUrl(baseUrl, "/api/sparks/claim"),
          input as unknown as Record<string, unknown>,
        );
      },
      update(input: NoteUpdateInput): Promise<NoteUpdateOutput> {
        return transport.post<NoteUpdateOutput>(
          joinUrl(baseUrl, "/api/sparks/update"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
  };
}

export type DropNoteApiClient = ReturnType<typeof createApiClient>;
