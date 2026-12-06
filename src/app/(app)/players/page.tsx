import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { can } from "@/lib/roles";
import { ageOn, DISTRICTS } from "@/lib/botswana";

type Search = { q?: string; gender?: string; district?: string; club?: string; status?: string; wc?: string };

export default async function PlayersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission("players:view");
  const sp = await searchParams;
  const q = sp.q?.trim();

  const where: Prisma.PlayerWhereInput = {
    AND: [
      q
        ? {
            OR: [
              { code: { contains: q, mode: "insensitive" } },
              { firstName: { contains: q, mode: "insensitive" } },
              { lastName: { contains: q, mode: "insensitive" } },
              { idNumber: { contains: q, mode: "insensitive" } },
            ],
          }
        : {},
      sp.gender === "MALE" || sp.gender === "FEMALE" ? { gender: sp.gender } : {},
      sp.district ? { district: sp.district } : {},
      sp.club ? { clubId: sp.club } : {},
      sp.wc === "yes" ? { wheelchair: true } : sp.wc === "no" ? { wheelchair: false } : {},
      sp.status === "ACTIVE" || sp.status === "INACTIVE" || sp.status === "SUSPENDED"
        ? { status: sp.status }
        : {},
    ],
  };

  const [players, clubs, total] = await Promise.all([
    prisma.player.findMany({
      where,
      include: { club: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      take: 200,
    }),
    prisma.club.findMany({ orderBy: { name: "asc" } }),
    prisma.player.count({ where }),
  ]);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1>Players</h1>
        {can(user.role, "players:create") && (
          <Link href="/players/new" className="btn-primary">
            Register player
          </Link>
        )}
      </div>

      <form className="filters">
        <input name="q" defaultValue={q} placeholder="Search name, code or ID number" />
        <select name="gender" defaultValue={sp.gender ?? ""}>
          <option value="">All genders</option>
          <option value="MALE">Male</option>
          <option value="FEMALE">Female</option>
        </select>
        <select name="district" defaultValue={sp.district ?? ""}>
          <option value="">All districts</option>
          {DISTRICTS.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <select name="club" defaultValue={sp.club ?? ""}>
          <option value="">All clubs</option>
          {clubs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={sp.status ?? ""}>
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
        <select name="wc" defaultValue={sp.wc ?? ""}>
          <option value="">Standing and wheelchair</option>
          <option value="no">Standing only</option>
          <option value="yes">Wheelchair only</option>
        </select>
        <button className="btn">Filter</button>
      </form>

      <p className="muted my-2">
        {total} player{total === 1 ? "" : "s"}
        {total > players.length && `, showing first ${players.length}`}
      </p>

      <table className="table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Name</th>
            <th>Gender</th>
            <th>Age</th>
            <th>Club</th>
            <th>District</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p) => (
            <tr key={p.id}>
              <td>
                <Link href={`/players/${p.id}`} className="link code">
                  {p.code}
                </Link>
              </td>
              <td>
                <Link href={`/players/${p.id}`} className="link">
                  {p.lastName}, {p.firstName}
                </Link>
              </td>
              <td>
                {p.gender === "MALE" ? "M" : "F"}
                {p.wheelchair && <span className="badge badge-inactive ml-1">wheelchair</span>}
              </td>
              <td>{ageOn(p.dateOfBirth)}</td>
              <td>{p.club?.name ?? "—"}</td>
              <td>{p.district ?? "—"}</td>
              <td>
                <span className={`badge badge-${p.status.toLowerCase()}`}>{p.status.toLowerCase()}</span>
              </td>
            </tr>
          ))}
          {players.length === 0 && (
            <tr>
              <td colSpan={7} className="muted py-6 text-center">
                No players found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
