import { computed } from "vue";
import type { ConsoleAdminUserDto } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { consoleAuthClient } from "~/adapters/web/consoleAuthClient";

export function useConsoleSession() {
  const admin = useState<ConsoleAdminUserDto | null>("dropnote.console.admin", () => null);
  const initialized = useState<boolean>("dropnote.console.session_initialized", () => false);
  const loading = useState<boolean>("dropnote.console.session_loading", () => false);

  const isSuperAdmin = computed(() => admin.value?.role === "super_admin");

  async function ensureSession(force = false): Promise<ConsoleAdminUserDto | null> {
    if (!force && initialized.value && admin.value) {
      return admin.value;
    }
    loading.value = true;
    try {
      const res = await apiClient.console.session();
      initialized.value = true;
      if (!res.authenticated || !res.admin) {
        admin.value = null;
        await navigateTo("/console/auth", { replace: true });
        return null;
      }
      admin.value = res.admin;
      return res.admin;
    } catch {
      initialized.value = true;
      admin.value = null;
      await navigateTo("/console/auth", { replace: true });
      return null;
    } finally {
      loading.value = false;
    }
  }

  function updatePasskeyCount(count: number) {
    if (!admin.value) return;
    admin.value = {
      ...admin.value,
      hasPasskey: count > 0,
      passkeyCount: count,
    };
  }

  async function signOut() {
    await consoleAuthClient.signOut();
    admin.value = null;
    initialized.value = false;
    await navigateTo("/console/auth", { replace: true });
  }

  return {
    admin,
    initialized,
    loading,
    isSuperAdmin,
    ensureSession,
    updatePasskeyCount,
    signOut,
  };
}
