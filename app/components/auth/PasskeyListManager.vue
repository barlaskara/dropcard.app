<script setup lang="ts">
import { ref } from "vue";
import { PASSKEY_NAME_MAX_LENGTH, type AuthPasskeySummaryDto } from "@dropnote/contracts";
import { Check, Fingerprint, Loader2, Pencil, Plus, Trash2, X } from "lucide-vue-next";

const props = withDefaults(
  defineProps<{
    passkeys: AuthPasskeySummaryDto[];
    loading?: boolean;
    busy?: boolean;
    supported?: boolean;
    error?: string | null;
    addLabel?: string;
    emptyText?: string;
  }>(),
  {
    loading: false,
    busy: false,
    supported: true,
    error: null,
    addLabel: "Add Passkey / Security Key",
    emptyText: "No Passkeys registered yet. Add one for instant passwordless sign-in or plug in a hardware security key.",
  },
);

const emit = defineEmits<{
  add: [];
  rename: [id: string, name: string];
  remove: [id: string];
}>();

const editingId = ref<string | null>(null);
const editDraft = ref("");

function formatDate(iso: string | null): string {
  if (!iso) return "Recently added";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "Recently added";
  }
}

function startRename(pk: AuthPasskeySummaryDto) {
  editingId.value = pk.id;
  editDraft.value = pk.name || "";
}

function cancelRename() {
  editingId.value = null;
  editDraft.value = "";
}

function submitRename(id: string) {
  const next = editDraft.value.trim();
  if (!next) return;
  emit("rename", id, next);
  editingId.value = null;
  editDraft.value = "";
}
</script>

<template>
  <div class="space-y-3">
    <div v-if="props.supported" class="flex flex-wrap items-center justify-between gap-2">
      <button
        type="button"
        :disabled="props.busy"
        class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-50"
        @click="emit('add')"
      >
        <Loader2 v-if="props.busy" class="size-3.5 animate-spin" aria-hidden="true" />
        <Plus v-else class="size-3.5" aria-hidden="true" />
        <span>{{ props.busy ? "Working…" : props.addLabel }}</span>
      </button>
    </div>

    <p
      v-if="props.error"
      class="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      {{ props.error }}
    </p>

    <div
      v-if="props.loading"
      class="flex items-center gap-2 py-2 text-xs text-muted-foreground"
    >
      <Loader2 class="size-3.5 animate-spin text-primary" aria-hidden="true" />
      <span>Loading passkeys…</span>
    </div>

    <div
      v-else-if="props.passkeys.length === 0"
      class="rounded-xl border border-border bg-surface-2 p-3.5 text-xs text-muted-foreground"
    >
      {{ props.emptyText }}
    </div>

    <ul v-else class="space-y-2">
      <li
        v-for="pk in props.passkeys"
        :key="pk.id"
        class="rounded-xl border border-border bg-surface-2 px-3.5 py-2.5"
      >
        <form
          v-if="editingId === pk.id"
          class="flex flex-wrap items-center gap-2"
          @submit.prevent="submitRename(pk.id)"
        >
          <input
            v-model="editDraft"
            type="text"
            :maxlength="PASSKEY_NAME_MAX_LENGTH"
            required
            aria-label="Passkey nickname"
            placeholder="e.g. Work Laptop YubiKey"
            class="min-h-9 min-w-[160px] flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus-visible:border-ring"
            @keydown.esc.prevent="cancelRename"
          />
          <button
            type="submit"
            :disabled="props.busy || !editDraft.trim()"
            class="theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
          >
            <Check class="size-3" aria-hidden="true" />
            <span>Save</span>
          </button>
          <button
            type="button"
            class="theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            @click="cancelRename"
          >
            <X class="size-3" aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </form>

        <div v-else class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex min-w-0 flex-1 items-start gap-2.5">
            <Fingerprint class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <div class="min-w-0">
              <p class="truncate text-xs font-semibold text-foreground">
                {{ pk.name || "Passkey" }}
              </p>
              <p class="text-[11px] text-muted-foreground">
                {{ pk.backedUp ? "Synced" : "On-device" }} · Added {{ formatDate(pk.createdAt) }}
              </p>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              :disabled="props.busy"
              class="theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
              @click="startRename(pk)"
            >
              <Pencil class="size-3" aria-hidden="true" />
              <span>Rename</span>
            </button>
            <button
              type="button"
              :disabled="props.busy"
              class="theme-motion inline-flex min-h-8 items-center gap-1 rounded-lg border border-destructive/25 bg-destructive/10 px-2.5 text-[11px] font-semibold text-destructive hover:bg-destructive/20 disabled:opacity-50"
              @click="emit('remove', pk.id)"
            >
              <Trash2 class="size-3" aria-hidden="true" />
              <span>Remove</span>
            </button>
          </div>
        </div>
      </li>
    </ul>
  </div>
</template>
