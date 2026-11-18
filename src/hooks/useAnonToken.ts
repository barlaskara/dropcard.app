import { useEffect, useState } from "react";
import { getAnonToken } from "@/lib/anon";

/** SSR-safe accessor. Returns "" until mounted, then the persistent anon token. */
export function useAnonToken(): string {
  const [token, setToken] = useState("");
  useEffect(() => {
    setToken(getAnonToken());
  }, []);
  return token;
}
