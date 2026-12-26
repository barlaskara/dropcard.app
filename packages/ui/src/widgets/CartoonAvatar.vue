<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import type { AvatarConfigDto } from "@dropnote/contracts";
import { avatarArt } from "../utils/avatar";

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

const instanceId = useId();
const clipId = computed(() => `dn-av-clip-${instanceId}`);
const glowId = computed(() => `dn-av-glow-${instanceId}`);
const skinShadeId = computed(() => `dn-av-skin-${instanceId}`);
const art = computed(() => avatarArt(props.seed, props.config));
const hasAcc = (id: number) => art.value.accessories.includes(id);
const hasHeadwear = computed(() => hasAcc(2) || hasAcc(6));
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
      <radialGradient :id="glowId" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.38" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.06" />
      </radialGradient>
      <linearGradient :id="skinShadeId" x1="25%" y1="15%" x2="75%" y2="90%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.14" />
        <stop offset="55%" stop-color="#000000" stop-opacity="0" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.12" />
      </linearGradient>
    </defs>

    <g :clip-path="`url(#${clipId})`">
      <!-- 1. Studio backdrop with soft radial highlight -->
      <rect width="100" height="100" :fill="art.back" />
      <rect width="100" height="100" :fill="`url(#${glowId})`" />

      <!-- 2. Rear hair layer (behind torso, neck & head) -->
      <g v-if="art.hairStyle === 6">
        <path
          d="M21 44c0-17 13-27 29-27s29 10 29 27v34c0 8-6 14-14 14H35c-8 0-14-6-14-14V44z"
          :fill="art.hair"
        />
        <path
          d="M21 44c0-17 13-27 29-27s29 10 29 27v34c0 8-6 14-14 14H35c-8 0-14-6-14-14V44z"
          fill="#000"
          opacity="0.1"
        />
      </g>
      <g v-else-if="art.hairStyle === 7">
        <circle cx="50" cy="36" r="24" :fill="art.hair" />
        <circle cx="29" cy="40" r="14" :fill="art.hair" />
        <circle cx="71" cy="40" r="14" :fill="art.hair" />
        <circle cx="27" cy="55" r="11" :fill="art.hair" />
        <circle cx="73" cy="55" r="11" :fill="art.hair" />
        <circle cx="38" cy="22" r="11" :fill="art.hair" />
        <circle cx="62" cy="22" r="11" :fill="art.hair" />
      </g>
      <g v-else-if="art.hairStyle === 8">
        <path
          d="M20 46c0-18 13-28 30-28s30 10 30 28l2 22c0 6-6 9-14 9H32c-8 0-14-3-14-9l2-22z"
          :fill="art.hair"
        />
        <path
          d="M20 46c0-18 13-28 30-28s30 10 30 28l2 22c0 6-6 9-14 9H32c-8 0-14-3-14-9l2-22z"
          fill="#000"
          opacity="0.08"
        />
      </g>
      <g v-else-if="art.hairStyle === 9">
        <path d="M70 30c11-2 17 7 15 21-1 9-5 15-10 18-1-9-1-19-5-27-1-4-1-8 0-12z" :fill="art.hair" />
        <ellipse cx="72" cy="33" rx="3.2" ry="4.2" fill="#000" opacity="0.22" />
      </g>

      <!-- 3. Dedicated outfit, torso & tapered neck -->
      <path d="M12 104c0-17 16-24 38-24s38 7 38 24v6H12z" :fill="art.outfitColor" />
      <path
        d="M16 96c6-10 19-14 34-14s28 4 34 14"
        fill="none"
        stroke="#fff"
        stroke-width="1.5"
        opacity="0.14"
      />
      <!-- Tapered neck -->
      <path d="M42 70 L58 70 L59.5 85 C56 87.2 44 87.2 40.5 85 Z" :fill="art.skin" />
      <ellipse cx="50" cy="75.2" rx="8.4" ry="4" fill="#000" opacity="0.14" />

      <!-- Outfit details -->
      <g v-if="art.outfit === 0">
        <path
          d="M39 81.5c3 5.5 19 5.5 22 0"
          fill="none"
          stroke="#000"
          stroke-width="2.3"
          stroke-linecap="round"
          opacity="0.22"
        />
        <path
          d="M44 82.8c1.8 1.3 4.2 1.8 6 1.8s4.2-.5 6-1.8"
          fill="none"
          stroke="#000"
          stroke-width="1"
          stroke-linecap="round"
          opacity="0.12"
        />
      </g>
      <g v-else-if="art.outfit === 1">
        <path d="M36 81c4 9 24 9 28 0 3 2 5 6 5 10-7 4-31 4-38 0 0-4 2-8 5-10z" :fill="art.outfitColor" />
        <path
          d="M36 81c4 9 24 9 28 0"
          fill="none"
          stroke="#000"
          stroke-width="2"
          opacity="0.25"
        />
        <line x1="43" y1="88" x2="42.5" y2="99" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.72" />
        <line x1="57" y1="88" x2="57.5" y2="99" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.72" />
      </g>
      <g v-else-if="art.outfit === 2">
        <polygon points="41,80 50,91 59,80" fill="#ffffff" opacity="0.92" />
        <path d="M39 80l5 10 6-6-9-4z" :fill="art.outfitColor" />
        <path d="M61 80l-5 10-6-6 9-4z" :fill="art.outfitColor" />
        <path d="M39 80l5 10 6-6M61 80l-5 10-6-6" fill="none" stroke="#000" stroke-width="0.9" opacity="0.22" />
        <circle cx="50" cy="94" r="1.2" fill="#fff" opacity="0.85" />
      </g>
      <g v-else-if="art.outfit === 3">
        <polygon points="41,80 50,92 59,80" :fill="art.skin" />
        <path d="M40.5 80.5L50 92.5l9.5-12" fill="none" stroke="#000" stroke-width="1.6" opacity="0.2" />
        <path
          d="M44.5 83.2c1.6 1 3.5 1.3 5.5 1.3s3.9-.3 5.5-1.3"
          fill="none"
          stroke="#000"
          stroke-width="0.9"
          stroke-linecap="round"
          opacity="0.12"
        />
      </g>
      <g v-else-if="art.outfit === 4">
        <rect x="39.5" y="75.5" width="21" height="11.5" rx="4.5" :fill="art.outfitColor" />
        <line x1="40.5" y1="79.5" x2="59.5" y2="79.5" stroke="#000" stroke-width="1" opacity="0.16" />
        <line x1="40.5" y1="83.5" x2="59.5" y2="83.5" stroke="#000" stroke-width="1" opacity="0.12" />
      </g>

      <!-- 4. Ears + optional Earrings -->
      <circle cx="24.5" cy="50.5" r="4.8" :fill="art.skin" />
      <circle cx="75.5" cy="50.5" r="4.8" :fill="art.skin" />
      <path d="M23.5 48.5c1.7 0 2.5 1.2 2.3 2.5-.2 1-.9 1.5-1.7 1.5" fill="none" stroke="#000" stroke-width="1" stroke-linecap="round" opacity="0.18" />
      <path d="M76.5 48.5c-1.7 0-2.5 1.2-2.3 2.5.2 1 .9 1.5 1.7 1.5" fill="none" stroke="#000" stroke-width="1" stroke-linecap="round" opacity="0.18" />

      <g v-if="hasAcc(8)" fill="none" stroke="#f59e0b" stroke-width="1.5">
        <!-- Hoop Earrings -->
        <circle cx="23.2" cy="56.4" r="2.7" />
        <circle cx="76.8" cy="56.4" r="2.7" />
      </g>
      <g v-if="hasAcc(9)">
        <!-- Stud Earrings -->
        <circle cx="23.8" cy="54.2" r="1.45" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.5" />
        <circle cx="76.2" cy="54.2" r="1.45" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.5" />
      </g>

      <!-- 5. Sculpted human head contour + subtle directional shading & cheek warmth -->
      <path
        d="M25 45 C25 27 36 22 50 22 C64 22 75 27 75 45 C75 61 65 76.5 50 77.5 C35 76.5 25 61 25 45 Z"
        :fill="art.skin"
      />
      <path
        d="M25 45 C25 27 36 22 50 22 C64 22 75 27 75 45 C75 61 65 76.5 50 77.5 C35 76.5 25 61 25 45 Z"
        :fill="`url(#${skinShadeId})`"
      />
      <ellipse cx="34.5" cy="56.8" rx="4.6" ry="3" fill="#f87171" opacity="0.22" />
      <ellipse cx="65.5" cy="56.8" rx="4.6" ry="3" fill="#f87171" opacity="0.22" />

      <!-- 6. Subtle face details (under glasses & beard edges) -->
      <g v-if="hasAcc(3)" fill="#6d4c41" opacity="0.48">
        <!-- Freckles -->
        <circle cx="33" cy="55.5" r="0.9" />
        <circle cx="36" cy="57" r="0.8" />
        <circle cx="38.5" cy="55.2" r="0.7" />
        <circle cx="67" cy="55.5" r="0.9" />
        <circle cx="64" cy="57" r="0.8" />
        <circle cx="61.5" cy="55.2" r="0.7" />
      </g>
      <circle v-if="hasAcc(10)" cx="61" cy="60.5" r="1.05" fill="#4e342e" opacity="0.78" />

      <!-- 7. Facial hair layer -->
      <g v-if="art.facialHair === 1">
        <path d="M27.8 56c1 13.5 9 21 22.2 21.5C63.2 77 71.2 69.5 72.2 56c-2 7-8 14.5-22.2 14.5S29.8 63 27.8 56z" :fill="art.hair" opacity="0.24" />
        <path d="M41.5 61.5c3-2 14-2 17 0" fill="none" :stroke="art.hair" stroke-width="2" stroke-linecap="round" opacity="0.2" />
      </g>
      <g v-else-if="art.facialHair === 2">
        <path d="M40.5 61.5c2.2-3.2 6.8-3.4 9.5-1.1 2.7-2.3 7.3-2.1 9.5 1.1-2.5 1.4-6 1.4-9.5-.2-3.5 1.6-7 1.6-9.5.2z" :fill="art.hair" />
      </g>
      <g v-else-if="art.facialHair === 3">
        <path d="M42 61c2.5-2.5 13.5-2.5 16 0-2 1.2-5 1-8 0-3 1-6 1.2-8 0z" :fill="art.hair" opacity="0.92" />
        <path d="M43 69c2 6 12 6 14 0 1 4-2 8.2-7 8.5-5-.3-8-4.5-7-8.5z" :fill="art.hair" opacity="0.9" />
      </g>
      <g v-else-if="art.facialHair === 4">
        <path d="M27.2 54.5c0 15.5 9.2 23 22.8 23.2S72.8 70 72.8 54.5h-3.5c-.5 11.5-8 16.8-19.3 16.8S31.2 66 30.7 54.5h-3.5z" :fill="art.hair" opacity="0.88" />
        <path d="M41.5 61.5c2.5-2.8 14.5-2.8 17 0-2.5 1.1-6 1.2-8.5.1-2.5 1.1-6 1-8.5-.1z" :fill="art.hair" opacity="0.92" />
      </g>
      <g v-else-if="art.facialHair === 5">
        <path d="M25.8 52c-1 18 8.2 30 24.2 30s25.2-12 24.2-30h-4c-.5 10.5-6.5 14-20.2 14s-19.7-3.5-20.2-14h-4z" :fill="art.hair" />
        <path d="M40.5 61.2c2.8-3 16.2-3 19 0-2.8 1.5-6.5 1.5-9.5.2-3 1.3-6.7 1.3-9.5-.2z" :fill="art.hair" />
      </g>

      <!-- 8. Eyebrows -->
      <g v-if="art.eyebrows === 0">
        <path d="M34 42.5c2.5-1.5 7-1.6 10-.4" fill="none" :stroke="art.hair" stroke-width="2" stroke-linecap="round" opacity="0.85" />
        <path d="M56 42.1c3-1.2 7.5-1.1 10 .4" fill="none" :stroke="art.hair" stroke-width="2" stroke-linecap="round" opacity="0.85" />
      </g>
      <g v-else-if="art.eyebrows === 1">
        <path d="M33.5 43.2c2.8-3.4 7.5-3.2 10.5-.7" fill="none" :stroke="art.hair" stroke-width="1.9" stroke-linecap="round" opacity="0.88" />
        <path d="M56 42.5c3-2.5 7.7-2.7 10.5.7" fill="none" :stroke="art.hair" stroke-width="1.9" stroke-linecap="round" opacity="0.88" />
      </g>
      <g v-else-if="art.eyebrows === 2">
        <path d="M33.5 42.2c3-1.1 7.2-1.1 10.5-.2" fill="none" :stroke="art.hair" stroke-width="3" stroke-linecap="round" opacity="0.9" />
        <path d="M56 42c3.3-.9 7.5-.9 10.5.2" fill="none" :stroke="art.hair" stroke-width="3" stroke-linecap="round" opacity="0.9" />
      </g>
      <g v-else-if="art.eyebrows === 3">
        <path d="M35 42.8c2.2-.8 6-.8 8.2-.1" fill="none" :stroke="art.hair" stroke-width="1.4" stroke-linecap="round" opacity="0.65" />
        <path d="M56.8 42.7c2.2-.7 6-.7 8.2.1" fill="none" :stroke="art.hair" stroke-width="1.4" stroke-linecap="round" opacity="0.65" />
      </g>
      <g v-else-if="art.eyebrows === 4">
        <path d="M34 40.5c2.6-2 6.8-2 9.8-.6" fill="none" :stroke="art.hair" stroke-width="1.9" stroke-linecap="round" opacity="0.85" />
        <path d="M56.2 39.9c3-1.4 7.2-1.4 9.8.6" fill="none" :stroke="art.hair" stroke-width="1.9" stroke-linecap="round" opacity="0.85" />
      </g>

      <!-- 9. Eyes -->
      <g v-if="art.eyes === 0">
        <path d="M36.5 45.2c2-1 5-1 7 0" fill="none" stroke="#000" stroke-width="0.9" stroke-linecap="round" opacity="0.18" />
        <path d="M56.5 45.2c2-1 5-1 7 0" fill="none" stroke="#000" stroke-width="0.9" stroke-linecap="round" opacity="0.18" />
        <circle cx="40" cy="49" r="2.8" fill="#1e1b18" />
        <circle cx="60" cy="49" r="2.8" fill="#1e1b18" />
        <circle cx="40.9" cy="48.1" r="0.8" fill="#fff" opacity="0.85" />
        <circle cx="60.9" cy="48.1" r="0.8" fill="#fff" opacity="0.85" />
      </g>
      <g v-else-if="art.eyes === 1">
        <path d="M36 49.5c2-3.2 6-3.2 8 0" stroke="#1e1b18" stroke-width="2.4" stroke-linecap="round" fill="none" />
        <path d="M56 49.5c2-3.2 6-3.2 8 0" stroke="#1e1b18" stroke-width="2.4" stroke-linecap="round" fill="none" />
      </g>
      <g v-else-if="art.eyes === 2">
        <path d="M36 44.8c2.2-1.1 5.8-1.1 8 0" fill="none" stroke="#000" stroke-width="0.9" stroke-linecap="round" opacity="0.18" />
        <path d="M56 44.8c2.2-1.1 5.8-1.1 8 0" fill="none" stroke="#000" stroke-width="0.9" stroke-linecap="round" opacity="0.18" />
        <circle cx="40" cy="49" r="3.4" fill="#1e1b18" />
        <circle cx="41.1" cy="47.8" r="1.1" fill="#fff" />
        <circle cx="60" cy="49" r="3.4" fill="#1e1b18" />
        <circle cx="61.1" cy="47.8" r="1.1" fill="#fff" />
      </g>
      <g v-else-if="art.eyes === 3">
        <path d="M36 49c2 2.2 6 2.2 8 0" stroke="#1e1b18" stroke-width="2.2" stroke-linecap="round" fill="none" />
        <path d="M56 49c2 2.2 6 2.2 8 0" stroke="#1e1b18" stroke-width="2.2" stroke-linecap="round" fill="none" />
      </g>
      <g v-else-if="art.eyes === 4">
        <path d="M34.5 49c2.5-3.2 8.5-3.2 11 0-2.5 3-8.5 3-11 0z" fill="#fff" />
        <circle cx="40" cy="49" r="2.75" fill="#4e3629" />
        <circle cx="40" cy="49" r="2.75" fill="none" stroke="#1e1b18" stroke-width="0.45" opacity="0.4" />
        <circle cx="40" cy="49" r="1.25" fill="#111" />
        <circle cx="40.9" cy="47.9" r="0.75" fill="#fff" />
        <path d="M33.8 48.6c2.7-3.6 9.7-3.6 12.4 0" fill="none" stroke="#1e1b18" stroke-width="1.45" stroke-linecap="round" />

        <path d="M54.5 49c2.5-3.2 8.5-3.2 11 0-2.5 3-8.5 3-11 0z" fill="#fff" />
        <circle cx="60" cy="49" r="2.75" fill="#4e3629" />
        <circle cx="60" cy="49" r="2.75" fill="none" stroke="#1e1b18" stroke-width="0.45" opacity="0.4" />
        <circle cx="60" cy="49" r="1.25" fill="#111" />
        <circle cx="60.9" cy="47.9" r="0.75" fill="#fff" />
        <path d="M53.8 48.6c2.7-3.6 9.7-3.6 12.4 0" fill="none" stroke="#1e1b18" stroke-width="1.45" stroke-linecap="round" />
      </g>
      <g v-else-if="art.eyes === 5">
        <circle cx="40" cy="49" r="3" fill="#1e1b18" />
        <circle cx="41" cy="47.9" r="0.95" fill="#fff" />
        <path d="M56 49.4c2-2.6 6-2.6 8 0" stroke="#1e1b18" stroke-width="2.3" stroke-linecap="round" fill="none" />
      </g>

      <!-- 10. Nose -->
      <path
        v-if="art.nose === 0"
        d="M48.5 57.2c.9.9 2.1.9 3 0"
        fill="none"
        stroke="#000"
        stroke-width="1.3"
        stroke-linecap="round"
        opacity="0.24"
      />
      <path
        v-else-if="art.nose === 1"
        d="M47.8 56.5c.8 1.6 3.6 1.6 4.4 0"
        fill="none"
        stroke="#000"
        stroke-width="1.4"
        stroke-linecap="round"
        opacity="0.26"
      />
      <path
        v-else-if="art.nose === 2"
        d="M50.5 50.5l-1.5 6c1.2.9 2.7.9 3.6.2"
        fill="none"
        stroke="#000"
        stroke-width="1.3"
        stroke-linecap="round"
        stroke-linejoin="round"
        opacity="0.24"
      />
      <ellipse
        v-else-if="art.nose === 3"
        cx="50"
        cy="56.5"
        rx="2.3"
        ry="1.5"
        fill="#000"
        opacity="0.14"
      />

      <!-- 11. Mouth with subtle lower-lip depth shadow -->
      <g v-if="art.mouth === 0">
        <path d="M43.5 64c2.4 3.2 10.6 3.2 13 0" stroke="#5a2f1c" stroke-width="2.2" stroke-linecap="round" fill="none" />
        <path d="M47.5 68.4c1.5.7 3.5.7 5 0" fill="none" stroke="#000" stroke-width="0.9" stroke-linecap="round" opacity="0.14" />
      </g>
      <g v-else-if="art.mouth === 1">
        <path d="M44.5 64.2c2.2.8 8.8.8 11 0" stroke="#5a2f1c" stroke-width="2.1" stroke-linecap="round" fill="none" />
        <path d="M47.8 67.4c1.4.6 3 .6 4.4 0" fill="none" stroke="#000" stroke-width="0.9" stroke-linecap="round" opacity="0.13" />
      </g>
      <path
        v-else-if="art.mouth === 2"
        d="M43.5 63.5c1 4.8 12 4.8 13 0z"
        fill="#9e3b2e"
        stroke="#5a2f1c"
        stroke-width="1"
      />
      <circle v-else-if="art.mouth === 3" cx="50" cy="64.5" r="2.2" fill="#5a2f1c" />
      <g v-else-if="art.mouth === 4">
        <path d="M42.5 63c1.2 5.4 13.8 5.4 15 0z" fill="#8f2f2b" stroke="#5a2f1c" stroke-width="0.9" />
        <path d="M43.8 63.3h12.4v2.1c-2.2 1-10.2 1-12.4 0z" fill="#fff" opacity="0.95" />
      </g>
      <g v-else-if="art.mouth === 5">
        <path d="M44.5 64.8c4 .6 8.2-.2 11-2.5" stroke="#5a2f1c" stroke-width="2.1" stroke-linecap="round" fill="none" />
        <path d="M48 67.5c1.5.5 3.2.2 4.5-.5" fill="none" stroke="#000" stroke-width="0.9" stroke-linecap="round" opacity="0.13" />
      </g>

      <!-- 12. Subtle forehead hairline shadow + front hair -->
      <path
        d="M27.5 38.5c5.5-5 39.5-5 45 0"
        fill="none"
        stroke="#000"
        stroke-width="2.4"
        opacity="0.08"
      />
      <!-- Side temple hair peeking beneath headwear (except Buzz=5) -->
      <g v-if="hasHeadwear && art.hairStyle !== 5" :fill="art.hair">
        <path d="M24 38h4.5c0 4-.6 7.5-2.5 10-1.2-2.5-2-6-2-10z" />
        <path d="M76 38h-4.5c0 4 .6 7.5 2.5 10 1.2-2.5 2-6 2-10z" />
      </g>
      <g v-if="!hasHeadwear">
        <g v-if="art.hairStyle === 0">
          <path d="M23.5 44c1.5-20 51.5-20 53 0 -6-8.5-47-8.5-53 0z" :fill="art.hair" />
          <path d="M35 28c6-3 18-3.5 25-1" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.16" />
        </g>
        <g v-else-if="art.hairStyle === 1">
          <path d="M22.5 45c-1.5-23 56.5-23 55 0 -1-6-6-11.5-14-8 -6-9.5-29-9.5-33 2 -4 0-7 2-8 6z" :fill="art.hair" />
          <path d="M35 27c7-3 18-3 26-.5" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.16" />
        </g>
        <g v-else-if="art.hairStyle === 2">
          <circle cx="27" cy="28" r="9.5" :fill="art.hair" />
          <circle cx="73" cy="28" r="9.5" :fill="art.hair" />
          <path d="M23.5 43c0-20 53-20 53 0 -4-6-12-8.5-26.5-8.5S27.5 37 23.5 43z" :fill="art.hair" />
          <path d="M37 26.5c6-2 16-2 22 0" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity="0.16" />
        </g>
        <g v-else-if="art.hairStyle === 3">
          <path d="M23 44c1.5-22 52.5-22 54 0 -4-5.5-12-9-27-9s-23 3.5-27 9z" :fill="art.hair" />
          <path d="M24 41v15c3-3 5.5-1.5 5.5-5V41z" :fill="art.hair" />
          <path d="M76 41v15c-3-3-5.5-1.5-5.5-5V41z" :fill="art.hair" />
          <path d="M35 27c8-3 21-3 29 0" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity="0.16" />
        </g>
        <g v-else-if="art.hairStyle === 4">
          <path d="M22.5 44c2-18 19-23.5 27.5-23.5 16 0 27 8 27.5 23.5 -4-4-10-6-16-4 -6-6-23-4-27 4 -4 0-8 2-12 0z" :fill="art.hair" />
          <path d="M37 26c8-2.5 19-2 26 2" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.18" />
        </g>
        <g v-else-if="art.hairStyle === 5">
          <path d="M25.5 39c1-14 48-14 49 0 -3-4.5-11-7-24.5-7S28.5 34.5 25.5 39z" :fill="art.hair" opacity="0.82" />
        </g>
        <g v-else-if="art.hairStyle === 6">
          <path d="M23.5 45c0-20 12-26 26.5-26s26.5 6 26.5 26c-3-9-11-12-22.5-11-8 0-18-3-22.5 1-3 2.5-6 6-8 10z" :fill="art.hair" />
          <path d="M36 25c8-2.5 19-2 27 1" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.18" />
        </g>
        <g v-else-if="art.hairStyle === 7">
          <circle cx="33" cy="31" r="7.5" :fill="art.hair" />
          <circle cx="43" cy="27" r="8" :fill="art.hair" />
          <circle cx="56" cy="27" r="8" :fill="art.hair" />
          <circle cx="66" cy="31" r="7.5" :fill="art.hair" />
          <circle cx="27" cy="37" r="5.5" :fill="art.hair" />
          <circle cx="73" cy="37" r="5.5" :fill="art.hair" />
        </g>
        <g v-else-if="art.hairStyle === 8">
          <path d="M23.5 46c0-18 11-26 26.5-26s26.5 8 26.5 26c-3-5-8-8-14-8h-25c-6 0-11 3-14 8z" :fill="art.hair" />
          <path d="M36 25c8-2 19-2 26 0" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.18" />
        </g>
        <g v-else-if="art.hairStyle === 9">
          <path d="M23.5 44c1.5-20 51.5-20 53 0 -5-8-16-10.5-26.5-10.5S28.5 36 23.5 44z" :fill="art.hair" />
          <path d="M36 26.5c8-2.5 18-2.5 26 0" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.18" />
        </g>
      </g>

      <!-- 13. Composable multi-layer accessories (non-mutually exclusive) -->
      <!-- Eyewear -->
      <g v-if="hasAcc(1)">
        <circle cx="40" cy="49" r="7.2" stroke="#1e1b18" stroke-width="2" fill="#fff" fill-opacity="0.12" />
        <circle cx="60" cy="49" r="7.2" stroke="#1e1b18" stroke-width="2" fill="#fff" fill-opacity="0.12" />
        <path d="M47.2 49h5.6" stroke="#1e1b18" stroke-width="2" />
        <path d="M25.5 48h7.3M67.2 48h7.3" stroke="#1e1b18" stroke-width="1.6" />
      </g>
      <g v-if="hasAcc(4)">
        <rect x="31.8" y="42.8" width="15.8" height="11.6" rx="2.8" stroke="#1e1b18" stroke-width="2" fill="#fff" fill-opacity="0.12" />
        <rect x="52.4" y="42.8" width="15.8" height="11.6" rx="2.8" stroke="#1e1b18" stroke-width="2" fill="#fff" fill-opacity="0.12" />
        <path d="M47.6 47.8h4.8" stroke="#1e1b18" stroke-width="2" />
        <path d="M25.5 46.5h6.3M68.2 46.5h6.3" stroke="#1e1b18" stroke-width="1.6" />
      </g>
      <g v-if="hasAcc(5)">
        <rect x="31.2" y="43" width="16.5" height="11.4" rx="4.2" fill="#18181b" stroke="#09090b" stroke-width="1.4" />
        <rect x="52.3" y="43" width="16.5" height="11.4" rx="4.2" fill="#18181b" stroke="#09090b" stroke-width="1.4" />
        <path d="M47.7 46.8h4.6" stroke="#09090b" stroke-width="2.2" />
        <path d="M25.5 45.8h5.7M68.8 45.8h5.7" stroke="#09090b" stroke-width="1.8" />
        <path d="M34.5 45.2l3.8 6.8" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity="0.28" />
        <path d="M55.6 45.2l3.8 6.8" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity="0.28" />
      </g>

      <!-- Headwear -->
      <g v-if="hasAcc(2)">
        <path d="M23.5 36c2-17 51-17 53 0z" fill="#fb7185" />
        <rect x="22" y="31" width="56" height="8" rx="4" fill="#f43f5e" />
        <line x1="30" y1="31.5" x2="30" y2="38.5" stroke="#000" stroke-width="1" opacity="0.14" />
        <line x1="40" y1="31.5" x2="40" y2="38.5" stroke="#000" stroke-width="1" opacity="0.14" />
        <line x1="50" y1="31.5" x2="50" y2="38.5" stroke="#000" stroke-width="1" opacity="0.14" />
        <line x1="60" y1="31.5" x2="60" y2="38.5" stroke="#000" stroke-width="1" opacity="0.14" />
        <line x1="70" y1="31.5" x2="70" y2="38.5" stroke="#000" stroke-width="1" opacity="0.14" />
      </g>
      <g v-if="hasAcc(6)">
        <path d="M23 36c1-17 53-17 54 0z" fill="#1e293b" />
        <path d="M21 35c12-4 46-4 58 0l2 3.5c-14-3-46-3-62 0z" fill="#0f172a" />
        <path d="M24 38.5c13-2.5 39-2.5 52 0" fill="none" stroke="#000" stroke-width="1.8" opacity="0.16" />
        <path d="M38 23c7-2 17-2 24 0" fill="none" stroke="#fff" stroke-width="1.2" opacity="0.22" />
      </g>

      <!-- Audio -->
      <g v-if="hasAcc(7)">
        <path d="M21 50c0-19 13-30 29-30s29 11 29 30" fill="none" stroke="#18181b" stroke-width="4.5" stroke-linecap="round" />
        <rect x="17.5" y="42" width="8.5" height="17" rx="4" fill="#27272a" stroke="#09090b" stroke-width="1" />
        <rect x="74" y="42" width="8.5" height="17" rx="4" fill="#27272a" stroke="#09090b" stroke-width="1" />
        <rect x="19" y="45" width="3" height="11" rx="1.5" fill="#fb7185" opacity="0.85" />
        <rect x="78" y="45" width="3" height="11" rx="1.5" fill="#fb7185" opacity="0.85" />
      </g>
    </g>
  </svg>
</template>
