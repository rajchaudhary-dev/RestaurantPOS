import Link from "next/link";

const ADMIN_TABS = [
  { href: "/admin", label: "Outlets & Staff" },
  { href: "/admin/menu", label: "Menu" },
  { href: "/admin/kitchen", label: "Kitchen Routing" },
] as const;

export function AdminSubNav({
  active,
}: {
  active: "/admin" | "/admin/menu" | "/admin/kitchen";
}) {
  return (
    <nav aria-label="Admin sections" className="rp-tabs">
      {ADMIN_TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={`rp-tab ${tab.href === active ? "rp-tab-active" : ""}`}
          aria-current={tab.href === active ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
