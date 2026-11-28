import { supabase } from "~/utils/supabase";

/**
 * Provides a Nuxt `$api` ($fetch) client that automatically injects the
 * Supabase Bearer token on client requests and normalizes Nitro error messages.
 */
export default defineNuxtPlugin(() => {
  const api = $fetch.create({
    timeout: 15_000,
    async onRequest({ options }) {
      if (!import.meta.client) return;
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (token) {
          const headers = new Headers(options.headers as HeadersInit | undefined);
          if (!headers.has("Authorization")) {
            headers.set("Authorization", `Bearer ${token}`);
          }
          options.headers = headers;
        }
      } catch {
        // ignore
      }
    },
  });

  return {
    provide: {
      api,
    },
  };
});
