import { cookies } from "next/headers";

import {
  DEFAULT_SESSION_SECRET,
  signSessionValue,
  verifySessionValue,
  type SessionState,
} from "@/lib/auth/cookie-crypto";
import { appEnv } from "@/lib/env";

export {
  DEFAULT_SESSION_SECRET,
  signSessionValue,
  verifySessionValue,
  type SessionState,
};

const EMPTY_SESSION: SessionState = {
  accessToken: null,
  refreshToken: null,
};

export async function readSession(): Promise<SessionState> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(appEnv.SESSION_COOKIE_NAME)?.value;

  if (!raw) {
    return EMPTY_SESSION;
  }

  const verified = await verifySessionValue(raw, appEnv.SESSION_SECRET);
  return verified ?? EMPTY_SESSION;
}

export async function writeSession(session: SessionState) {
  const cookieStore = await cookies();
  const signed = await signSessionValue(session, appEnv.SESSION_SECRET);

  cookieStore.set(appEnv.SESSION_COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(appEnv.SESSION_COOKIE_NAME);
}
