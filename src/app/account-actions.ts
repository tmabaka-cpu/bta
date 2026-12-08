"use server";

import { AccountError, requestPasswordReset, setPasswordWithToken } from "@/lib/accounts/service";

export type FormState = { error?: string; done?: boolean } | undefined;

export async function setPasswordAction(type: "INVITE" | "PASSWORD_RESET", _prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  if (password !== String(formData.get("confirm") ?? "")) return { error: "The two passwords don't match" };
  try {
    await setPasswordWithToken(token, type, password);
  } catch (e) {
    if (e instanceof AccountError) return { error: e.message };
    throw e;
  }
  return { done: true };
}

export async function forgotPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("loginId") ?? "").trim();
  if (id.length < 3) return { error: "Enter your email or player code" };
  try {
    await requestPasswordReset(id);
  } catch (e) {
    // Same answer whatever happened, so the form can't reveal who has an account.
    console.error(e);
  }
  return { done: true };
}
