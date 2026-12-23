// Inline stroke icons, 24px grid. <Icon name="upload" size={18} />
import type { SVGProps } from "react";

const PATHS = {
  overview: (
    <>
      <rect x="3" y="3" width="8" height="10" rx="2.5" />
      <rect x="13" y="3" width="8" height="6" rx="2.5" />
      <rect x="13" y="11" width="8" height="10" rx="2.5" />
      <rect x="3" y="15" width="8" height="6" rx="2.5" />
    </>
  ),
  portfolio: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="4" />
      <path d="M8 4v16M16 4v16M3 9h5M3 15h5M16 9h5M16 15h5" />
    </>
  ),
  videos: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="4.5" />
      <path d="M10.5 9.5l4 2.5-4 2.5z" />
    </>
  ),
  images: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="4" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M4 18l5-5 4 3.5 3-2.500 4.5 4" />
    </>
  ),
  categories: (
    <>
      <path d="M3.500 11V5.500a2 2 0 012-2H11l9 9-7.500 7.5z" />
      <circle cx="8" cy="8" r="1.2" />
    </>
  ),
  services: <path d="M11 4l1.900 5.100L18 11l-5.100 1.900L11 18l-1.900-5.100L4 11l5.100-1.900zM18.500 16v5M16 18.500h5" />,
  clients: (
    <>
      <circle cx="9" cy="8" r="3.500" />
      <path d="M3 20c.5-3.500 3-5.500 6-5.500s5.500 2 6 5.500M16 5a3.300 3.300 0 010 6.200M18 14.800c1.700.8 2.700 2.6 3 5.200" />
    </>
  ),
  downloads: <path d="M12 4v11M7 10.500l5 5 5-5M5 20h14" />,
  files: <path d="M3.500 8a3 3 0 013-3H10l2 2.500h5.500a3 3 0 013 3V16a3 3 0 01-3 3h-11a3 3 0 01-3-3z" />,
  settings: (
    <>
      <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
      <circle cx="16" cy="7" r="2.500" />
      <circle cx="8" cy="17" r="2.500" />
    </>
  ),
  security: <path d="M12 3l8 3v5.500c0 4.700-3.300 8-8 9.500-4.700-1.500-8-4.800-8-9.500V6zM8.500 12l2.500 2.500 4.500-4.700" />,
  lock: (
    <>
      <rect x="5" y="10.500" width="14" height="10" rx="3.500" />
      <path d="M8.500 10.500V8a3.500 3.500 0 017 0v2.500" />
    </>
  ),
  external: <path d="M7 17L17 7M9 7h8v8" />,
  menu: <path d="M4 7h16M4 12h16M4 17h10" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  eye: (
    <>
      <path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: <path d="M3 3l18 18M10 5.700q1-.2 2-.2c6 0 9.500 6.500 9.500 6.500a17 17 0 01-2.700 3.400M6.300 7.300C3.900 9.200 2.500 12 2.500 12S6 18.500 12 18.500q2 0 3.600-.8M9.900 9.900a3 3 0 004.2 4.2" />,
  arrowRight: <path d="M4 12h15M13 6l6 6-6 6" />,
  arrowLeft: <path d="M20 12H5M11 6l-6 6 6 6" />,
  check: <path d="M5 12.500l4.500 4.500L19 7.500" />,
  upload: <path d="M12 16V5M7 9.500l5-5 5 5M5 20h14" />,
  trash: <path d="M4.500 7h15M9 7V4.500h6V7M6.500 7l1 13h9l1-13M10 11v5M14 11v5" />,
  edit: <path d="M4 20l1-4.500L16 4.500a2.100 2.100 0 013 3L8 18.500zM14 6.500l3.500 3.500" />,
  star: <path d="M12 3.800l2.500 5.200 5.7.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z" />,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth={2.8} />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="3" />
      <path d="M15 5.500A2.500 2.500 0 0012.500 4h-6A2.500 2.500 0 004 6.500v6A2.500 2.500 0 005.500 15" />
    </>
  ),
  chevronDown: <path d="M6 9.500l6 6 6-6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.500" />
      <path d="M16 16l4.500 4.500" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  laptop: (
    <>
      <rect x="5" y="5" width="14" height="10" rx="2" />
      <path d="M2.500 19h19" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="3" />
      <path d="M11 18h2" />
    </>
  ),
  desktop: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2.500" />
      <path d="M9 20h6M12 16v4" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.800" />
      <path d="M5 6v12c0 1.500 3.100 2.800 7 2.800s7-1.300 7-2.800V6M5 12c0 1.500 3.100 2.800 7 2.800s7-1.300 7-2.800" />
    </>
  ),
  cloud: <path d="M7 18.500a4.500 4.500 0 01-.6-8.960 6 6 0 0111.5 1.200 3.900 3.900 0 01-.4 7.760z" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.500" />
      <path d="M3.500 12h17M12 3.500c2.5 2.5 3.500 5.300 3.500 8.500s-1 6-3.500 8.500c-2.500-2.5-3.500-5.300-3.500-8.500s1-6 3.500-8.500z" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4.500" />
      <path d="M11.500 12L20 3.500M16 7.500l3 3" />
    </>
  ),
  refresh: <path d="M19.500 12a7.500 7.500 0 11-2.200-5.300M19.500 4v4h-4" />,
  alert: <path d="M12 4l9 15.500H3zM12 10v4M12 17h.01" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.500" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  imagePlus: <path d="M20 12.500V16a4 4 0 01-4 4H8a4 4 0 01-4-4V8a4 4 0 014-4h4M18 3v6M15 6h6M4.500 17.500L9 13l4 3.500 2.500-2 4 3.500" />,
  file: <path d="M6 6a2.500 2.500 0 012.500-2.500H14L19 8.500V18a2.500 2.500 0 01-2.500 2.500h-8A2.500 2.500 0 016 18zM13.500 4v5h5" />,
  clipboard: (
    <>
      <rect x="5" y="5" width="14" height="16" rx="3" />
      <path d="M9 5V3.500h6V5M9 11h6M9 15h4" />
    </>
  ),
  more: <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth={2.8} />,
} as const;

export type IconName = keyof typeof PATHS;

export interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 18, className, ...rest }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `flex-none ${className}` : "flex-none"}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
