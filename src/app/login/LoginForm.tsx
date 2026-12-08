"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction } from "./actions";
import { AuthCard } from "@/components/AuthCard";

export function LoginForm({ disabled }: { disabled: boolean }) {
  const [error, action, pending] = useActionState(loginAction, undefined);
  return (
    <AuthCard title="Sign in" subtitle="BTA staff and players">
      <form action={action} className="space-y-4">
        <label className="field">
          <span>Email or player code</span>
          <input name="email" required autoComplete="username" />
        </label>
        <label className="field">
          <span>Password</span>
          <input name="password" type="password" required autoComplete="current-password" />
        </label>
        {(error || disabled) && (
          <p className="error text-sm">{error ?? "This account is disabled. Contact BTA."}</p>
        )}
        <button className="btn-primary w-full" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
        <Link href="/forgot-password" className="link block text-center text-sm">
          Forgot your password?
        </Link>
      </form>
    </AuthCard>
  );
}
