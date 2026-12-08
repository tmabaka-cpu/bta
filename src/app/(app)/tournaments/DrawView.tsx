import { groupStandings, type Draw, type Group, type KnockoutDraw, type Match, type Slot } from "@/lib/draws";

type Names = Map<string, { label: string; seed?: number | null }>;

function slotText(s: Slot, names: Names): string {
  if (s.kind === "BYE") return "Bye";
  if (s.kind === "TBD") return s.label ?? "";
  const n = names.get(s.entrantId);
  if (!n) return s.entrantId;
  return n.seed ? `[${n.seed}] ${n.label}` : n.label;
}

const score = (m: Match) => m.sets?.map((s) => `${s.a}-${s.b}`).join(" ") ?? "";

function roundName(round: number, rounds: number) {
  if (round === 0) return "Qualifying";
  const left = 2 ** (rounds - round + 1);
  if (left === 2) return "Final";
  if (left === 4) return "Semi-finals";
  if (left === 8) return "Quarter-finals";
  return `Round of ${left}`;
}

function Bracket({ draw, names }: { draw: KnockoutDraw; names: Names }) {
  const hasQualifying = draw.matches.some((m) => m.round === 0);
  const rounds = Array.from({ length: draw.rounds + (hasQualifying ? 1 : 0) }, (_, i) => (hasQualifying ? i : i + 1));
  return (
    <div className="bracket">
      {rounds.map((r) => (
        <div key={r} className="flex min-w-[210px] flex-col">
          <h3 className="text-sm">{roundName(r, draw.rounds)}</h3>
          <div className="bracket-round flex-1">
          {draw.matches
            .filter((m) => m.round === r)
            .map((m) => (
              <div key={m.id} className="bracket-match">
                {(["a", "b"] as const).map((side) => {
                  const s = m[side];
                  const won = s.kind === "ENTRANT" && s.entrantId === m.winnerId;
                  return (
                    <div key={side} className={won ? "winner" : s.kind !== "ENTRANT" ? "muted" : ""}>
                      <span>{slotText(s, names) || " "}</span>
                      {won && m.status !== "BYE" && <span>{score(m)}</span>}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function GroupTable({ group, names }: { group: Group; names: Names }) {
  const standings = groupStandings(group);
  const anyPlayed = group.matches.some((m) => m.status !== "PENDING");
  return (
    <div className="card">
      <h3>Group {group.name}</h3>
      <table className="table mb-3">
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th>P</th>
            <th>W</th>
            <th>L</th>
            <th>Sets</th>
          </tr>
        </thead>
        <tbody>
          {(anyPlayed ? standings : group.entrantIds.map((id) => standings.find((s) => s.entrantId === id)!)).map(
            (s, i) => (
              <tr key={s.entrantId}>
                <td>{anyPlayed ? s.position : i + 1}</td>
                <td>{slotText({ kind: "ENTRANT", entrantId: s.entrantId }, names)}</td>
                <td>{s.played}</td>
                <td>{s.won}</td>
                <td>{s.lost}</td>
                <td>
                  {s.setsWon}-{s.setsLost}
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
      <ol className="space-y-1 text-sm">
        {group.matches.map((m) => (
          <li key={m.id}>
            <span className="muted">Round {m.round}:</span> {slotText(m.a, names)} v {slotText(m.b, names)}
            {m.winnerId && <span className="muted"> · {score(m)}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function DrawView({ draw, names }: { draw: Draw; names: Names }) {
  if (draw.format === "KNOCKOUT") return <Bracket draw={draw} names={names} />;
  const groups = (
    <div className="grid gap-4 md:grid-cols-2">
      {draw.groups.map((g) => (
        <GroupTable key={g.id} group={g} names={names} />
      ))}
    </div>
  );
  if (draw.format === "ROUND_ROBIN") return groups;
  return (
    <div className="space-y-6">
      <section>
        <h3>Group stage</h3>
        {groups}
      </section>
      <section>
        <h3>Knockout stage</h3>
        <p className="muted mb-2 text-sm">
          A1 is the winner of group A, B2 the runner-up of group B, and so on. Players are filled in when the
          groups finish.
        </p>
        <Bracket draw={draw.knockout} names={names} />
      </section>
    </div>
  );
}
