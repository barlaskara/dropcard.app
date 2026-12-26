<script setup lang="ts">
import { computed } from "vue";
import { Compass, Lock, MapPin, PenTool } from "lucide-vue-next";
import { useAuthed } from "~/composables/useAuthed";

const props = withDefaults(
  defineProps<{
    title?: string;
    description?: string;
    nextPath?: string;
  }>(),
  {
    title: "Radar & Spaces aren't in this release",
    description:
      "DropCodes, Quick QRs, private Chats, and proximity-locked AirNotes are active now. Radar and Venue Spaces will open in an upcoming release.",
    nextPath: undefined,
  },
);

const route = useRoute();
const { authed } = useAuthed();

const authNextLink = computed(() => {
  const raw = props.nextPath || route.fullPath || "/radar";
  const safe = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/radar";
  return { path: "/auth", query: { next: safe } };
});
</script>

<template>
  <section class="surface-card mx-auto max-w-lg space-y-5 p-6 text-center sm:p-7">
    <div class="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/15 text-primary">
      <Compass class="size-6" aria-hidden="true" />
    </div>

    <div class="space-y-1.5">
      <h2 class="font-display text-xl font-bold text-foreground">{{ title }}</h2>
      <p class="mx-auto max-w-md text-xs leading-relaxed text-muted-foreground sm:text-sm">
        {{ description }}
      </p>
    </div>

    <div class="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
      <NuxtLink
        to="/airnotes"
        class="theme-motion inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-xs font-bold text-primary-foreground shadow-soft hover:opacity-95"
      >
        <MapPin class="size-4" aria-hidden="true" />
        <span>Explore AirNotes</span>
      </NuxtLink>
      <NuxtLink
        to="/"
        class="theme-motion inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
      >
        <PenTool class="size-4" aria-hidden="true" />
        <span>Drop a Note</span>
      </NuxtLink>
    </div>

    <div v-if="!authed" class="border-t border-border pt-3">
      <NuxtLink
        :to="authNextLink"
        class="inline-flex min-h-9 items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:underline"
      >
        <Lock class="size-3" aria-hidden="true" />
        <span>Authorized preview account? Sign in</span>
      </NuxtLink>
    </div>
  </section>
</template>
