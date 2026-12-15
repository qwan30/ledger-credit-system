import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

type JsonSource = object | string | boolean | number | null;

export function settlementJson(value: JsonSource): Prisma.InputJsonValue {
  const json = JSON.stringify(value, (_key, item: unknown) => typeof item === "bigint" ? item.toString() : item);
  return JSON.parse(json) as Prisma.InputJsonValue;
}

export function settlementHash(value: JsonSource) {
  return createHash("sha256").update(JSON.stringify(settlementJson(value))).digest("hex");
}

export function ordered(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => !!value))].sort();
}
