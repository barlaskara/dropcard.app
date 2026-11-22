<script setup lang="ts">
import { ref, computed, onMounted, watch } from "vue";
import { Palette, Check } from "lucide-vue-next";
import { useMatchbox } from "~/composables/useMatchbox";
import type { ThemeName } from "~~/shared/matchbox/types";
import {
  THEMES,
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  normalizeThemeId,
  readSavedTheme,
} from "~/utils/theme";

const nuxtApp = useNuxtApp();
const { state, setTheme: setStoreTheme } = useMatchbox();
const theme = ref<ThemeName>("playful");
const open = ref(false);

onMounted(() => {
  const saved = readSavedTheme();
  theme.value = saved;
  applyDocumentTheme(saved);
  if (nuxtApp.isHydrating) {
    nuxtApp.hooks.hookOnce("app:suspense:resolve", () => {
      setStoreTheme(saved);
    });
  } else {
    setStoreTheme(saved);
  }
});

watch(
  () => state.value.theme,
  (next) => {
    if (next) {
      theme.value = normalizeThemeId(next);
    }
  },
);

function pick(id: ThemeName) {
  theme.value = id;
  open.value = false;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // ignore
  }
  applyDocumentTheme(id);
  setStoreTheme(id);
}

const active = computed(() => THEMES.find((t) => t.id === theme.value) ?? THEMES[0]!);
</script>

<template>
  <div class="fixed top-3.5 right-4 z-50 print:hidden">
    <button
      type="button"
      title="Switch theme"
      aria-label="Choose color theme"
      :aria-expanded="open"
      class="theme-motion flex size-9 items-center justify-center rounded-full border border-border bg-card/90 text-primary shadow-soft backdrop-blur-md hover:border-primary/40 active:scale-95"
      @click="open = !open"
    >
      <Palette class="size-4" aria-hidden="true" />
    </button>

    <template v-if="open">
      <div class="fixed inset-0 -z-10" @click="open = false" />
      <div class="absolute right-0 mt-2 w-44 rounded-2xl border border-border bg-card p-1.5 text-card-foreground shadow-lift">
        <button
          v-for="t in THEMES"
          :key="t.id"
          type="button"
          class="theme-motion flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm text-foreground hover:bg-secondary"
          @click="pick(t.id)"
        >
          <span
            class="size-4 shrink-0 rounded-full border border-border"
            :style="{ background: `linear-gradient(135deg, ${t.bg} 50%, ${t.color} 50%)` }"
          />
          <span class="flex-1 text-left">{{ t.label }}</span>
          <Check v-if="active.id === t.id" class="size-3.5 text-primary" aria-hidden="true" />
        </button>
      </div>
    </template>
  </div>
</template>
