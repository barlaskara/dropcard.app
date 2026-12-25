<script setup lang="ts">
import { ref, onMounted } from "vue";
import { Palette, Check } from "lucide-vue-next";
import { useMobileKeyboard } from "~/composables/useMobileKeyboard";
import { useTheme } from "~/composables/useTheme";
import type { ThemeName } from "~~/shared/matchbox/types";

const { theme, themes, initTheme, selectTheme } = useTheme();
const { isKeyboardOpen, viewportOffsetTop } = useMobileKeyboard();
const open = ref(false);

onMounted(() => {
  initTheme();
});

function pick(id: ThemeName) {
  selectTheme(id);
  open.value = false;
}
</script>

<template>
  <div
    class="fixed top-3.5 right-4 z-50 print:hidden"
    :style="isKeyboardOpen && viewportOffsetTop > 0 ? { top: `${viewportOffsetTop + 14}px` } : undefined"
  >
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
      <div class="absolute right-0 mt-2 w-48 rounded-2xl border border-border bg-card p-1.5 text-card-foreground shadow-lift">
        <button
          v-for="t in themes"
          :key="t.id"
          type="button"
          :aria-pressed="theme === t.id"
          class="theme-motion flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm text-foreground hover:bg-secondary"
          @click="pick(t.id)"
        >
          <span
            class="size-4 shrink-0 rounded-full border border-border"
            :style="{ background: `linear-gradient(135deg, ${t.bg} 50%, ${t.color} 50%)` }"
          />
          <span class="flex-1 text-left">{{ t.label }}</span>
          <Check v-if="theme === t.id" class="size-3.5 text-primary" aria-hidden="true" />
        </button>
      </div>
    </template>
  </div>
</template>
