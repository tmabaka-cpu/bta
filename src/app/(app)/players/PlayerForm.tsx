"use client";

import { useActionState } from "react";
import Link from "next/link";
import { DISTRICTS, ID_TYPE_LABELS } from "@/lib/botswana";
import type { PlayerFormState } from "./actions";

type Props = {
  action: (prev: PlayerFormState, formData: FormData) => Promise<PlayerFormState>;
  initial?: Record<string, string>;
  clubs: string[];
  submitLabel: string;
  cancelHref: string;
  canConfirmWheelchair: boolean;
};

export function PlayerForm({ action, initial = {}, clubs, submitLabel, cancelHref, canConfirmWheelchair }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? initial;
  const err = state.errors ?? {};

  const field = (name: string, label: string, opts: { type?: string; required?: boolean } = {}) => (
    <label className="field">
      <span>
        {label}
        {opts.required && <em className="req"> *</em>}
      </span>
      <input name={name} type={opts.type ?? "text"} defaultValue={v[name] ?? ""} required={opts.required} />
      {err[name] && <small className="error">{err[name]}</small>}
    </label>
  );

  return (
    <form action={formAction} className="space-y-6" key={JSON.stringify(v)}>
      {state.duplicates && (
        <div className="alert">
          <p className="font-semibold">This looks like a player who is already registered:</p>
          <ul className="list-disc pl-5">
            {state.duplicates.map((d) => (
              <li key={d.id}>
                <Link href={`/players/${d.id}`} target="_blank" className="link">
                  {d.code} {d.firstName} {d.lastName}
                </Link>
              </li>
            ))}
          </ul>
          <label className="mt-2 flex items-center gap-2">
            <input type="checkbox" name="confirmDuplicate" value="yes" /> This is a different person, save anyway
          </label>
        </div>
      )}

      <fieldset>
        <legend>Personal details</legend>
        <div className="grid3">
          {field("firstName", "First name", { required: true })}
          {field("middleName", "Middle name")}
          {field("lastName", "Surname", { required: true })}
          <label className="field">
            <span>
              Gender<em className="req"> *</em>
            </span>
            <select name="gender" defaultValue={v.gender ?? ""} required>
              <option value="" disabled>
                Choose
              </option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
            </select>
            {err.gender && <small className="error">{err.gender}</small>}
          </label>
          {field("dateOfBirth", "Date of birth", { type: "date", required: true })}
          {field("placeOfBirth", "Place of birth")}
          {field("nationality", "Nationality", { required: true })}
        </div>
      </fieldset>

      <fieldset>
        <legend>Identity document</legend>
        <div className="grid3">
          <label className="field">
            <span>
              Document type<em className="req"> *</em>
            </span>
            <select name="idType" defaultValue={v.idType ?? "OMANG"}>
              {Object.entries(ID_TYPE_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {field("idNumber", "Document number", { required: true })}
        </div>
      </fieldset>

      <fieldset>
        <legend>Contact details</legend>
        <div className="grid3">
          {field("phone", "Phone")}
          {field("altPhone", "Alternative phone")}
          {field("email", "Email", { type: "email" })}
          {field("emergencyContactName", "Emergency contact / guardian")}
          {field("emergencyContactPhone", "Emergency contact phone")}
        </div>
      </fieldset>

      <fieldset>
        <legend>Residence and club</legend>
        <div className="grid3">
          {field("village", "Current village / town")}
          <label className="field">
            <span>District</span>
            <select name="district" defaultValue={v.district ?? ""}>
              <option value="">Not recorded</option>
              {DISTRICTS.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            {err.district && <small className="error">{err.district}</small>}
          </label>
          <label className="field">
            <span>Club</span>
            <input name="clubName" list="clubs" defaultValue={v.clubName ?? ""} placeholder="Type or pick a club" />
            <datalist id="clubs">
              {clubs.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Wheelchair tennis</legend>
        <div className="grid3">
          <label className="flex items-center gap-2 pt-5">
            <input type="checkbox" name="wheelchair" defaultChecked={v.wheelchair === "true" || v.wheelchair === "on"} />
            Wheelchair player
          </label>
          <label className="field">
            <span>Division</span>
            <select name="wheelchairDivision" defaultValue={v.wheelchairDivision ?? ""}>
              <option value="">Not applicable</option>
              <option value="OPEN">Men&apos;s / Women&apos;s</option>
              <option value="QUAD">Quad</option>
            </select>
            {err.wheelchairDivision && <small className="error">{err.wheelchairDivision}</small>}
          </label>
          <label className="field">
            <span>Classification</span>
            {canConfirmWheelchair ? (
              <select name="wheelchairStatus" defaultValue={v.wheelchairStatus ?? "PENDING"}>
                <option value="PENDING">Pending</option>
                <option value="CONFIRMED">Confirmed</option>
              </select>
            ) : (
              <span className="muted pt-2 text-sm">
                {v.wheelchairStatus === "CONFIRMED" ? "Confirmed" : "Pending (the Technical Manager confirms it)"}
              </span>
            )}
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Notes</legend>
        <textarea name="notes" rows={3} defaultValue={v.notes ?? ""} className="w-full" />
      </fieldset>

      <div className="flex gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
        <Link href={cancelHref} className="btn">
          Cancel
        </Link>
      </div>
    </form>
  );
}
