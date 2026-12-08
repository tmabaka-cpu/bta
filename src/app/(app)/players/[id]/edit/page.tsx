import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { PlayerForm } from "../../PlayerForm";
import { updatePlayerAction } from "../../actions";

export default async function EditPlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("players:edit");
  const { id } = await params;
  const p = await prisma.player.findUnique({ where: { id }, include: { club: true } });
  if (!p) notFound();
  const clubs = await prisma.club.findMany({ orderBy: { name: "asc" }, select: { name: true } });

  const initial: Record<string, string> = {
    firstName: p.firstName,
    middleName: p.middleName ?? "",
    lastName: p.lastName,
    gender: p.gender,
    dateOfBirth: p.dateOfBirth.toISOString().slice(0, 10),
    placeOfBirth: p.placeOfBirth ?? "",
    nationality: p.nationality,
    idType: p.idType,
    idNumber: p.idNumber,
    phone: p.phone ?? "",
    altPhone: p.altPhone ?? "",
    email: p.email ?? "",
    emergencyContactName: p.emergencyContactName ?? "",
    emergencyContactPhone: p.emergencyContactPhone ?? "",
    village: p.village ?? "",
    district: p.district ?? "",
    clubName: p.club?.name ?? "",
    notes: p.notes ?? "",
    wheelchair: String(p.wheelchair),
    wheelchairDivision: p.wheelchairDivision ?? "",
    wheelchairStatus: p.wheelchairStatus ?? "",
  };

  return (
    <div className="max-w-5xl">
      <h1>
        Edit {p.firstName} {p.lastName} <span className="code">{p.code}</span>
      </h1>
      <p className="muted mb-6">The player code cannot be changed.</p>
      <PlayerForm
        action={updatePlayerAction.bind(null, p.id)}
        initial={initial}
        clubs={clubs.map((c) => c.name)}
        canConfirmWheelchair={can(user.role, "players:changeStatus")}
        submitLabel="Save changes"
        cancelHref={`/players/${p.id}`}
      />
    </div>
  );
}
