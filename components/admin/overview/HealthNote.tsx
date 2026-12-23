import { Button } from "@/components/admin/ui/Button";
import { Notice } from "@/components/admin/ui/Composite";
import { loadHealth } from "@/lib/admin/server/security-data";

/** Says in plain words why an upload or a save would fail. Renders nothing when all is well. */
export async function HealthNote() {
  const { db, storage } = await loadHealth();
  const storageOk =
    storage.configured && [storage.publicBucket, storage.privateBucket, storage.publicUrl, storage.presignedUpload].every((c) => c.ok);
  if (db.ok && storageOk) return null;
  const [title, line] = !db.ok
    ? ["The database is not answering.", "Saving changes will fail until it is back."]
    : !storage.configured
      ? ["File storage is not connected.", "Uploads will fail until it is set up."]
      : ["File storage has a problem.", "Uploads or downloads may fail."];
  return (
    <Notice
      icon="alert"
      tone="amber"
      title={title}
      action={
        <Button variant="secondary" size="sm" href="/admin/security" iconRight="arrowRight">
          Check in Security
        </Button>
      }
    >
      {line}
    </Notice>
  );
}
