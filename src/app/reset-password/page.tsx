import Link from "next/link";
import { checkToken } from "@/lib/accounts/service";
import { AuthCard } from "@/components/AuthCard";
import { SetPasswordForm } from "@/components/SetPasswordForm";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const checked = token ? await checkToken(token, "PASSWORD_RESET") : { state: "invalid" as const };
  if (checked.state !== "ok") {
    return (
      <AuthCard title="This link doesn't work">
        <p>
          {checked.state === "expired"
            ? "The link has expired."
            : checked.state === "used"
              ? "The link was already used, or a newer one was sent."
              : "The link is not valid."}
        </p>
        <Link href="/forgot-password" className="btn-primary block text-center">
          Send me a new link
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Choose a new password" subtitle={`Account: ${checked.user.email}`}>
      <SetPasswordForm token={token} type="PASSWORD_RESET" />
    </AuthCard>
  );
}
