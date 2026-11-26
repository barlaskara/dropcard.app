<script setup lang="ts">
import { computed } from "vue";
import { Check, ChevronDown, ChevronUp, UserRoundPen } from "lucide-vue-next";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import type { AvatarCustomConfig } from "~~/shared/identity/types";

const CAPTION_IDEAS = [
  "Waiting for a friend.",
  "Reading / coffee break.",
  "Down to chat.",
] as const;

const props = defineProps<{
  editing: boolean;
  seed: string;
  avatarConfig?: AvatarCustomConfig;
  avatarUrl?: string;
  currentAnonymity: number;
  currentCaption: string;
  captionDraft: string;
  anonymityDraft: number;
}>();

const emit = defineEmits<{
  "update:editing": [value: boolean];
  "update:captionDraft": [value: string];
  "update:anonymityDraft": [value: number];
  save: [];
}>();

const anonymityPercent = computed({
  get: () => Math.round(props.anonymityDraft * 100),
  set: (v: number) => emit("update:anonymityDraft", Number(v) / 100),
});
</script>

<template>
  <section class="surface-card overflow-hidden">
    <button
      type="button"
      class="theme-motion flex min-h-14 w-full items-center gap-3 p-3.5 text-left hover:bg-secondary/40"
      @click="emit('update:editing', !editing)"
    >
      <CartoonAvatar
        :seed="seed"
        :size="44"
        :fuzz="currentAnonymity"
        :config="avatarConfig"
        :image-url="avatarUrl"
      />
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2">
          <span class="truncate text-xs font-bold text-foreground">Your Radar card</span>
          <span class="shrink-0 font-mono text-[11px] text-primary tabular-nums">
            {{ Math.round(currentAnonymity * 100) }}% blur
          </span>
        </div>
        <p class="truncate text-xs text-muted-foreground">
          {{
            currentCaption
              ? `“${currentCaption}”`
              : "Tap to update live status note or blur"
          }}
        </p>
      </div>
      <span class="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
        <span>{{ editing ? "Hide" : "Edit" }}</span>
        <ChevronUp v-if="editing" class="size-3.5" aria-hidden="true" />
        <ChevronDown v-else class="size-3.5" aria-hidden="true" />
      </span>
    </button>

    <div v-if="editing" class="space-y-4 border-t border-border p-4">
      <div class="flex items-center gap-4">
        <CartoonAvatar
          :seed="seed"
          :size="64"
          :fuzz="anonymityDraft"
          :config="avatarConfig"
          :image-url="avatarUrl"
        />
        <div class="min-w-0 flex-1 space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-foreground">Avatar privacy blur</span>
            <span class="font-mono text-muted-foreground tabular-nums">
              {{ Math.round(anonymityDraft * 100) }}%
            </span>
          </div>
          <input
            v-model.number="anonymityPercent"
            type="range"
            min="0"
            max="100"
            step="5"
            aria-label="Anonymity blur level"
            class="h-6 w-full cursor-pointer accent-[var(--color-primary)]"
          />
        </div>
      </div>

      <div class="space-y-2">
        <label for="radar-caption" class="block text-xs font-semibold text-foreground">
          Live status note
        </label>
        <input
          id="radar-caption"
          :value="captionDraft"
          maxlength="60"
          placeholder="What brings you here right now?"
          class="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
          @input="emit('update:captionDraft', ($event.target as HTMLInputElement).value)"
        />
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="idea in CAPTION_IDEAS"
            :key="idea"
            type="button"
            class="theme-motion min-h-9 rounded-lg border border-border bg-secondary px-2.5 text-[11px] font-medium text-secondary-foreground hover:bg-secondary/80"
            @click="emit('update:captionDraft', idea)"
          >
            {{ idea }}
          </button>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <NuxtLink
          to="/profile"
          class="theme-motion inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
        >
          <UserRoundPen class="size-3.5 text-primary" aria-hidden="true" />
          <span>Edit Profile &amp; Avatar</span>
        </NuxtLink>
        <button
          type="button"
          class="theme-motion inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft"
          @click="emit('save')"
        >
          <Check class="size-4" aria-hidden="true" />
          <span>Save Presence</span>
        </button>
      </div>
    </div>
  </section>
</template>
