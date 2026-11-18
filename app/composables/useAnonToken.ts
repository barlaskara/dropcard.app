import { ref, onMounted } from "vue";
import { getAnonToken } from "~/utils/anon";

/** SSR-safe accessor. Returns "" until mounted, then the persistent anon token. */
export function useAnonToken() {
  const token = ref("");
  onMounted(() => {
    token.value = getAnonToken();
  });
  return token;
}
