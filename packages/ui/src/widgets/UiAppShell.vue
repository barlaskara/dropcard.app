<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string;
    subtitle?: string;
    reserveTopRightSpace?: boolean;
  }>(),
  {
    subtitle: undefined,
    reserveTopRightSpace: false,
  },
);
</script>

<template>
  <div class="min-h-screen min-h-dvh bg-background text-foreground print:min-h-0 print:bg-white">
    <header class="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
      <div
        :class="[
          'mx-auto flex w-full max-w-4xl items-center gap-3 px-4 pt-3.5 pb-3',
          reserveTopRightSpace ? 'pr-16' : '',
        ]"
      >
        <slot name="back" />
        <div class="min-w-0 flex-1">
          <h1 class="truncate font-display text-lg font-bold leading-tight text-foreground">
            {{ title }}
          </h1>
          <p v-if="subtitle" class="truncate text-xs text-muted-foreground">
            {{ subtitle }}
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <slot name="right" />
        </div>
      </div>
      <div v-if="$slots.tabs" class="mx-auto w-full max-w-4xl px-4 pb-3">
        <slot name="tabs" />
      </div>
    </header>
    <main class="mx-auto w-full max-w-4xl px-4 pb-28 pt-5 print:m-0 print:max-w-none print:p-0">
      <slot />
    </main>
  </div>
</template>
