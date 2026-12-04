import { resolvePlaneFromHostname } from "~~/shared/plane";

export default defineNuxtRouteMiddleware((to) => {
  const hostname = import.meta.client ? window.location.hostname : useRequestURL().hostname;
  const plane = resolvePlaneFromHostname(hostname);

  if (plane === "host") {
    const allowed =
      to.path === "/portal" ||
      to.path.startsWith("/portal/") ||
      to.path === "/print";
    if (!allowed) {
      return navigateTo("/portal", { replace: true });
    }
    return;
  }

  if (plane === "console") {
    const allowed = to.path === "/console" || to.path.startsWith("/console/");
    if (!allowed) {
      return navigateTo("/console", { replace: true });
    }
  }
});
