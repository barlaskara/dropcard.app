<script setup lang="ts">
import { ref, watch, onUnmounted } from "vue";
import { UserPlus } from "lucide-vue-next";
import { apiPost } from "~/utils/api";
import { useAnonToken } from "~/composables/useAnonToken";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";

type RequestRow = { id: string; created_at: string; display_name: string | null };

const emit = defineEmits<{
  change: [];
}>();

const anonToken = useAnonToken();
const { ready } = useDeviceIdentity();

const requests = ref<RequestRow[]>([]);
const busy = ref<string | null>(null);
let timer: ReturnType<typeof setInterval> | null = null;

async function load() {
  const res = await apiPost<{ requests: RequestRow[] }>("/api/contacts/list-requests", {
    anonToken: anonToken.value || undefined,
  });
  requests.value = res.requests;
}

watch(
  [ready, anonToken],
  ([isReady]) => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (!isReady) return;
    load().catch(() => {});
    timer = setInterval(() => load().catch(() => {}), 10000);
  },
  { immediate: true },
);

onUnmounted(() => {
  if (timer) clearInterval(timer);
});

async function answer(id: string, accept: boolean) {
  busy.value = id;
  try {
    await apiPost("/api/contacts/respond", {
      requestId: id,
      accept,
      anonToken: anonToken.value || undefined,
    });
    await load();
    emit("change");
  } finally {
    busy.value = null;
  }
}
</script>

<template>
  <div v-if="requests.length" class="space-y-3">
    <p class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
      <UserPlus class="size-3.5" aria-hidden="true" />
      <span>Connect requests</span>
    </p>
    <ul class="space-y-2">
      <li
        v-for="r in requests"
        :key="r.id"
        class="surface-card flex items-center gap-3 border-primary/30 p-4"
      >
        <div class="min-w-0 flex-1">
          <p class="truncate font-display text-sm font-semibold text-foreground">
            {{ r.display_name ?? `Someone · ${r.id.slice(0, 4)}` }}
          </p>
          <p class="text-xs text-muted-foreground">wants to stay connected</p>
        </div>
        <button
          type="button"
          :disabled="busy === r.id"
          class="theme-motion min-h-9 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
          @click="answer(r.id, true)"
        >
          Accept
        </button>
        <button
          type="button"
          :disabled="busy === r.id"
          class="theme-motion min-h-9 rounded-xl border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
          @click="answer(r.id, false)"
        >
          Ignore
        </button>
      </li>
    </ul>
  </div>
</template>
