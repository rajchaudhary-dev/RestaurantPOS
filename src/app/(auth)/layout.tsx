import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main data-layout="auth" className="rp-auth-shell">
      <article className="rp-auth-card">{children}</article>
    </main>
  );
}
