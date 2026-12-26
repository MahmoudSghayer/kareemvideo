import { SITE_URL } from "./site";
import type { SiteSettings } from "./content/types";

export function personJsonLd({ general, social }: SiteSettings) {
  const links = [social.behance, social.instagram, social.tiktok, social.linkedin].filter(Boolean);
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: "Kareem Anis",
    jobTitle: "Video Editor",
    url: SITE_URL,
    description: general.seoDescription,
    address: {
      "@type": "PostalAddress",
      addressLocality: "Cairo",
      addressCountry: "EG",
    },
    email: social.email ? `mailto:${social.email}` : undefined,
    knowsAbout: [
      "Video Editing",
      "Color Grading",
      "Motion Graphics",
      "Cinematic Editing",
      "AI Video Production",
    ],
    sameAs: links.length ? links : undefined,
  };
}
