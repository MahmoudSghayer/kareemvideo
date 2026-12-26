import type { Metadata, ResolvingMetadata } from "next";
import { LangProvider } from "@/providers/LangProvider";
import { LANG_SCRIPT } from "@/providers/lang-boot";
import { LenisProvider } from "@/providers/LenisProvider";
import { MotionProvider } from "@/providers/MotionProvider";
import { PageTransitionProvider } from "@/components/transition/PageTransition";
import { Overlays } from "@/components/Overlays";
import { PointerFx } from "@/components/PointerFx";
import { Parallax } from "@/components/Parallax";
import { Cursor } from "@/components/Cursor";
import { Loader } from "@/components/Loader";
import { ContentSync } from "@/components/ContentSync";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { NoScript } from "@/components/NoScript";
import { MediaGuard } from "@/components/MediaGuard";
import { personJsonLd } from "@/lib/jsonld";
import { SITE_URL } from "@/lib/site";

import { getCachedPublicSettings, getCachedPublishedDownloadSlugs } from "@/lib/content/public";

export const revalidate = 300;

export async function generateMetadata(_: object, parent: ResolvingMetadata): Promise<Metadata> {
  const { general, social } = await getCachedPublicSettings();
  const images = await parent;
  const title = general.seoTitle;
  const description = general.seoDescription;
  // openGraph and twitter replace the root's wholesale, so its fields are repeated here.
  return {
    title,
    description,
    openGraph: {
      type: "website",
      url: SITE_URL,
      siteName: "Kareem Anis",
      locale: "en_US",
      title,
      description,
      images: images.openGraph?.images,
    },
    twitter: { card: "summary_large_image", title, description, images: images.twitter?.images },
    // Replaces the root's `other` wholesale, so the Apple tag is repeated.
    other: {
      "apple-mobile-web-app-capable": "yes",
      ...(social.email && { "contact:email": social.email }),
    },
  };
}

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [settings, downloads] = await Promise.all([
    getCachedPublicSettings(),
    getCachedPublishedDownloadSlugs(),
  ]);
  // Optional: a settings object cached before this key existed has none.
  const guard = settings.mediaGuard?.enabled !== false;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: LANG_SCRIPT }} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(personJsonLd(settings)).replace(/</g, "\\u003c") }}
      />
      <NoScript />
      <LangProvider overrides={settings.textOverrides}>
        <LenisProvider>
          <MotionProvider>
            <PageTransitionProvider>
              <div id="site" data-media-guard={guard || undefined} style={{ position: "relative", minHeight: "100vh" }}>
                {guard ? <MediaGuard /> : null}
                <Overlays />
                <PointerFx />
                <Parallax />
                <Cursor />
                <Loader />
                <ContentSync />
                <Nav hasDownloads={downloads.length > 0} />
                {children}
                <Footer />
              </div>
            </PageTransitionProvider>
          </MotionProvider>
        </LenisProvider>
      </LangProvider>
    </>
  );
}
