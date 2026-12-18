"use client";

import Link from "next/link";
import { useState } from "react";

/** Anyone can make an account; it joins the current trip straight away. */
export default function Signup() {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = e.currentTarget;
    const v = (n: string) => (form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? "";
    if (v("password") !== v("confirm")) { setError("The passwords don't match."); return; }
    setLoading(true);
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: v("name").trim(), username: v("username").trim().toLowerCase(), password: v("password"), website: v("website") }),
      });
      if (res.ok) { window.location.assign("/cars"); return; }
      setError((await res.json().catch(() => null))?.message || "Couldn't make the account.");
    } catch {
      setError("Couldn't reach the server. Please try again.");
    }
    setLoading(false);
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <Link href="/" className="auth-logo redline-logo">Redline</Link>
        <h1 className="auth-title">Join the trip</h1>
        <p className="auth-subtitle">Make an account to pick your car, add costs and tick off the lists.</p>
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          {error && <p className="form-error">{error}</p>}
          <div className="form-group">
            <label className="form-label" htmlFor="name">Your name</label>
            <input id="name" name="name" className="form-input" placeholder="What the others call you" maxLength={40} autoComplete="nickname" required />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="username">Username</label>
            <input id="username" name="username" className="form-input" autoCapitalize="none" autoComplete="username" minLength={2} maxLength={30} pattern="[A-Za-z0-9_.\-]+" title="Letters, numbers, _ . or -" required />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="password">Password</label>
            <input id="password" name="password" type="password" className="form-input" placeholder="At least 8 characters" minLength={8} maxLength={72} autoComplete="new-password" required />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="confirm">Password again</label>
            <input id="confirm" name="confirm" type="password" className="form-input" minLength={8} maxLength={72} autoComplete="new-password" required />
          </div>
          {/* Hidden from people; bots fill it in. */}
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hp-field" />
          <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? "Making your account…" : "Join"}</button>
        </form>
        <p className="auth-foot">Already have one? <Link href="/login" className="text-link">Sign in</Link></p>
      </div>
    </div>
  );
}
