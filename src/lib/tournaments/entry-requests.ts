import { prisma } from "@/lib/db";
import { isEligibleForCategory } from "@/lib/age-groups";
import { appUrl, sendEmail } from "@/lib/email/send";
import { entryDecisionEmail } from "@/lib/email/templates";
import { addEntryByCode, checkEntryByCode, loadEvent, TournamentError } from "./service";
import { botswanaToday, entriesClosedReason, lastEntryDay } from "./entry-window";

// Player self-registration from the portal. A request goes through the same
// checks as a staff entry or an import. Unless the tournament auto-accepts,
// it waits for a Tournament Manager, who approves (creating the entry) or
// rejects with a reason. The player is emailed either way.

/** Tournaments taking online entries, with the events this player may enter. */
export async function openTournamentsFor(playerId: string) {
  const player = await prisma.player.findUniqueOrThrow({ where: { id: playerId } });
  const today = botswanaToday();
  const tournaments = await prisma.tournament.findMany({
    where: { onlineEntries: true, status: "DRAFT", endDate: { gte: today } },
    orderBy: { startDate: "asc" },
    include: {
      events: {
        include: {
          category: true,
          entries: { where: { OR: [{ playerId }, { partnerId: playerId }] }, select: { id: true } },
          requests: {
            where: { OR: [{ playerId }, { partnerId: playerId }] },
            include: { partner: true, player: true },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { category: { name: "asc" } },
      },
    },
  });
  return tournaments
    .filter((t) => !entriesClosedReason(t, today))
    .map((t) => ({
      ...t,
      lastEntryDay: lastEntryDay(t),
      events: t.events
        .filter((e) => !e.drawLocked && isEligibleForCategory(player, e.category, t.startDate.getUTCFullYear()))
        .map((e) => ({ ...e, entered: e.entries.length > 0, request: e.requests[0] ?? null })),
    }))
    .filter((t) => t.events.length > 0);
}

/** A player's own requests, newest first, for the "My entries" list. */
export async function requestsFor(playerId: string) {
  return prisma.entryRequest.findMany({
    where: { OR: [{ playerId }, { partnerId: playerId }] },
    include: { event: { include: { tournament: true, category: true } }, player: true, partner: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function requestEntry(
  input: { playerId: string; userId: string; eventId: string; partnerCode?: string; note?: string },
) {
  const event = await loadEvent(input.eventId);
  const closed = entriesClosedReason(event.tournament);
  if (closed) throw new TournamentError(closed);
  if (event.drawLocked) throw new TournamentError("The draw for this event is already locked");
  const me = await prisma.player.findUniqueOrThrow({ where: { id: input.playerId } });
  const doubles = event.category.eventType === "DOUBLES";
  if (doubles && !input.partnerCode?.trim()) throw new TournamentError("Enter your partner's BTA player code");

  // Same checks as a staff entry: eligibility, status, already entered.
  const [, partner] = await checkEntryByCode(event, me.code, doubles ? input.partnerCode : undefined);

  const people = [me.id, ...(partner ? [partner.id] : [])];
  const open = await prisma.entryRequest.findFirst({
    where: {
      eventId: event.id,
      status: "PENDING",
      OR: [{ playerId: { in: people } }, { partnerId: { in: people } }],
    },
  });
  if (open) {
    throw new TournamentError(
      open.playerId === me.id || open.partnerId === me.id
        ? "You already have a request waiting for this event"
        : "Your partner already has a request waiting for this event",
    );
  }

  const request = await prisma.entryRequest.create({
    data: {
      eventId: event.id,
      playerId: me.id,
      partnerId: partner?.id ?? null,
      playerNote: input.note?.trim().slice(0, 500) || null,
      requestedById: input.userId,
    },
  });
  if (event.tournament.autoAcceptEntries) {
    try {
      await approveRequest(request.id, null);
      return "accepted";
    } catch (e) {
      // Left pending for a Tournament Manager to look at.
      if (!(e instanceof TournamentError)) throw e;
    }
  }
  return "requested";
}

/** The player withdraws their own request before it is decided. */
export async function withdrawRequest(playerId: string, requestId: string) {
  const r = await prisma.entryRequest.findUnique({ where: { id: requestId } });
  if (!r || (r.playerId !== playerId && r.partnerId !== playerId)) throw new TournamentError("Request not found");
  if (r.status !== "PENDING") throw new TournamentError("This request has already been decided");
  await prisma.entryRequest.update({ where: { id: r.id }, data: { status: "WITHDRAWN" } });
}

async function loadRequest(requestId: string) {
  const r = await prisma.entryRequest.findUnique({
    where: { id: requestId },
    include: {
      event: { include: { tournament: true, category: true } },
      player: { include: { account: true } },
      partner: { include: { account: true } },
    },
  });
  if (!r) throw new TournamentError("Request not found");
  if (r.status !== "PENDING") throw new TournamentError("This request has already been decided");
  return r;
}

async function notify(r: Awaited<ReturnType<typeof loadRequest>>, decision: "APPROVED" | "REJECTED", reason: string | null) {
  for (const p of [r.player, r.partner]) {
    if (!p?.account?.active) continue;
    try {
      await sendEmail(
        entryDecisionEmail(p.account.email, p.firstName, decision, r.event.tournament.name, r.event.category.name, reason, appUrl("/me/tournaments")),
      );
    } catch (e) {
      // A failed email must not undo the decision; it is visible in the portal.
      console.error(e);
    }
  }
}

/** Approve: the request becomes an entry (re-checked now). decidedById null = auto-accepted. */
export async function approveRequest(requestId: string, decidedById: string | null) {
  const r = await loadRequest(requestId);
  await addEntryByCode(r.eventId, r.player.code, null, r.partner?.code, "ONLINE");
  await prisma.entryRequest.update({
    where: { id: r.id },
    data: { status: "APPROVED", decidedById, decidedAt: new Date() },
  });
  await notify(r, "APPROVED", null);
  return `${r.player.firstName} ${r.player.lastName}${r.partner ? ` and ${r.partner.firstName} ${r.partner.lastName}` : ""}`;
}

export async function rejectRequest(requestId: string, decidedById: string, reason: string) {
  const r = await loadRequest(requestId);
  const note = reason.trim().slice(0, 500) || null;
  await prisma.entryRequest.update({
    where: { id: r.id },
    data: { status: "REJECTED", staffNote: note, decidedById, decidedAt: new Date() },
  });
  await notify(r, "REJECTED", note);
}

export async function pendingRequestCount(tournamentId: string) {
  return prisma.entryRequest.count({ where: { status: "PENDING", event: { tournamentId } } });
}
