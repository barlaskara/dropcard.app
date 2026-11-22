<script setup lang="ts">
import { ref } from "vue";
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from "lucide-vue-next";
import BaseModal from "~/components/BaseModal.vue";
import { usePWAInstall } from "~/composables/usePWAInstall";

withDefaults(
  defineProps<{
    variant?: "compact" | "card";
  }>(),
  {
    variant: "compact",
  },
);

const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
const showInstallGuide = ref(false);

function handleTrigger() {
  if (isInstallable.value) {
    void install();
  } else {
    showInstallGuide.value = true;
  }
}
</script>

<template>
  <ClientOnly>
    <template v-if="!isInstalled">
      <template v-if="variant === 'compact'">
        <button
          v-if="isInstallable || isIOS || isAndroid"
          type="button"
          class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/12 px-2.5 text-xs font-semibold text-primary hover:bg-primary/20"
          title="Install Dropnote as an app"
          @click="handleTrigger"
        >
          <Download class="size-3.5" aria-hidden="true" />
          <span>Install</span>
        </button>
      </template>

      <section v-else class="surface-card space-y-3 p-4">
        <div class="flex items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-3">
            <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
              <Smartphone class="size-4" aria-hidden="true" />
            </span>
            <div class="min-w-0">
              <p class="text-sm font-semibold text-foreground">Install Dropnote App</p>
              <p class="text-xs text-muted-foreground">
                Add Dropnote to your home screen for instant scanning &amp; push alerts.
              </p>
            </div>
          </div>

          <button
            type="button"
            class="theme-motion shrink-0 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft"
            @click="handleTrigger"
          >
            <Download class="size-3.5" aria-hidden="true" />
            <span>{{ isInstallable ? "Install" : "How to install" }}</span>
          </button>
        </div>

        <div class="grid grid-cols-1 gap-2 border-t border-border/70 pt-3 text-[11px] text-muted-foreground sm:grid-cols-2">
          <div class="rounded-xl bg-surface-2/80 px-3 py-2">
            <p class="font-semibold text-foreground">Android (Chrome / Edge)</p>
            <p class="mt-0.5 leading-relaxed">
              Tap <strong>Install</strong> above, or open browser menu (<strong class="font-mono">⋮</strong>) →
              <strong>Install app</strong> / <strong>Add to Home screen</strong>.
            </p>
          </div>
          <div class="rounded-xl bg-surface-2/80 px-3 py-2">
            <p class="font-semibold text-foreground">iOS (iPhone / iPad Safari)</p>
            <p class="mt-0.5 leading-relaxed">
              Tap <strong>Share</strong> in Safari&apos;s toolbar → <strong>Add to Home Screen</strong>.
            </p>
          </div>
        </div>
      </section>

      <BaseModal
        :open="showInstallGuide"
        label="Install Dropnote App on Android or iOS"
        variant="sheet"
        panel-class="max-w-md space-y-4 p-6"
        @close="showInstallGuide = false"
      >
        <button
          type="button"
          aria-label="Close"
          class="theme-motion absolute right-4 top-4 rounded-full p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          @click="showInstallGuide = false"
        >
          <X class="size-4" aria-hidden="true" />
        </button>

        <div class="space-y-1">
          <h3 class="font-display text-lg font-bold">Install Dropnote App</h3>
          <p class="text-xs leading-relaxed text-muted-foreground">
            Install Dropnote on Android or iOS for full-screen scanning, offline support, and push
            notifications:
          </p>
        </div>

        <div class="space-y-3">
          <div class="space-y-2 rounded-2xl border border-border bg-surface-2/60 p-3.5">
            <p class="text-xs font-bold uppercase tracking-wide text-primary">
              Android (Chrome · Edge · Samsung)
            </p>
            <ol class="space-y-2 text-xs text-foreground">
              <li class="flex items-center gap-2.5">
                <MoreVertical class="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>1. Open Dropnote in Chrome and tap the <strong>⋮</strong> menu icon.</span>
              </li>
              <li class="flex items-center gap-2.5">
                <Download class="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>2. Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) and confirm.</span>
              </li>
            </ol>
          </div>

          <div class="space-y-2 rounded-2xl border border-border bg-surface-2/60 p-3.5">
            <p class="text-xs font-bold uppercase tracking-wide text-primary">
              iOS (iPhone &amp; iPad Safari)
            </p>
            <ol class="space-y-2 text-xs text-foreground">
              <li class="flex items-center gap-2.5">
                <Share class="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>1. Open Dropnote in Safari and tap the <strong>Share</strong> icon in the toolbar.</span>
              </li>
              <li class="flex items-center gap-2.5">
                <PlusSquare class="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>2. Scroll down and tap <strong>Add to Home Screen</strong>.</span>
              </li>
            </ol>
          </div>
        </div>

        <button
          type="button"
          class="theme-motion min-h-11 w-full rounded-xl bg-primary text-xs font-semibold text-primary-foreground"
          @click="showInstallGuide = false"
        >
          Got it
        </button>
      </BaseModal>
    </template>
  </ClientOnly>
</template>
