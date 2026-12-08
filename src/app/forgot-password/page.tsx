"use client";

import Link from "next/link";
import { useActionState } from "react";
import { forgotPasswordAction } from "@/app/account-actions";
import { AuthCard } from "@/components/AuthCard";

export default function ForgotPasswordPage() {
  const [state, action, pending] = useActionState(forgotPasswordAction, undefined);
  return (
    <AuthCard title="Forgot your password?" subtitle="We'll email you a link to choose a new one.">
      {state?.done ? (
        <p className="notice">
          If an account matches, a link is on its way to the account&apos;s email. It works for 1 hour. Check your spam
          folder too.
        </p>
      ) : (
        <form action={action} className="space-y-4">
          <label className="field">
            <span>Email or player code</span>
            <input name="loginId" required autoComplete="username" placeholder="you@example.com or BTA00042" />
          </label>
          {state?.error && <p className="error text-sm">{state.error}</p>}
          <button className="btn-primary w-full" disabled={pending}>
            {pending ? "Sending…" : "Email me a link"}
          </button>
        </form>
      )}
      <Link href="/login" className="link block text-center text-sm">
        Back to sign in
      </Link>
    </AuthCard>
  );
}
