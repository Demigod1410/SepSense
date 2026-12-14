import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { COOKIE, currentUser, handle } from "@/lib/api";
import { USERS } from "@/lib/store";
import { BadInput, readJson } from "@/lib/validate";

export async function GET(req: NextRequest) {
  return handle(() => ({ user: currentUser(req), users: USERS }));
}

/** Demo login: pick one of the fictional staff accounts (nurse, doctor, admin). */
export async function POST(req: NextRequest) {
  return handle(async () => {
    const b = await readJson(req);
    const u = USERS.find((x) => x.id === b.userId);
    if (!u) throw new BadInput("unknown user");
    (await cookies()).set(COOKIE, u.id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
    return { user: u };
  });
}

export async function DELETE() {
  return handle(async () => {
    (await cookies()).delete(COOKIE);
    return { user: null };
  });
}
