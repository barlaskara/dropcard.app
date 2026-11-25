import { ensureUuidPolyfill } from "~/utils/uuid";

// Immediately ensure polyfill when the plugin module is loaded
ensureUuidPolyfill();

export default defineNuxtPlugin({
  name: "uuid-polyfill",
  enforce: "pre",
  setup() {
    ensureUuidPolyfill();
  },
});