import { getCurrentInstance, onMounted, ref } from "vue";
import { getAnonToken } from "~/utils/anon";

/** SSR-safe accessor. Returns "" until mounted (or immediately on client outside setup). */
export function useAnonToken() {
  const token = ref("");
  if (getCurrentInstance()) {
    onMounted(() => {
      token.value = getAnonToken();
    });
  } else if (typeof window !== "undefined") {
    token.value = getAnonToken();
  }
  return token;
}
