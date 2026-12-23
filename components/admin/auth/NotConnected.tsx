import { Icon } from "../icons";
import { AuthBadge, AuthCard, AuthFrame, AuthTitle } from "./AuthFrame";

export function NotConnected({ configured }: { configured: boolean }) {
  return (
    <AuthFrame>
      <AuthCard>
        <AuthBadge icon={<Icon name="database" size={24} />} />
        <AuthTitle title="Not connected yet">
          {configured
            ? "The studio cannot reach its database right now. Check that the database is running, then reload."
            : "The studio has no database yet. Add DATABASE_URL to the hosting environment and redeploy."}
        </AuthTitle>
        <p className="m-0 text-[13.5px] text-muted">The public site keeps working in the meantime.</p>
      </AuthCard>
    </AuthFrame>
  );
}
