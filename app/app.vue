<script setup lang="ts">
import { computed } from "vue";
import { Toaster } from "vue-sonner";
import { useTheme } from "~/composables/useTheme";
import "vue-sonner/style.css";

const { activeTheme, initTheme } = useTheme();

if (import.meta.client) {
  initTheme();
}

useHead({
  htmlAttrs: {
    class: computed(() => `theme-${activeTheme.value.id} ${activeTheme.value.dark ? "dark" : "light"}`),
    "data-theme": computed(() => activeTheme.value.id),
  },
  meta: [
    {
      name: "theme-color",
      content: computed(() => activeTheme.value.bg),
    },
  ],
});
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <ClientOnly>
    <Toaster
      position="top-center"
      :theme="activeTheme.dark ? 'dark' : 'light'"
      close-button
      close-button-position="top-right"
      :swipe-directions="['top', 'left', 'right']"
    />
  </ClientOnly>
</template>
