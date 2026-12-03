import { z } from "zod";
import {
  authConfigOutputSchema,
  authSessionOutputSchema,
} from "../auth/schemas";
import {
  chatGetInputSchema,
  chatGetOutputSchema,
  chatListInputSchema,
  chatListOutputSchema,
  chatPollInputSchema,
  chatPollOutputSchema,
  chatRenameInputSchema,
  chatRenameOutputSchema,
  chatSendInputSchema,
  chatSendOutputSchema,
} from "../chats/schemas";
import {
  chatLeaveInputSchema,
  chatLeaveOutputSchema,
  safetyBlockInputSchema,
  safetyBlockOutputSchema,
  safetyBlocksListOutputSchema,
  safetyReportInputSchema,
  safetyReportOutputSchema,
  safetyUnblockInputSchema,
  safetyUnblockOutputSchema,
} from "../safety/schemas";
import {
  contactKeepInputSchema,
  contactKeepOutputSchema,
  contactListRequestsInputSchema,
  contactListRequestsOutputSchema,
  contactMyCodeInputSchema,
  contactMyCodeOutputSchema,
  contactRemoveInputSchema,
  contactRemoveOutputSchema,
  contactRequestInputSchema,
  contactRequestOutputSchema,
  contactResolveInputSchema,
  contactResolveOutputSchema,
  contactRespondInputSchema,
  contactRespondOutputSchema,
} from "../contacts/schemas";
import {
  accountDeleteInputSchema,
  accountDeleteOutputSchema,
  deviceBindInputSchema,
  deviceBindOutputSchema,
  deviceChallengeInputSchema,
  deviceChallengeOutputSchema,
  deviceDeleteInputSchema,
  deviceDeleteOutputSchema,
  deviceIdentityOutputSchema,
  deviceLogoutOutputSchema,
  deviceRegisterInputSchema,
  deviceRegisterOutputSchema,
  deviceVerifyInputSchema,
  deviceVerifyOutputSchema,
} from "../identity/schemas";
import {
  locationReverseInputSchema,
  locationReverseOutputSchema,
  locationSearchInputSchema,
  locationSearchOutputSchema,
} from "../location/schemas";
import {
  noteClaimInputSchema,
  noteClaimOutputSchema,
  noteCreateInputSchema,
  noteCreateOutputSchema,
  noteMatchInputSchema,
  noteMatchOutputSchema,
  noteUpdateInputSchema,
  noteUpdateOutputSchema,
} from "../notes/schemas";
import {
  healthOutputSchema,
  pushPublicKeyOutputSchema,
  pushSubscribeInputSchema,
  pushSubscribeOutputSchema,
  pushTestInputSchema,
  pushTestOutputSchema,
  pushUnsubscribeInputSchema,
  pushUnsubscribeOutputSchema,
} from "../notifications/schemas";
import {
  profileAvatarUploadOutputSchema,
  profileGetOutputSchema,
  profileUpdateInputSchema,
  profileUpdateOutputSchema,
} from "../profile/schemas";
import {
  nearbySpacesInputSchema,
  nearbySpacesOutputSchema,
  spaceCheckinInputSchema,
  spaceCheckinOutputSchema,
  spaceCheckoutInputSchema,
  spaceCheckoutOutputSchema,
  spaceClearInputSchema,
  spaceClearOutputSchema,
  spaceCreateInputSchema,
  spaceCreateOutputSchema,
  spaceDeleteInputSchema,
  spaceDeleteOutputSchema,
  spaceDmInputSchema,
  spaceDmOutputSchema,
  spaceLookupInputSchema,
  spaceLookupOutputSchema,
  spaceOfferDeleteInputSchema,
  spaceOfferDeleteOutputSchema,
  spaceOfferInputSchema,
  spaceOfferOutputSchema,
  spaceOffersListInputSchema,
  spaceOffersListOutputSchema,
  spaceOfferUpsertInputSchema,
  spaceOfferUpsertOutputSchema,
  spacePeersInputSchema,
  spacePeersOutputSchema,
  spaceRedeemInputSchema,
  spaceRedeemOutputSchema,
  spaceSettingsUpdateInputSchema,
  spaceSettingsUpdateOutputSchema,
  spaceSnapshotInputSchema,
  spaceSnapshotOutputSchema,
  spaceToggleInputSchema,
  spaceToggleOutputSchema,
  spaceWaveInputSchema,
  spaceWaveOutputSchema,
} from "../radar/schemas";
import {
  spaceCommentCreateInputSchema,
  spaceCommentCreateOutputSchema,
  spaceCommentsListInputSchema,
  spaceCommentsListOutputSchema,
  spaceFeedListInputSchema,
  spaceFeedListOutputSchema,
  spaceFeedModerateInputSchema,
  spaceFeedModerateOutputSchema,
  spacePostCreateInputSchema,
  spacePostCreateOutputSchema,
  spacePostVoteInputSchema,
  spacePostVoteOutputSchema,
} from "../spaces-feed/schemas";

export interface OpenApiEndpointDef {
  method: "get" | "post";
  path: string;
  tag: string;
  summary: string;
  auth: "none" | "device" | "supabase" | "supabase_optional";
  querySchema?: z.ZodTypeAny;
  bodySchema?: z.ZodTypeAny;
  responseSchema: z.ZodTypeAny;
}

export const API_ENDPOINTS: OpenApiEndpointDef[] = [
  {
    method: "get",
    path: "/api/health",
    tag: "Health",
    summary: "Health check endpoint",
    auth: "none",
    responseSchema: healthOutputSchema,
  },
  {
    method: "get",
    path: "/api/location/search",
    tag: "Location",
    summary: "Search coarse locations for note pinning or Radar filters",
    auth: "none",
    querySchema: locationSearchInputSchema,
    responseSchema: locationSearchOutputSchema,
  },
  {
    method: "get",
    path: "/api/location/reverse",
    tag: "Location",
    summary: "Reverse-geocode coarse latitude and longitude coordinates",
    auth: "none",
    querySchema: locationReverseInputSchema,
    responseSchema: locationReverseOutputSchema,
  },
  {
    method: "get",
    path: "/api/auth/session",
    tag: "Auth",
    summary: "Read current authenticated user session and passkey status",
    auth: "none",
    responseSchema: authSessionOutputSchema,
  },
  {
    method: "get",
    path: "/api/auth/config",
    tag: "Auth",
    summary: "Read public auth and optional CAPTCHA configuration",
    auth: "none",
    responseSchema: authConfigOutputSchema,
  },
  {
    method: "post",
    path: "/api/sparks/create",
    tag: "Notes",
    summary: "Create a QR or hand-drawn DropCode note",
    auth: "supabase",
    bodySchema: noteCreateInputSchema,
    responseSchema: noteCreateOutputSchema,
  },
  {
    method: "post",
    path: "/api/sparks/match",
    tag: "Notes",
    summary: "Match a captured DrawCode bitmap against active notes",
    auth: "device",
    bodySchema: noteMatchInputSchema,
    responseSchema: noteMatchOutputSchema,
  },
  {
    method: "post",
    path: "/api/sparks/claim",
    tag: "Notes",
    summary: "Claim a note by shortId (enforcing optional GPS radius check)",
    auth: "device",
    bodySchema: noteClaimInputSchema,
    responseSchema: noteClaimOutputSchema,
  },
  {
    method: "post",
    path: "/api/sparks/update",
    tag: "Notes",
    summary: "Update the secret note body of an owner's note",
    auth: "supabase",
    bodySchema: noteUpdateInputSchema,
    responseSchema: noteUpdateOutputSchema,
  },
  {
    method: "post",
    path: "/api/chats/list",
    tag: "Chats",
    summary: "List active 48h notes and permanent contact chats for actor",
    auth: "device",
    bodySchema: chatListInputSchema,
    responseSchema: chatListOutputSchema,
  },
  {
    method: "post",
    path: "/api/chats/get",
    tag: "Chats",
    summary: "Fetch chat detail and message history",
    auth: "device",
    bodySchema: chatGetInputSchema,
    responseSchema: chatGetOutputSchema,
  },
  {
    method: "post",
    path: "/api/chats/send",
    tag: "Chats",
    summary: "Send a chat message",
    auth: "device",
    bodySchema: chatSendInputSchema,
    responseSchema: chatSendOutputSchema,
  },
  {
    method: "post",
    path: "/api/chats/poll",
    tag: "Chats",
    summary: "Poll incremental chat messages and state since a cursor timestamp",
    auth: "device",
    bodySchema: chatPollInputSchema,
    responseSchema: chatPollOutputSchema,
  },
  {
    method: "post",
    path: "/api/chats/bind",
    tag: "Chats",
    summary: "Bind current device and anonymous chats to the signed-in account",
    auth: "supabase",
    bodySchema: deviceBindInputSchema,
    responseSchema: deviceBindOutputSchema,
  },
  {
    method: "post",
    path: "/api/chats/leave",
    tag: "Chats",
    summary: "Leave or close a chat thread immediately",
    auth: "device",
    bodySchema: chatLeaveInputSchema,
    responseSchema: chatLeaveOutputSchema,
  },
  {
    method: "post",
    path: "/api/chats/rename",
    tag: "Chats",
    summary: "Set or clear the private per-user title of a chat or contact",
    auth: "device",
    bodySchema: chatRenameInputSchema,
    responseSchema: chatRenameOutputSchema,
  },
  {
    method: "post",
    path: "/api/safety/report",
    tag: "Safety",
    summary: "Report an abusive user, chat thread, or note (optionally blocking & freezing)",
    auth: "device",
    bodySchema: safetyReportInputSchema,
    responseSchema: safetyReportOutputSchema,
  },
  {
    method: "post",
    path: "/api/safety/block",
    tag: "Safety",
    summary: "Block a chat peer, Radar peer, or note sender",
    auth: "device",
    bodySchema: safetyBlockInputSchema,
    responseSchema: safetyBlockOutputSchema,
  },
  {
    method: "post",
    path: "/api/safety/unblock",
    tag: "Safety",
    summary: "Remove an active block by block ID",
    auth: "device",
    bodySchema: safetyUnblockInputSchema,
    responseSchema: safetyUnblockOutputSchema,
  },
  {
    method: "get",
    path: "/api/safety/blocks",
    tag: "Safety",
    summary: "List peer-blind blocked entries for the current user/device",
    auth: "device",
    responseSchema: safetyBlocksListOutputSchema,
  },
  {
    method: "post",
    path: "/api/device/identity",
    tag: "Identity",
    summary: "Inspect current verified device session and account ownership state",
    auth: "device",
    responseSchema: deviceIdentityOutputSchema,
  },
  {
    method: "post",
    path: "/api/device/register",
    tag: "Identity",
    summary: "Register a cryptographic P-256 device identity and issue verification nonce",
    auth: "none",
    bodySchema: deviceRegisterInputSchema,
    responseSchema: deviceRegisterOutputSchema,
  },
  {
    method: "post",
    path: "/api/device/challenge",
    tag: "Identity",
    summary: "Request a fresh proof-of-possession challenge nonce for a device",
    auth: "none",
    bodySchema: deviceChallengeInputSchema,
    responseSchema: deviceChallengeOutputSchema,
  },
  {
    method: "post",
    path: "/api/device/verify",
    tag: "Identity",
    summary: "Verify ECDSA challenge signature and mint signed device session token",
    auth: "none",
    bodySchema: deviceVerifyInputSchema,
    responseSchema: deviceVerifyOutputSchema,
  },
  {
    method: "post",
    path: "/api/device/logout-session",
    tag: "Identity",
    summary: "Clear server-side device session cookie on explicit sign-out",
    auth: "none",
    responseSchema: deviceLogoutOutputSchema,
  },
  {
    method: "post",
    path: "/api/device/delete",
    tag: "Identity",
    summary: "Permanently wipe anonymous device data",
    auth: "device",
    bodySchema: deviceDeleteInputSchema,
    responseSchema: deviceDeleteOutputSchema,
  },
  {
    method: "post",
    path: "/api/account/delete",
    tag: "Identity",
    summary: "Permanently delete signed-in account and owned data",
    auth: "supabase",
    bodySchema: accountDeleteInputSchema,
    responseSchema: accountDeleteOutputSchema,
  },
  {
    method: "post",
    path: "/api/contacts/my-code",
    tag: "Contacts",
    summary: "Get or create canonical permanent personal contact QR code",
    auth: "device",
    bodySchema: contactMyCodeInputSchema,
    responseSchema: contactMyCodeOutputSchema,
  },
  {
    method: "post",
    path: "/api/contacts/resolve",
    tag: "Contacts",
    summary: "Resolve note or personal contact QR metadata cleanly",
    auth: "device",
    bodySchema: contactResolveInputSchema,
    responseSchema: contactResolveOutputSchema,
  },
  {
    method: "post",
    path: "/api/contacts/request",
    tag: "Contacts",
    summary: "Send contact request or auto-accept mutual request",
    auth: "device",
    bodySchema: contactRequestInputSchema,
    responseSchema: contactRequestOutputSchema,
  },
  {
    method: "post",
    path: "/api/contacts/respond",
    tag: "Contacts",
    summary: "Accept or decline an incoming pending request",
    auth: "device",
    bodySchema: contactRespondInputSchema,
    responseSchema: contactRespondOutputSchema,
  },
  {
    method: "post",
    path: "/api/contacts/keep",
    tag: "Contacts",
    summary: "Toggle Keep on a 48h chat (mutual Keep promotes to permanent contact)",
    auth: "device",
    bodySchema: contactKeepInputSchema,
    responseSchema: contactKeepOutputSchema,
  },
  {
    method: "post",
    path: "/api/contacts/list-requests",
    tag: "Contacts",
    summary: "List incoming pending contact and DM requests",
    auth: "device",
    bodySchema: contactListRequestsInputSchema,
    responseSchema: contactListRequestsOutputSchema,
  },
  {
    method: "post",
    path: "/api/contacts/remove",
    tag: "Contacts",
    summary: "Delete chat/contact and broadcast removal",
    auth: "device",
    bodySchema: contactRemoveInputSchema,
    responseSchema: contactRemoveOutputSchema,
  },
  {
    method: "post",
    path: "/api/profile/get",
    tag: "Profile",
    summary: "Get signed-in profile, avatar config, Radar settings, and 24h balances",
    auth: "supabase",
    responseSchema: profileGetOutputSchema,
  },
  {
    method: "post",
    path: "/api/profile/update",
    tag: "Profile",
    summary: "Update profile fields and sync Avatar Studio presence metadata",
    auth: "supabase",
    bodySchema: profileUpdateInputSchema,
    responseSchema: profileUpdateOutputSchema,
  },
  {
    method: "post",
    path: "/api/profile/avatar",
    tag: "Profile",
    summary: "Upload a profile avatar photo via Nitro storage proxy",
    auth: "supabase",
    responseSchema: profileAvatarUploadOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/checkin",
    tag: "Radar",
    summary: "Persist presence & check into active spaces (coarse 2-decimal coords)",
    auth: "supabase",
    bodySchema: spaceCheckinInputSchema,
    responseSchema: spaceCheckinOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/checkout",
    tag: "Radar",
    summary: "Pause presence or leave a space symmetrically",
    auth: "supabase",
    bodySchema: spaceCheckoutInputSchema,
    responseSchema: spaceCheckoutOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/create",
    tag: "Radar",
    summary: "Create a hosted venue Space and optional match coupon",
    auth: "supabase",
    bodySchema: spaceCreateInputSchema,
    responseSchema: spaceCreateOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/delete",
    tag: "Radar",
    summary: "Delete a hosted Space and notify checked-out visitors",
    auth: "supabase",
    bodySchema: spaceDeleteInputSchema,
    responseSchema: spaceDeleteOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/dm",
    tag: "Radar",
    summary: "Send a Direct Message request (or auto-accept reverse request)",
    auth: "supabase",
    bodySchema: spaceDmInputSchema,
    responseSchema: spaceDmOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/wave",
    tag: "Radar",
    summary: "Send a blind Wave (mutual Wave opens a 48h chat)",
    auth: "supabase",
    bodySchema: spaceWaveInputSchema,
    responseSchema: spaceWaveOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/nearby",
    tag: "Radar",
    summary: "List discoverable nearby Spaces with live headcount pins only (no attendee PII)",
    auth: "supabase_optional",
    bodySchema: nearbySpacesInputSchema,
    responseSchema: nearbySpacesOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/clear",
    tag: "Radar",
    summary: "Host or Admin action to empty all active check-ins (and optionally feed posts) from a Space",
    auth: "supabase",
    bodySchema: spaceClearInputSchema,
    responseSchema: spaceClearOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/settings",
    tag: "Radar",
    summary: "Update hosted Space map discovery, feed moderation, and check-in TTL settings",
    auth: "supabase",
    bodySchema: spaceSettingsUpdateInputSchema,
    responseSchema: spaceSettingsUpdateOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/offers/list",
    tag: "Radar",
    summary: "List all promo vouchers configured for a Space",
    auth: "supabase",
    bodySchema: spaceOffersListInputSchema,
    responseSchema: spaceOffersListOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/offers/upsert",
    tag: "Radar",
    summary: "Create or update a promo voucher for a hosted Space",
    auth: "supabase",
    bodySchema: spaceOfferUpsertInputSchema,
    responseSchema: spaceOfferUpsertOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/offers/delete",
    tag: "Radar",
    summary: "Delete a promo voucher from a hosted Space",
    auth: "supabase",
    bodySchema: spaceOfferDeleteInputSchema,
    responseSchema: spaceOfferDeleteOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/feed/list",
    tag: "SpaceFeed",
    summary: "List strictly text-only posts in a Space Public Feed",
    auth: "supabase",
    bodySchema: spaceFeedListInputSchema,
    responseSchema: spaceFeedListOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/feed/post",
    tag: "SpaceFeed",
    summary: "Create a strictly text-only, link-free post in an active checked-in Space",
    auth: "supabase",
    bodySchema: spacePostCreateInputSchema,
    responseSchema: spacePostCreateOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/feed/comments",
    tag: "SpaceFeed",
    summary: "List comments on a Space Public Feed post",
    auth: "supabase",
    bodySchema: spaceCommentsListInputSchema,
    responseSchema: spaceCommentsListOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/feed/comment",
    tag: "SpaceFeed",
    summary: "Add a strictly text-only, link-free comment on a Space Public Feed post",
    auth: "supabase",
    bodySchema: spaceCommentCreateInputSchema,
    responseSchema: spaceCommentCreateOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/feed/vote",
    tag: "SpaceFeed",
    summary: "Upvote, downvote, or clear vote on a Space Public Feed post",
    auth: "supabase",
    bodySchema: spacePostVoteInputSchema,
    responseSchema: spacePostVoteOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/feed/moderate",
    tag: "SpaceFeed",
    summary: "Host or Open-Space Admin moderation action on Space Feed posts, comments, or members",
    auth: "supabase",
    bodySchema: spaceFeedModerateInputSchema,
    responseSchema: spaceFeedModerateOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/lookup",
    tag: "Radar",
    summary: "Validate and fetch hosted Space metadata by slug",
    auth: "supabase",
    bodySchema: spaceLookupInputSchema,
    responseSchema: spaceLookupOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/offer",
    tag: "Radar",
    summary: "Create, update, or remove a Space match coupon",
    auth: "supabase",
    bodySchema: spaceOfferInputSchema,
    responseSchema: spaceOfferOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/peers",
    tag: "Radar",
    summary: "List live matching peers across caller's active Spaces",
    auth: "supabase",
    bodySchema: spacePeersInputSchema,
    responseSchema: spacePeersOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/redeem",
    tag: "Radar",
    summary: "Idempotently redeem an active Space coupon",
    auth: "supabase",
    bodySchema: spaceRedeemInputSchema,
    responseSchema: spaceRedeemOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/snapshot",
    tag: "Radar",
    summary: "Sync hosted/joined Space summaries and detect host removals",
    auth: "supabase",
    bodySchema: spaceSnapshotInputSchema,
    responseSchema: spaceSnapshotOutputSchema,
  },
  {
    method: "post",
    path: "/api/spaces/toggle",
    tag: "Radar",
    summary: "Toggle hosted Space active status (pausing clears live check-ins)",
    auth: "supabase",
    bodySchema: spaceToggleInputSchema,
    responseSchema: spaceToggleOutputSchema,
  },
  {
    method: "post",
    path: "/api/push/public-key",
    tag: "Push",
    summary: "Get VAPID public key for Web Push subscription",
    auth: "none",
    responseSchema: pushPublicKeyOutputSchema,
  },
  {
    method: "post",
    path: "/api/push/subscribe",
    tag: "Push",
    summary: "Register or refresh Web Push subscription for current device/user",
    auth: "device",
    bodySchema: pushSubscribeInputSchema,
    responseSchema: pushSubscribeOutputSchema,
  },
  {
    method: "post",
    path: "/api/push/unsubscribe",
    tag: "Push",
    summary: "Remove Web Push subscription for current device/user",
    auth: "device",
    bodySchema: pushUnsubscribeInputSchema,
    responseSchema: pushUnsubscribeOutputSchema,
  },
  {
    method: "post",
    path: "/api/push/test",
    tag: "Push",
    summary: "Send test push notification to current device/user",
    auth: "device",
    bodySchema: pushTestInputSchema,
    responseSchema: pushTestOutputSchema,
  },
];

function toOpenApiJsonSchema(schema: z.ZodTypeAny): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { unrepresentable: "any" }) as Record<string, unknown>;
  const { $schema: _ignored, ...rest } = raw;
  return rest;
}

function queryParametersFromSchema(schema: z.ZodTypeAny): Array<Record<string, unknown>> {
  const json = toOpenApiJsonSchema(schema);
  const props = (json.properties ?? {}) as Record<string, Record<string, unknown>>;
  const requiredSet = new Set(Array.isArray(json.required) ? (json.required as string[]) : []);
  return Object.entries(props).map(([name, paramSchema]) => ({
    name,
    in: "query",
    required: requiredSet.has(name),
    schema: paramSchema,
  }));
}

function securityForAuth(auth: OpenApiEndpointDef["auth"]): Array<Record<string, string[]>> {
  if (auth === "supabase") {
    return [{ bearerAuth: [] }];
  }
  if (auth === "device") {
    return [{ deviceSessionHeader: [] }, { deviceSessionCookie: [] }, {}];
  }
  if (auth === "supabase_optional") {
    return [{ bearerAuth: [] }, {}];
  }
  return [];
}

export function buildOpenApiDocument(): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const endpoint of API_ENDPOINTS) {
    if (!paths[endpoint.path]) {
      paths[endpoint.path] = {};
    }

    const operation: Record<string, unknown> = {
      tags: [endpoint.tag],
      summary: endpoint.summary,
      security: securityForAuth(endpoint.auth),
      responses: {
        "200": {
          description: "Success",
          content: {
            "application/json": {
              schema: toOpenApiJsonSchema(endpoint.responseSchema),
            },
          },
        },
      },
    };

    if (endpoint.querySchema) {
      operation.parameters = queryParametersFromSchema(endpoint.querySchema);
    }

    if (endpoint.bodySchema) {
      operation.requestBody = {
        required: true,
        content: {
          "application/json": {
            schema: toOpenApiJsonSchema(endpoint.bodySchema),
          },
        },
      };
    }

    paths[endpoint.path]![endpoint.method] = operation;
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "DropNote API",
      version: "1.0.0",
      description:
        "Generated from @dropnote/contracts Zod schemas. Supports dual-transport device auth (mb_device cookie or X-Device-Session header) and Supabase Bearer auth.",
    },
    servers: [{ url: "/" }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
        deviceSessionHeader: {
          type: "apiKey",
          in: "header",
          name: "X-Device-Session",
        },
        deviceSessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "mb_device",
        },
      },
    },
    paths,
  };
}
