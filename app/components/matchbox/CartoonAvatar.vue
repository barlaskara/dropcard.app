<script setup lang="ts">
import { CartoonAvatar as UiCartoonAvatar } from "@dropnote/ui";
import type { AvatarCustomConfig } from "~~/shared/identity/types";

withDefaults(
  defineProps<{
    seed: string;
    size?: number;
    fuzz?: number;
    config?: AvatarCustomConfig;
    imageUrl?: string;
    title?: string;
  }>(),
  {
    size: 64,
    fuzz: 0,
  },
);
</script>

<template>
  <UiCartoonAvatar
    :seed="seed"
    :size="size"
    :fuzz="fuzz"
    :config="config"
    :image-url="imageUrl"
    :title="title"
  />
</template>
