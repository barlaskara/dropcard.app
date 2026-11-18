<script setup lang="ts">
import { onMounted } from "vue";
import { Toaster } from "vue-sonner";
import "vue-sonner/style.css";
import BottomNav from "~/components/BottomNav.vue";
import DeviceIdentityBoot from "~/components/DeviceIdentityBoot.vue";
import MessageNotifier from "~/components/MessageNotifier.vue";
import ThemeToggle from "~/components/ThemeToggle.vue";
import OfflineIndicator from "~/components/matchbox/OfflineIndicator.vue";
import OnboardingGate from "~/components/matchbox/OnboardingGate.vue";

onMounted(() => {
  if (typeof window !== "undefined" && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw-push.js").catch(() => {});
  }
});
</script>

<template>
  <div class="min-h-screen bg-night text-ink font-sans">
    <ThemeToggle />
    <DeviceIdentityBoot />
    <MessageNotifier />
    <OfflineIndicator />
    <OnboardingGate>
      <div class="pb-24 print:pb-0">
        <NuxtPage />
      </div>
      <BottomNav />
    </OnboardingGate>
    <Toaster position="top-center" />
  </div>
</template>
