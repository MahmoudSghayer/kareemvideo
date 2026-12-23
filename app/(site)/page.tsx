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
import { projects, BEHANCE_PROFILE } from "@/lib/projects";
import { clients, marqueeLogos } from "@/lib/clients";
import { meters, craftKeys, aiTools, courses, services } from "@/lib/skills";
import { social } from "@/lib/site";

// The private delivery inbox in `social` must not be serialised to the client.
const { inbox: _inbox, ...publicSocial } = social;

export default function Page() {
  return (
    <main>
      <Hero />
      <LogoMarquee logos={marqueeLogos} />
      <About />
      <GradeSlider />
      <Work projects={projects} archiveHref={BEHANCE_PROFILE} />
      <Skills meters={meters} craftKeys={craftKeys} aiTools={aiTools} />
      <Timeline courses={courses} />
      <Services services={services} />
      <Clients clients={clients} />
      <Contact social={publicSocial} />
    </main>
  );
}
