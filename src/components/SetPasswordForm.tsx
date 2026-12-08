"use client";

import Link from "next/link";
import { useActionState } from "react";
import { setPasswordAction } from "@/app/account-actions";

export function SetPasswordForm({ token, type }: { token: string; type: "INVITE" | "PASSWORD_RESET" }) {
  const [state, action, pending] = useActionState(setPasswordAction.bind(null, type), undefined);
  if (state?.done) {
    return (
      <div className="space-y-4">
        <p className="notice">Your password is set.</p>
        <Link href="/login" className="btn-primary block text-center">
          Sign in
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <label className="field">
        <span>New password</span>
        <input name="password" type="password" required minLength={10} autoComplete="new-password" />
        <small className="muted">At least 10 characters. A short sentence is easy to remember.</small>
      </label>
      <label className="field">
        <span>Type it again</span>
        <input name="confirm" type="password" required minLength={10} autoComplete="new-password" />
      </label>
      {state?.error && <p className="error text-sm">{state.error}</p>}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Saving…" : "Set password"}
      </button>
    </form>
  );
}
