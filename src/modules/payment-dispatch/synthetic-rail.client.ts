import {
  syntheticRailLookupSchema,
  syntheticRailResultSchema,
  type SyntheticRailCommand,
  type SyntheticRailLookup,
  type SyntheticRailResult
} from "./synthetic-rail.protocol";

export class SyntheticRailClient {
  private readonly origin: string;

  constructor(private readonly options: { origin: string; token: string; timeoutMs?: number }) {
    const origin = new URL(options.origin);
    if (origin.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) ||
      origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
      throw new Error("Synthetic rail endpoint must be a loopback HTTP origin.");
    }
    this.origin = origin.origin;
  }

  async submit(command: SyntheticRailCommand): Promise<SyntheticRailResult> {
    return syntheticRailResultSchema.parse(await this.send("/commands", command));
  }

  async query(reference: string): Promise<SyntheticRailLookup> {
    return syntheticRailLookupSchema.parse(await this.send("/commands/" + encodeURIComponent(reference)));
  }

  private async send(path: string, command?: SyntheticRailCommand): Promise<unknown> {
    const response = await fetch(this.origin + path, {
      method: command ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 5_000),
      headers: {
        authorization: "Bearer " + this.options.token,
        ...(command ? { "content-type": "application/json" } : {})
      },
      ...(command ? { body: JSON.stringify(command) } : {})
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Synthetic rail returned HTTP " + response.status + ".");
    }
    return response.json();
  }
}
