<script setup lang="ts">
import { ref } from "vue";
import { ArrowRight, FileQuestion, KeyRound, RotateCcw } from "lucide-vue-next";

defineProps<{
  busy?: boolean;
}>();

const emit = defineEmits<{
  reset: [];
  claimCode: [code: string];
}>();

const codeInput = ref("");

function handleSubmitCode() {
  const code = codeInput.value.trim();
  if (!code) return;
  emit("claimCode", code);
}
</script>

<template>
  <div class="surface-card space-y-5 p-6 text-center">
    <div class="mx-auto flex size-14 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-500 dark:text-amber-400">
      <FileQuestion class="size-7" aria-hidden="true" />
    </div>

    <div>
      <h2 class="font-display text-lg font-bold text-foreground">
        Drawing Not Recognized
      </h2>
      <p class="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
        Camera markers locked, but couldn't verify this exact doodle. You can scan again or use the 6-digit DropCode on the note.
      </p>
    </div>

    <!-- 6-digit code fallback entry -->
    <div class="rounded-2xl border border-primary/25 bg-primary/5 p-4 text-left space-y-3">
      <div class="flex items-center gap-2">
        <KeyRound class="size-4 text-primary shrink-0" aria-hidden="true" />
        <span class="text-xs font-bold text-foreground">
          Open directly with 6-digit code
        </span>
      </div>
      <p class="text-[11px] text-muted-foreground leading-snug">
        Every DropCode or note has a 6-digit code printed or written on it (e.g. #749201).
      </p>
      <form class="flex items-center gap-2" @submit.prevent="handleSubmitCode">
        <input
          v-model="codeInput"
          type="text"
          maxlength="16"
          placeholder="Enter 6-digit code"
          class="min-h-10 flex-1 rounded-xl border border-border bg-background px-3 font-mono text-sm tracking-wider uppercase text-foreground outline-none focus:border-primary placeholder:text-muted-foreground/60"
        />
        <button
          type="submit"
          :disabled="!codeInput.trim() || busy"
          class="theme-motion flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"
        >
          <span>Open Chat</span>
          <ArrowRight class="size-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>

    <div class="flex gap-2">
      <button
        type="button"
        class="theme-motion flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-secondary text-xs font-bold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('reset')"
      >
        <RotateCcw class="size-3.5" aria-hidden="true" />
        <span>Scan Again</span>
      </button>
      <NuxtLink
        to="/"
        class="theme-motion flex min-h-11 items-center justify-center rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        Drop a Note
      </NuxtLink>
    </div>
  </div>
</template>
