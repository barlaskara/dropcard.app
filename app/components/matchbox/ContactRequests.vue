<script setup lang="ts">
import { ref, watch, onUnmounted } from "vue";
import { Mail, UserPlus } from "lucide-vue-next";
import { toast } from "vue-sonner";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { apiPost } from "~/utils/api";
import { useAnonToken } from "~/composables/useAnonToken";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useNotifications } from "~/composables/useNotifications";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import type { AvatarCustomConfig } from "~~/shared/identity/types";
import { GENDER_LABELS, type GenderOption } from "~~/shared/matchbox/types";

type RequestRow = {
  id: string;
  created_at: string;
  display_name: string | null;
  age?: number | null;
  gender?: GenderOption | null;
  avatar_mode?: "photo" | "cartoon";
  photo_url?: string | null;
  avatar_config?: AvatarCustomConfig | null;
  avatar_seed?: string;
  anonymity?: number;
  note?: string | null;
  space_name?: string | null;
  kind?: "dm" | "contact";
};

const emit = defineEmits<{
  change: [];
}>();

const anonToken = useAnonToken();
const { authed } = useAuthed();
const { ready, anonSupported } = useDeviceIdentity();
const { pendingRequestsCount, requestsRevision, realtimeConnected, syncPendingRequests } =
  useNotifications();
const isOnline = useOnlineStatus();

const requests = ref<RequestRow[]>([]);
const busy = ref<string | null>(null);
let timer: ReturnType<typeof setInterval> | null = null;

async function load() {
  if (!isOnline.value || (!anonSupported.value && !authed.value)) return;
  const res = await apiPost<{ requests: RequestRow[] }>("/api/contacts/list-requests", {
    anonToken: anonToken.value || undefined,
  });
  requests.value = res.requests;
  pendingRequestsCount.value = res.requests.length;
}

watch(
  [ready, anonToken, requestsRevision, anonSupported, authed],
  ([isReady]) => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (!isReady || (!anonSupported.value && !authed.value)) return;
    load().catch(() => {});
    if (!realtimeConnected.value) {
      timer = setInterval(() => load().catch(() => {}), 15000);
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  if (timer) clearInterval(timer);
});

async function answer(req: RequestRow, accept: boolean) {
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to respond to this request.");
    return;
  }
  busy.value = req.id;
  try {
    const res = await apiPost<{ status: "connected" | "ignored"; chatId: string | null }>(
      "/api/contacts/respond",
      {
        requestId: req.id,
        accept,
        anonToken: anonToken.value || undefined,
      },
    );
    await load();
    await syncPendingRequests();
    emit("change");
    if (accept && res?.chatId) {
      toast.success("Request accepted — opening chat");
      await navigateTo(`/chat/${res.chatId}`);
    } else if (!accept) {
      toast.success("Request declined");
    }
  } catch (err) {
    toast.error(sanitizeErrorMessage(err, "Could not update request."));
  } finally {
    busy.value = null;
  }
}
</script>

<template>
  <div v-if="requests.length" class="space-y-3">
    <p class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
      <Mail class="size-3.5" aria-hidden="true" />
      <span>Pending requests ({{ requests.length }})</span>
    </p>
    <ul class="space-y-2.5">
      <li
        v-for="r in requests"
        :key="r.id"
        class="surface-card space-y-3 border-primary/30 p-4"
      >
        <div class="flex items-start gap-3">
          <CartoonAvatar
            :seed="r.avatar_seed || r.id"
            :size="46"
            :fuzz="r.anonymity ?? 0.2"
            :config="r.avatar_config ?? undefined"
            :image-url="r.avatar_mode === 'photo' ? (r.photo_url ?? undefined) : undefined"
          />
          <div class="min-w-0 flex-1">
            <div class="flex items-baseline justify-between gap-2">
              <p class="truncate font-display text-sm font-bold text-foreground">
                {{ r.display_name ?? `Visitor · ${r.id.slice(0, 4)}` }}<span
                  v-if="r.age"
                  class="font-semibold tabular-nums"
                >, {{ r.age }}</span>
              </p>
              <span class="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-primary">
                <Mail v-if="r.kind === 'dm'" class="size-3" aria-hidden="true" />
                <UserPlus v-else class="size-3" aria-hidden="true" />
                <span>{{ r.kind === "dm" ? "Direct Msg" : "Connect" }}</span>
              </span>
            </div>
            <p class="text-xs text-muted-foreground">
              <template v-if="r.gender">{{ GENDER_LABELS[r.gender] }} · </template>
              <template v-if="r.space_name">from {{ r.space_name }}</template>
              <template v-else>{{ r.kind === "dm" ? "sent you a Direct Message request" : "wants to stay connected" }}</template>
            </p>
          </div>
        </div>

        <blockquote
          v-if="r.note"
          class="rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-sm leading-relaxed text-foreground"
        >
          “{{ r.note }}”
        </blockquote>

        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            :disabled="busy === r.id"
            class="theme-motion min-h-11 rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-muted-foreground hover:text-foreground disabled:opacity-60"
            @click="answer(r, false)"
          >
            Decline
          </button>
          <button
            type="button"
            :disabled="busy === r.id"
            class="theme-motion min-h-11 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
            @click="answer(r, true)"
          >
            {{ r.kind === "dm" ? "Accept & Reply" : "Accept" }}
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>
