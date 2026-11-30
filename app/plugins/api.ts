/**
 * Provides a Nuxt `$api` ($fetch) client for server-backed Nitro API calls.
 * Sessions travel via HttpOnly cookies (`mb_device`, `better-auth.session_token`)
 * protected by same-origin CSRF middleware.
 */
export default defineNuxtPlugin(() => {
  const api = $fetch.create({
    timeout: 15_000,
    credentials: "include",
  });

  return {
    provide: {
      api,
    },
  };
});
