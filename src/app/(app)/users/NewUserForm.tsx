"use client";

import { useActionState } from "react";
import { ROLE_LABELS } from "@/lib/roles";
import { createUserAction } from "./actions";

export function NewUserForm() {
  const [result, action, pending] = useActionState(createUserAction, undefined);
  return (
    <form action={action} className="space-y-3" key={result === "ok" ? Date.now() : "form"}>
      <fieldset>
        <legend>Add a staff account</legend>
        <div className="grid3">
          <label className="field">
            <span>Full name</span>
            <input name="name" required />
          </label>
          <label className="field">
            <span>Email</span>
            <input name="email" type="email" required />
          </label>
          <label className="field">
            <span>Role</span>
            <select name="role" defaultValue="REFEREE">
              {Object.entries(ROLE_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Temporary password</span>
            <input name="password" type="text" minLength={10} required />
          </label>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button className="btn-primary" disabled={pending}>
            Create account
          </button>
          {result === "ok" && <span className="text-green-700">Account created.</span>}
          {result && result !== "ok" && <span className="error">{result}</span>}
        </div>
      </fieldset>
    </form>
  );
}
