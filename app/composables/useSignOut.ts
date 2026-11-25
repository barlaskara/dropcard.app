import { signOutAndRotateDevice, type SignOutOptions } from "~/utils/sign-out";

export function useSignOut() {
  const signingOut = useState<boolean>("dn-signing-out", () => false);
  const signOutStage = useState<string>("dn-sign-out-stage", () => "");

  const signOut = (options?: SignOutOptions) => signOutAndRotateDevice(options);

  return {
    signingOut,
    signOutStage,
    signOut,
  };
}
