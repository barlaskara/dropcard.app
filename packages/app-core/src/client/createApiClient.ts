import type {
  AccountDeleteInput,
  AccountDeleteOutput,
  ChatGetInput,
  ChatGetOutput,
  ChatListInput,
  ChatListOutput,
  ChatSendInput,
  ChatSendOutput,
  DeviceBindInput,
  DeviceBindOutput,
  DeviceChallengeInput,
  DeviceChallengeOutput,
  DeviceDeleteInput,
  DeviceDeleteOutput,
  DeviceIdentityOutput,
  DeviceLogoutOutput,
  DeviceRegisterInput,
  DeviceRegisterOutput,
  DeviceVerifyInput,
  DeviceVerifyOutput,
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
    chats: {
      list(input: ChatListInput = {}): Promise<ChatListOutput> {
        return transport.post<ChatListOutput>(
          joinUrl(baseUrl, "/api/chats/list"),
          input as unknown as Record<string, unknown>,
        );
      },
      get(input: ChatGetInput): Promise<ChatGetOutput> {
        return transport.post<ChatGetOutput>(
          joinUrl(baseUrl, "/api/chats/get"),
          input as unknown as Record<string, unknown>,
        );
      },
      send(input: ChatSendInput): Promise<ChatSendOutput> {
        return transport.post<ChatSendOutput>(
          joinUrl(baseUrl, "/api/chats/send"),
          input as unknown as Record<string, unknown>,
        );
      },
      bind(input: DeviceBindInput = {}): Promise<DeviceBindOutput> {
        return transport.post<DeviceBindOutput>(
          joinUrl(baseUrl, "/api/chats/bind"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
    identity: {
      get(): Promise<DeviceIdentityOutput> {
        return transport.post<DeviceIdentityOutput>(joinUrl(baseUrl, "/api/device/identity"), {});
      },
      register(input: DeviceRegisterInput): Promise<DeviceRegisterOutput> {
        return transport.post<DeviceRegisterOutput>(
          joinUrl(baseUrl, "/api/device/register"),
          input as unknown as Record<string, unknown>,
        );
      },
      challenge(input: DeviceChallengeInput): Promise<DeviceChallengeOutput> {
        return transport.post<DeviceChallengeOutput>(
          joinUrl(baseUrl, "/api/device/challenge"),
          input as unknown as Record<string, unknown>,
        );
      },
      verify(input: DeviceVerifyInput): Promise<DeviceVerifyOutput> {
        return transport.post<DeviceVerifyOutput>(
          joinUrl(baseUrl, "/api/device/verify"),
          input as unknown as Record<string, unknown>,
        );
      },
      logoutSession(): Promise<DeviceLogoutOutput> {
        return transport.post<DeviceLogoutOutput>(
          joinUrl(baseUrl, "/api/device/logout-session"),
          {},
        );
      },
      deleteDevice(input: DeviceDeleteInput): Promise<DeviceDeleteOutput> {
        return transport.post<DeviceDeleteOutput>(
          joinUrl(baseUrl, "/api/device/delete"),
          input as unknown as Record<string, unknown>,
        );
      },
      deleteAccount(input: AccountDeleteInput): Promise<AccountDeleteOutput> {
        return transport.post<AccountDeleteOutput>(
          joinUrl(baseUrl, "/api/account/delete"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
  };
}

export type DropNoteApiClient = ReturnType<typeof createApiClient>;
