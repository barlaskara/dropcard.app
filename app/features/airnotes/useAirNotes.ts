import { onUnmounted, ref, watch } from "vue";
import {
  validateTextNoLinks,
  type AirNoteCommentDto,
  type AirNoteDto,
  type AirNoteEditInput,
  type AirNoteModerationActionDto,
  type FeedVoteValueDto,
} from "@dropnote/contracts";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import { useAuthed } from "~/composables/useAuthed";
import {
  TTL_AIRNOTES_COMMENTS_MS,
  TTL_AIRNOTES_MINE_MS,
  TTL_AIRNOTES_NEARBY_MS,
} from "~/config/cacheTtls";
import { useUserLocation } from "~/features/location/useUserLocation";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import {
  dedupeInflight,
  invalidateViewCachePrefix,
  readViewCache,
  writeViewCache,
} from "~/utils/view-cache";

interface AirNotesNearbyCachePayload {
  notes: AirNoteDto[];
  canModerate: boolean;
  unlockedCount: number;
  lockedCount: number;
}

const MINE_CACHE_PREFIX = "airnotes:mine:";
const NEARBY_CACHE_PREFIX = "airnotes:nearby:";
const COMMENTS_CACHE_PREFIX = "airnotes:comments:";

/**
 * Clears cached AirNotes so the next visit reflects newly dropped notes.
 */
export function invalidateAirNotesCache(): void {
  invalidateViewCachePrefix("airnotes:");
}

export function useAirNotes() {
  const { authed, ready: authReady, user } = useAuthed();
  const {
    coords: userCoords,
    status: geoStatus,
    error: geoError,
    ensureLocation,
    detectGps,
    startWatch,
    stopWatch,
  } = useUserLocation();

  const discoveryRadiusKm = useState<number>("dn:airnotes:radius", () => 5);
  const visibilityFilter = useState<"all" | "public" | "friends" | "mine">(
    "dn:airnotes:filter",
    () => "all",
  );
  const sortMode = useState<"nearest" | "recent" | "top">("dn:airnotes:sort", () => "nearest");

  const notes = ref<AirNoteDto[]>([]);
  const myNotes = ref<AirNoteDto[]>([]);
  const canModerate = ref(false);
  const unlockedCount = ref(0);
  const lockedCount = ref(0);

  const loading = ref(false);
  const loadingMine = ref(false);
  const loadError = ref<string | null>(null);

  const commentsByNote = ref<Record<string, AirNoteCommentDto[]>>({});
  const loadingCommentsByNote = ref<Record<string, boolean>>({});
  const lastNotifiedIds = ref<string[]>([]);

  const liveWatchActive = ref(false);
  let mounted = true;
  let nearbyRequestSeq = 0;

  function buildNearbyCacheKey(coords: { lat: number; lng: number }): string {
    return `${NEARBY_CACHE_PREFIX}${authed.value ? "auth" : "guest"}:${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}:${discoveryRadiusKm.value}:${visibilityFilter.value}:${sortMode.value}`;
  }

  function getMineCacheKey(): string {
    return `${MINE_CACHE_PREFIX}${user.value?.id ?? "authed"}`;
  }

  function applyNearbyPayload(payload: AirNotesNearbyCachePayload): void {
    notes.value = payload.notes;
    canModerate.value = payload.canModerate;
    unlockedCount.value = payload.unlockedCount;
    lockedCount.value = payload.lockedCount;
  }

  // Synchronously hydrate from in-memory cache on mount to avoid empty flashes
  if (userCoords.value) {
    const cachedNearby = readViewCache<AirNotesNearbyCachePayload>(
      buildNearbyCacheKey(userCoords.value),
      TTL_AIRNOTES_NEARBY_MS,
    );
    if (cachedNearby) {
      applyNearbyPayload(cachedNearby.data);
    }
  }
  if (authed.value) {
    const cachedMine = readViewCache<AirNoteDto[]>(getMineCacheKey(), TTL_AIRNOTES_MINE_MS);
    if (cachedMine) {
      myNotes.value = cachedMine.data;
    }
  }

  function patchNoteInLists(noteId: string, updater: (n: AirNoteDto) => AirNoteDto) {
    notes.value = notes.value.map((n) => (n.id === noteId ? updater(n) : n));
    myNotes.value = myNotes.value.map((n) => (n.id === noteId ? updater(n) : n));
    invalidateViewCachePrefix(NEARBY_CACHE_PREFIX);
    invalidateViewCachePrefix(MINE_CACHE_PREFIX);
  }

  function removeNoteFromLists(noteId: string) {
    const removed = notes.value.find((n) => n.id === noteId);
    notes.value = notes.value.filter((n) => n.id !== noteId);
    myNotes.value = myNotes.value.filter((n) => n.id !== noteId);
    if (removed) {
      if (removed.unlocked) {
        unlockedCount.value = Math.max(0, unlockedCount.value - 1);
      } else {
        lockedCount.value = Math.max(0, lockedCount.value - 1);
      }
    }
    invalidateViewCachePrefix(NEARBY_CACHE_PREFIX);
    invalidateViewCachePrefix(MINE_CACHE_PREFIX);
  }

  async function refreshNearby(
    coordsOverride?: { lat: number; lng: number; accuracyM?: number | null },
    options: { force?: boolean; notifyUnlocks?: boolean } = {},
  ) {
    const coords = coordsOverride ?? userCoords.value;
    if (!coords) return;

    const cacheKey = buildNearbyCacheKey(coords);
    const cached = readViewCache<AirNotesNearbyCachePayload>(cacheKey, TTL_AIRNOTES_NEARBY_MS);
    if (cached) {
      applyNearbyPayload(cached.data);
      loadError.value = null;
      if (!options.force && cached.fresh) {
        return;
      }
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      if (!cached && notes.value.length === 0) {
        loadError.value = "You are currently offline.";
      }
      return;
    }

    const previouslyLocked = new Set(
      notes.value.filter((n) => !n.unlocked).map((n) => n.id),
    );
    const notifiedSet = new Set(lastNotifiedIds.value);

    const seq = ++nearbyRequestSeq;
    loading.value = true;
    loadError.value = null;
    try {
      const fetchFn = () =>
        apiClient.airnotes.nearby({
          lat: coords.lat,
          lng: coords.lng,
          accuracyM: coords.accuracyM ?? undefined,
          discoveryRadiusKm: discoveryRadiusKm.value,
          visibilityFilter: visibilityFilter.value,
          sort: sortMode.value,
        });
      const res = options.force
        ? await fetchFn()
        : await dedupeInflight(cacheKey, fetchFn);
      if (!mounted || seq !== nearbyRequestSeq) return;

      const payload: AirNotesNearbyCachePayload = {
        notes: res.notes,
        canModerate: res.canModerate,
        unlockedCount: res.unlockedCount,
        lockedCount: res.lockedCount,
      };
      applyNearbyPayload(payload);
      writeViewCache(cacheKey, payload);

      if (options.notifyUnlocks && previouslyLocked.size > 0) {
        const newlyUnlocked = res.notes.filter(
          (n) => n.unlocked && previouslyLocked.has(n.id) && !notifiedSet.has(n.id),
        );
        if (newlyUnlocked.length > 0) {
          const nextNotified = [...lastNotifiedIds.value];
          for (const n of newlyUnlocked) {
            if (!notifiedSet.has(n.id)) {
              notifiedSet.add(n.id);
              nextNotified.push(n.id);
            }
          }
          lastNotifiedIds.value = nextNotified.slice(-100);
          toast.success(
            newlyUnlocked.length === 1
              ? `AirNote unlocked${newlyUnlocked[0]!.placeLabel ? ` at ${newlyUnlocked[0]!.placeLabel}` : ""}!`
              : `${newlyUnlocked.length} nearby AirNotes unlocked!`,
          );
        }
      }
    } catch (e) {
      if (!mounted || seq !== nearbyRequestSeq) return;
      if (notes.value.length === 0) {
        loadError.value = sanitizeErrorMessage(e, "Could not load nearby AirNotes.");
      }
    } finally {
      if (seq === nearbyRequestSeq) {
        loading.value = false;
      }
    }
  }

  async function detectLocationAndLoad(
    forceFresh = false,
  ): Promise<{ lat: number; lng: number; accuracyM: number | null } | null> {
    const resolved = forceFresh ? await detectGps({ forceFresh: true }) : await ensureLocation();
    if (!resolved) {
      if (geoError.value && notes.value.length === 0) {
        loadError.value = geoError.value;
      }
      return null;
    }
    const next = { lat: resolved.lat, lng: resolved.lng, accuracyM: resolved.accuracyM };
    await refreshNearby(next, { force: forceFresh });
    return next;
  }

  async function refreshMyNotes(options: { force?: boolean } = {}) {
    if (!authed.value) {
      myNotes.value = [];
      return;
    }

    const mineKey = getMineCacheKey();
    const cached = readViewCache<AirNoteDto[]>(mineKey, TTL_AIRNOTES_MINE_MS);
    if (cached) {
      myNotes.value = cached.data;
      if (!options.force && cached.fresh) {
        return;
      }
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }

    loadingMine.value = true;
    try {
      const fetchFn = () => apiClient.airnotes.mine();
      const res = options.force ? await fetchFn() : await dedupeInflight(mineKey, fetchFn);
      if (!mounted) return;
      myNotes.value = res.notes;
      writeViewCache(mineKey, res.notes);
    } catch (e) {
      if (myNotes.value.length === 0) {
        toast.error(sanitizeErrorMessage(e, "Could not load your AirNotes."));
      }
    } finally {
      if (mounted) {
        loadingMine.value = false;
      }
    }
  }

  async function editNote(input: AirNoteEditInput): Promise<boolean> {
    const bodyCheck = validateTextNoLinks(input.body);
    if (!bodyCheck.ok) {
      toast.error(bodyCheck.message);
      return false;
    }
    try {
      const res = await apiClient.airnotes.edit({
        airNoteId: input.airNoteId,
        body: input.body.trim(),
        placeLabel:
          input.placeLabel === undefined ? undefined : input.placeLabel?.trim() || null,
        visibility: input.visibility,
        radiusM: input.radiusM,
      });
      patchNoteInLists(input.airNoteId, (prev) => ({
        ...res.note,
        distanceM: prev.distanceM,
      }));
      toast.success("AirNote updated.");
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not update AirNote."));
      return false;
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
        accuracyM: userCoords.value.accuracyM ?? undefined,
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

  async function loadComments(airNoteId: string, options?: { force?: boolean }) {
    if (!userCoords.value) return;
    const commentCacheKey = `${COMMENTS_CACHE_PREFIX}${airNoteId}`;
    const cached = readViewCache<AirNoteCommentDto[]>(
      commentCacheKey,
      TTL_AIRNOTES_COMMENTS_MS,
    );
    if (cached) {
      commentsByNote.value = { ...commentsByNote.value, [airNoteId]: cached.data };
      if (!options?.force && cached.fresh) {
        return;
      }
    }

    loadingCommentsByNote.value = { ...loadingCommentsByNote.value, [airNoteId]: true };
    try {
      const fetchFn = () =>
        apiClient.airnotes
          .comments({
            airNoteId,
            lat: userCoords.value!.lat,
            lng: userCoords.value!.lng,
            accuracyM: userCoords.value!.accuracyM ?? undefined,
          })
          .then((res) => res.comments);
      const comments = options?.force ? await fetchFn() : await dedupeInflight(commentCacheKey, fetchFn);
      commentsByNote.value = { ...commentsByNote.value, [airNoteId]: comments };
      writeViewCache(commentCacheKey, comments);
    } catch (e) {
      if (!commentsByNote.value[airNoteId]?.length) {
        toast.error(sanitizeErrorMessage(e, "Could not load comments for this AirNote."));
      }
    } finally {
      loadingCommentsByNote.value = { ...loadingCommentsByNote.value, [airNoteId]: false };
    }
  }

  async function addComment(airNoteId: string, body: string): Promise<boolean> {
    if (!userCoords.value) {
      toast.error("Enable location first so proximity can be verified.");
      return false;
    }
    const textCheck = validateTextNoLinks(body);
    if (!textCheck.ok) {
      toast.error(textCheck.message);
      return false;
    }
    try {
      const res = await apiClient.airnotes.comment({
        airNoteId,
        body: body.trim(),
        lat: userCoords.value.lat,
        lng: userCoords.value.lng,
        accuracyM: userCoords.value.accuracyM ?? undefined,
      });
      const existing = commentsByNote.value[airNoteId] ?? [];
      commentsByNote.value = {
        ...commentsByNote.value,
        [airNoteId]: [...existing, res.comment],
      };
      invalidateViewCachePrefix(COMMENTS_CACHE_PREFIX);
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

  async function editComment(airNoteId: string, commentId: string, body: string): Promise<boolean> {
    const trimmed = body.trim();
    if (!trimmed) return false;
    const textCheck = validateTextNoLinks(trimmed);
    if (!textCheck.ok) {
      toast.error(textCheck.message);
      return false;
    }
    try {
      const res = await apiClient.airnotes.editComment({ commentId, body: trimmed });
      const existing = commentsByNote.value[airNoteId] ?? [];
      commentsByNote.value = {
        ...commentsByNote.value,
        [airNoteId]: existing.map((c) => (c.id === commentId ? res.comment : c)),
      };
      invalidateViewCachePrefix(COMMENTS_CACHE_PREFIX);
      toast.success("Comment updated.");
      return true;
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not update comment."));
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
            const nextList =
              action === "delete_comment"
                ? list.filter((c) => c.id !== targetId)
                : list.map((c) => (c.id === targetId ? { ...c, status: "hidden" as const } : c));
            commentsByNote.value = {
              ...commentsByNote.value,
              [noteId]: nextList,
            };
          }
        }
        invalidateViewCachePrefix(COMMENTS_CACHE_PREFIX);
      }
      toast.success("Moderation action applied.");
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Moderation action failed."));
    }
  }

  function stopLiveWatch() {
    stopWatch();
    liveWatchActive.value = false;
  }

  function toggleLiveWatch() {
    if (liveWatchActive.value) {
      stopLiveWatch();
      return;
    }
    lastNotifiedIds.value = notes.value.filter((n) => n.unlocked).map((n) => n.id);
    const started = startWatch(
      (next) => {
        if (!mounted) return;
        // Always force refresh during Walk Watch so 50m–100m unlock radii are checked immediately.
        void refreshNearby(next, { force: true, notifyUnlocks: true });
      },
      {
        minMoveMeters: 15,
        onError: () => {
          liveWatchActive.value = false;
        },
      },
    );
    if (!started) {
      toast.error("Live GPS watch is not supported by this browser.");
      return;
    }
    liveWatchActive.value = true;
  }

  watch(
    [authReady, authed],
    ([ready, isAuthed], [prevReady, prevAuthed]) => {
      if (!ready) return;
      if (!isAuthed) {
        myNotes.value = [];
      }
      if (prevReady && isAuthed !== prevAuthed && userCoords.value) {
        void refreshNearby(userCoords.value, { force: true });
      }
    },
  );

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
    canModerate,
    unlockedCount,
    lockedCount,
    loading,
    loadingMine,
    loadError,
    commentsByNote,
    loadingCommentsByNote,
    liveWatchActive,
    detectLocationAndLoad,
    refreshNearby,
    refreshMyNotes,
    editNote,
    renewNote,
    deleteNote,
    voteNote,
    loadComments,
    addComment,
    editComment,
    moderateTarget,
    toggleLiveWatch,
  };
}
