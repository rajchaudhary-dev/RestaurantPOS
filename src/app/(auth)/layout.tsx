import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main data-layout="auth" className="rp-auth-shell">
      <div className="rp-auth-card">
        <div className="rp-brand" style={{ marginBottom: 12 }}>
          <span className="rp-brand-mark" aria-hidden="true">
            RP
          </span>
          <span>RestaurantPOS</span>
        </div>
        {children}
      </div>
    </main>
  );
}
