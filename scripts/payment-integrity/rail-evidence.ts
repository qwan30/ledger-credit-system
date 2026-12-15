import { z } from "zod";

const commandStatus = z.enum(["NOT_FOUND", "ACKNOWLEDGED", "SETTLED", "REJECTED"]);
const commandResult = z.object({ status: commandStatus });

export type RailStatus = z.infer<typeof commandStatus>;

export interface TransferCommand {
  reference: string;
  kind: "TRANSFER";
  amountMinor: string;
  currency: string;
}

export async function railRequest(origin: string, token: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(new URL(path, origin), {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15_000)
  });

  if (!response.ok) {
    throw new Error(`Rail simulator ${path} returned HTTP ${response.status}`);
  }
  return response.json() as Promise<unknown>;
}

export const submitTransfer = async (origin: string, token: string, command: TransferCommand): Promise<RailStatus> =>
  commandResult.parse(await railRequest(origin, token, "/commands", command)).status;

export const queryTransfer = async (origin: string, token: string, reference: string): Promise<RailStatus> =>
  commandResult.parse(await railRequest(origin, token, `/commands/${encodeURIComponent(reference)}`)).status;
