"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/auth";

export async function loginAction(_prev: string | undefined, formData: FormData) {
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      // Middleware sends player accounts on to /me.
      redirectTo: "/",
    });
  } catch (e) {
    if (e instanceof AuthError) return "Wrong email, player code or password, or the account is not active yet.";
    throw e;
  }
}
