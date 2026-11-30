import { PortalLock } from "./components/portal-lock";
import { WorkspaceDashboard } from "./components/workspace-dashboard";
import { canAccessPortal, portalRequiresPasscode } from "@/lib/portal-access";
import { businessDate, type WorkspaceData } from "@/lib/workspace";
import { readWorkspace } from "@/lib/workspace-store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!(await canAccessPortal())) return <PortalLock />;

  let initialData: WorkspaceData = { today: businessDate(), products: [], transactions: [], reminders: [] };
  let initialOnline = true;
  try {
    initialData = await readWorkspace();
  } catch {
    initialOnline = false;
  }

  return <WorkspaceDashboard initialData={initialData} initialOnline={initialOnline} protectedPortal={portalRequiresPasscode()} />;
}
