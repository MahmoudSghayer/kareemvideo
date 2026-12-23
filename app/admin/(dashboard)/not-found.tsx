import { Button } from "@/components/admin/ui/Button";
import { EmptyState } from "@/components/admin/ui/Feedback";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { Panel } from "@/components/admin/ui/Panel";

export default function DashboardNotFound() {
  return (
    <>
      <PageHeader eyebrow="404" title="Scene missing" />
      <Panel>
        <EmptyState
          icon="portfolio"
          title="Nothing on this reel"
          line="This studio page does not exist."
          action={
            <Button href="/admin" variant="secondary" iconRight="arrowRight">
              Back to the studio
            </Button>
          }
        />
      </Panel>
    </>
  );
}
