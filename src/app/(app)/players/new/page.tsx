import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { PlayerForm } from "../PlayerForm";
import { createPlayerAction } from "../actions";

export default async function NewPlayerPage() {
  await requirePermission("players:create");
  const clubs = await prisma.club.findMany({ orderBy: { name: "asc" }, select: { name: true } });
  return (
    <div className="max-w-5xl">
      <h1>Register a player</h1>
      <p className="muted mb-6">The player code is assigned automatically when you save.</p>
      <PlayerForm
        action={createPlayerAction}
        initial={{ nationality: "Botswana", idType: "OMANG" }}
        clubs={clubs.map((c) => c.name)}
        submitLabel="Register player"
        cancelHref="/players"
      />
    </div>
  );
}
