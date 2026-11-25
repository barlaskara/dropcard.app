<script setup lang="ts">
import { computed } from "vue";
import { ArrowLeft } from "lucide-vue-next";
import EmailRequiredGate from "~/components/matchbox/EmailRequiredGate.vue";
import HiBalanceChip from "~/components/matchbox/HiBalanceChip.vue";
import PWAInstallButton from "~/components/matchbox/PWAInstallButton.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";

const props = defineProps<{
  title: string;
  subtitle?: string;
  back?: { to: string; label?: string };
  hideDefaultRight?: boolean;
  allowUnauthenticated?: boolean;
}>();

const { authed, ready: authReady } = useAuthed();
const { anonSupported, ready: deviceReady } = useDeviceIdentity();

const requiresEmailGate = computed(
  () =>
    !props.allowUnauthenticated &&
    authReady.value &&
    deviceReady.value &&
    !anonSupported.value &&
    !authed.value,
);
</script>

<template>
  <div class="min-h-screen min-h-dvh bg-background text-foreground">
    <header class="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
      <div class="mx-auto flex w-full max-w-4xl items-center gap-3 px-4 pt-3.5 pb-3 pr-16">
        <NuxtLink
          v-if="back"
          :to="back.to"
          class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <ArrowLeft class="size-4" aria-hidden="true" />
          <span class="sr-only sm:not-sr-only">{{ back.label ?? "Back" }}</span>
        </NuxtLink>
        <div class="min-w-0 flex-1">
          <h1 class="truncate font-display text-lg font-bold leading-tight text-foreground">
            {{ title }}
          </h1>
          <p v-if="subtitle" class="truncate text-xs text-muted-foreground">
            {{ subtitle }}
          </p>
        </div>
        <div v-if="!requiresEmailGate" class="flex shrink-0 items-center gap-2">
          <PWAInstallButton variant="compact" />
          <slot name="right">
            <HiBalanceChip v-if="!hideDefaultRight" class="hidden xs:inline-flex" />
          </slot>
        </div>
      </div>
      <div v-if="$slots.tabs && !requiresEmailGate" class="mx-auto w-full max-w-4xl px-4 pb-3">
        <slot name="tabs" />
      </div>
    </header>
    <main class="mx-auto w-full max-w-4xl px-4 pb-28 pt-5">
      <EmailRequiredGate v-if="requiresEmailGate" />
      <slot v-else />
    </main>
  </div>
</template>
