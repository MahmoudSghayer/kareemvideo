function parseUrl(value) {
  try {
    return value ? new URL(value.trim()) : null;
  } catch {
    return null;
  }
}

const publicBase = parseUrl(process.env.R2_PUBLIC_BASE_URL);
const accountId = process.env.R2_ACCOUNT_ID?.trim();
const r2Endpoint = parseUrl(
  process.env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : ""),
);

const sources = (...list) => list.filter(Boolean).join(" ");

const scriptSrc = sources(
  // Next.js and the JSON-LD block are inline, and static pages cannot carry a nonce.
  "script-src 'self' 'unsafe-inline'",
  process.env.NODE_ENV === "development" && "'unsafe-eval'",
);

// Read at build time: changing the R2 variables needs a rebuild.
const policy = (connect) =>
  [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    sources("img-src 'self' data: blob:", publicBase?.origin),
    sources("media-src 'self' blob:", publicBase?.origin),
    sources("connect-src 'self'", connect),
    "font-src 'self' data:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");

const publicCsp = policy();
// The dashboard also uploads straight to storage.
const adminCsp = policy(r2Endpoint?.origin);

const header = (key, value) => ({ key, value });

const adminHeaders = [
  header("Cache-Control", "no-store"),
  header("Content-Security-Policy", adminCsp),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Next 15 gives stale-while-revalidate a number, which browsers obey: an open tab would be handed
  // its old copy of a page after a change. Zero leaves it out. Vercel caches on its own terms.
  ...(!process.env.VERCEL && { expireTime: 0 }),
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 31 * 24 * 60 * 60,
    // Next 15 switched the default to "attachment"; opening an image address should still show it.
    contentDispositionType: "inline",
    remotePatterns: publicBase
      ? [
          {
            protocol: publicBase.protocol.slice(0, -1),
            hostname: publicBase.hostname,
            port: publicBase.port,
            pathname: `${publicBase.pathname.replace(/\/+$/, "")}/**`,
          },
        ]
      : [],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          header("X-Content-Type-Options", "nosniff"),
          header("Referrer-Policy", "strict-origin-when-cross-origin"),
          header("X-Frame-Options", "DENY"),
          header("Permissions-Policy", "camera=(), microphone=(), geolocation=()"),
          header("Strict-Transport-Security", "max-age=63072000; includeSubDomains"),
          // Overridden below for the dashboard.
          header("Content-Security-Policy", publicCsp),
        ],
      },
      { source: "/admin/:path*", headers: adminHeaders },
      { source: "/api/admin/:path*", headers: adminHeaders },
    ];
  },
};

export default nextConfig;
