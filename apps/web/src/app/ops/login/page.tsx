import { redirect } from "next/navigation";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { writeSession } from "@/lib/auth/session";

const tokenPair = z.object({ data: z.object({ accessToken: z.string(), refreshToken: z.string() }) });

async function exchangeToken(form: FormData) {
  "use server";

  const token = z.string().trim().min(1).max(16_384).safeParse(form.get("token"));
  if (!token.success) redirect("/ops/login?error=1");
  const response = await apiFetch("/auth/login", {
    method: "POST",
    body: JSON.stringify({ audience: "ops-api", grantType: "token-exchange", subjectToken: token.data }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  const payload = tokenPair.safeParse(response?.ok ? await response.json().catch(() => null) : null);
  if (!payload.success) redirect("/ops/login?error=1");
  await writeSession(payload.data.data);
  redirect("/ops/settlement");
}

export default async function OperatorLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="mb-4 text-2xl font-semibold">Đăng nhập Ops</h1>
      <form action={exchangeToken} className="panel-surface space-y-4 rounded-xl p-5">
        <label className="block space-y-2">
          <span>Mã phiên từ nhà cung cấp danh tính</span>
          <input className="w-full rounded border p-2" name="token" type="password" autoComplete="off" maxLength={16384} required />
        </label>
        {error && <p role="alert">Không xác thực được tài khoản Ops.</p>}
        <button className="rounded bg-ink px-4 py-2 text-white" type="submit">Đăng nhập</button>
      </form>
    </main>
  );
}
