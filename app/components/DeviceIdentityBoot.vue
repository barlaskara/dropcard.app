<script setup lang="ts">
import { watch } from "vue";
import { apiPost } from "~/utils/api";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useAuthed } from "~/composables/useAuthed";

const { deviceId, ready } = useDeviceIdentity();
const { authed, ready: authReady } = useAuthed();
let adoptedDeviceId: string | null = null;

watch(
  [ready, authReady, authed, deviceId],
  ([isReady, isAuthReady, isAuthed, dId]) => {
    if (!isReady || !isAuthReady || !isAuthed || !dId) return;
    if (adoptedDeviceId === dId) return;
    adoptedDeviceId = dId;
    apiPost("/api/device/adopt", {}).catch(() => {
      adoptedDeviceId = null;
    });
  },
  { immediate: true },
);
</script>

<template>
  <span class="hidden" aria-hidden="true" />
</template>
