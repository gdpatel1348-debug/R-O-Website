import { canAccessPortal } from "@/lib/portal-access";
import { readWorkspace, updateWorkspace, WorkspaceInputError } from "@/lib/workspace-store";

export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  if (!(await canAccessPortal())) return json({ error: "Unlock this workspace to continue." }, 401);
  try {
    return json(await readWorkspace());
  } catch {
    return json({ error: "The workspace isn’t reachable right now. Please try again." }, 503);
  }
}

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Open the portal to make changes." }, 403);
  if (!(await canAccessPortal())) return json({ error: "Unlock this workspace to continue." }, 401);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return json({ error: "The request must contain a valid entry." }, 415);
  }
  if (Number(request.headers.get("content-length")) > 16_384) return json({ error: "The entry is too large." }, 413);

  try {
    const input: unknown = await request.json().catch(() => null);
    return json(await updateWorkspace(input));
  } catch (error) {
    if (error instanceof WorkspaceInputError) return json({ error: error.message }, 400);
    return json({ error: "Unable to save right now. Refresh before trying again." }, 503);
  }
}
