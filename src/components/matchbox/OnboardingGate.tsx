import { useEffect, useRef, type ReactNode } from "react";
import { getOrCreateCryptoIdentity, saveCryptoIdentity } from "@/lib/identity/identity";
import { useMatchbox } from "@/lib/matchbox/store";

/**
 * Silently bootstraps the user's on-device cryptographic identity on first visit
 * so users land straight inside Matchbox without any blocking onboarding screens.
 */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const { loaded, state, completeOnboarding } = useMatchbox();
  const initializingRef = useRef(false);

  useEffect(() => {
    if (!loaded || (state.onboarded && state.identity) || initializingRef.current) return;
    initializingRef.current = true;

    void getOrCreateCryptoIdentity()
      .then((identity) => {
        const normalized = { ...identity, anonymity: identity.anonymity ?? 0.15 };
        saveCryptoIdentity(normalized);
        completeOnboarding(normalized);
      })
      .finally(() => {
        initializingRef.current = false;
      });
  }, [loaded, state.onboarded, state.identity, completeOnboarding]);

  return <>{children}</>;
}
