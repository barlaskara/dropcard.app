<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from "vue";
import { Check, ShieldOff, X } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { useMatchbox } from "~/composables/useMatchbox";
import {
  REPORT_REASONS,
  type ReportReason,
  type ReportTargetKind,
} from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const props = defineProps<{
  open: boolean;
  targetId: string;
  targetKind: ReportTargetKind;
  targetLabel: string;
}>();

const emit = defineEmits<{
  close: [];
  blocked: [];
}>();

const { reportTarget, blockTarget, isBlocked } = useMatchbox();
const reason = ref<ReportReason>("harassment");
const note = ref("");
const alsoBlock = ref(true);
const done = ref(false);
const firstRef = ref<HTMLButtonElement | null>(null);

const blocked = computed(() => isBlocked(props.targetId));

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}

watch(
  () => props.open,
  (isOpen) => {
    if (typeof window === "undefined") return;
    if (isOpen) {
      done.value = false;
      note.value = "";
      reason.value = "harassment";
      alsoBlock.value = true;
      window.addEventListener("keydown", onKey);
      setTimeout(() => firstRef.value?.focus(), 0);
    } else {
      window.removeEventListener("keydown", onKey);
    }
  },
);

onUnmounted(() => {
  if (typeof window !== "undefined") {
    window.removeEventListener("keydown", onKey);
  }
});

function submit() {
  reportTarget({
    targetId: props.targetId,
    targetKind: props.targetKind,
    reason: reason.value,
    note: note.value.trim() || undefined,
    blocked: alsoBlock.value,
  });
  if (alsoBlock.value) {
    blockTarget(props.targetId, props.targetKind);
    toast.success("Reported and blocked", {
      description: "They can't reach you here any more, and the conversation was removed.",
    });
    emit("close");
    emit("blocked");
    return;
  }
  done.value = true;
}
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
    <div class="absolute inset-0 bg-black/75 backdrop-blur-sm" aria-hidden="true" @click="emit('close')" />
    <div
      role="dialog"
      aria-modal="true"
      :aria-label="`Report ${targetLabel}`"
      class="animate-rise relative w-full max-w-md rounded-t-3xl border border-border bg-card text-card-foreground p-5 shadow-lift sm:rounded-3xl"
    >
      <div class="flex items-start gap-3">
        <div class="min-w-0 flex-1">
          <h2 class="font-display text-lg leading-tight">
            {{ done ? "Thanks — that's handled" : "Report or block" }}
          </h2>
          <p class="mt-1 truncate text-xs text-muted-foreground">{{ targetLabel }}</p>
        </div>
        <button
          ref="firstRef"
          type="button"
          aria-label="Close"
          class="theme-motion -mr-1 rounded-full p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          @click="emit('close')"
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      </div>

      <div v-if="done" class="mt-4 space-y-4">
        <p class="flex items-start gap-2 text-sm text-muted-foreground">
          <Check class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          {{
            alsoBlock
              ? "They can't reach you here any more, and the conversation was removed from this device."
              : "Your report was recorded. Nothing about it is shown to them."
          }}
        </p>
        <button
          type="button"
          class="theme-motion min-h-12 w-full rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
          @click="emit('close')"
        >
          Done
        </button>
      </div>

      <div v-else class="mt-4 space-y-4">
        <fieldset class="space-y-2">
          <legend class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            What happened?
          </legend>
          <label
            v-for="r in REPORT_REASONS"
            :key="r.id"
            :class="
              cn(
                'theme-motion flex cursor-pointer items-start gap-3 rounded-xl border p-3',
                reason === r.id ? 'border-primary bg-primary/8' : 'border-border hover:bg-surface-2',
              )
            "
          >
            <input
              type="radio"
              name="report-reason"
              class="mt-1 size-4 accent-[var(--color-primary)]"
              :checked="reason === r.id"
              @change="reason = r.id"
            />
            <span class="min-w-0">
              <span class="block text-sm font-medium">{{ r.label }}</span>
              <span class="block text-xs text-muted-foreground">{{ r.hint }}</span>
            </span>
          </label>
        </fieldset>

        <label class="block">
          <span class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Anything to add (optional)
          </span>
          <textarea
            :value="note"
            rows="3"
            placeholder="Only you and moderation see this."
            class="mt-2 w-full resize-none rounded-xl border border-border bg-surface-2 p-3 text-sm outline-none focus:border-primary"
            @input="note = ($event.target as HTMLTextAreaElement).value.slice(0, 300)"
          />
        </label>

        <label v-if="!blocked" class="flex items-start gap-3 rounded-xl border border-border p-3">
          <input
            v-model="alsoBlock"
            type="checkbox"
            class="mt-1 size-4 accent-[var(--color-primary)]"
          />
          <span>
            <span class="flex items-center gap-1.5 text-sm font-medium">
              <ShieldOff class="size-3.5" aria-hidden="true" /> Also block them
            </span>
            <span class="block text-xs text-muted-foreground">
              Hides them from Radar, closes the match, and removes the conversation here.
            </span>
          </span>
        </label>

        <button
          type="button"
          class="theme-motion min-h-13 w-full rounded-xl bg-primary px-5 py-4 text-base font-semibold text-primary-foreground shadow-soft"
          @click="submit"
        >
          {{ alsoBlock && !blocked ? "Report and block" : "Send report" }}
        </button>
        <p class="text-center text-[11px] text-muted-foreground">
          Prototype: reports are stored on this device only. Production needs a moderation queue,
          rate limits and appeals.
        </p>
      </div>
    </div>
  </div>
</template>
