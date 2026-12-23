import { LangProvider } from "@/providers/LangProvider";
import { LenisProvider } from "@/providers/LenisProvider";
import { MotionProvider } from "@/providers/MotionProvider";
import { PageTransitionProvider } from "@/components/transition/PageTransition";
import { Overlays } from "@/components/Overlays";
import { PointerFx } from "@/components/PointerFx";
import { Parallax } from "@/components/Parallax";
import { Cursor } from "@/components/Cursor";
import { Loader } from "@/components/Loader";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { personJsonLd } from "@/lib/jsonld";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(personJsonLd) }}
      />
      <LangProvider>
        <LenisProvider>
          <MotionProvider>
            <PageTransitionProvider>
              <div id="site" style={{ position: "relative", minHeight: "100vh" }}>
                <Overlays />
                <PointerFx />
                <Parallax />
                <Cursor />
                <Loader />
                <Nav />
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
