<script setup lang="ts">
defineProps<{
  eyebrow: string;
  title: string;
  subtitle?: string;
}>();
</script>

<template>
  <header class="mb-6">
    <p class="text-flare font-display text-xs uppercase tracking-[0.25em] mb-3">{{ eyebrow }}</p>
    <h1 class="font-display text-3xl text-ink mb-2">{{ title }}</h1>
    <p v-if="subtitle" class="text-ink-muted text-sm">{{ subtitle }}</p>
  </header>
</template>
