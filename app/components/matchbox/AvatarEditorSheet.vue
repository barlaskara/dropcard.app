<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from "vue";
import { Camera, Check, Shuffle, Sparkles, Trash2, Upload, X } from "lucide-vue-next";
import { toast } from "vue-sonner";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import {
  AVATAR_BACKS,
  AVATAR_HAIRS,
  AVATAR_SKINS,
  avatarArt,
} from "~~/shared/identity/avatar";
import type { AvatarCustomConfig, Identity } from "~~/shared/identity/types";
import { cn } from "~~/shared/utils";

const HAIR_LABELS = ["Classic", "Wavy", "Buns", "Fringe", "Swoop"] as const;
const EYE_LABELS = ["Calm", "Happy", "Bright", "Soft"] as const;
const MOUTH_LABELS = ["Smile", "Chill", "Cheer", "Tiny"] as const;
const ACCESSORY_LABELS = ["None", "Glasses", "Beanie", "Spark", "Minimal"] as const;

const props = defineProps<{
  open: boolean;
  identity: Identity;
  initialFuzz: number;
}>();

const emit = defineEmits<{
  close: [];
  save: [
    patch: {
      avatarConfig?: AvatarCustomConfig;
      avatarDataUrl?: string;
      anonymity: number;
    },
  ];
}>();

const baseSeed = computed(() => props.identity.avatarSeed || props.identity.publicKeyHex);

function makeInitialConfig(): AvatarCustomConfig {
  const base = avatarArt(baseSeed.value, props.identity.avatarConfig);
  return {
    backIndex:
      props.identity.avatarConfig?.backIndex ??
      Math.max(0, AVATAR_BACKS.indexOf(base.back as (typeof AVATAR_BACKS)[number])),
    skinIndex:
      props.identity.avatarConfig?.skinIndex ??
      Math.max(0, AVATAR_SKINS.indexOf(base.skin as (typeof AVATAR_SKINS)[number])),
    hairIndex:
      props.identity.avatarConfig?.hairIndex ??
      Math.max(0, AVATAR_HAIRS.indexOf(base.hair as (typeof AVATAR_HAIRS)[number])),
    hairStyle: props.identity.avatarConfig?.hairStyle ?? base.hairStyle,
    eyes: props.identity.avatarConfig?.eyes ?? base.eyes,
    mouth: props.identity.avatarConfig?.mouth ?? base.mouth,
    accessory: props.identity.avatarConfig?.accessory ?? base.accessory,
  };
}

const tab = ref<"cartoon" | "photo">(props.identity.avatarDataUrl ? "photo" : "cartoon");
const config = ref<AvatarCustomConfig>(makeInitialConfig());
const photoUrl = ref<string | undefined>(props.identity.avatarDataUrl);
const fuzz = ref<number>(props.initialFuzz);
const uploading = ref(false);

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}

watch(
  () => props.open,
  (isOpen) => {
    if (typeof window === "undefined") return;
    if (isOpen) {
      tab.value = props.identity.avatarDataUrl ? "photo" : "cartoon";
      photoUrl.value = props.identity.avatarDataUrl;
      fuzz.value = props.initialFuzz;
      config.value = makeInitialConfig();
      window.addEventListener("keydown", onKey);
    } else {
      window.removeEventListener("keydown", onKey);
    }
  },
);

onUnmounted(() => {
  if (typeof window !== "undefined") window.removeEventListener("keydown", onKey);
});

async function processPhotoFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not load image"));
      el.src = url;
    });
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const minSide = Math.min(srcW, srcH);
    const sx = (srcW - minSide) / 2;
    const sy = (srcH - minSide) / 2;
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function handleRandomize() {
  tab.value = "cartoon";
  photoUrl.value = undefined;
  config.value = {
    backIndex: Math.floor(Math.random() * AVATAR_BACKS.length),
    skinIndex: Math.floor(Math.random() * AVATAR_SKINS.length),
    hairIndex: Math.floor(Math.random() * AVATAR_HAIRS.length),
    hairStyle: Math.floor(Math.random() * 5),
    eyes: Math.floor(Math.random() * 4),
    mouth: Math.floor(Math.random() * 4),
    accessory: Math.floor(Math.random() * 5),
  };
}

async function handleFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  uploading.value = true;
  try {
    photoUrl.value = await processPhotoFile(file);
    tab.value = "photo";
  } catch {
    toast.error("Could not process that photo. Try another image.");
  } finally {
    uploading.value = false;
  }
}

function handleSave() {
  emit("save", {
    avatarConfig: config.value,
    avatarDataUrl: tab.value === "photo" ? photoUrl.value : undefined,
    anonymity: fuzz.value,
  });
  emit("close");
}
</script>

<template>
  <div v-if="open" class="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
    <div class="absolute inset-0 bg-black/75 backdrop-blur-sm" aria-hidden="true" @click="emit('close')" />
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Customize avatar"
      class="animate-rise relative w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl border border-border bg-card text-card-foreground p-5 shadow-lift sm:rounded-3xl space-y-5"
    >
      <div class="flex items-center justify-between gap-3">
        <div>
          <h2 class="font-display text-lg font-bold leading-tight">Customize Avatar</h2>
          <p class="text-xs text-muted-foreground">
            Create a cartoon look or upload a square photo stored on this device.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close"
          class="theme-motion -mr-1 rounded-full p-2 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          @click="emit('close')"
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      </div>

      <div class="flex flex-col items-center gap-3 rounded-2xl bg-surface-2 p-4">
        <CartoonAvatar
          :seed="baseSeed"
          :size="96"
          :fuzz="fuzz"
          :config="config"
          :image-url="tab === 'photo' ? photoUrl : undefined"
        />
        <div class="w-full max-w-xs space-y-1.5">
          <div class="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Privacy blur</span>
            <span class="font-mono">{{ Math.round(fuzz * 100) }}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            :value="Math.round(fuzz * 100)"
            aria-label="Avatar privacy blur"
            class="w-full accent-[var(--color-primary)]"
            @input="fuzz = Number(($event.target as HTMLInputElement).value) / 100"
          />
        </div>
      </div>

      <div class="grid grid-cols-2 gap-1.5 rounded-xl bg-secondary p-1 border border-border">
        <button
          type="button"
          :class="
            cn(
              'theme-motion flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold',
              tab === 'cartoon'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:bg-card/60 hover:text-foreground',
            )
          "
          @click="tab = 'cartoon'"
        >
          <Sparkles class="size-3.5" aria-hidden="true" />
          <span>Create Cartoon</span>
        </button>
        <button
          type="button"
          :class="
            cn(
              'theme-motion flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold',
              tab === 'photo'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:bg-card/60 hover:text-foreground',
            )
          "
          @click="tab = 'photo'"
        >
          <Camera class="size-3.5" aria-hidden="true" />
          <span>Upload Photo</span>
        </button>
      </div>

      <div v-if="tab === 'cartoon'" class="space-y-4">
        <div class="flex justify-end">
          <button
            type="button"
            class="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-secondary px-3 text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
            @click="handleRandomize"
          >
            <Shuffle class="size-3.5 text-primary" aria-hidden="true" />
            <span>Randomize look</span>
          </button>
        </div>

        <div class="space-y-3">
          <div>
            <p class="mb-1.5 text-xs font-medium text-muted-foreground">Backdrop</p>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="(hex, i) in AVATAR_BACKS"
                :key="hex"
                type="button"
                :aria-label="`Background color ${i + 1}`"
                :class="
                  cn(
                    'size-8 rounded-full border-2 transition-transform',
                    config.backIndex === i ? 'scale-110 border-primary' : 'border-transparent',
                  )
                "
                :style="{ backgroundColor: hex }"
                @click="config = { ...config, backIndex: i }"
              />
            </div>
          </div>

          <div>
            <p class="mb-1.5 text-xs font-medium text-muted-foreground">Skin tone</p>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="(hex, i) in AVATAR_SKINS"
                :key="hex"
                type="button"
                :aria-label="`Skin tone ${i + 1}`"
                :class="
                  cn(
                    'size-8 rounded-full border-2 transition-transform',
                    config.skinIndex === i ? 'scale-110 border-primary' : 'border-transparent',
                  )
                "
                :style="{ backgroundColor: hex }"
                @click="config = { ...config, skinIndex: i }"
              />
            </div>
          </div>

          <div>
            <p class="mb-1.5 text-xs font-medium text-muted-foreground">Hair color</p>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="(hex, i) in AVATAR_HAIRS"
                :key="hex"
                type="button"
                :aria-label="`Hair color ${i + 1}`"
                :class="
                  cn(
                    'size-8 rounded-full border-2 transition-transform',
                    config.hairIndex === i ? 'scale-110 border-primary' : 'border-transparent',
                  )
                "
                :style="{ backgroundColor: hex }"
                @click="config = { ...config, hairIndex: i }"
              />
            </div>
          </div>
        </div>

        <div class="space-y-3">
          <div>
            <p class="mb-1.5 text-xs font-medium text-muted-foreground">Hair style</p>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="(label, i) in HAIR_LABELS"
                :key="label"
                type="button"
                :class="
                  cn(
                    'min-h-8 rounded-lg border px-2.5 text-xs font-medium',
                    config.hairStyle === i
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                  )
                "
                @click="config = { ...config, hairStyle: i }"
              >
                {{ label }}
              </button>
            </div>
          </div>

          <div>
            <p class="mb-1.5 text-xs font-medium text-muted-foreground">Eyes</p>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="(label, i) in EYE_LABELS"
                :key="label"
                type="button"
                :class="
                  cn(
                    'min-h-8 rounded-lg border px-2.5 text-xs font-medium',
                    config.eyes === i
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                  )
                "
                @click="config = { ...config, eyes: i }"
              >
                {{ label }}
              </button>
            </div>
          </div>

          <div>
            <p class="mb-1.5 text-xs font-medium text-muted-foreground">Mouth</p>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="(label, i) in MOUTH_LABELS"
                :key="label"
                type="button"
                :class="
                  cn(
                    'min-h-8 rounded-lg border px-2.5 text-xs font-medium',
                    config.mouth === i
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                  )
                "
                @click="config = { ...config, mouth: i }"
              >
                {{ label }}
              </button>
            </div>
          </div>

          <div>
            <p class="mb-1.5 text-xs font-medium text-muted-foreground">Accessory</p>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="(label, i) in ACCESSORY_LABELS"
                :key="label"
                type="button"
                :class="
                  cn(
                    'min-h-8 rounded-lg border px-2.5 text-xs font-medium',
                    config.accessory === i
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-secondary/70 text-foreground hover:bg-secondary',
                  )
                "
                @click="config = { ...config, accessory: i }"
              >
                {{ label }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="space-y-3">
        <label class="flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-secondary/70 p-4 text-center hover:border-primary/60">
          <Upload class="size-5 text-primary" aria-hidden="true" />
          <span class="text-xs font-semibold text-foreground">
            {{
              uploading
                ? "Processing image…"
                : photoUrl
                  ? "Choose a different photo"
                  : "Choose photo from device"
            }}
          </span>
          <span class="text-[11px] text-muted-foreground">
            Center-cropped &amp; saved locally on this device only.
          </span>
          <input type="file" accept="image/*" hidden @change="handleFileChange" />
        </label>

        <button
          v-if="photoUrl"
          type="button"
          class="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
          @click="
            photoUrl = undefined;
            tab = 'cartoon';
          "
        >
          <Trash2 class="size-3.5" aria-hidden="true" />
          <span>Remove photo and use Cartoon Avatar</span>
        </button>
      </div>

      <button
        type="button"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
        @click="handleSave"
      >
        <Check class="size-4" aria-hidden="true" />
        <span>Save Avatar</span>
      </button>
    </div>
  </div>
</template>
