import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/** Read only: reconnecting must not redeem an attempt or start a paid operation. */
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const headers = { "Cache-Control": "private, no-store" };
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("requestId"));
  if (!id.success) return Response.json({ error: "Invalid request ID" }, { status: 400, headers });
  try {
    const { data, error } = await supabase.rpc("screenshot_draft_status", { p_request_id: id.data })
      .abortSignal(AbortSignal.timeout(5000));
    if (error) throw error;
    const status = z.object({ available: z.boolean(), expired: z.boolean() }).parse(data);
    return Response.json(status, { headers });
  } catch {
    return Response.json({ error: "Status unavailable" }, { status: 503, headers });
  }
}
