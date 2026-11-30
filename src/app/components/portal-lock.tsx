"use client";

import { ArrowRight, CircleAlert, Eye, EyeOff, LoaderCircle, LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Brand, FieldLabel } from "./portal-ui";

export function PortalLock() {
  const [passcode, setPasscode] = useState("");
  const [show, setShow] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Unable to unlock the portal right now.");
      }
      window.location.reload();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Unable to unlock the portal right now.");
      setWorking(false);
    }
  }

  return (
    <main className="lock-page">
      <section className="surface lock-card" aria-labelledby="lock-heading">
        <Brand />
        <span className="section-icon lock-icon"><LockKeyhole size={22} /></span>
        <h1 id="lock-heading">Unlock your workspace</h1>
        <p>Enter the workspace passcode to access your purchases and sales on this device.</p>
        <form className="modal-form" onSubmit={unlock}>
          <div className="field">
            <FieldLabel htmlFor="portal-passcode">Workspace passcode</FieldLabel>
            <div className="input-shell password-shell">
              <input id="portal-passcode" type={show ? "text" : "password"} autoComplete="current-password" placeholder="Enter the passcode" required maxLength={512} value={passcode} onChange={(event) => setPasscode(event.target.value)} disabled={working} />
              <button type="button" className="icon-button" aria-label={show ? "Hide passcode" : "Show passcode"} onClick={() => setShow(!show)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            </div>
          </div>
          {error && <p role="alert" className="form-error"><CircleAlert size={16} /> {error}</p>}
          <button className="primary-button" type="submit" disabled={working}>{working ? <LoaderCircle size={17} className="spin" /> : <ArrowRight size={17} />} {working ? "Unlocking…" : "Unlock workspace"}</button>
        </form>
      </section>
    </main>
  );
}
