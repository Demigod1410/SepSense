// Route-handler helpers: dynamic rendering, error mapping and the demo login (cookie with a demo user id).
import { connection, type NextRequest } from "next/server";
import { USERS, type User } from "./store";
import type { Role } from "./types";
import { BadInput, errorResponse } from "./validate";

export const COOKIE = "sa_user";

export function currentUser(req: NextRequest): User | null {
  const id = req.cookies.get(COOKIE)?.value;
  return USERS.find((u) => u.id === id) ?? null;
}

/** Require a logged-in user, optionally with one of the given roles. */
export function requireUser(req: NextRequest, roles?: Role[]): User {
  const u = currentUser(req);
  if (!u) throw new BadInput("Please log in (Login in the top bar)", 401);
  if (roles && !roles.includes(u.role)) throw new BadInput(`This action needs role: ${roles.join(" or ")}`, 403);
  return u;
}

export async function handle(fn: () => unknown | Promise<unknown>) {
  await connection();
  try {
    const r = await fn();
    if (r instanceof Response) return r;
    if (r == null) return Response.json({ error: "not found" }, { status: 404 });
    return Response.json(r);
  } catch (e) {
    return errorResponse(e);
  }
}
