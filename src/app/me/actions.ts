"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePlayer } from "@/lib/session";
import { requestEntry, withdrawRequest } from "@/lib/tournaments/entry-requests";
import { TournamentError } from "@/lib/tournaments/service";

const PATH = "/me/tournaments";

async function guarded(fn: () => Promise<string>): Promise<never> {
  let msg: string;
  try {
    msg = await fn();
  } catch (e) {
    if (e instanceof TournamentError) redirect(`${PATH}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath(PATH);
  redirect(`${PATH}?notice=${encodeURIComponent(msg)}`);
}

export async function requestEntryAction(eventId: string, formData: FormData) {
  const me = await requirePlayer();
  await guarded(async () => {
    const r = await requestEntry({
      playerId: me.playerId,
      userId: me.id,
      eventId,
      partnerCode: String(formData.get("partnerCode") ?? "") || undefined,
      note: String(formData.get("note") ?? "") || undefined,
    });
    return r === "accepted"
      ? "You're entered. You'll see the draw here once it's made."
      : "Request sent. You'll get an email when the Tournament Manager decides.";
  });
}

export async function withdrawRequestAction(requestId: string) {
  const me = await requirePlayer();
  await guarded(async () => {
    await withdrawRequest(me.playerId, requestId);
    return "Request withdrawn";
  });
}
