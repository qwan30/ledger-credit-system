import { NextRequest } from "next/server";

import { middleware } from "../../../middleware";
import {
  DEFAULT_SESSION_SECRET,
  signSessionValue,
  verifySessionValue,
} from "@/lib/auth/session";

describe("HMAC-SHA256 session cookie signing and middleware verification", () => {
  it("signs and verifies a valid session payload round-trip", async () => {
    const signed = await signSessionValue(
      {
        accessToken: "jwt-access-token-123",
        refreshToken: "jwt-refresh-token-456",
      },
      DEFAULT_SESSION_SECRET,
    );

    expect(signed).toContain(".");
    const verified = await verifySessionValue(signed, DEFAULT_SESSION_SECRET);
    expect(verified).toEqual({
      accessToken: "jwt-access-token-123",
      refreshToken: "jwt-refresh-token-456",
    });
  });

  it("rejects unsigned raw JSON, tampered payloads, tampered signatures, and wrong secrets", async () => {
    const unsignedRaw = JSON.stringify({
      accessToken: "forged-admin-token",
      refreshToken: null,
    });
    expect(await verifySessionValue(unsignedRaw, DEFAULT_SESSION_SECRET)).toBeNull();

    const validSigned = await signSessionValue(
      {
        accessToken: "legit-token",
        refreshToken: "legit-refresh",
      },
      DEFAULT_SESSION_SECRET,
    );
    const [payloadPart, signaturePart] = validSigned.split(".");

    const forgedPayload = Buffer.from(
      JSON.stringify({ accessToken: "escalated-token", refreshToken: null }),
      "utf8",
    ).toString("base64url");
    expect(
      await verifySessionValue(`${forgedPayload}.${signaturePart}`, DEFAULT_SESSION_SECRET),
    ).toBeNull();

    const flippedSig =
      (signaturePart[0] === "a" ? "b" : "a") + signaturePart.slice(1);
    expect(
      await verifySessionValue(`${payloadPart}.${flippedSig}`, DEFAULT_SESSION_SECRET),
    ).toBeNull();

    expect(
      await verifySessionValue(validSigned, "another-secret-at-least-32-bytes-long"),
    ).toBeNull();
  });

  it("blocks forged cookies in middleware while allowing valid signed cookies and public root", async () => {
    const publicRes = await middleware(new NextRequest("http://localhost:3001/"));
    expect(publicRes.headers.get("location")).toBeNull();

    const forgedReq = new NextRequest("http://localhost:3001/dashboard", {
      headers: {
        cookie: `ledger_credit_session=${encodeURIComponent(
          JSON.stringify({ accessToken: "forged-token" }),
        )}`,
      },
    });
    const forgedRes = await middleware(forgedReq);
    expect(forgedRes.headers.get("location")).toBe("http://localhost:3001/login");

    const signedCookie = await signSessionValue(
      { accessToken: "verified-token", refreshToken: "refresh-1" },
      DEFAULT_SESSION_SECRET,
    );
    const validReq = new NextRequest("http://localhost:3001/dashboard", {
      headers: {
        cookie: `ledger_credit_session=${signedCookie}`,
      },
    });
    const validRes = await middleware(validReq);
    expect(validRes.headers.get("location")).toBeNull();
  });
});
