import { onUnmounted, ref } from "vue";
import type {
  AirNoteCommentDto,
  AirNoteCreateInput,
  AirNoteDto,
  AirNoteModerationActionDto,
  AirNoteVisibilityDto,
  FeedVoteValueDto,
} from "@dropnote/contracts";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import { useAuthed } from "~/composables/useAuthed";
import { useGeolocation } from "~/composables/useGeolocation";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

function approxDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function useAirNotes() {
  const { authed } = useAuthed();
  const { requestLocation, status: geoStatus, error: geoError } = useGeolocation();

  const userCoords = ref<{ lat: number; lng: number } | null>(null);
  const discoveryRadiusKm = ref<number>(3);
  const visibilityFilter = ref<"all" | "public" | "friends" | "mine">("all");
  const sortMode = ref<"nearest" | "recent" | "top">("nearest");

  const notes = ref<AirNoteDto[]>([]);
  const myNotes = ref<AirNoteDto[]>([]);
  const canCreate = ref(false);
  const canModerate = ref(false);
  const unlockedCount = ref(0);
  const lockedCount = ref(0);

  const loading = ref(false);
  const loadingMine = ref(false);
  const creating = ref(false);
  const loadError = ref<string | null>(null);

  const commentsByNote = ref<Record<string, AirNoteCommentDto[]>>({});
  const loadingCommentsByNote = ref<Record<string, boolean>>({});
  const canCommentByNote = ref<Record<string, boolean>>({});

  const liveWatchActive = ref(false);
  let watchId: number | null = null;
  let lastWatchRefreshCoords: { lat: number; lng: number } | null = null;
  let mounted = true;

  function patchNoteInLists(noteId: string, updater: (n: AirNoteDto) => AirNoteDto) {
    notes.value = notes.value.map((n) => (n.id === noteId ? updater(n) : n));
    myNotes.value = myNotes.value.map((n) => (n.id === noteId ? updater(n) : n));
  }

  function removeNoteFromLists(noteId: string) {
    notes.value = notes.value.filter((n) => n.id !== noteId);
    myNotes.value = myNotes.value.filter((n) => n.id !== noteId);
  }

  async function refreshNearby(
    coordsOverride?: { lat: number; lng: number },
    options: { notifyUnlocks?: boolean } = {},
  ) {
    const coords = coordsOverride ?? userCoords.value;
    if (!coords) return;

    const previouslyLocked = new Set(
      notes.value.filter((n) => !n.unlocked).map((n) => n.id),
    );

    loading.value = true;
    loadError.value = null;
    try {
      const res = await apiClient.airnotes.nearby({
        lat: coords.lat,
        lng: coords.lng,
        discoveryRadiusKm: discoveryRadiusKm.value,
        visibilityFilter: visibilityFilter.value,
        sort: sortMode.value,
      });
      if (!mounted) return;
      notes.value = res.notes;
      canCreate.value = res.canCreate;
      canModerate.value = res.canModerate;
      unlockedCount.value = res.unlockedCount;
      lockedCount.value = res.lockedCount;

      if (options.notifyUnlocks && previouslyLocked.size > 0) {
        const newlyUnlocked = res.notes.filter((n) => n.unlocked && previouslyLocked.has(n.id));
        if (newlyUnlocked.length > 0) {
          toast.success(
            newlyUnlocked.length === 1
              ? `AirNote unlocked${newlyUnlocked[0]!.placeLabel ? ` at ${newlyUnlocked[0]!.placeLabel}` : ""}!`
              : `${newlyUnlocked.length} nearby AirNotes unlocked!`,
          );
        }
      }
    } catch (e) {
      loadError.value = sanitizeErrorMessage(e, "Could not load nearby AirNotes.");
    } finally {
      loading.value = false;
    }
  }

  async function detectLocationAndLoad(): Promise<{ lat: number; lng: number } | null> {
    const coords = await requestLocation();
    if (!coords) {
      if (geoError.value) {
        loadError.value = geoError.value;
      }
      return null;
    }
    const next = { lat: coords.lat, lng: coords.lng };
    userCoords.value = next;
    lastWatchRefreshCoords = next;
    await refreshNearby(next);
    return next;
  }

  async function refreshMyNotes() {
    if (!authed.value) {
      myNotes.value = [];
      return;
    }
    loadingMine.value = true;
    try {
      const res = await apiClient.airnotes.mine();
      myNotes.value = res.notes;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not load your AirNotes."));
    } finally {
      loadingMine.value = false;
    }
  }

  async function createNote(input: {
    body: string;
    placeLabel?: string | null;
    lat: number;
    lng: number;
    radiusM: number;
    visibility: AirNoteVisibilityDto;
    expiresInDays: number;
  }): Promise<boolean> {
    creating.value = true;
    try {
      const payload: AirNoteCreateInput = {
        body: input.body.trim(),
        placeLabel: input.placeLabel?.trim() || null,
        lat: input.lat,
        lng: input.lng,
        radiusM: input.radiusM,
        visibility: input.visibility,
        expiresInDays: input.expiresInDays,
      };
      const res = await apiClient.airnotes.create(payload);
      notes.value = [res.note, ...notes.value];
      myNotes.value = [res.note, ...myNotes.value];
      unlockedCount.value += 1;
      toast.success(`AirNote dropped (${res.note.radiusM}m radius).`);
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not drop AirNote."));
      return false;
    } finally {
      creating.value = false;
    }
  }

  async function renewNote(airNoteId: string, expiresInDays = 30): Promise<boolean> {
    try {
      const res = await apiClient.airnotes.renew({ airNoteId, expiresInDays });
      patchNoteInLists(airNoteId, (prev) => ({
        ...res.note,
        distanceM: prev.distanceM,
      }));
      toast.success(`Renewed for ${expiresInDays} days.`);
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not renew AirNote."));
      return false;
    }
  }

  async function deleteNote(airNoteId: string): Promise<boolean> {
    try {
      await apiClient.airnotes.remove({ airNoteId });
      removeNoteFromLists(airNoteId);
      toast.success("AirNote deleted.");
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not delete AirNote."));
      return false;
    }
  }

  async function voteNote(airNoteId: string, direction: -1 | 1) {
    if (!userCoords.value) {
      toast.error("Enable location first so proximity can be verified.");
      return;
    }
    const target = notes.value.find((n) => n.id === airNoteId);
    const nextValue: FeedVoteValueDto = target?.myVote === direction ? 0 : direction;
    try {
      const res = await apiClient.airnotes.vote({
        airNoteId,
        value: nextValue,
        lat: userCoords.value.lat,
        lng: userCoords.value.lng,
      });
      patchNoteInLists(airNoteId, (n) => ({
        ...n,
        upvotes: res.upvotes,
        downvotes: res.downvotes,
        score: res.score,
        myVote: res.myVote,
      }));
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Move inside the AirNote radius to vote."));
    }
  }

  async function loadComments(airNoteId: string) {
    if (!userCoords.value) return;
    loadingCommentsByNote.value = { ...loadingCommentsByNote.value, [airNoteId]: true };
    try {
      const res = await apiClient.airnotes.comments({
        airNoteId,
        lat: userCoords.value.lat,
        lng: userCoords.value.lng,
      });
      commentsByNote.value = { ...commentsByNote.value, [airNoteId]: res.comments };
      canCommentByNote.value = { ...canCommentByNote.value, [airNoteId]: res.canComment };
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not load comments for this AirNote."));
    } finally {
      loadingCommentsByNote.value = { ...loadingCommentsByNote.value, [airNoteId]: false };
    }
  }

  async function addComment(airNoteId: string, body: string): Promise<boolean> {
    if (!userCoords.value) {
      toast.error("Enable location first so proximity can be verified.");
      return false;
    }
    try {
      const res = await apiClient.airnotes.comment({
        airNoteId,
        body: body.trim(),
        lat: userCoords.value.lat,
        lng: userCoords.value.lng,
      });
      const existing = commentsByNote.value[airNoteId] ?? [];
      commentsByNote.value = {
        ...commentsByNote.value,
        [airNoteId]: [...existing, res.comment],
      };
      patchNoteInLists(airNoteId, (n) => ({
        ...n,
        commentsCount: res.commentsCount,
      }));
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Move inside the AirNote radius to comment."));
      return false;
    }
  }

  async function moderateTarget(action: AirNoteModerationActionDto, targetId: string) {
    try {
      await apiClient.airnotes.moderate({ action, targetId });
      if (action === "delete_note" || action === "hide_note") {
        if (action === "delete_note") {
          removeNoteFromLists(targetId);
        } else {
          patchNoteInLists(targetId, (n) => ({ ...n, status: "hidden" }));
        }
      } else {
        for (const [noteId, list] of Object.entries(commentsByNote.value)) {
          if (list.some((c) => c.id === targetId)) {
            commentsByNote.value = {
              ...commentsByNote.value,
              [noteId]:
                action === "delete_comment"
                  ? list.filter((c) => c.id !== targetId)
                  : list.map((c) => (c.id === targetId ? { ...c, status: "hidden" } : c)),
            };
          }
        }
      }
      toast.success("Moderation action applied.");
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Moderation action failed."));
    }
  }

  function stopLiveWatch() {
    if (watchId !== null && typeof navigator !== "undefined" && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(watchId);
    }
    watchId = null;
    liveWatchActive.value = false;
  }

  function toggleLiveWatch() {
    if (liveWatchActive.value) {
      stopLiveWatch();
      return;
    }
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast.error("Live GPS watch is not supported by this browser.");
      return;
    }
    liveWatchActive.value = true;
    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!mounted) return;
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        userCoords.value = next;
        const moved = lastWatchRefreshCoords
          ? approxDistanceMeters(
              lastWatchRefreshCoords.lat,
              lastWatchRefreshCoords.lng,
              next.lat,
              next.lng,
            )
          : Infinity;
        if (moved >= 15) {
          lastWatchRefreshCoords = next;
          void refreshNearby(next, { notifyUnlocks: true });
        }
      },
      () => {
        stopLiveWatch();
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 10_000 },
    );
  }

  onUnmounted(() => {
    mounted = false;
    stopLiveWatch();
  });

  return {
    authed,
    geoStatus,
    userCoords,
    discoveryRadiusKm,
    visibilityFilter,
    sortMode,
    notes,
    myNotes,
    canCreate,
    canModerate,
    unlockedCount,
    lockedCount,
    loading,
    loadingMine,
    creating,
    loadError,
    commentsByNote,
    loadingCommentsByNote,
    canCommentByNote,
    liveWatchActive,
    detectLocationAndLoad,
    refreshNearby,
    refreshMyNotes,
    createNote,
    renewNote,
    deleteNote,
    voteNote,
    loadComments,
    addComment,
    moderateTarget,
    toggleLiveWatch,
  };
}
