import type { Ref } from "vue";
import type {
  AppState,
  ReportReason,
  ReportRecord,
  ReportTargetKind,
} from "~~/shared/matchbox/types";
import { makeRecordUid } from "./storage";

export function useMatchSafety(state: Ref<AppState>) {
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
    isBlocked,
    blockTarget,
    unblockTarget,
    reportTarget,
  };
}
