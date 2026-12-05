import { Authenticated, Unauthenticated, AuthLoading } from "convex/react";
import { PageLoading } from "./PageLoading.tsx";
import { SignInButton } from "./ui/signin.tsx";
import { LogoMark } from "./Logo.tsx";

/** Signed-in pages only: a spinner while the session loads, a sign-in prompt when there is none. */
export function DashboardGuard({ children, text = "Access your dashboard, saved products, and the winning products feed." }: { children: React.ReactNode; text?: string }) {
  return (
    <>
      <AuthLoading>
        <PageLoading fullScreen />
      </AuthLoading>
      <Unauthenticated>
        <div className="flex h-screen items-center justify-center">
          <div className="flex flex-col items-center gap-5 text-center max-w-sm px-6">
            <LogoMark size={44} />
            <div>
              <h2 className="font-display font-bold text-xl mb-1.5">Sign in to continue</h2>
              <p className="text-muted-foreground text-sm">{text}</p>
            </div>
            <SignInButton className="w-full" />
          </div>
        </div>
      </Unauthenticated>
      <Authenticated>{children}</Authenticated>
    </>
  );
}
