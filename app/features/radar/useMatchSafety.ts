import type { Ref } from "vue";
import {
  MAX_ACTIVE_MATCHES,
  WAVE_ALLOWANCE,
  type AppState,
  type ReportReason,
  type ReportRecord,
  type ReportTargetKind,
} from "~~/shared/matchbox/types";
import { makeRecordUid, reconcileAppState } from "./storage";

export function useMatchSafety(state: Ref<AppState>) {
  const spendWave = (s: AppState) =>
    WAVE_ALLOWANCE - (s.waves ?? []).filter((w) => w.status === "sent" || w.status === "accepted").length;

  const sendWave = (peerId: string): { result: "mutual" | "pending" | "sent" | "no-balance" } => {
    const s = state.value;
    if (spendWave(s) <= 0) return { result: "no-balance" };
    const target = s.peers.find((p) => p.id === peerId);
    const now = Date.now();
    const mutual = !!target?.sentYouWave;
    const activeCount = s.matches.filter((m) => m.status === "active").length;
    const outcome = mutual ? (activeCount >= MAX_ACTIVE_MATCHES ? "pending" : "mutual") : "sent";

    const waves = [
      ...(s.waves ?? []),
      {
        id: makeRecordUid("wave"),
        peerId,
        sentAt: now,
        status: mutual ? ("accepted" as const) : ("sent" as const),
        kind: "wave" as const,
      },
    ];
    const matches = mutual
      ? [
          ...s.matches,
          {
            id: makeRecordUid("match"),
            peerId,
            createdAt: now,
            status: activeCount >= MAX_ACTIVE_MATCHES ? ("pending" as const) : ("active" as const),
          },
        ]
      : s.matches;

    state.value = { ...s, waves, matches };
    return { result: outcome };
  };

  const sendMessageRequest = (peerId: string, note: string): { result: "sent" | "no-balance" } => {
    const s = state.value;
    if (spendWave(s) <= 0) return { result: "no-balance" };
    state.value = {
      ...s,
      waves: [
        ...(s.waves ?? []),
        {
          id: makeRecordUid("req"),
          peerId,
          sentAt: Date.now(),
          status: "sent" as const,
          note,
          kind: "request" as const,
        },
      ],
    };
    return { result: "sent" };
  };

  const passPeer = (peerId: string) => {
    state.value = {
      ...state.value,
      peers: state.value.peers.map((p) => (p.id === peerId ? { ...p, presence: "left" as const } : p)),
    };
  };

  const closeMatch = (matchId: string) => {
    state.value = reconcileAppState({
      ...state.value,
      matches: state.value.matches.map((m) =>
        m.id === matchId ? { ...m, status: "closed" as const } : m,
      ),
    });
  };

  const isBlocked = (id: string) => state.value.blocked.includes(id);

  const blockTarget = (id: string, kind: ReportTargetKind) => {
    const s = state.value;
    const blocked = s.blocked.includes(id) ? s.blocked : [...s.blocked, id];
    if (kind === "thread") {
      state.value = {
        ...s,
        blocked,
        matches: s.matches.map((m) => (m.threadId === id ? { ...m, status: "closed" as const } : m)),
      };
      return;
    }
    state.value = {
      ...s,
      blocked,
      peers: s.peers.map((p) => (p.id === id ? { ...p, presence: "left" as const } : p)),
      matches: s.matches.map((m) => (m.peerId === id ? { ...m, status: "closed" as const } : m)),
    };
  };

  const unblockTarget = (id: string) => {
    state.value = { ...state.value, blocked: state.value.blocked.filter((b) => b !== id) };
  };

  const reportTarget = (input: {
    targetId: string;
    targetKind: ReportTargetKind;
    reason: ReportReason;
    note?: string;
    blocked: boolean;
  }) => {
    const record: ReportRecord = {
      id: makeRecordUid("rep"),
      targetId: input.targetId,
      targetKind: input.targetKind,
      reason: input.reason,
      note: input.note,
      at: Date.now(),
      blocked: input.blocked,
    };
    state.value = { ...state.value, reports: [record, ...state.value.reports] };
  };

  return {
    sendWave,
    sendMessageRequest,
    passPeer,
    closeMatch,
    isBlocked,
    blockTarget,
    unblockTarget,
    reportTarget,
  };
}
