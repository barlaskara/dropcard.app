<script setup lang="ts">
import { ref } from "vue";
import { Download, Share, Smartphone, X } from "lucide-vue-next";
import { usePWAInstall } from "~/composables/usePWAInstall";

withDefaults(
  defineProps<{
    variant?: "compact" | "card";
  }>(),
  {
    variant: "compact",
  },
);

const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
const showIOSGuide = ref(false);

function handleTrigger() {
  if (isInstallable.value) {
    void install();
  } else {
    showIOSGuide.value = true;
  }
}
</script>

<template>
  <template v-if="!isInstalled">
    <template v-if="variant === 'compact'">
      <button
        v-if="isInstallable || isIOS"
        type="button"
        class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/12 px-2.5 text-xs font-semibold text-primary hover:bg-primary/20"
        title="Install Matchbox as an app"
        @click="handleTrigger"
      >
        <Download class="size-3.5" aria-hidden="true" />
        <span>Install</span>
      </button>
    </template>

    <section v-else class="surface-card p-4 flex items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
          <Smartphone class="size-4" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <p class="text-sm font-semibold text-foreground">Install Matchbox App</p>
          <p class="text-xs text-muted-foreground">
            {{
              isInstallable
                ? "Add to your home screen for instant scanning & push alerts."
                : isIOS
                  ? "Add Matchbox to your iPhone or iPad Home Screen."
                  : "Use your browser menu → Install app / Add to Home Screen."
            }}
          </p>
        </div>
      </div>

      <button
        v-if="isInstallable || isIOS"
        type="button"
        class="theme-motion shrink-0 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft"
        @click="handleTrigger"
      >
        <Download class="size-3.5" aria-hidden="true" />
        <span>{{ isIOS ? "How to install" : "Install" }}</span>
      </button>
    </section>

    <div
      v-if="showIOSGuide"
      class="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4"
    >
      <div
        class="absolute inset-0 bg-black/75 backdrop-blur-sm"
        aria-hidden="true"
        @click="showIOSGuide = false"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Install on iPhone or iPad"
        class="animate-rise relative w-full max-w-sm rounded-t-3xl border border-border bg-card p-6 text-card-foreground shadow-lift sm:rounded-3xl space-y-4"
      >
        <button
          type="button"
          aria-label="Close"
          class="theme-motion absolute right-4 top-4 rounded-full p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          @click="showIOSGuide = false"
        >
          <X class="size-4" aria-hidden="true" />
        </button>

        <div class="space-y-1.5">
          <h3 class="font-display text-lg font-bold">Install on iPhone / iPad</h3>
          <p class="text-xs text-muted-foreground leading-relaxed">
            Safari supports installing Matchbox straight to your Home Screen with full offline &amp;
            push notification support:
          </p>
        </div>

        <ol class="space-y-2.5 text-xs text-foreground">
          <li class="flex items-center gap-2.5 rounded-xl border border-border bg-surface-2 p-3">
            <Share class="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>1. Tap the <strong>Share</strong> icon in Safari's toolbar.</span>
          </li>
          <li class="flex items-center gap-2.5 rounded-xl border border-border bg-surface-2 p-3">
            <Smartphone class="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>2. Scroll down and tap <strong>Add to Home Screen</strong>.</span>
          </li>
        </ol>

        <button
          type="button"
          class="theme-motion min-h-11 w-full rounded-xl bg-primary text-xs font-semibold text-primary-foreground"
          @click="showIOSGuide = false"
        >
          Got it
        </button>
      </div>
    </div>
  </template>
</template>
