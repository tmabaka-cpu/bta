import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/roles";
import { NewUserForm } from "./NewUserForm";
import { resetPasswordAction, toggleActiveAction } from "./actions";

export default async function UsersPage() {
  const me = await requirePermission("users:manage");
  const users = await prisma.user.findMany({ where: { role: { not: "PLAYER" } }, orderBy: [{ role: "asc" }, { name: "asc" }] });
  return (
    <div className="space-y-6">
      <h1>Staff accounts</h1>
      <NewUserForm />
      <table className="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Role</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.email}</td>
              <td>{ROLE_LABELS[u.role]}</td>
              <td>
                <span className={`badge badge-${u.active ? "active" : "inactive"}`}>
                  {u.active ? "active" : "disabled"}
                </span>
              </td>
              <td className="flex flex-wrap gap-2">
                {u.id !== me.id && (
                  <form action={toggleActiveAction.bind(null, u.id)}>
                    <button className="btn">{u.active ? "Disable" : "Enable"}</button>
                  </form>
                )}
                <form action={resetPasswordAction.bind(null, u.id)} className="flex gap-1">
                  <input name="password" placeholder="New password (10+)" minLength={10} required className="w-44" />
                  <button className="btn">Reset</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
