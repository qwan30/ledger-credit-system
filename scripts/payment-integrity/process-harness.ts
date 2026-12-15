import assert from "node:assert/strict";
import { fork, type ChildProcess } from "node:child_process";
import { openSync, closeSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";

const messageSchema = z.discriminatedUnion("signal", [
  z.object({ signal: z.literal("ready"), origin: z.string().url() }),
  z.object({ signal: z.literal("barrier"), boundary: z.enum(["before-commit", "after-commit"]), id: z.string().uuid() }),
  z.object({ signal: z.literal("inbox"), observationId: z.string().uuid() })
]);
type Message = z.infer<typeof messageSchema>;
type Signal = Message["signal"];

export async function until<T>(
  read: () => Promise<T>, matches: (value: T) => boolean, timeoutMs: number, label: string
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const value = await read();
    if (matches(value)) return value;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
    await delay(50);
  }
}

export function startApp(cwd: string, env: NodeJS.ProcessEnv, logPath: string, entry = "app-child.ts") {
  const fd = openSync(logPath, "a");
  let process: ChildProcess;
  try {
    process = fork(join(cwd, "scripts/payment-integrity", entry), [], {
      cwd, env, execArgv: ["--import", "tsx"], stdio: ["ignore", fd, fd, "ipc"]
    });
  } finally {
    closeSync(fd);
  }
  assert.ok(process.pid);
  const pid = process.pid;
  const messages: Message[] = [];
  let failure: Error | undefined;
  process.on("error", (error) => { failure = error; });
  process.on("message", (message: unknown) => messages.push(messageSchema.parse(message)));
  const exit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    process.once("exit", (code, signal) => resolve({ code, signal }));
  });
  const wait = <S extends Signal>(signal: S) => until(
    () => {
      if (failure) throw failure;
      if (process.exitCode !== null || process.signalCode !== null) {
        throw new Error(`Fixture process ${pid} exited early. See ${logPath}`);
      }
      return Promise.resolve(messages.find((message): message is Extract<Message, { signal: S }> => message.signal === signal));
    }, (value) => value !== undefined, signal === "ready" ? 90_000 : 30_000, signal
  ).then((value) => {
    assert.ok(value);
    return value;
  });
  return { pid, wait, kill: async () => {
    if (process.exitCode === null && process.signalCode === null) assert.ok(process.kill("SIGKILL"));
    return exit;
  } };
}
