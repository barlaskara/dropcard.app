<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { AvatarConfigDto } from "@dropnote/contracts";
import { avatarArt, hashSeed } from "../utils/avatar";

const props = withDefaults(
  defineProps<{
    seed: string;
    size?: number;
    fuzz?: number;
    config?: AvatarConfigDto;
    imageUrl?: string;
    title?: string;
  }>(),
  {
    size: 64,
    fuzz: 0,
  },
);

const imgFailed = ref(false);
watch(
  () => props.imageUrl,
  () => {
    imgFailed.value = false;
  },
);

const art = computed(() => avatarArt(props.seed, props.config));
const clipId = computed(() => `mb-${hashSeed(props.seed).toString(36)}-clip`);
const blurStyle = computed(() =>
  props.fuzz > 0 ? { filter: `blur(${(props.fuzz * 5).toFixed(1)}px)` } : undefined,
);
</script>

<template>
  <div
    v-if="imageUrl && !imgFailed"
    :style="{ width: `${size}px`, height: `${size}px` }"
    class="relative shrink-0 overflow-hidden rounded-full bg-surface-2"
  >
    <img
      :src="imageUrl"
      :alt="title ?? `Identity avatar for ${seed}`"
      loading="lazy"
      decoding="async"
      class="size-full object-cover"
      :style="blurStyle"
      @error="imgFailed = true"
    />
  </div>

  <svg
    v-else
    :width="size"
    :height="size"
    viewBox="0 0 100 100"
    role="img"
    :aria-label="title ?? `Cartoon identity avatar for ${seed}`"
    :style="blurStyle"
  >
    <defs>
      <clipPath :id="clipId">
        <circle cx="50" cy="50" r="50" />
      </clipPath>
    </defs>
    <g :clip-path="`url(#${clipId})`">
      <rect width="100" height="100" :fill="art.back" />
      <ellipse cx="50" cy="105" rx="38" ry="30" :fill="art.hair" opacity="0.85" />
      <ellipse cx="50" cy="52" rx="27" ry="29" :fill="art.skin" />
      <circle cx="23" cy="54" r="5" :fill="art.skin" />
      <circle cx="77" cy="54" r="5" :fill="art.skin" />

      <path
        v-if="art.hairStyle === 0"
        d="M23 46c2-20 52-20 54 0 -6-8-48-8-54 0z"
        :fill="art.hair"
      />
      <path
        v-else-if="art.hairStyle === 1"
        d="M22 50c-2-24 58-24 56 0 0-6-6-12-14-8-6-10-30-10-34 2-4 0-8 2-8 6z"
        :fill="art.hair"
      />
      <g v-else-if="art.hairStyle === 2">
        <path d="M22 48c0-22 56-22 56 0 0-4-4-6-8-6H30c-4 0-8 2-8 6z" :fill="art.hair" />
        <circle cx="26" cy="40" r="10" :fill="art.hair" />
        <circle cx="74" cy="40" r="10" :fill="art.hair" />
      </g>
      <g v-else-if="art.hairStyle === 3">
        <path d="M23 48c2-22 52-22 54 0 -4-6-12-10-27-10s-23 4-27 10z" :fill="art.hair" />
        <path d="M24 45v18c3-4 6-2 6-6V45z" :fill="art.hair" />
        <path d="M76 45v18c-3-4-6-2-6-6V45z" :fill="art.hair" />
      </g>
      <path
        v-else-if="art.hairStyle === 4"
        d="M22 48c2-18 20-24 28-24 16 0 28 8 28 24 -4-4-10-6-16-4 -6-6-24-4-28 4 -4 0-8 2-12 0z"
        :fill="art.hair"
      />

      <g v-if="art.eyes === 0">
        <circle cx="41" cy="53" r="3" fill="#1e1b18" />
        <circle cx="59" cy="53" r="3" fill="#1e1b18" />
      </g>
      <g v-else-if="art.eyes === 1">
        <path d="M37 53c2-3 6-3 8 0" stroke="#1e1b18" stroke-width="2.5" stroke-linecap="round" fill="none" />
        <path d="M55 53c2-3 6-3 8 0" stroke="#1e1b18" stroke-width="2.5" stroke-linecap="round" fill="none" />
      </g>
      <g v-else-if="art.eyes === 2">
        <circle cx="41" cy="53" r="3.5" fill="#1e1b18" />
        <circle cx="42" cy="52" r="1" fill="#fff" />
        <circle cx="59" cy="53" r="3.5" fill="#1e1b18" />
        <circle cx="60" cy="52" r="1" fill="#fff" />
      </g>
      <g v-else-if="art.eyes === 3">
        <path d="M37 54c2 2 6 2 8 0" stroke="#1e1b18" stroke-width="2.5" stroke-linecap="round" fill="none" />
        <path d="M55 54c2 2 6 2 8 0" stroke="#1e1b18" stroke-width="2.5" stroke-linecap="round" fill="none" />
      </g>

      <circle cx="34" cy="59" r="4" fill="#ff7f7f" opacity="0.35" />
      <circle cx="66" cy="59" r="4" fill="#ff7f7f" opacity="0.35" />

      <path
        v-if="art.mouth === 0"
        d="M44 65c2 3 10 3 12 0"
        stroke="#5a2f1c"
        stroke-width="2.5"
        stroke-linecap="round"
        fill="none"
      />
      <path
        v-else-if="art.mouth === 1"
        d="M45 64c2 1 8 1 10 0"
        stroke="#5a2f1c"
        stroke-width="2.5"
        stroke-linecap="round"
        fill="none"
      />
      <path
        v-else-if="art.mouth === 2"
        d="M44 64c1 4 11 4 12 0z"
        fill="#9e3b2e"
        stroke="#5a2f1c"
        stroke-width="1"
      />
      <circle v-else-if="art.mouth === 3" cx="50" cy="65" r="2.5" fill="#5a2f1c" />

      <g v-if="art.accessory === 1">
        <circle cx="41" cy="53" r="7" stroke="#1e1b18" stroke-width="2" fill="none" />
        <circle cx="59" cy="53" r="7" stroke="#1e1b18" stroke-width="2" fill="none" />
        <path d="M48 53h4" stroke="#1e1b18" stroke-width="2" />
      </g>
      <path
        v-else-if="art.accessory === 2"
        d="M28 36c4-14 40-14 44 0 -4 4-40 4-44 0z"
        fill="#fb7185"
      />
      <path
        v-else-if="art.accessory === 3"
        d="M33 66l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"
        fill="#f59e0b"
      />
    </g>
  </svg>
</template>
