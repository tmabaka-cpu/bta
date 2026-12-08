import { auth } from "@/auth";
import { can } from "@/lib/roles";
import { playerListTemplate } from "@/lib/import/parse";

export async function GET() {
  const session = await auth();
  if (!can(session?.user?.role, "tournaments:view")) return new Response("Forbidden", { status: 403 });
  const bytes = await playerListTemplate();
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="bta-player-list-template.xlsx"',
    },
  });
}
