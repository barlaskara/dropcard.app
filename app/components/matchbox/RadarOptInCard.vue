<script setup lang="ts">
import { ref } from "vue";
import { Loader2, Radio, ShieldCheck } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { setUserRadarEnabled } from "~/composables/useAuthed";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

withDefaults(
  defineProps<{
    title?: string;
    description?: string;
    ctaLabel?: string;
  }>(),
  {
    title: "Radar is currently off",
    description:
      "Enable Radar to discover people nearby and check into venue Spaces with symmetric visibility. Radar is off by default so you stay invisible until you turn it on, and you can disable it anytime.",
    ctaLabel: "Enable Radar",
  },
);

const emit = defineEmits<{
  enabled: [];
}>();

const isOnline = useOnlineStatus();
const enabling = ref(false);

async function handleEnable() {
  if (enabling.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to enable Radar.");
    return;
  }
  enabling.value = true;
  try {
    await setUserRadarEnabled(true);
    toast.success("Radar enabled");
    emit("enabled");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not enable Radar right now."));
  } finally {
    enabling.value = false;
  }
}
</script>

<template>
  <section class="surface-card mx-auto max-w-lg space-y-5 p-6 text-center sm:p-7">
    <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary">
      <Radio class="size-6" aria-hidden="true" />
    </div>

    <div class="space-y-1.5">
      <h2 class="font-display text-xl font-bold text-foreground">{{ title }}</h2>
      <p class="mx-auto max-w-md text-xs leading-relaxed text-muted-foreground sm:text-sm">
        {{ description }}
      </p>
    </div>

    <div class="mx-auto flex max-w-md items-start gap-2 rounded-xl border border-border bg-surface-2/80 p-3 text-left text-xs leading-relaxed text-muted-foreground">
      <ShieldCheck class="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden="true" />
      <p>
        Saved to your account across devices. Turning Radar off immediately hides you and removes
        your active Space check-ins.
      </p>
    </div>

    <div class="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
      <button
        type="button"
        :disabled="enabling || !isOnline"
        class="theme-motion inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-xs font-bold text-primary-foreground shadow-soft hover:opacity-95 disabled:opacity-60"
        @click="void handleEnable()"
      >
        <Loader2 v-if="enabling" class="size-4 animate-spin" aria-hidden="true" />
        <Radio v-else class="size-4" aria-hidden="true" />
        <span>{{ enabling ? "Enabling…" : ctaLabel }}</span>
      </button>
    </div>
  </section>
</template>
