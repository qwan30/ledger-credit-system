import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, truncateSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";

import {
  SYNTHETIC_RAIL_DEDUP_MS,
  syntheticRailStatusSchema,
  type SyntheticRailCommand,
  type SyntheticRailLookup,
  type SyntheticRailResult
} from "../../src/modules/payment-dispatch/synthetic-rail.protocol";

export const controlSchema = z.object({
  pauseBeforeAccept: z.boolean().optional(),
  pauseAfterAccept: z.boolean().optional(),
  dropResponseOnce: z.boolean().optional(),
  queryHiddenUntil: z.string().datetime().nullable().optional(),
  result: syntheticRailStatusSchema.optional(),
  deduplicate: z.boolean().optional()
}).strict();

type Controls = z.infer<typeof controlSchema>;
type Acceptance = { command: SyntheticRailCommand; acceptedAt: string; result: SyntheticRailResult };

type Record =
  | { type: "attempt"; reference: string; id: string; at: string; rateLimited?: boolean }
  | { type: "acceptance"; reference: string; acceptance: Acceptance }
  | { type: "observation"; reference: string; result: SyntheticRailResult }
  | { type: "controls"; reference: string; control: Controls };

export class RailStore {
  private readonly history = new Map<string, Record[]>();
  private readonly controls = new Map<string, Controls>();
  private readonly accepted = new Map<string, Acceptance[]>();

  constructor(private readonly path: string) {
    mkdirSync(dirname(path), { recursive: true });
    if (!existsSync(path)) return;
    const file = readFileSync(path);
    const end = file.lastIndexOf(10) + 1;
    if (end !== file.length) truncateSync(path, end);
    for (const line of file.subarray(0, end).toString("utf8").split("\n")) {
      if (line) this.apply(JSON.parse(line) as Record);
    }
  }

  recordAttempt(reference: string, rateLimited = false): void {
    this.append({ type: "attempt", reference, id: randomUUID(), at: new Date().toISOString(), rateLimited });
  }

  updateControl(reference: string, control: Controls): void {
    this.append({ type: "controls", reference, control });
    const acceptance = this.accepted.get(reference)?.at(-1);
    if (acceptance?.result.status === "ACKNOWLEDGED" && control.result && control.result !== "ACKNOWLEDGED") {
      this.append({
        type: "observation",
        reference,
        result: { ...acceptance.result, status: control.result, eventId: randomUUID(), effectiveAt: new Date().toISOString() }
      });
    }
  }

  getControl(reference: string): Controls {
    return this.controls.get(reference) ?? {};
  }

  accept(command: SyntheticRailCommand): SyntheticRailResult | null {
    const previous = this.accepted.get(command.reference)?.at(-1);
    if (previous && JSON.stringify(previous.command) !== JSON.stringify(command)) return null;
    const control = this.getControl(command.reference);
    if (previous && control.deduplicate !== false &&
      Date.now() - Date.parse(previous.acceptedAt) < SYNTHETIC_RAIL_DEDUP_MS) {
      return previous.result;
    }

    const acceptedAt = new Date().toISOString();
    const eligible = this.parentAllowsCommand(command);
    const result: SyntheticRailResult = {
      reference: command.reference,
      status: eligible ? (control.result ?? "SETTLED") : "REJECTED",
      eventId: randomUUID(),
      amountMinor: command.amountMinor,
      currency: command.currency,
      feeMinor: command.feeMinor ?? "0",
      effectiveAt: acceptedAt
    };
    this.append({ type: "acceptance", reference: command.reference, acceptance: { command, acceptedAt, result } });
    return result;
  }

  query(reference: string): SyntheticRailLookup {
    const hiddenUntil = this.getControl(reference).queryHiddenUntil;
    if (hiddenUntil && Date.parse(hiddenUntil) > Date.now()) return { status: "NOT_FOUND" };
    return this.accepted.get(reference)?.at(-1)?.result ?? { status: "NOT_FOUND" };
  }

  evidence(reference: string) {
    const attempts = (this.history.get(reference) ?? []).filter((record) => record.type === "attempt");
    const acceptances = this.accepted.get(reference) ?? [];
    return {
      reference,
      attemptCount: attempts.length,
      acceptanceCount: acceptances.length,
      financialEffectCount: acceptances.filter(({ result }) => result.status === "SETTLED").length,
      attempts,
      acceptances
    };
  }

  statement(currency: string, startAt: Date, cutoffAt: Date) {
    return [...this.accepted.values()]
      .flat()
      .filter(({ command, result }) => {
        const at = new Date(result.effectiveAt);
        return command.currency === currency && result.status === "SETTLED" && at >= startAt && at < cutoffAt;
      })
      .sort((a, b) => a.result.effectiveAt.localeCompare(b.result.effectiveAt) || a.result.eventId.localeCompare(b.result.eventId))
      .map(({ command, result }) => ({
        id: result.eventId,
        kind: command.kind,
        reference: command.reference,
        currency: command.currency,
        grossMinor: command.amountMinor,
        feeMinor: result.feeMinor,
        netMinor: (BigInt(command.amountMinor) - BigInt(result.feeMinor)).toString(),
        effectiveAt: result.effectiveAt
      }));
  }

  private parentAllowsCommand(command: SyntheticRailCommand): boolean {
    if (!command.parentReference) return true;
    const parent = this.accepted.get(command.parentReference)?.at(-1);
    if (!parent || parent.command.kind !== "MERCHANT_CAPTURE" ||
      parent.result.status !== "SETTLED" || parent.command.currency !== command.currency) {
      return false;
    }
    const effects = [...this.accepted.values()].flat().filter(({ command: child, result }) =>
      child.parentReference === command.parentReference && child.kind === command.kind && result.status !== "REJECTED"
    );
    const total = effects.reduce((sum, effect) => sum + BigInt(effect.command.amountMinor), BigInt(command.amountMinor));
    return total <= BigInt(parent.command.amountMinor);
  }

  private append(record: Record): void {
    try {
      appendFileSync(this.path, JSON.stringify(record) + "\n", { flag: "a", flush: true });
    } catch (error) {
      process.stderr.write("Provider journal write failed. Stopping before another command can be accepted.\n");
      throw error;
    }
    this.apply(record);
  }

  private apply(record: Record): void {
    const history = this.history.get(record.reference) ?? [];
    history.push(record);
    this.history.set(record.reference, history);
    if (record.type === "controls") {
      this.controls.set(record.reference, { ...this.getControl(record.reference), ...record.control });
    }
    if (record.type === "acceptance") {
      const acceptances = this.accepted.get(record.reference) ?? [];
      acceptances.push(record.acceptance);
      this.accepted.set(record.reference, acceptances);
    }
    if (record.type === "observation") {
      const acceptance = this.accepted.get(record.reference)?.at(-1);
      if (!acceptance) throw new Error("Provider journal outcome has no acceptance.");
      acceptance.result = record.result;
    }
  }
}
