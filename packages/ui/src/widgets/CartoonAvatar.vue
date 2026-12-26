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
const backGradId = computed(() => `dn-av-back-${instanceId}`);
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
      <radialGradient :id="backGradId" cx="36%" cy="28%" r="76%">
        <stop offset="0%" :stop-color="art.backAccent" />
        <stop offset="56%" :stop-color="art.back" />
        <stop offset="100%" :stop-color="art.backDeep" />
      </radialGradient>
      <linearGradient :id="skinShadeId" x1="22%" y1="14%" x2="78%" y2="88%">
        <stop offset="0%" :stop-color="art.skinHighlight" stop-opacity="0.52" />
        <stop offset="50%" :stop-color="art.skin" stop-opacity="0" />
        <stop offset="100%" :stop-color="art.skinShadow" stop-opacity="0.38" />
      </linearGradient>
    </defs>

    <g :clip-path="`url(#${clipId})`">
      <!-- 1. Studio backdrop with soft radial gradient & portrait halo -->
      <rect width="100" height="100" :fill="`url(#${backGradId})`" />
      <circle cx="50" cy="48" r="37" fill="#ffffff" opacity="0.22" />

      <!-- 2. Two-tone rear hair layer (behind torso, neck & head) -->
      <g v-if="art.hairStyle === 1">
        <path
          d="M22.5 44c0-10 4-19 10-22h35c6 3 10 12 10 22 0 7-3 13-7 15h-41c-4-2-7-8-7-15z"
          :fill="art.hairDark"
        />
      </g>
      <g v-else-if="art.hairStyle === 3">
        <path
          d="M23 44c0-10 4-18 9-21h36c5 3 9 11 9 21 0 6-2 11-5 14H28c-3-3-5-8-5-14z"
          :fill="art.hairDark"
        />
      </g>
      <g v-else-if="art.hairStyle === 6">
        <path
          d="M19.5 45c0-17.5 13-28 30.5-28s30.5 10.5 30.5 28l1 33c0 8.5-6.5 15-15 15h-33c-8.5 0-15-6.5-15-15l1-33z"
          :fill="art.hairDark"
        />
        <path
          d="M22 45c0-15.5 12-25.5 28-25.5S78 29.5 78 45v30c0 7.5-5 13-12 14-2-11-3-22-4-32H38c-1 10-2 21-4 32-7-1-12-6.5-12-14V45z"
          :fill="art.hair"
        />
        <path
          d="M27 56c-.5 9 .2 18 2.5 25M73 56c.5 9-.2 18-2.5 25"
          fill="none"
          :stroke="art.hairLight"
          stroke-width="1.3"
          stroke-linecap="round"
          opacity="0.32"
        />
      </g>
      <g v-else-if="art.hairStyle === 7">
        <circle cx="50" cy="36" r="25.5" :fill="art.hairDark" />
        <circle cx="27.5" cy="41" r="14.5" :fill="art.hairDark" />
        <circle cx="72.5" cy="41" r="14.5" :fill="art.hairDark" />
        <circle cx="26.5" cy="56" r="11.5" :fill="art.hairDark" />
        <circle cx="73.5" cy="56" r="11.5" :fill="art.hairDark" />
        <circle cx="37" cy="21" r="11.5" :fill="art.hairDark" />
        <circle cx="63" cy="21" r="11.5" :fill="art.hairDark" />
        <circle cx="50" cy="34" r="21" :fill="art.hair" />
        <circle cx="29.5" cy="38" r="11" :fill="art.hair" />
        <circle cx="70.5" cy="38" r="11" :fill="art.hair" />
        <circle cx="37" cy="22" r="9.5" :fill="art.hair" />
        <circle cx="63" cy="22" r="9.5" :fill="art.hair" />
      </g>
      <g v-else-if="art.hairStyle === 8">
        <path
          d="M19.5 46c0-18.5 13-29 30.5-29s30.5 10.5 30.5 29l2.5 22c0 6.8-6.2 10.5-15 10.5H32c-8.8 0-15-3.7-15-10.5l2.5-22z"
          :fill="art.hairDark"
        />
        <path
          d="M21.5 45c0-16.5 12-26 28.5-26s28.5 9.5 28.5 26l2 20c0 5-4.5 7.5-11 8-1.5-8-2.5-15-4-22H34.5c-1.5 7-2.5 14-4 22-6.5-.5-11-3-11-8l2-20z"
          :fill="art.hair"
        />
        <path
          d="M23.5 64c4 3 10 4.5 16 4.5M76.5 64c-4 3-10 4.5-16 4.5"
          fill="none"
          :stroke="art.hairLight"
          stroke-width="1.2"
          stroke-linecap="round"
          opacity="0.28"
        />
      </g>
      <g v-else-if="art.hairStyle === 9">
        <path
          d="M70 30c12-2.5 19 8 16.5 22.5-1.2 9-5.5 15.5-11 19-.8-9.5-1-20-5.2-28.5-1.2-4-1.2-8.5-.3-13z"
          :fill="art.hairDark"
        />
        <path
          d="M71 31c9.5-1.5 15 7.5 13 20-1 7-3.8 12.2-7.5 15.2-.5-8.5-1-17.5-4.8-25-.8-3.4-1-6.8-.7-10.2z"
          :fill="art.hair"
        />
        <path
          d="M74.5 34.5c4.8 3.2 7 10 6 19.5"
          fill="none"
          :stroke="art.hairLight"
          stroke-width="1.4"
          stroke-linecap="round"
          opacity="0.38"
        />
        <ellipse cx="71.8" cy="33.2" rx="3.4" ry="4.4" :fill="art.outfitColor" />
        <ellipse cx="71.8" cy="33.2" rx="3.4" ry="4.4" fill="none" :stroke="art.outfitDark" stroke-width="0.9" />
        <circle cx="71" cy="31.4" r="1" :fill="art.outfitLight" opacity="0.85" />
      </g>

      <!-- 3. Shoulders, tapered neck, collarbone arcs & tailored outfits -->
      <path d="M10.5 104c0-17.5 16.5-24.5 39.5-24.5s39.5 7 39.5 24.5v6h-79z" :fill="art.outfitColor" />
      <path
        d="M11 104c0-12 8-19 20-22.5-6 5.5-9.5 13-10.5 22.5H11zm78 0c0-12-8-19-20-22.5 6 5.5 9.5 13 10.5 22.5H89z"
        :fill="art.outfitDark"
        opacity="0.32"
      />
      <path
        d="M16.5 96c6.5-10 19-14.5 33.5-14.5S77 86 83.5 96"
        fill="none"
        :stroke="art.outfitLight"
        stroke-width="1.6"
        stroke-linecap="round"
        opacity="0.45"
      />
      <!-- Tapered neck + warm chin cast shadow -->
      <path d="M41.5 69.5h17l1.8 16C56.5 88 43.5 88 39.7 85.5z" :fill="art.skin" />
      <path d="M41.5 69.5h3.2l-1.4 16.2h-3.6z" :fill="art.skinShadow" opacity="0.22" />
      <path d="M58.5 69.5h-3.2l1.4 16.2h3.6z" :fill="art.skinShadow" opacity="0.22" />
      <ellipse cx="50" cy="75.4" rx="8.8" ry="4.4" :fill="art.skinShadow" opacity="0.48" />

      <!-- Outfit 0: Crewneck ribbed collar -->
      <g v-if="art.outfit === 0">
        <path
          d="M38.2 81.2c3.2 6.2 20.4 6.2 23.6 0"
          fill="none"
          :stroke="art.outfitDark"
          stroke-width="3.2"
          stroke-linecap="round"
        />
        <path
          d="M39 81.4c3.2 5.4 18.8 5.4 22 0"
          fill="none"
          :stroke="art.outfitLight"
          stroke-width="1"
          stroke-linecap="round"
          opacity="0.42"
        />
        <path
          d="M42.5 84.5l-.4 1.6m3.9-.6v1.6m4-.4v1.6m4-1.6v1.6m3.9-2.2.4 1.6"
          fill="none"
          :stroke="art.outfitDark"
          stroke-width="0.9"
          stroke-linecap="round"
          opacity="0.55"
        />
        <path
          d="M44.2 81.8c1.7 1.1 3.7 1.5 5.8 1.5s4.1-.4 5.8-1.5"
          fill="none"
          :stroke="art.skinShadow"
          stroke-width="1"
          stroke-linecap="round"
          opacity="0.34"
        />
      </g>
      <!-- Outfit 1: Hoodie layered fold + drawstrings w/ aglets -->
      <g v-else-if="art.outfit === 1">
        <path
          d="M35 80.8c4.5 9.6 25.5 9.6 30 0 3.2 2.2 5.2 6.4 5.2 10.6-7.5 4.4-32.9 4.4-40.4 0 0-4.2 2-8.4 5.2-10.6z"
          :fill="art.outfitDark"
          opacity="0.45"
        />
        <path
          d="M36 81c4 8.6 24 8.6 28 0 2.6 2 4.2 5.6 4.2 9.2-6.8 3.6-29.6 3.6-36.4 0 0-3.6 1.6-7.2 4.2-9.2z"
          :fill="art.outfitColor"
        />
        <path
          d="M36.5 81.2c4 8 23 8 27 0"
          fill="none"
          :stroke="art.outfitLight"
          stroke-width="1.3"
          opacity="0.52"
        />
        <path d="M43 87.5l-.6 10.5m14.6-10.5.6 10.5" fill="none" stroke="#f8fafc" stroke-width="1.7" stroke-linecap="round" />
        <rect x="41.4" y="96.5" width="2" height="3.2" rx="0.8" fill="#cbd5e1" />
        <rect x="56.6" y="96.5" width="2" height="3.2" rx="0.8" fill="#cbd5e1" />
      </g>
      <!-- Outfit 2: Collar white V + folded lapels + placket/button -->
      <g v-else-if="art.outfit === 2">
        <polygon points="40.5,79.8 50,91.8 59.5,79.8" fill="#f8fafc" />
        <path d="M45 81.8c1.5 1.1 3.2 1.6 5 1.6s3.5-.5 5-1.6" fill="none" :stroke="art.skinShadow" stroke-width="0.9" opacity="0.34" />
        <line x1="50" y1="90.5" x2="50" y2="104" :stroke="art.outfitDark" stroke-width="1.2" opacity="0.45" />
        <path d="M38.5 80l5.6 10.6 5.9-6.2-9.2-4.4z" :fill="art.outfitColor" stroke-linejoin="round" :stroke="art.outfitDark" stroke-width="0.8" />
        <path d="M61.5 80l-5.6 10.6-5.9-6.2 9.2-4.4z" :fill="art.outfitColor" stroke-linejoin="round" :stroke="art.outfitDark" stroke-width="0.8" />
        <path d="M39.5 80.5l4.6 8.2m16.4-8.2-4.6 8.2" fill="none" :stroke="art.outfitLight" stroke-width="0.9" opacity="0.45" />
        <circle cx="50" cy="94.2" r="1.4" fill="#f8fafc" :stroke="art.outfitDark" stroke-width="0.6" />
        <circle cx="50" cy="99.4" r="1.3" fill="#f8fafc" :stroke="art.outfitDark" stroke-width="0.6" />
      </g>
      <!-- Outfit 3: V-Neck double trim + collarbone -->
      <g v-else-if="art.outfit === 3">
        <polygon points="40.5,79.5 50,92.8 59.5,79.5" :fill="art.skin" />
        <path d="M40.5 80.4L50 93.2l9.5-12.8" fill="none" :stroke="art.outfitDark" stroke-width="2.6" stroke-linejoin="round" />
        <path d="M41.8 80.5L50 91.6l8.2-11.1" fill="none" :stroke="art.outfitLight" stroke-width="1" stroke-linejoin="round" opacity="0.5" />
        <path
          d="M44.2 83.2c1.6 1.1 3.5 1.4 5.8 1.4s4.2-.3 5.8-1.4"
          fill="none"
          :stroke="art.skinShadow"
          stroke-width="1"
          stroke-linecap="round"
          opacity="0.32"
        />
      </g>
      <!-- Outfit 4: Turtleneck ribbed texture -->
      <g v-else-if="art.outfit === 4">
        <rect x="39" y="74.8" width="22" height="12.6" rx="4.8" :fill="art.outfitColor" />
        <path d="M39 81c3 1.4 19 1.4 22 0" fill="none" :stroke="art.outfitDark" stroke-width="1.2" opacity="0.45" />
        <path
          d="M42.5 76.2v9.6m3.8-9.8v10m3.7-10v10m3.7-10v10m3.8-9.8v9.6"
          fill="none"
          :stroke="art.outfitDark"
          stroke-width="0.9"
          stroke-linecap="round"
          opacity="0.28"
        />
        <path d="M41 76.2c3-.8 15-.8 18 0" fill="none" :stroke="art.outfitLight" stroke-width="1.1" stroke-linecap="round" opacity="0.38" />
      </g>

      <!-- 4. Anatomical elliptical ears + Earrings -->
      <ellipse cx="24.4" cy="50.5" rx="4.3" ry="5.6" transform="rotate(-8 24.4 50.5)" :fill="art.skin" />
      <ellipse cx="75.6" cy="50.5" rx="4.3" ry="5.6" transform="rotate(8 75.6 50.5)" :fill="art.skin" />
      <path d="M23 48c1.9-.2 3 1.3 2.7 3.1-.2 1.3-1.1 2-2.1 1.9" fill="none" :stroke="art.skinShadow" stroke-width="1.2" stroke-linecap="round" opacity="0.58" />
      <path d="M24 50.2c.6.2.8.8.5 1.3" fill="none" :stroke="art.skinShadow" stroke-width="0.9" stroke-linecap="round" opacity="0.46" />
      <path d="M77 48c-1.9-.2-3 1.3-2.7 3.1.2 1.3 1.1 2 2.1 1.9" fill="none" :stroke="art.skinShadow" stroke-width="1.2" stroke-linecap="round" opacity="0.58" />
      <path d="M76 50.2c-.6.2-.8.8-.5 1.3" fill="none" :stroke="art.skinShadow" stroke-width="0.9" stroke-linecap="round" opacity="0.46" />

      <g v-if="hasAcc(8)">
        <!-- Gold Hoop Earrings -->
        <circle cx="23" cy="57" r="2.9" fill="none" stroke="#d97706" stroke-width="1.7" />
        <circle cx="23" cy="57" r="2.9" fill="none" stroke="#fbbf24" stroke-width="0.9" />
        <circle cx="21.5" cy="55.3" r="0.65" fill="#fef3c7" />
        <circle cx="77" cy="57" r="2.9" fill="none" stroke="#d97706" stroke-width="1.7" />
        <circle cx="77" cy="57" r="2.9" fill="none" stroke="#fbbf24" stroke-width="0.9" />
        <circle cx="78.5" cy="55.3" r="0.65" fill="#fef3c7" />
      </g>
      <g v-if="hasAcc(9)">
        <!-- Pearl/Silver Stud Earrings -->
        <circle cx="23.6" cy="54.8" r="1.55" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.55" />
        <circle cx="23.1" cy="54.3" r="0.5" fill="#ffffff" />
        <circle cx="76.4" cy="54.8" r="1.55" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.55" />
        <circle cx="75.9" cy="54.3" r="0.5" fill="#ffffff" />
      </g>

      <!-- 5. Sculpted tapered jawline head + directional shading, blush, freckles & beauty mark -->
      <path
        d="M25.2 44.5 C25.2 26.5 36.2 21.5 50 21.5 C63.8 21.5 74.8 26.5 74.8 44.5 C74.8 57.5 69.2 68.2 60.8 74.2 C56.8 76.8 53.2 78 50 78 C46.8 78 43.2 76.8 39.2 74.2 C30.8 68.2 25.2 57.5 25.2 44.5 Z"
        :fill="art.skin"
      />
      <path
        d="M25.2 44.5 C25.2 26.5 36.2 21.5 50 21.5 C63.8 21.5 74.8 26.5 74.8 44.5 C74.8 57.5 69.2 68.2 60.8 74.2 C56.8 76.8 53.2 78 50 78 C46.8 78 43.2 76.8 39.2 74.2 C30.8 68.2 25.2 57.5 25.2 44.5 Z"
        :fill="`url(#${skinShadeId})`"
      />
      <!-- Warm rosy cheek tint -->
      <ellipse cx="34.2" cy="57" rx="5.2" ry="3.1" fill="#f43f5e" opacity="0.16" />
      <ellipse cx="65.8" cy="57" rx="5.2" ry="3.1" fill="#f43f5e" opacity="0.16" />

      <!-- Freckles (3) & Beauty Mark (10) -->
      <g v-if="hasAcc(3)" :fill="art.skinShadow" opacity="0.62">
        <circle cx="32.4" cy="55.6" r="0.85" />
        <circle cx="35.3" cy="57.2" r="0.75" />
        <circle cx="37.8" cy="55.3" r="0.7" />
        <circle cx="39.5" cy="57" r="0.6" />
        <circle cx="67.6" cy="55.6" r="0.85" />
        <circle cx="64.7" cy="57.2" r="0.75" />
        <circle cx="62.2" cy="55.3" r="0.7" />
        <circle cx="60.5" cy="57" r="0.6" />
      </g>
      <circle v-if="hasAcc(10)" cx="61.2" cy="60.8" r="1.05" :fill="art.hairDark" opacity="0.82" />

      <!-- 6. Sculpted facial hair (hair + hairDark volume) -->
      <g v-if="art.facialHair === 1">
        <path
          d="M27.4 55.5c1 14 9.5 22 22.6 22.4 13.1-.4 21.6-8.4 22.6-22.4-2.2 7.2-8.5 15-22.6 15S29.6 62.7 27.4 55.5z"
          :fill="art.hairDark"
          opacity="0.22"
        />
        <g :fill="art.hairDark" opacity="0.34">
          <circle cx="34" cy="66" r="0.55" />
          <circle cx="38" cy="70" r="0.55" />
          <circle cx="43" cy="72.5" r="0.55" />
          <circle cx="50" cy="73.5" r="0.55" />
          <circle cx="57" cy="72.5" r="0.55" />
          <circle cx="62" cy="70" r="0.55" />
          <circle cx="66" cy="66" r="0.55" />
        </g>
        <path d="M41.5 61.4c3-1.8 14-1.8 17 0" fill="none" :stroke="art.hairDark" stroke-width="1.8" stroke-linecap="round" opacity="0.2" />
      </g>
      <g v-else-if="art.facialHair === 2">
        <path d="M50 60.2c-2.6-2.4-7.4-2.3-10.2 1.2 2.4 1.6 6.4 1.4 10.2-.3 3.8 1.7 7.8 1.9 10.2.3-2.8-3.5-7.6-3.6-10.2-1.2z" :fill="art.hair" />
        <path d="M40.5 61.4c2.4 1.2 6 .9 9.5-.5 3.5 1.4 7.1 1.7 9.5.5" fill="none" :stroke="art.hairDark" stroke-width="0.9" stroke-linecap="round" opacity="0.45" />
      </g>
      <g v-else-if="art.facialHair === 3">
        <path d="M50 60.2c-2.4-2.1-6.5-2-8.8 1 2.2 1.2 5.4 1 8.8-.2 3.4 1.2 6.6 1.4 8.8.2-2.3-3-6.4-3.1-8.8-1z" :fill="art.hair" />
        <path d="M42.8 68.8c2 5.8 12.4 5.8 14.4 0 1 4.2-2.2 9-7.2 9.4-5-.4-8.2-5.2-7.2-9.4z" :fill="art.hairDark" />
        <path d="M44.2 70c1.6 4.2 10 4.2 11.6 0 .4 2.8-1.8 6.4-5.8 6.6-4-.2-6.2-3.8-5.8-6.6z" :fill="art.hair" />
      </g>
      <g v-else-if="art.facialHair === 4">
        <path
          d="M27 54c0 16 9.5 23.8 23 24.2S73 70 73 54h-3.6c-.6 11.8-8.2 17-19.4 17S31.2 65.8 30.6 54H27z"
          :fill="art.hairDark"
        />
        <path
          d="M28.2 54.5c.3 13.5 8.8 21.2 21.8 21.5 13-.3 21.5-8 21.8-21.5h-2.4c-.6 11.8-8.2 17-19.4 17s-18.8-5.2-19.4-17h-2.4z"
          :fill="art.hair"
        />
        <path d="M50 60.2c-2.6-2.4-6.8-2.2-9.2 1.1 2.4 1.2 6 1.1 9.2-.2 3.2 1.3 6.8 1.4 9.2.2-2.4-3.3-6.6-3.5-9.2-1.1z" :fill="art.hair" />
      </g>
      <g v-else-if="art.facialHair === 5">
        <path
          d="M25.6 51.5c-1.1 19 8.5 31.2 24.4 31.2s25.5-12.2 24.4-31.2h-4.2c-.5 10.6-6.6 14.2-20.2 14.2s-19.7-3.6-20.2-14.2h-4.2z"
          :fill="art.hairDark"
        />
        <path
          d="M27.2 52c-.4 16.5 8 27.6 22.8 27.6S73.2 68.5 72.8 52h-2.6c-.5 10.6-6.6 14.2-20.2 14.2S30.3 62.6 29.8 52h-2.6z"
          :fill="art.hair"
        />
        <path
          d="M36 74.5c4.5 2.5 9.5 3.5 14 3.5s9.5-1 14-3.5"
          fill="none"
          :stroke="art.hairLight"
          stroke-width="1.2"
          stroke-linecap="round"
          opacity="0.28"
        />
        <path d="M50 60c-2.8-2.8-7.4-2.5-10 1.2 2.6 1.5 6.6 1.3 10-.1 3.4 1.4 7.4 1.6 10 .1-2.6-3.7-7.2-4-10-1.2z" :fill="art.hair" />
      </g>

      <!-- 7. Tapered eyebrows (thicker inner brow tapering to temples) -->
      <g v-if="art.eyebrows === 0" :fill="art.hairDark" opacity="0.88">
        <path d="M44.4 41.2c-3.4-.9-7.4-.5-10.6 1.2 2.8-.4 6.6-.4 9.8.6.9.2 1.3-.3 1.2-1 0-.4-.2-.6-.4-.8z" />
        <path d="M55.6 41.2c3.4-.9 7.4-.5 10.6 1.2-2.8-.4-6.6-.4-9.8.6-.9.2-1.3-.3-1.2-1 0-.4.2-.6.4-.8z" />
      </g>
      <g v-else-if="art.eyebrows === 1" :fill="art.hairDark" opacity="0.9">
        <path d="M44.5 41.8c-2.8-2.8-7.2-3.4-11.2.8 3.2-1.6 6.8-1.6 9.8.8.8.5 1.6-.1 1.6-.8 0-.3-.1-.6-.2-.8z" />
        <path d="M55.5 41.8c2.8-2.8 7.2-3.4 11.2.8-3.2-1.6-6.8-1.6-9.8.8-.8.5-1.6-.1-1.6-.8 0-.3.1-.6.2-.8z" />
      </g>
      <g v-else-if="art.eyebrows === 2" :fill="art.hairDark" opacity="0.94">
        <path d="M44.8 40.6c-3.8-.8-8-.4-11.6 1.2 3.4-.2 7.2 0 10.8 1.2 1.1.3 1.6-.5 1.5-1.3-.1-.6-.3-.9-.7-1.1z" />
        <path d="M55.2 40.6c3.8-.8 8-.4 11.6 1.2-3.4-.2-7.2 0-10.8 1.2-1.1.3-1.6-.5-1.5-1.3.1-.6.3-.9.7-1.1z" />
      </g>
      <g v-else-if="art.eyebrows === 3" :fill="art.hairDark" opacity="0.68">
        <path d="M43.8 41.8c-2.8-.6-6.2-.4-9.2.9 2.6-.2 5.8-.1 8.6.7.7.2 1.1-.3 1-.9-.1-.3-.2-.5-.4-.7z" />
        <path d="M56.2 41.8c2.8-.6 6.2-.4 9.2.9-2.6-.2-5.8-.1-8.6.7-.7.2-1.1-.3-1-.9.1-.3.2-.5.4-.7z" />
      </g>
      <g v-else-if="art.eyebrows === 4" :fill="art.hairDark" opacity="0.88">
        <path d="M44.2 39.2c-3.2-1.4-7.2-1.2-10.4 1.3 3-.8 6.4-.8 9.6.4.9.3 1.4-.3 1.2-1.1-.1-.3-.2-.5-.4-.6z" />
        <path d="M55.8 39.2c3.2-1.4 7.2-1.2 10.4 1.3-3-.8-6.4-.8-9.6.4-.9.3-1.4-.3-1.2-1.1.1-.3.2-.5.4-.6z" />
      </g>

      <!-- 8. Expressive eyes with sclera, colored iris, limbal ring, dual catchlights & eyelid crease -->
      <g v-if="art.eyes === 0">
        <!-- Calm -->
        <path d="M35.8 45c2.4-1.2 6-1.2 8.4 0" fill="none" :stroke="art.skinShadow" stroke-width="0.95" stroke-linecap="round" opacity="0.58" />
        <path d="M55.8 45c2.4-1.2 6-1.2 8.4 0" fill="none" :stroke="art.skinShadow" stroke-width="0.95" stroke-linecap="round" opacity="0.58" />
        <path d="M34.8 49.2c2.2-3.1 8.2-3.1 10.4 0-2.2 2.8-8.2 2.8-10.4 0z" fill="#ffffff" />
        <circle cx="40" cy="49.2" r="2.65" :fill="art.eyeColor" />
        <circle cx="40" cy="49.2" r="2.65" fill="none" stroke="#18181b" stroke-width="0.5" opacity="0.5" />
        <circle cx="40" cy="49.2" r="1.25" fill="#0f172a" />
        <circle cx="40.9" cy="48.1" r="0.82" fill="#ffffff" />
        <circle cx="39.1" cy="50.1" r="0.4" fill="#ffffff" opacity="0.72" />
        <path d="M34.2 48.9c2.5-3.4 9.1-3.4 11.6 0" fill="none" stroke="#1e1b18" stroke-width="1.35" stroke-linecap="round" />

        <path d="M54.8 49.2c2.2-3.1 8.2-3.1 10.4 0-2.2 2.8-8.2 2.8-10.4 0z" fill="#ffffff" />
        <circle cx="60" cy="49.2" r="2.65" :fill="art.eyeColor" />
        <circle cx="60" cy="49.2" r="2.65" fill="none" stroke="#18181b" stroke-width="0.5" opacity="0.5" />
        <circle cx="60" cy="49.2" r="1.25" fill="#0f172a" />
        <circle cx="60.9" cy="48.1" r="0.82" fill="#ffffff" />
        <circle cx="59.1" cy="50.1" r="0.4" fill="#ffffff" opacity="0.72" />
        <path d="M54.2 48.9c2.5-3.4 9.1-3.4 11.6 0" fill="none" stroke="#1e1b18" stroke-width="1.35" stroke-linecap="round" />
      </g>
      <g v-else-if="art.eyes === 1">
        <!-- Happy -->
        <path d="M35.5 49.8c2.2-3.4 6.8-3.4 9 0" fill="none" stroke="#1e1b18" stroke-width="2.1" stroke-linecap="round" />
        <path d="M35.5 49.8c-.6-.3-1.1-.7-1.4-1.2" fill="none" stroke="#1e1b18" stroke-width="1.1" stroke-linecap="round" />
        <path d="M55.5 49.8c2.2-3.4 6.8-3.4 9 0" fill="none" stroke="#1e1b18" stroke-width="2.1" stroke-linecap="round" />
        <path d="M64.5 49.8c.6-.3 1.1-.7 1.4-1.2" fill="none" stroke="#1e1b18" stroke-width="1.1" stroke-linecap="round" />
        <path d="M36.5 52.8c2-.6 5-.6 7 0" fill="none" :stroke="art.skinShadow" stroke-width="0.8" stroke-linecap="round" opacity="0.35" />
        <path d="M56.5 52.8c2-.6 5-.6 7 0" fill="none" :stroke="art.skinShadow" stroke-width="0.8" stroke-linecap="round" opacity="0.35" />
      </g>
      <g v-else-if="art.eyes === 2">
        <!-- Bright -->
        <path d="M35.5 44.3c2.5-1.3 6.5-1.3 9 0" fill="none" :stroke="art.skinShadow" stroke-width="0.95" stroke-linecap="round" opacity="0.58" />
        <path d="M55.5 44.3c2.5-1.3 6.5-1.3 9 0" fill="none" :stroke="art.skinShadow" stroke-width="0.95" stroke-linecap="round" opacity="0.58" />
        <ellipse cx="40" cy="49.1" rx="5.2" ry="4" fill="#ffffff" />
        <circle cx="40" cy="49.1" r="3.05" :fill="art.eyeColor" />
        <circle cx="40" cy="49.1" r="3.05" fill="none" stroke="#18181b" stroke-width="0.55" opacity="0.52" />
        <circle cx="40" cy="49.1" r="1.45" fill="#0f172a" />
        <circle cx="41.1" cy="47.8" r="1.05" fill="#ffffff" />
        <circle cx="38.9" cy="50.2" r="0.48" fill="#ffffff" opacity="0.8" />
        <path d="M34.5 48.2c2.8-3.8 8.2-3.8 11 0" fill="none" stroke="#1e1b18" stroke-width="1.45" stroke-linecap="round" />

        <ellipse cx="60" cy="49.1" rx="5.2" ry="4" fill="#ffffff" />
        <circle cx="60" cy="49.1" r="3.05" :fill="art.eyeColor" />
        <circle cx="60" cy="49.1" r="3.05" fill="none" stroke="#18181b" stroke-width="0.55" opacity="0.52" />
        <circle cx="60" cy="49.1" r="1.45" fill="#0f172a" />
        <circle cx="61.1" cy="47.8" r="1.05" fill="#ffffff" />
        <circle cx="58.9" cy="50.2" r="0.48" fill="#ffffff" opacity="0.8" />
        <path d="M54.5 48.2c2.8-3.8 8.2-3.8 11 0" fill="none" stroke="#1e1b18" stroke-width="1.45" stroke-linecap="round" />
      </g>
      <g v-else-if="art.eyes === 3">
        <!-- Soft -->
        <path d="M36.2 46.2c2-.9 5.6-.9 7.6 0" fill="none" :stroke="art.skinShadow" stroke-width="0.85" stroke-linecap="round" opacity="0.48" />
        <path d="M56.2 46.2c2-.9 5.6-.9 7.6 0" fill="none" :stroke="art.skinShadow" stroke-width="0.85" stroke-linecap="round" opacity="0.48" />
        <path d="M35.5 49c2.2 2.5 6.8 2.5 9 0" fill="none" stroke="#1e1b18" stroke-width="1.95" stroke-linecap="round" />
        <path d="M55.5 49c2.2 2.5 6.8 2.5 9 0" fill="none" stroke="#1e1b18" stroke-width="1.95" stroke-linecap="round" />
      </g>
      <g v-else-if="art.eyes === 4">
        <!-- Almond -->
        <path d="M35 45.2c2.8-1.4 7-1.4 9.8-.2" fill="none" :stroke="art.skinShadow" stroke-width="0.9" stroke-linecap="round" opacity="0.54" />
        <path d="M55.2 45c2.8-1.2 7-1.2 9.8.2" fill="none" :stroke="art.skinShadow" stroke-width="0.9" stroke-linecap="round" opacity="0.54" />
        <path d="M33.8 49.2c2.6-3.3 9-3.3 12 0-2.6 2.9-9 2.9-12 0z" fill="#ffffff" />
        <circle cx="40" cy="49.2" r="2.75" :fill="art.eyeColor" />
        <circle cx="40" cy="49.2" r="2.75" fill="none" stroke="#18181b" stroke-width="0.5" opacity="0.52" />
        <circle cx="40" cy="49.2" r="1.3" fill="#0f172a" />
        <circle cx="40.9" cy="48.1" r="0.82" fill="#ffffff" />
        <circle cx="39.1" cy="50.1" r="0.4" fill="#ffffff" opacity="0.72" />
        <path d="M32.8 48.7c3-3.9 10.6-3.9 13.4.3" fill="none" stroke="#1e1b18" stroke-width="1.5" stroke-linecap="round" />

        <path d="M54.2 49.2c3-3.3 9.4-3.3 12 0-3 2.9-9.4 2.9-12 0z" fill="#ffffff" />
        <circle cx="60" cy="49.2" r="2.75" :fill="art.eyeColor" />
        <circle cx="60" cy="49.2" r="2.75" fill="none" stroke="#18181b" stroke-width="0.5" opacity="0.52" />
        <circle cx="60" cy="49.2" r="1.3" fill="#0f172a" />
        <circle cx="60.9" cy="48.1" r="0.82" fill="#ffffff" />
        <circle cx="59.1" cy="50.1" r="0.4" fill="#ffffff" opacity="0.72" />
        <path d="M53.8 49c2.8-4.2 10.4-4.2 13.4-.3" fill="none" stroke="#1e1b18" stroke-width="1.5" stroke-linecap="round" />
      </g>
      <g v-else-if="art.eyes === 5">
        <!-- Wink -->
        <path d="M35.8 45c2.4-1.2 6-1.2 8.4 0" fill="none" :stroke="art.skinShadow" stroke-width="0.95" stroke-linecap="round" opacity="0.56" />
        <path d="M34.8 49.2c2.2-3.1 8.2-3.1 10.4 0-2.2 2.8-8.2 2.8-10.4 0z" fill="#ffffff" />
        <circle cx="40" cy="49.2" r="2.65" :fill="art.eyeColor" />
        <circle cx="40" cy="49.2" r="2.65" fill="none" stroke="#18181b" stroke-width="0.5" opacity="0.5" />
        <circle cx="40" cy="49.2" r="1.25" fill="#0f172a" />
        <circle cx="40.9" cy="48.1" r="0.82" fill="#ffffff" />
        <circle cx="39.1" cy="50.1" r="0.4" fill="#ffffff" opacity="0.72" />
        <path d="M34.2 48.9c2.5-3.4 9.1-3.4 11.6 0" fill="none" stroke="#1e1b18" stroke-width="1.35" stroke-linecap="round" />

        <path d="M55.6 49.6c2.2-2.9 6.6-2.9 8.8 0" fill="none" stroke="#1e1b18" stroke-width="2.1" stroke-linecap="round" />
        <path d="M64.4 49.6c.7-.3 1.2-.7 1.5-1.2" fill="none" stroke="#1e1b18" stroke-width="1.1" stroke-linecap="round" />
      </g>

      <!-- 9. Warm sculpted noses (skinShadow + skinHighlight bridge glint) -->
      <g v-if="art.nose === 0">
        <path d="M48.4 57c1 1 2.2 1 3.2 0" fill="none" :stroke="art.skinShadow" stroke-width="1.4" stroke-linecap="round" opacity="0.62" />
        <ellipse cx="49.7" cy="55.6" rx="1.1" ry="0.65" :fill="art.skinHighlight" opacity="0.55" />
      </g>
      <g v-else-if="art.nose === 1">
        <path d="M50 51.8v3.4" fill="none" :stroke="art.skinHighlight" stroke-width="1.1" stroke-linecap="round" opacity="0.45" />
        <path d="M47.4 56.4c.9 1.7 4.3 1.7 5.2 0" fill="none" :stroke="art.skinShadow" stroke-width="1.4" stroke-linecap="round" opacity="0.62" />
        <circle cx="48.1" cy="57" r="0.55" :fill="art.skinShadow" opacity="0.42" />
        <circle cx="51.9" cy="57" r="0.55" :fill="art.skinShadow" opacity="0.42" />
      </g>
      <g v-else-if="art.nose === 2">
        <path d="M50.5 50.6l-1.3 5.5" fill="none" :stroke="art.skinHighlight" stroke-width="1.1" stroke-linecap="round" opacity="0.48" />
        <path d="M50.8 50.4l-1.7 6.2c1.1 1 2.7 1 3.7.2" fill="none" :stroke="art.skinShadow" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" opacity="0.62" />
      </g>
      <g v-else-if="art.nose === 3">
        <ellipse cx="50" cy="56.5" rx="2.6" ry="1.65" :fill="art.skinShadow" opacity="0.28" />
        <ellipse cx="49.6" cy="55.8" rx="1.3" ry="0.7" :fill="art.skinHighlight" opacity="0.58" />
      </g>

      <!-- 10. Tinted natural lips (lipColor + skinShadow chin dimple shadow) -->
      <g v-if="art.mouth === 0">
        <path
          d="M43.4 63.8c2.4 3.4 10.8 3.4 13.2 0-2.6 1.4-10.6 1.4-13.2 0z"
          :fill="art.lipColor"
          opacity="0.72"
        />
        <path d="M43.2 63.8c2.5 3.3 11.1 3.3 13.6 0" fill="none" :stroke="art.lipColor" stroke-width="1.5" stroke-linecap="round" />
        <path d="M43.5 64c2.4 2.9 10.6 2.9 13 0" fill="none" stroke="#4a1d1f" stroke-width="0.9" stroke-linecap="round" opacity="0.52" />
        <path d="M48 66.2c1.2.4 2.8.4 4 0" fill="none" stroke="#ffffff" stroke-width="0.7" stroke-linecap="round" opacity="0.45" />
        <path d="M47.4 69c1.5.7 3.7.7 5.2 0" fill="none" :stroke="art.skinShadow" stroke-width="1.1" stroke-linecap="round" opacity="0.4" />
      </g>
      <g v-else-if="art.mouth === 1">
        <path d="M44.2 64.1c1.6-.9 3.8-.9 5.8-.3 2-.6 4.2-.6 5.8.3-2 2.2-9.6 2.2-11.6 0z" :fill="art.lipColor" opacity="0.65" />
        <path d="M44 64.2c2.2.8 9.8.8 12 0" fill="none" stroke="#4a1d1f" stroke-width="1.15" stroke-linecap="round" opacity="0.56" />
        <path d="M48 65.8c1.2.3 2.8.3 4 0" fill="none" stroke="#ffffff" stroke-width="0.65" stroke-linecap="round" opacity="0.42" />
        <path d="M47.6 68.4c1.4.6 3.4.6 4.8 0" fill="none" :stroke="art.skinShadow" stroke-width="1.05" stroke-linecap="round" opacity="0.38" />
      </g>
      <g v-else-if="art.mouth === 2">
        <path d="M43.2 63.2c1 5.2 12.6 5.2 13.6 0z" fill="#7f1d1d" :stroke="art.lipColor" stroke-width="1.35" stroke-linejoin="round" />
        <path d="M44.5 63.5h11v1.4c-2.2.6-8.8.6-11 0z" fill="#ffffff" opacity="0.95" />
        <ellipse cx="50" cy="66.2" rx="3.2" ry="1.3" fill="#fb7185" opacity="0.72" />
        <path d="M47.6 69.6c1.4.6 3.4.6 4.8 0" fill="none" :stroke="art.skinShadow" stroke-width="1" stroke-linecap="round" opacity="0.38" />
      </g>
      <g v-else-if="art.mouth === 3">
        <ellipse cx="50" cy="64.5" rx="2.5" ry="2.2" :fill="art.lipColor" />
        <ellipse cx="50" cy="64.6" rx="1.4" ry="1.2" fill="#5c1f24" opacity="0.75" />
        <circle cx="49.3" cy="63.6" r="0.55" fill="#ffffff" opacity="0.45" />
        <path d="M48 68.6c1.2.4 2.8.4 4 0" fill="none" :stroke="art.skinShadow" stroke-width="1" stroke-linecap="round" opacity="0.36" />
      </g>
      <g v-else-if="art.mouth === 4">
        <path d="M42.2 62.7c1.2 5.9 14.4 5.9 15.6 0z" fill="#7f1d1d" :stroke="art.lipColor" stroke-width="1.25" stroke-linejoin="round" />
        <path d="M43.6 63.1h12.8v2.2c-2.4 1.1-10.4 1.1-12.8 0z" fill="#ffffff" opacity="0.96" />
        <path d="M47.4 69.8c1.5.7 3.7.7 5.2 0" fill="none" :stroke="art.skinShadow" stroke-width="1" stroke-linecap="round" opacity="0.4" />
      </g>
      <g v-else-if="art.mouth === 5">
        <path d="M44.2 64.9c4.1.7 8.4-.2 11.4-2.7-1.6 2.8-6.8 3.9-11.4 2.7z" :fill="art.lipColor" opacity="0.68" />
        <path d="M44 64.8c4.2.7 8.6-.2 11.6-2.7" fill="none" stroke="#4a1d1f" stroke-width="1.2" stroke-linecap="round" opacity="0.56" />
        <path d="M48.2 68.1c1.5.5 3.2.2 4.5-.5" fill="none" :stroke="art.skinShadow" stroke-width="1" stroke-linecap="round" opacity="0.38" />
      </g>

      <!-- 11. Forehead cast shadow + two-tone sculpted front hair -->
      <path
        d="M27.4 38.2c5.6-5.2 39.6-5.2 45.2 0"
        fill="none"
        :stroke="art.skinShadow"
        stroke-width="2.8"
        opacity="0.28"
      />
      <!-- Side temple locks peeking beneath headwear (except Buzz=5) -->
      <g v-if="hasHeadwear && art.hairStyle !== 5">
        <path d="M23.8 38h4.8c0 4.2-.6 7.8-2.6 10.6-1.2-2.6-2.2-6.2-2.2-10.6z" :fill="art.hair" />
        <path d="M76.2 38h-4.8c0 4.2.6 7.8 2.6 10.6 1.2-2.6 2.2-6.2 2.2-10.6z" :fill="art.hair" />
      </g>
      <g v-if="!hasHeadwear">
        <g v-if="art.hairStyle === 0">
          <path d="M23.4 44c1.6-20.5 51.6-20.5 53.2 0-6-8.8-47.2-8.8-53.2 0z" :fill="art.hair" />
          <path d="M23.4 44c3-5.2 12-8.4 26.6-8.4s23.6 3.2 26.6 8.4c-5.6-7.2-47.6-7.2-53.2 0z" :fill="art.hairDark" opacity="0.4" />
          <path d="M34 27.6c6.5-3.2 18.5-3.6 26.5-1.1" fill="none" :stroke="art.hairLight" stroke-width="2" stroke-linecap="round" opacity="0.58" />
          <path d="M40 31.8c5.5-1.6 13-1.8 18.5-.4" fill="none" :stroke="art.hairLight" stroke-width="1.1" stroke-linecap="round" opacity="0.38" />
        </g>
        <g v-else-if="art.hairStyle === 1">
          <path d="M22.4 45c-1.5-23.2 56.7-23.2 55.2 0-1-6.2-6-11.8-14.2-8.2-6-9.5-29-9.5-33 2.2-4 0-7 2-8 6z" :fill="art.hair" />
          <path d="M31 37c4-7.5 18-9 29-4" fill="none" :stroke="art.hairDark" stroke-width="1.4" stroke-linecap="round" opacity="0.34" />
          <path d="M34.5 26.8c7.2-3.2 18.5-3.2 26.8-.6" fill="none" :stroke="art.hairLight" stroke-width="2" stroke-linecap="round" opacity="0.58" />
        </g>
        <g v-else-if="art.hairStyle === 2">
          <circle cx="27" cy="27.8" r="9.8" :fill="art.hairDark" />
          <circle cx="27" cy="27.4" r="8.6" :fill="art.hair" />
          <path d="M22 23.2c2.4-2.2 6.4-2.6 9.2-.8" fill="none" :stroke="art.hairLight" stroke-width="1.3" stroke-linecap="round" opacity="0.52" />
          <circle cx="73" cy="27.8" r="9.8" :fill="art.hairDark" />
          <circle cx="73" cy="27.4" r="8.6" :fill="art.hair" />
          <path d="M68 23.2c2.4-2.2 6.4-2.6 9.2-.8" fill="none" :stroke="art.hairLight" stroke-width="1.3" stroke-linecap="round" opacity="0.52" />
          <path d="M23.4 43.2c0-20.2 53.2-20.2 53.2 0-4-6-12-8.6-26.6-8.6s-22.6 2.6-26.6 8.6z" :fill="art.hair" />
          <path d="M36.5 26.2c6.5-2.2 17-2.2 23.5 0" fill="none" :stroke="art.hairLight" stroke-width="1.8" stroke-linecap="round" opacity="0.54" />
        </g>
        <g v-else-if="art.hairStyle === 3">
          <path d="M22.8 44c1.6-22.2 52.8-22.2 54.4 0-4-5.5-12-9-27.2-9s-23.2 3.5-27.2 9z" :fill="art.hair" />
          <path d="M23.8 40.5v15.5c3-3 5.5-1.5 5.5-5V40.5z" :fill="art.hairDark" opacity="0.92" />
          <path d="M76.2 40.5v15.5c-3-3-5.5-1.5-5.5-5V40.5z" :fill="art.hairDark" opacity="0.92" />
          <path d="M34.5 26.8c8.2-3 21.5-3 29.8 0" fill="none" :stroke="art.hairLight" stroke-width="1.9" stroke-linecap="round" opacity="0.55" />
          <path d="M40 33.8v-4m10 3.5v-4.5m10 5v-4" fill="none" :stroke="art.hairDark" stroke-width="1" stroke-linecap="round" opacity="0.32" />
        </g>
        <g v-else-if="art.hairStyle === 4">
          <path d="M22.4 44c2-18.2 19-23.8 27.6-23.8 16.2 0 27.2 8 27.6 23.8-4-4-10-6-16-4-6-6-23-4-27 4-4 0-8 2-12.2 0z" :fill="art.hair" />
          <path d="M36.5 25.8c8.2-2.6 19.5-2 26.8 2.2" fill="none" :stroke="art.hairLight" stroke-width="2" stroke-linecap="round" opacity="0.58" />
          <path d="M39 36c6-6 18-7.5 25-3.5" fill="none" :stroke="art.hairDark" stroke-width="1.2" stroke-linecap="round" opacity="0.32" />
        </g>
        <g v-else-if="art.hairStyle === 5">
          <path d="M25.4 39c1-14.2 48.2-14.2 49.2 0-3-4.6-11-7.2-24.6-7.2s-21.6 2.6-24.6 7.2z" :fill="art.hair" opacity="0.86" />
          <path d="M36 29.8c7-1.6 19-1.6 26 0" fill="none" :stroke="art.hairLight" stroke-width="1.4" stroke-linecap="round" opacity="0.36" />
        </g>
        <g v-else-if="art.hairStyle === 6">
          <path d="M23.4 45.2c0-20.2 12-26.2 26.6-26.2s26.6 6 26.6 26.2c-3-9.2-11-12.2-22.6-11.2-8 0-18-3-22.6 1-3 2.5-6 6-8 10.2z" :fill="art.hair" />
          <path d="M51 20.5c-1 4-2.5 8.5-4.5 13" fill="none" :stroke="art.hairDark" stroke-width="1.1" stroke-linecap="round" opacity="0.4" />
          <path d="M35.5 25c8-2.6 19.5-2 27.5 1.2" fill="none" :stroke="art.hairLight" stroke-width="1.9" stroke-linecap="round" opacity="0.56" />
        </g>
        <g v-else-if="art.hairStyle === 7">
          <circle cx="33" cy="31" r="7.6" :fill="art.hair" />
          <circle cx="43" cy="26.8" r="8.2" :fill="art.hair" />
          <circle cx="56" cy="26.8" r="8.2" :fill="art.hair" />
          <circle cx="66" cy="31" r="7.6" :fill="art.hair" />
          <circle cx="27" cy="37" r="5.6" :fill="art.hair" />
          <circle cx="73" cy="37" r="5.6" :fill="art.hair" />
          <path d="M39 23.2c2.5-1.4 5.5-1.2 7.5.4M52.5 23.4c2.4-1.4 5.4-1.2 7.4.4" fill="none" :stroke="art.hairLight" stroke-width="1.4" stroke-linecap="round" opacity="0.52" />
        </g>
        <g v-else-if="art.hairStyle === 8">
          <path d="M23.4 46c0-18.2 11-26.2 26.6-26.2s26.6 8 26.6 26.2c-3-5.2-8-8.2-14-8.2h-25c-6 0-11 3-14.2 8.2z" :fill="art.hair" />
          <path d="M35.5 24.8c8-2.2 19.5-2.2 27 0" fill="none" :stroke="art.hairLight" stroke-width="1.9" stroke-linecap="round" opacity="0.58" />
          <path d="M49.5 20.5v15" fill="none" :stroke="art.hairDark" stroke-width="1" stroke-linecap="round" opacity="0.34" />
        </g>
        <g v-else-if="art.hairStyle === 9">
          <path d="M23.4 44c1.6-20.4 51.6-20.4 53.2 0-5-8.2-16-10.6-26.6-10.6S28.4 35.8 23.4 44z" :fill="art.hair" />
          <path d="M35.5 26.2c8.2-2.6 18.5-2.6 26.8 0" fill="none" :stroke="art.hairLight" stroke-width="1.9" stroke-linecap="round" opacity="0.58" />
        </g>
      </g>

      <!-- 12. High-craft composable multi-layer accessories -->
      <!-- Eyewear: Round Glasses (1) -->
      <g v-if="hasAcc(1)">
        <circle cx="40" cy="49.2" r="7.4" fill="#ffffff" fill-opacity="0.14" stroke="#27272a" stroke-width="1.9" />
        <circle cx="60" cy="49.2" r="7.4" fill="#ffffff" fill-opacity="0.14" stroke="#27272a" stroke-width="1.9" />
        <path d="M35.5 45.8l3 4.8m17-4.8l3 4.8" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round" opacity="0.35" />
        <path d="M47.4 49.2c1.2-1.1 4-1.1 5.2 0" fill="none" stroke="#27272a" stroke-width="1.8" stroke-linecap="round" />
        <path d="M25.4 48h7.2m34.8 0h7.2" stroke="#27272a" stroke-width="1.5" />
        <circle cx="32.9" cy="48" r="0.8" fill="#a1a1aa" />
        <circle cx="67.1" cy="48" r="0.8" fill="#a1a1aa" />
      </g>
      <!-- Eyewear: Square Glasses (4) -->
      <g v-if="hasAcc(4)">
        <rect x="31.5" y="42.6" width="16.2" height="12" rx="3" fill="#ffffff" fill-opacity="0.14" stroke="#27272a" stroke-width="1.9" />
        <rect x="52.3" y="42.6" width="16.2" height="12" rx="3" fill="#ffffff" fill-opacity="0.14" stroke="#27272a" stroke-width="1.9" />
        <path d="M34.5 45.2l3.4 5.8m17.4-5.8l3.4 5.8" stroke="#ffffff" stroke-width="1.1" stroke-linecap="round" opacity="0.34" />
        <path d="M47.7 47.4c1.2-1 3.4-1 4.6 0" fill="none" stroke="#27272a" stroke-width="1.9" stroke-linecap="round" />
        <path d="M25.4 46.6h6.1m37 0h6.1" stroke="#27272a" stroke-width="1.6" />
        <circle cx="32.4" cy="45.6" r="0.75" fill="#d4d4d8" />
        <circle cx="67.6" cy="45.6" r="0.75" fill="#d4d4d8" />
      </g>
      <!-- Eyewear: Wayfarer Sunglasses (5) -->
      <g v-if="hasAcc(5)">
        <path d="M30.5 43.2h17.6c.4 6.5-1.8 11.4-8.8 11.4s-9.2-4.9-8.8-11.4z" fill="#18181b" stroke="#09090b" stroke-width="1.35" />
        <path d="M51.9 43.2h17.6c.4 6.5-1.8 11.4-8.8 11.4s-9.2-4.9-8.8-11.4z" fill="#18181b" stroke="#09090b" stroke-width="1.35" />
        <path d="M47.8 45.2h4.4" stroke="#09090b" stroke-width="2.4" stroke-linecap="round" />
        <path d="M25.2 44.8h5.3m39 0h5.3" stroke="#09090b" stroke-width="1.8" />
        <path d="M33.8 44.8l3.5 7.4m3.1-7.4l2 4.2m12.8-4.2l3.5 7.4m3.1-7.4l2 4.2" stroke="#ffffff" stroke-width="1.15" stroke-linecap="round" opacity="0.26" />
        <circle cx="32.1" cy="44.8" r="0.8" fill="#e4e4e7" />
        <circle cx="67.9" cy="44.8" r="0.8" fill="#e4e4e7" />
      </g>

      <!-- Headwear: Textured Cuffed Beanie (2) -->
      <g v-if="hasAcc(2)">
        <path d="M23.2 35.8c2.2-17.8 51.4-17.8 53.6 0z" fill="#fb7185" />
        <path d="M36 22.4c3 3.2 4.2 8 4.4 13.4m9.6-16v16m14-13.4c-3 3.2-4.2 8-4.4 13.4" fill="none" stroke="#be123c" stroke-width="0.9" opacity="0.26" />
        <path d="M24 38.6c13-2 39-2 52 0" fill="none" :stroke="art.skinShadow" stroke-width="1.8" opacity="0.28" />
        <rect x="21.8" y="30.6" width="56.4" height="8.4" rx="4.2" fill="#e11d48" />
        <rect x="22.8" y="31.3" width="54.4" height="1.4" rx="0.7" fill="#fda4af" opacity="0.4" />
        <path
          d="M28 31.6v6.6m6-6.6v6.6m6-6.6v6.6m6-6.6v6.6m6-6.6v6.6m6-6.6v6.6m6-6.6v6.6m6-6.6v6.6m6-6.6v6.6"
          fill="none"
          stroke="#881337"
          stroke-width="1"
          opacity="0.24"
        />
      </g>
      <!-- Headwear: 6-Panel Baseball Cap (6) -->
      <g v-if="hasAcc(6)">
        <path d="M22.8 36c1.2-17.5 53.2-17.5 54.4 0z" fill="#1e293b" />
        <path d="M50 20.6v15.4m-13-12.6c1 3.8 1.5 8 1.6 12.6m24.4-12.6c-1 3.8-1.5 8-1.6 12.6" fill="none" stroke="#475569" stroke-width="0.9" opacity="0.58" />
        <ellipse cx="50" cy="20.8" rx="2.4" ry="1.3" fill="#334155" />
        <path d="M37 23c8-2.2 18-2.2 26 0" fill="none" stroke="#cbd5e1" stroke-width="1.2" stroke-linecap="round" opacity="0.28" />
        <path d="M20.5 34.8c12.5-4.2 46.5-4.2 59 0l2.2 3.8c-14.5-3.2-48.9-3.2-63.4 0z" fill="#0f172a" />
        <path d="M23.5 38.6c13-2.6 40-2.6 53 0" fill="none" :stroke="art.skinShadow" stroke-width="2" opacity="0.3" />
      </g>

      <!-- Audio: Studio Headphones (7) -->
      <g v-if="hasAcc(7)">
        <path d="M20.8 50c0-19.2 13-30.4 29.2-30.4S79.2 30.8 79.2 50" fill="none" stroke="#18181b" stroke-width="4.8" stroke-linecap="round" />
        <path d="M33 21.8c5.2-2.1 11-3.1 17-3.1s11.8 1 17 3.1" fill="none" stroke="#3f3f46" stroke-width="1.8" stroke-linecap="round" opacity="0.7" />
        <rect x="19.2" y="38.5" width="3.2" height="5.5" rx="1" fill="#71717a" />
        <rect x="77.6" y="38.5" width="3.2" height="5.5" rx="1" fill="#71717a" />
        <rect x="17.2" y="42" width="9" height="17.5" rx="4.2" fill="#27272a" stroke="#09090b" stroke-width="1" />
        <rect x="73.8" y="42" width="9" height="17.5" rx="4.2" fill="#27272a" stroke="#09090b" stroke-width="1" />
        <rect x="23.6" y="43.8" width="2.4" height="14" rx="1.2" fill="#3f3f46" />
        <rect x="74" y="43.8" width="2.4" height="14" rx="1.2" fill="#3f3f46" />
        <rect x="18.9" y="45.2" width="3.2" height="11" rx="1.6" fill="#fb7185" opacity="0.9" />
        <rect x="77.9" y="45.2" width="3.2" height="11" rx="1.6" fill="#fb7185" opacity="0.9" />
      </g>
    </g>
  </svg>
</template>
