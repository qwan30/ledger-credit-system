export interface SessionState {
  accessToken: string | null;
  refreshToken: string | null;
}

export const DEFAULT_SESSION_SECRET = "dev-only-session-secret-change-in-prod-32b";

const ACCESS_KEY = "accessToken";
const REFRESH_KEY = "refreshToken";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toUtf8Bytes(input: string): Uint8Array<ArrayBuffer> {
  const encoded = encoder.encode(input);
  const copy = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  copy.set(encoded);
  return copy;
}

function encodeBase64Url(input: string): string {
  const bytes = toUtf8Bytes(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(encoded: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) {
    return null;
  }
  const padded = encoded
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(encoded.length / 4) * 4, "=");

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return decoder.decode(bytes);
  } catch {
    return null;
  }
}

function bytesToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length !== 64 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    "raw",
    toUtf8Bytes(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export function resolveSessionSecret(explicitSecret?: string): string {
  const candidate = explicitSecret ?? process.env.SESSION_SECRET;
  return candidate && candidate.length >= 16 ? candidate : DEFAULT_SESSION_SECRET;
}

export async function signSessionValue(
  session: SessionState,
  secret?: string,
): Promise<string> {
  const serialized = JSON.stringify({
    [ACCESS_KEY]: session.accessToken,
    [REFRESH_KEY]: session.refreshToken,
  });
  const payloadPart = encodeBase64Url(serialized);
  const key = await importHmacKey(resolveSessionSecret(secret));
  const signature = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    toUtf8Bytes(payloadPart),
  );
  return `${payloadPart}.${bytesToHex(signature)}`;
}

export async function verifySessionValue(
  rawCookie: string,
  secret?: string,
): Promise<SessionState | null> {
  if (!rawCookie || typeof rawCookie !== "string") {
    return null;
  }

  const dotIndex = rawCookie.indexOf(".");
  if (dotIndex <= 0 || rawCookie.indexOf(".", dotIndex + 1) !== -1) {
    return null;
  }

  const payloadPart = rawCookie.slice(0, dotIndex);
  const signatureHex = rawCookie.slice(dotIndex + 1);
  const signatureBytes = hexToBytes(signatureHex);
  if (!signatureBytes) {
    return null;
  }

  try {
    const key = await importHmacKey(resolveSessionSecret(secret));
    const isValid = await globalThis.crypto.subtle.verify(
      "HMAC",
      key,
      signatureBytes,
      toUtf8Bytes(payloadPart),
    );
    if (!isValid) {
      return null;
    }

    const decodedJson = decodeBase64Url(payloadPart);
    if (!decodedJson) {
      return null;
    }

    const parsed = JSON.parse(decodedJson) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    const accessRaw = record[ACCESS_KEY];
    const refreshRaw = record[REFRESH_KEY];

    if (
      (accessRaw !== null && accessRaw !== undefined && typeof accessRaw !== "string") ||
      (refreshRaw !== null && refreshRaw !== undefined && typeof refreshRaw !== "string")
    ) {
      return null;
    }

    return {
      accessToken: typeof accessRaw === "string" && accessRaw.length > 0 ? accessRaw : null,
      refreshToken: typeof refreshRaw === "string" && refreshRaw.length > 0 ? refreshRaw : null,
    };
  } catch {
    return null;
  }
}
