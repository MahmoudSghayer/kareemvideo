import { Hero } from "@/components/Hero";
import { LogoMarquee } from "@/components/LogoMarquee";
import { About } from "@/components/About";
import { GradeSlider } from "@/components/GradeSlider";
import { Work } from "@/components/Work";
import { Skills } from "@/components/Skills";
import { Timeline } from "@/components/Timeline";
import { Services } from "@/components/Services";
import { Clients } from "@/components/Clients";
import { Contact } from "@/components/Contact";
import { FeaturedDownloadsSlot } from "@/components/downloads/FeaturedDownloadsSlot";
import { getCachedHomeContent } from "@/lib/content/public";

export const revalidate = 300;

export default async function Page() {
  const { settings, portfolio, services, clients, featuredDownloads, hero, grade, about } = await getCachedHomeContent();
  return (
    <main>
      <Hero available={settings.general.availableForWork} hero={hero} />
      <LogoMarquee logos={clients.marquee} />
      <About stats={settings.stats} available={settings.general.availableForWork} picture={about ?? null} />
      <GradeSlider pictures={grade ?? null} />
      <Work
        items={portfolio.items}
        categories={portfolio.categories}
        archiveHref={settings.general.behanceProfileUrl}
        reviewsOn={settings.reviews.enabled}
      />
      <Skills meters={settings.skills.meters} crafts={settings.crafts} aiTools={settings.skills.aiTools} />
      <Timeline scenes={settings.experience.scenes} />
      <Services services={services} />
      <Clients clients={clients.wall} />
      <FeaturedDownloadsSlot items={featuredDownloads} />
      <Contact
        social={settings.social}
        available={settings.general.availableForWork}
        sectionNumber={featuredDownloads.length ? "08" : "07"}
      />
    </main>
  );
}
