import type {
  AccountDeleteInput,
  AccountDeleteOutput,
  AirNoteCommentCreateInput,
  AirNoteCommentCreateOutput,
  AirNoteCommentEditInput,
  AirNoteCommentEditOutput,
  AirNoteCommentsListInput,
  AirNoteCommentsListOutput,
  AirNoteCreateInput,
  AirNoteCreateOutput,
  AirNoteDeleteInput,
  AirNoteDeleteOutput,
  AirNoteEditInput,
  AirNoteEditOutput,
  AirNoteModerateInput,
  AirNoteModerateOutput,
  AirNoteRenewInput,
  AirNoteRenewOutput,
  AirNoteVoteInput,
  AirNoteVoteOutput,
  AirNotesMineOutput,
  AirNotesNearbyInput,
  AirNotesNearbyOutput,
  AuthConfigOutput,
  AuthSessionOutput,
  ChatArchiveInput,
  ChatArchiveOutput,
  ChatBatchLeaveInput,
  ChatBatchLeaveOutput,
  ChatDeleteMessageInput,
  ChatDeleteMessageOutput,
  ChatEditMessageInput,
  ChatEditMessageOutput,
  ChatGetInput,
  ChatGetOutput,
  ChatLeaveInput,
  ChatLeaveOutput,
  ChatListInput,
  ChatListOutput,
  ChatMarkReadInput,
  ChatMarkReadOutput,
  ChatPollInput,
  ChatPollOutput,
  ChatRenameInput,
  ChatRenameOutput,
  ChatSendInput,
  ChatSendOutput,
  ConsoleAirNotesListOutput,
  ConsoleAirNotesModerateInput,
  ConsoleAuditLogsListInput,
  ConsoleAuditLogsOutput,
  ConsoleDeviceModerateInput,
  ConsoleDeviceModerateOutput,
  ConsoleDevicesCleanupInput,
  ConsoleDevicesCleanupOutput,
  ConsoleDevicesListInput,
  ConsoleDevicesListOutput,
  ConsoleAuthSessionOutput,
  ConsoleEmailSettingsGetOutput,
  ConsoleEmailSettingsResetInput,
  ConsoleEmailSettingsTestInput,
  ConsoleEmailSettingsTestOutput,
  ConsoleEmailSettingsUpdateInput,
  ConsoleEmailSettingsUpdateOutput,
  ConsoleEmailTemplatePreviewInput,
  ConsoleEmailTemplatePreviewOutput,
  ConsoleEmailTemplateResetInput,
  ConsoleEmailTemplateTestSendInput,
  ConsoleEmailTemplateTestSendOutput,
  ConsoleEmailTemplateUpdateInput,
  ConsoleEmailTemplateUpdateOutput,
  ConsoleEmailTemplatesListOutput,
  ConsoleHostReviewInput,
  ConsoleHostReviewOutput,
  ConsoleHostsListInput,
  ConsoleHostsListOutput,
  ConsoleJobRunInput,
  ConsoleJobRunOutput,
  ConsoleJobUpdateInput,
  ConsoleJobUpdateOutput,
  ConsoleJobsListOutput,
  ConsoleOpenFeedListOutput,
  ConsoleOpenFeedModerateInput,
  ConsoleOperatorUpdateInput,
  ConsoleOperatorUpdateOutput,
  ConsoleOperatorsListOutput,
  ConsoleOverviewOutput,
  ConsolePrepareEmailInput,
  ConsolePrepareEmailOutput,
  ConsolePreviewSendEmailInput,
  ConsolePreviewSendEmailOutput,
  ConsoleSafetyReportsOutput,
  ConsoleSendEmailInput,
  ConsoleSendEmailOutput,
  ConsoleSpaceUpdateInput,
  ConsoleSpaceUpdateOutput,
  ConsoleSpacesListInput,
  ConsoleSpacesListOutput,
  ConsoleUserBanInput,
  ConsoleUsersListInput,
  ConsoleUsersListOutput,
  ContactKeepInput,
  ContactKeepOutput,
  ContactListRequestsInput,
  ContactListRequestsOutput,
  ContactMyCodeInput,
  ContactMyCodeOutput,
  ContactRemoveInput,
  ContactRemoveOutput,
  ContactRequestInput,
  ContactRequestOutput,
  ContactResolveInput,
  ContactResolveOutput,
  ContactRespondInput,
  ContactRespondOutput,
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
  NearbySpacesInput,
  NearbySpacesOutput,
  NoteClaimInput,
  NoteClaimOutput,
  NoteCreateInput,
  NoteCreateOutput,
  NoteMatchInput,
  NoteMatchOutput,
  NoteUpdateInput,
  NoteUpdateOutput,
  ProfileGetOutput,
  ProfileUpdateInput,
  ProfileUpdateOutput,
  PushPublicKeyOutput,
  PushSubscribeInput,
  PushSubscribeOutput,
  PushTestInput,
  PushTestOutput,
  PushUnsubscribeInput,
  PushUnsubscribeOutput,
  SafetyBlockInput,
  SafetyBlockOutput,
  SafetyBlocksListOutput,
  SafetyReportInput,
  SafetyReportOutput,
  SafetyUnblockInput,
  SafetyUnblockOutput,
  SpaceCheckinInput,
  SpaceCheckinOutput,
  SpaceCheckoutInput,
  SpaceCheckoutOutput,
  SpaceClearInput,
  SpaceClearOutput,
  SpaceCommentCreateInput,
  SpaceCommentCreateOutput,
  SpaceCommentEditInput,
  SpaceCommentEditOutput,
  SpaceCommentsListInput,
  SpaceCommentsListOutput,
  SpaceCreateInput,
  SpaceCreateOutput,
  SpaceDeleteInput,
  SpaceDeleteOutput,
  SpaceDmInput,
  SpaceDmOutput,
  SpaceFeedListInput,
  SpaceFeedListOutput,
  SpaceFeedModerateInput,
  SpaceFeedModerateOutput,
  SpaceLookupInput,
  SpaceLookupOutput,
  SpaceOfferDeleteInput,
  SpaceOfferDeleteOutput,
  SpaceOfferInput,
  SpaceOfferOutput,
  SpaceOffersListInput,
  SpaceOffersListOutput,
  SpaceOfferUpsertInput,
  SpaceOfferUpsertOutput,
  SpacePeersInput,
  SpacePeersOutput,
  SpacePostCreateInput,
  SpacePostCreateOutput,
  SpacePostEditInput,
  SpacePostEditOutput,
  SpacePostVoteInput,
  SpacePostVoteOutput,
  SpaceRedeemInput,
  SpaceRedeemOutput,
  SpaceSettingsUpdateInput,
  SpaceSettingsUpdateOutput,
  SpaceSnapshotInput,
  SpaceSnapshotOutput,
  SpaceToggleInput,
  SpaceToggleOutput,
  SpaceWaveInput,
  SpaceWaveOutput,
  HostAuthSessionOutput,
  HostOrgUpsertInput,
  HostOrgUpsertOutput,
  HostPortalFeedListInput,
  HostPortalFeedListOutput,
  HostPortalFeedModerateInput,
  HostPortalFeedModerateOutput,
  HostPortalOfferDeleteInput,
  HostPortalOfferUpsertInput,
  HostPortalSpaceClearInput,
  HostPortalSpaceClearOutput,
  HostPortalSpaceCreateInput,
  HostPortalSpaceCreateOutput,
  HostPortalSpaceDeleteInput,
  HostPortalSpaceSettingsInput,
  HostPortalSpaceSettingsOutput,
  HostPortalSpaceToggleInput,
  HostPortalSpacesListOutput,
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
    auth: {
      session(): Promise<AuthSessionOutput> {
        return transport.get<AuthSessionOutput>(joinUrl(baseUrl, "/api/auth/session"));
      },
      config(): Promise<AuthConfigOutput> {
        return transport.get<AuthConfigOutput>(joinUrl(baseUrl, "/api/auth/config"));
      },
    },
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
      poll(input: ChatPollInput): Promise<ChatPollOutput> {
        return transport.post<ChatPollOutput>(
          joinUrl(baseUrl, "/api/chats/poll"),
          input as unknown as Record<string, unknown>,
        );
      },
      bind(input: DeviceBindInput = {}): Promise<DeviceBindOutput> {
        return transport.post<DeviceBindOutput>(
          joinUrl(baseUrl, "/api/chats/bind"),
          input as unknown as Record<string, unknown>,
        );
      },
      leave(input: ChatLeaveInput): Promise<ChatLeaveOutput> {
        return transport.post<ChatLeaveOutput>(
          joinUrl(baseUrl, "/api/chats/leave"),
          input as unknown as Record<string, unknown>,
        );
      },
      rename(input: ChatRenameInput): Promise<ChatRenameOutput> {
        return transport.post<ChatRenameOutput>(
          joinUrl(baseUrl, "/api/chats/rename"),
          input as unknown as Record<string, unknown>,
        );
      },
      editMessage(input: ChatEditMessageInput): Promise<ChatEditMessageOutput> {
        return transport.post<ChatEditMessageOutput>(
          joinUrl(baseUrl, "/api/chats/message-edit"),
          input as unknown as Record<string, unknown>,
        );
      },
      deleteMessage(input: ChatDeleteMessageInput): Promise<ChatDeleteMessageOutput> {
        return transport.post<ChatDeleteMessageOutput>(
          joinUrl(baseUrl, "/api/chats/message-delete"),
          input as unknown as Record<string, unknown>,
        );
      },
      archive(input: ChatArchiveInput): Promise<ChatArchiveOutput> {
        return transport.post<ChatArchiveOutput>(
          joinUrl(baseUrl, "/api/chats/archive"),
          input as unknown as Record<string, unknown>,
        );
      },
      batchLeave(input: ChatBatchLeaveInput): Promise<ChatBatchLeaveOutput> {
        return transport.post<ChatBatchLeaveOutput>(
          joinUrl(baseUrl, "/api/chats/batch-leave"),
          input as unknown as Record<string, unknown>,
        );
      },
      markRead(input: ChatMarkReadInput): Promise<ChatMarkReadOutput> {
        return transport.post<ChatMarkReadOutput>(
          joinUrl(baseUrl, "/api/chats/mark-read"),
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
    contacts: {
      myCode(input: ContactMyCodeInput = {}): Promise<ContactMyCodeOutput> {
        return transport.post<ContactMyCodeOutput>(
          joinUrl(baseUrl, "/api/contacts/my-code"),
          input as unknown as Record<string, unknown>,
        );
      },
      resolve(input: ContactResolveInput): Promise<ContactResolveOutput> {
        return transport.post<ContactResolveOutput>(
          joinUrl(baseUrl, "/api/contacts/resolve"),
          input as unknown as Record<string, unknown>,
        );
      },
      request(input: ContactRequestInput): Promise<ContactRequestOutput> {
        return transport.post<ContactRequestOutput>(
          joinUrl(baseUrl, "/api/contacts/request"),
          input as unknown as Record<string, unknown>,
        );
      },
      respond(input: ContactRespondInput): Promise<ContactRespondOutput> {
        return transport.post<ContactRespondOutput>(
          joinUrl(baseUrl, "/api/contacts/respond"),
          input as unknown as Record<string, unknown>,
        );
      },
      keep(input: ContactKeepInput): Promise<ContactKeepOutput> {
        return transport.post<ContactKeepOutput>(
          joinUrl(baseUrl, "/api/contacts/keep"),
          input as unknown as Record<string, unknown>,
        );
      },
      listRequests(
        input: ContactListRequestsInput = {},
      ): Promise<ContactListRequestsOutput> {
        return transport.post<ContactListRequestsOutput>(
          joinUrl(baseUrl, "/api/contacts/list-requests"),
          input as unknown as Record<string, unknown>,
        );
      },
      remove(input: ContactRemoveInput): Promise<ContactRemoveOutput> {
        return transport.post<ContactRemoveOutput>(
          joinUrl(baseUrl, "/api/contacts/remove"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
    profile: {
      get(): Promise<ProfileGetOutput> {
        return transport.post<ProfileGetOutput>(joinUrl(baseUrl, "/api/profile/get"), {});
      },
      update(input: ProfileUpdateInput): Promise<ProfileUpdateOutput> {
        return transport.post<ProfileUpdateOutput>(
          joinUrl(baseUrl, "/api/profile/update"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
    radar: {
      checkin(input: SpaceCheckinInput): Promise<SpaceCheckinOutput> {
        return transport.post<SpaceCheckinOutput>(
          joinUrl(baseUrl, "/api/spaces/checkin"),
          input as unknown as Record<string, unknown>,
        );
      },
      checkout(input: SpaceCheckoutInput): Promise<SpaceCheckoutOutput> {
        return transport.post<SpaceCheckoutOutput>(
          joinUrl(baseUrl, "/api/spaces/checkout"),
          input as unknown as Record<string, unknown>,
        );
      },
      create(input: SpaceCreateInput): Promise<SpaceCreateOutput> {
        return transport.post<SpaceCreateOutput>(
          joinUrl(baseUrl, "/api/spaces/create"),
          input as unknown as Record<string, unknown>,
        );
      },
      delete(input: SpaceDeleteInput): Promise<SpaceDeleteOutput> {
        return transport.post<SpaceDeleteOutput>(
          joinUrl(baseUrl, "/api/spaces/delete"),
          input as unknown as Record<string, unknown>,
        );
      },
      dm(input: SpaceDmInput): Promise<SpaceDmOutput> {
        return transport.post<SpaceDmOutput>(
          joinUrl(baseUrl, "/api/spaces/dm"),
          input as unknown as Record<string, unknown>,
        );
      },
      wave(input: SpaceWaveInput): Promise<SpaceWaveOutput> {
        return transport.post<SpaceWaveOutput>(
          joinUrl(baseUrl, "/api/spaces/wave"),
          input as unknown as Record<string, unknown>,
        );
      },
      nearby(input: NearbySpacesInput): Promise<NearbySpacesOutput> {
        return transport.post<NearbySpacesOutput>(
          joinUrl(baseUrl, "/api/spaces/nearby"),
          input as unknown as Record<string, unknown>,
        );
      },
      clear(input: SpaceClearInput): Promise<SpaceClearOutput> {
        return transport.post<SpaceClearOutput>(
          joinUrl(baseUrl, "/api/spaces/clear"),
          input as unknown as Record<string, unknown>,
        );
      },
      updateSettings(input: SpaceSettingsUpdateInput): Promise<SpaceSettingsUpdateOutput> {
        return transport.post<SpaceSettingsUpdateOutput>(
          joinUrl(baseUrl, "/api/spaces/settings"),
          input as unknown as Record<string, unknown>,
        );
      },
      listOffers(input: SpaceOffersListInput): Promise<SpaceOffersListOutput> {
        return transport.post<SpaceOffersListOutput>(
          joinUrl(baseUrl, "/api/spaces/offers/list"),
          input as unknown as Record<string, unknown>,
        );
      },
      upsertOffer(input: SpaceOfferUpsertInput): Promise<SpaceOfferUpsertOutput> {
        return transport.post<SpaceOfferUpsertOutput>(
          joinUrl(baseUrl, "/api/spaces/offers/upsert"),
          input as unknown as Record<string, unknown>,
        );
      },
      deleteOffer(input: SpaceOfferDeleteInput): Promise<SpaceOfferDeleteOutput> {
        return transport.post<SpaceOfferDeleteOutput>(
          joinUrl(baseUrl, "/api/spaces/offers/delete"),
          input as unknown as Record<string, unknown>,
        );
      },
      lookup(input: SpaceLookupInput): Promise<SpaceLookupOutput> {
        return transport.post<SpaceLookupOutput>(
          joinUrl(baseUrl, "/api/spaces/lookup"),
          input as unknown as Record<string, unknown>,
        );
      },
      offer(input: SpaceOfferInput): Promise<SpaceOfferOutput> {
        return transport.post<SpaceOfferOutput>(
          joinUrl(baseUrl, "/api/spaces/offer"),
          input as unknown as Record<string, unknown>,
        );
      },
      peers(input: SpacePeersInput): Promise<SpacePeersOutput> {
        return transport.post<SpacePeersOutput>(
          joinUrl(baseUrl, "/api/spaces/peers"),
          input as unknown as Record<string, unknown>,
        );
      },
      redeem(input: SpaceRedeemInput): Promise<SpaceRedeemOutput> {
        return transport.post<SpaceRedeemOutput>(
          joinUrl(baseUrl, "/api/spaces/redeem"),
          input as unknown as Record<string, unknown>,
        );
      },
      snapshot(input: SpaceSnapshotInput = {}): Promise<SpaceSnapshotOutput> {
        return transport.post<SpaceSnapshotOutput>(
          joinUrl(baseUrl, "/api/spaces/snapshot"),
          input as unknown as Record<string, unknown>,
        );
      },
      toggle(input: SpaceToggleInput): Promise<SpaceToggleOutput> {
        return transport.post<SpaceToggleOutput>(
          joinUrl(baseUrl, "/api/spaces/toggle"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
    spaceFeed: {
      list(input: SpaceFeedListInput): Promise<SpaceFeedListOutput> {
        return transport.post<SpaceFeedListOutput>(
          joinUrl(baseUrl, "/api/spaces/feed/list"),
          input as unknown as Record<string, unknown>,
        );
      },
      createPost(input: SpacePostCreateInput): Promise<SpacePostCreateOutput> {
        return transport.post<SpacePostCreateOutput>(
          joinUrl(baseUrl, "/api/spaces/feed/post"),
          input as unknown as Record<string, unknown>,
        );
      },
      editPost(input: SpacePostEditInput): Promise<SpacePostEditOutput> {
        return transport.post<SpacePostEditOutput>(
          joinUrl(baseUrl, "/api/spaces/feed/post-edit"),
          input as unknown as Record<string, unknown>,
        );
      },
      listComments(input: SpaceCommentsListInput): Promise<SpaceCommentsListOutput> {
        return transport.post<SpaceCommentsListOutput>(
          joinUrl(baseUrl, "/api/spaces/feed/comments"),
          input as unknown as Record<string, unknown>,
        );
      },
      createComment(input: SpaceCommentCreateInput): Promise<SpaceCommentCreateOutput> {
        return transport.post<SpaceCommentCreateOutput>(
          joinUrl(baseUrl, "/api/spaces/feed/comment"),
          input as unknown as Record<string, unknown>,
        );
      },
      editComment(input: SpaceCommentEditInput): Promise<SpaceCommentEditOutput> {
        return transport.post<SpaceCommentEditOutput>(
          joinUrl(baseUrl, "/api/spaces/feed/comment-edit"),
          input as unknown as Record<string, unknown>,
        );
      },
      vote(input: SpacePostVoteInput): Promise<SpacePostVoteOutput> {
        return transport.post<SpacePostVoteOutput>(
          joinUrl(baseUrl, "/api/spaces/feed/vote"),
          input as unknown as Record<string, unknown>,
        );
      },
      moderate(input: SpaceFeedModerateInput): Promise<SpaceFeedModerateOutput> {
        return transport.post<SpaceFeedModerateOutput>(
          joinUrl(baseUrl, "/api/spaces/feed/moderate"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
    airnotes: {
      nearby(input: AirNotesNearbyInput): Promise<AirNotesNearbyOutput> {
        return transport.post<AirNotesNearbyOutput>(
          joinUrl(baseUrl, "/api/airnotes/nearby"),
          input as unknown as Record<string, unknown>,
        );
      },
      mine(): Promise<AirNotesMineOutput> {
        return transport.post<AirNotesMineOutput>(joinUrl(baseUrl, "/api/airnotes/mine"), {});
      },
      create(input: AirNoteCreateInput): Promise<AirNoteCreateOutput> {
        return transport.post<AirNoteCreateOutput>(
          joinUrl(baseUrl, "/api/airnotes/create"),
          input as unknown as Record<string, unknown>,
        );
      },
      edit(input: AirNoteEditInput): Promise<AirNoteEditOutput> {
        return transport.post<AirNoteEditOutput>(
          joinUrl(baseUrl, "/api/airnotes/edit"),
          input as unknown as Record<string, unknown>,
        );
      },
      renew(input: AirNoteRenewInput): Promise<AirNoteRenewOutput> {
        return transport.post<AirNoteRenewOutput>(
          joinUrl(baseUrl, "/api/airnotes/renew"),
          input as unknown as Record<string, unknown>,
        );
      },
      remove(input: AirNoteDeleteInput): Promise<AirNoteDeleteOutput> {
        return transport.post<AirNoteDeleteOutput>(
          joinUrl(baseUrl, "/api/airnotes/delete"),
          input as unknown as Record<string, unknown>,
        );
      },
      vote(input: AirNoteVoteInput): Promise<AirNoteVoteOutput> {
        return transport.post<AirNoteVoteOutput>(
          joinUrl(baseUrl, "/api/airnotes/vote"),
          input as unknown as Record<string, unknown>,
        );
      },
      comments(input: AirNoteCommentsListInput): Promise<AirNoteCommentsListOutput> {
        return transport.post<AirNoteCommentsListOutput>(
          joinUrl(baseUrl, "/api/airnotes/comments"),
          input as unknown as Record<string, unknown>,
        );
      },
      comment(input: AirNoteCommentCreateInput): Promise<AirNoteCommentCreateOutput> {
        return transport.post<AirNoteCommentCreateOutput>(
          joinUrl(baseUrl, "/api/airnotes/comment"),
          input as unknown as Record<string, unknown>,
        );
      },
      editComment(input: AirNoteCommentEditInput): Promise<AirNoteCommentEditOutput> {
        return transport.post<AirNoteCommentEditOutput>(
          joinUrl(baseUrl, "/api/airnotes/comment-edit"),
          input as unknown as Record<string, unknown>,
        );
      },
      moderate(input: AirNoteModerateInput): Promise<AirNoteModerateOutput> {
        return transport.post<AirNoteModerateOutput>(
          joinUrl(baseUrl, "/api/airnotes/moderate"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
    push: {
      publicKey(): Promise<PushPublicKeyOutput> {
        return transport.post<PushPublicKeyOutput>(joinUrl(baseUrl, "/api/push/public-key"), {});
      },
      subscribe(input: PushSubscribeInput): Promise<PushSubscribeOutput> {
        return transport.post<PushSubscribeOutput>(
          joinUrl(baseUrl, "/api/push/subscribe"),
          input as unknown as Record<string, unknown>,
        );
      },
      unsubscribe(input: PushUnsubscribeInput): Promise<PushUnsubscribeOutput> {
        return transport.post<PushUnsubscribeOutput>(
          joinUrl(baseUrl, "/api/push/unsubscribe"),
          input as unknown as Record<string, unknown>,
        );
      },
      test(input: PushTestInput = {}): Promise<PushTestOutput> {
        return transport.post<PushTestOutput>(
          joinUrl(baseUrl, "/api/push/test"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
    safety: {
      report(input: SafetyReportInput): Promise<SafetyReportOutput> {
        return transport.post<SafetyReportOutput>(
          joinUrl(baseUrl, "/api/safety/report"),
          input as unknown as Record<string, unknown>,
        );
      },
      block(input: SafetyBlockInput): Promise<SafetyBlockOutput> {
        return transport.post<SafetyBlockOutput>(
          joinUrl(baseUrl, "/api/safety/block"),
          input as unknown as Record<string, unknown>,
        );
      },
      unblock(input: SafetyUnblockInput): Promise<SafetyUnblockOutput> {
        return transport.post<SafetyUnblockOutput>(
          joinUrl(baseUrl, "/api/safety/unblock"),
          input as unknown as Record<string, unknown>,
        );
      },
      listBlocks(): Promise<SafetyBlocksListOutput> {
        return transport.get<SafetyBlocksListOutput>(joinUrl(baseUrl, "/api/safety/blocks"));
      },
    },
    hostPortal: {
      session(): Promise<HostAuthSessionOutput> {
        return transport.get<HostAuthSessionOutput>(joinUrl(baseUrl, "/api/host-auth/session"));
      },
      getOrg(): Promise<HostOrgUpsertOutput> {
        return transport.post<HostOrgUpsertOutput>(joinUrl(baseUrl, "/api/host-portal/org/get"), {});
      },
      upsertOrg(input: HostOrgUpsertInput): Promise<HostOrgUpsertOutput> {
        return transport.post<HostOrgUpsertOutput>(
          joinUrl(baseUrl, "/api/host-portal/org/upsert"),
          input as unknown as Record<string, unknown>,
        );
      },
      listSpaces(): Promise<HostPortalSpacesListOutput> {
        return transport.post<HostPortalSpacesListOutput>(
          joinUrl(baseUrl, "/api/host-portal/spaces/list"),
          {},
        );
      },
      createSpace(input: HostPortalSpaceCreateInput): Promise<HostPortalSpaceCreateOutput> {
        return transport.post<HostPortalSpaceCreateOutput>(
          joinUrl(baseUrl, "/api/host-portal/spaces/create"),
          input as unknown as Record<string, unknown>,
        );
      },
      updateSpaceSettings(
        input: HostPortalSpaceSettingsInput,
      ): Promise<HostPortalSpaceSettingsOutput> {
        return transport.post<HostPortalSpaceSettingsOutput>(
          joinUrl(baseUrl, "/api/host-portal/spaces/settings"),
          input as unknown as Record<string, unknown>,
        );
      },
      clearSpace(input: HostPortalSpaceClearInput): Promise<HostPortalSpaceClearOutput> {
        return transport.post<HostPortalSpaceClearOutput>(
          joinUrl(baseUrl, "/api/host-portal/spaces/clear"),
          input as unknown as Record<string, unknown>,
        );
      },
      toggleSpace(input: HostPortalSpaceToggleInput): Promise<{ ok: true }> {
        return transport.post<{ ok: true }>(
          joinUrl(baseUrl, "/api/host-portal/spaces/toggle"),
          input as unknown as Record<string, unknown>,
        );
      },
      deleteSpace(input: HostPortalSpaceDeleteInput): Promise<{ ok: true }> {
        return transport.post<{ ok: true }>(
          joinUrl(baseUrl, "/api/host-portal/spaces/delete"),
          input as unknown as Record<string, unknown>,
        );
      },
      upsertOffer(input: HostPortalOfferUpsertInput): Promise<SpaceOfferUpsertOutput> {
        return transport.post<SpaceOfferUpsertOutput>(
          joinUrl(baseUrl, "/api/host-portal/offers/upsert"),
          input as unknown as Record<string, unknown>,
        );
      },
      deleteOffer(input: HostPortalOfferDeleteInput): Promise<SpaceOfferDeleteOutput> {
        return transport.post<SpaceOfferDeleteOutput>(
          joinUrl(baseUrl, "/api/host-portal/offers/delete"),
          input as unknown as Record<string, unknown>,
        );
      },
      listFeed(input: HostPortalFeedListInput): Promise<HostPortalFeedListOutput> {
        return transport.post<HostPortalFeedListOutput>(
          joinUrl(baseUrl, "/api/host-portal/feed/list"),
          input as unknown as Record<string, unknown>,
        );
      },
      moderateFeed(input: HostPortalFeedModerateInput): Promise<HostPortalFeedModerateOutput> {
        return transport.post<HostPortalFeedModerateOutput>(
          joinUrl(baseUrl, "/api/host-portal/feed/moderate"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
    console: {
      session(): Promise<ConsoleAuthSessionOutput> {
        return transport.get<ConsoleAuthSessionOutput>(
          joinUrl(baseUrl, "/api/console-auth/session"),
        );
      },
      overview(): Promise<ConsoleOverviewOutput> {
        return transport.post<ConsoleOverviewOutput>(joinUrl(baseUrl, "/api/console/overview"), {});
      },
      listHosts(input: ConsoleHostsListInput = {}): Promise<ConsoleHostsListOutput> {
        return transport.post<ConsoleHostsListOutput>(
          joinUrl(baseUrl, "/api/console/hosts/list"),
          input as unknown as Record<string, unknown>,
        );
      },
      reviewHost(input: ConsoleHostReviewInput): Promise<ConsoleHostReviewOutput> {
        return transport.post<ConsoleHostReviewOutput>(
          joinUrl(baseUrl, "/api/console/hosts/review"),
          input as unknown as Record<string, unknown>,
        );
      },
      listSpaces(input: ConsoleSpacesListInput = {}): Promise<ConsoleSpacesListOutput> {
        return transport.post<ConsoleSpacesListOutput>(
          joinUrl(baseUrl, "/api/console/spaces/list"),
          input as unknown as Record<string, unknown>,
        );
      },
      updateSpace(input: ConsoleSpaceUpdateInput): Promise<ConsoleSpaceUpdateOutput> {
        return transport.post<ConsoleSpaceUpdateOutput>(
          joinUrl(baseUrl, "/api/console/spaces/update"),
          input as unknown as Record<string, unknown>,
        );
      },
      listOpenFeed(): Promise<ConsoleOpenFeedListOutput> {
        return transport.post<ConsoleOpenFeedListOutput>(
          joinUrl(baseUrl, "/api/console/open-feed/list"),
          {},
        );
      },
      moderateOpenFeed(input: ConsoleOpenFeedModerateInput): Promise<{ ok: true }> {
        return transport.post<{ ok: true }>(
          joinUrl(baseUrl, "/api/console/open-feed/moderate"),
          input as unknown as Record<string, unknown>,
        );
      },
      listAirNotes(): Promise<ConsoleAirNotesListOutput> {
        return transport.post<ConsoleAirNotesListOutput>(
          joinUrl(baseUrl, "/api/console/airnotes/list"),
          {},
        );
      },
      moderateAirNote(input: ConsoleAirNotesModerateInput): Promise<{ ok: true }> {
        return transport.post<{ ok: true }>(
          joinUrl(baseUrl, "/api/console/airnotes/moderate"),
          input as unknown as Record<string, unknown>,
        );
      },
      listSafetyReports(): Promise<ConsoleSafetyReportsOutput> {
        return transport.post<ConsoleSafetyReportsOutput>(
          joinUrl(baseUrl, "/api/console/safety/reports"),
          {},
        );
      },
      setUserBan(input: ConsoleUserBanInput): Promise<{ ok: true }> {
        return transport.post<{ ok: true }>(
          joinUrl(baseUrl, "/api/console/safety/ban"),
          input as unknown as Record<string, unknown>,
        );
      },
      listAuditLogs(input: ConsoleAuditLogsListInput = {}): Promise<ConsoleAuditLogsOutput> {
        return transport.post<ConsoleAuditLogsOutput>(
          joinUrl(baseUrl, "/api/console/audit/list"),
          input as unknown as Record<string, unknown>,
        );
      },
      listUsers(input: ConsoleUsersListInput = {}): Promise<ConsoleUsersListOutput> {
        return transport.post<ConsoleUsersListOutput>(
          joinUrl(baseUrl, "/api/console/users/list"),
          input as unknown as Record<string, unknown>,
        );
      },
      listDevices(input: ConsoleDevicesListInput = {}): Promise<ConsoleDevicesListOutput> {
        return transport.post<ConsoleDevicesListOutput>(
          joinUrl(baseUrl, "/api/console/devices/list"),
          input as unknown as Record<string, unknown>,
        );
      },
      moderateDevice(input: ConsoleDeviceModerateInput): Promise<ConsoleDeviceModerateOutput> {
        return transport.post<ConsoleDeviceModerateOutput>(
          joinUrl(baseUrl, "/api/console/devices/moderate"),
          input as unknown as Record<string, unknown>,
        );
      },
      cleanupDevices(
        input: ConsoleDevicesCleanupInput = {},
      ): Promise<ConsoleDevicesCleanupOutput> {
        return transport.post<ConsoleDevicesCleanupOutput>(
          joinUrl(baseUrl, "/api/console/devices/cleanup"),
          input as unknown as Record<string, unknown>,
        );
      },
      listOperators(): Promise<ConsoleOperatorsListOutput> {
        return transport.post<ConsoleOperatorsListOutput>(
          joinUrl(baseUrl, "/api/console/operators/list"),
          {},
        );
      },
      updateOperator(input: ConsoleOperatorUpdateInput): Promise<ConsoleOperatorUpdateOutput> {
        return transport.post<ConsoleOperatorUpdateOutput>(
          joinUrl(baseUrl, "/api/console/operators/update"),
          input as unknown as Record<string, unknown>,
        );
      },
      listJobs(): Promise<ConsoleJobsListOutput> {
        return transport.post<ConsoleJobsListOutput>(
          joinUrl(baseUrl, "/api/console/jobs/list"),
          {},
        );
      },
      updateJob(input: ConsoleJobUpdateInput): Promise<ConsoleJobUpdateOutput> {
        return transport.post<ConsoleJobUpdateOutput>(
          joinUrl(baseUrl, "/api/console/jobs/update"),
          input as unknown as Record<string, unknown>,
        );
      },
      runJob(input: ConsoleJobRunInput): Promise<ConsoleJobRunOutput> {
        return transport.post<ConsoleJobRunOutput>(
          joinUrl(baseUrl, "/api/console/jobs/run"),
          input as unknown as Record<string, unknown>,
        );
      },
      sendEmail(input: ConsoleSendEmailInput): Promise<ConsoleSendEmailOutput> {
        return transport.post<ConsoleSendEmailOutput>(
          joinUrl(baseUrl, "/api/console/email/send"),
          input as unknown as Record<string, unknown>,
        );
      },
      prepareEmailDraft(input: ConsolePrepareEmailInput): Promise<ConsolePrepareEmailOutput> {
        return transport.post<ConsolePrepareEmailOutput>(
          joinUrl(baseUrl, "/api/console/email/prepare"),
          input as unknown as Record<string, unknown>,
        );
      },
      previewSendEmail(
        input: ConsolePreviewSendEmailInput,
      ): Promise<ConsolePreviewSendEmailOutput> {
        return transport.post<ConsolePreviewSendEmailOutput>(
          joinUrl(baseUrl, "/api/console/email/preview-send"),
          input as unknown as Record<string, unknown>,
        );
      },
      listEmailTemplates(): Promise<ConsoleEmailTemplatesListOutput> {
        return transport.post<ConsoleEmailTemplatesListOutput>(
          joinUrl(baseUrl, "/api/console/email-templates/list"),
          {},
        );
      },
      updateEmailTemplate(
        input: ConsoleEmailTemplateUpdateInput,
      ): Promise<ConsoleEmailTemplateUpdateOutput> {
        return transport.post<ConsoleEmailTemplateUpdateOutput>(
          joinUrl(baseUrl, "/api/console/email-templates/update"),
          input as unknown as Record<string, unknown>,
        );
      },
      resetEmailTemplate(
        input: ConsoleEmailTemplateResetInput,
      ): Promise<ConsoleEmailTemplateUpdateOutput> {
        return transport.post<ConsoleEmailTemplateUpdateOutput>(
          joinUrl(baseUrl, "/api/console/email-templates/reset"),
          input as unknown as Record<string, unknown>,
        );
      },
      previewEmailTemplate(
        input: ConsoleEmailTemplatePreviewInput,
      ): Promise<ConsoleEmailTemplatePreviewOutput> {
        return transport.post<ConsoleEmailTemplatePreviewOutput>(
          joinUrl(baseUrl, "/api/console/email-templates/preview"),
          input as unknown as Record<string, unknown>,
        );
      },
      testSendEmailTemplate(
        input: ConsoleEmailTemplateTestSendInput,
      ): Promise<ConsoleEmailTemplateTestSendOutput> {
        return transport.post<ConsoleEmailTemplateTestSendOutput>(
          joinUrl(baseUrl, "/api/console/email-templates/test-send"),
          input as unknown as Record<string, unknown>,
        );
      },
      getEmailSettings(): Promise<ConsoleEmailSettingsGetOutput> {
        return transport.post<ConsoleEmailSettingsGetOutput>(
          joinUrl(baseUrl, "/api/console/email-settings/get"),
          {},
        );
      },
      updateEmailSettings(
        input: ConsoleEmailSettingsUpdateInput,
      ): Promise<ConsoleEmailSettingsUpdateOutput> {
        return transport.post<ConsoleEmailSettingsUpdateOutput>(
          joinUrl(baseUrl, "/api/console/email-settings/update"),
          input as unknown as Record<string, unknown>,
        );
      },
      resetEmailSettings(
        input: ConsoleEmailSettingsResetInput = {},
      ): Promise<ConsoleEmailSettingsUpdateOutput> {
        return transport.post<ConsoleEmailSettingsUpdateOutput>(
          joinUrl(baseUrl, "/api/console/email-settings/reset"),
          input as unknown as Record<string, unknown>,
        );
      },
      testEmailSettings(
        input: ConsoleEmailSettingsTestInput = {},
      ): Promise<ConsoleEmailSettingsTestOutput> {
        return transport.post<ConsoleEmailSettingsTestOutput>(
          joinUrl(baseUrl, "/api/console/email-settings/test-smtp"),
          input as unknown as Record<string, unknown>,
        );
      },
    },
  };
}

export type DropNoteApiClient = ReturnType<typeof createApiClient>;
