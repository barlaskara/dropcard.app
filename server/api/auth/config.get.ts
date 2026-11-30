import type { AuthConfigOutput } from "@dropnote/contracts";
import { getCaptchaServerConfig } from "../../utils/better-auth";

export default defineEventHandler((): AuthConfigOutput => {
  const cfg = getCaptchaServerConfig();
  return {
    captchaEnabled: cfg.enabled,
    captchaProvider: cfg.enabled ? cfg.provider : null,
    captchaSiteKey: cfg.enabled ? cfg.siteKey : null,
  };
});
