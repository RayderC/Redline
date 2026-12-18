// Shared by the trip API routes: which trip a request means, and who's asking.
import type { NextApiRequest, NextApiResponse } from "next";
import { getApiSession } from "./auth";
import { currentTrip, ensureTrip, tripById } from "./trips";
import type { Trip } from "./types";

export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** ?id=<n> picks a trip; without it, the current one (made on first use). */
export function tripFrom(id: unknown): Trip | undefined {
  const n = Number(id);
  if (id !== undefined && id !== "" && id !== null) return Number.isInteger(n) ? tripById(n) : undefined;
  return currentTrip() ?? ensureTrip();
}

export async function viewerOf(req: NextApiRequest, res: NextApiResponse) {
  const session = await getApiSession(req, res);
  return session.user ? { id: session.user.id, isAdmin: !!session.user.isAdmin } : null;
}
