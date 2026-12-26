// The whole dashboard structure. Sidebar, drawer and breadcrumbs all read from here.
import type { IconName } from "./icons";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** The "scene number" shown above the page title. */
  number: string;
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  { items: [{ href: "/admin", label: "Overview", icon: "overview", number: "01" }] },
  {
    label: "Content",
    items: [
      { href: "/admin/portfolio", label: "Portfolio", icon: "portfolio", number: "02" },
      { href: "/admin/videos", label: "Videos", icon: "videos", number: "02" },
      { href: "/admin/images", label: "Images", icon: "images", number: "02" },
      { href: "/admin/categories", label: "Categories", icon: "categories", number: "04" },
      { href: "/admin/services", label: "Services", icon: "services", number: "05" },
      { href: "/admin/clients", label: "Clients", icon: "clients", number: "06" },
      { href: "/admin/reviews", label: "Reviews", icon: "star", number: "08" },
    ],
  },
  { label: "Downloads", items: [{ href: "/admin/downloads", label: "Downloads", icon: "downloads", number: "03" }] },
  { label: "Library", items: [{ href: "/admin/files", label: "Files", icon: "files", number: "07" }] },
  {
    label: "System",
    items: [
      { href: "/admin/settings", label: "Site settings", icon: "settings", number: "09" },
      { href: "/admin/security", label: "Security", icon: "security", number: "10" },
    ],
  },
];

/** "/admin/portfolio/123" belongs to Portfolio; "/admin" only matches itself. */
export function activeNavItem(pathname: string): NavItem | undefined {
  return NAV.flatMap((group) => group.items).find(
    (item) => pathname === item.href || (item.href !== "/admin" && pathname.startsWith(`${item.href}/`)),
  );
}
