import Link from "next/link";
import { redirect } from "next/navigation";

import { BrandLedgerIcon } from "@/components/so-cai-sach/icons";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { readSession } from "@/lib/auth/session";

export default async function LoginPage() {
  const session = await readSession();

  if (session.accessToken) {
    redirect("/dashboard");
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-page px-4 py-12 text-ink">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-7 items-center justify-center rounded-lg bg-ink text-card">
              <BrandLedgerIcon className="size-4" />
            </span>
            <span className="text-sm font-semibold text-ink">Sổ Cái Sạch</span>
            <span className="rounded-md bg-soft px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted">
              VN 2026
            </span>
          </div>
          <Link
            className="text-xs font-medium text-ink-2 transition-colors hover:text-ink"
            href="/"
          >
            Về bảng điều khiển
          </Link>
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-money/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-money">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-money" />
                HMAC-SHA256 Signed BFF Session
              </span>
            </div>
            <CardTitle className="pt-1.5">Đăng nhập Cổng Khách Hàng</CardTitle>
            <CardDescription>
              Xác thực qua máy chủ BFF với cookie phiên ký HMAC-SHA256 chống giả
              mạo trước khi truy cập các tuyến tài khoản được bảo vệ.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form action="/api/auth/login" className="space-y-4" method="post">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-2" htmlFor="loginId">
                  Tài khoản đăng nhập
                </label>
                <Input
                  autoComplete="username"
                  id="loginId"
                  name="loginId"
                  placeholder="merchant@phobatu.vn"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-2" htmlFor="secret">
                  Mật khẩu
                </label>
                <Input
                  autoComplete="current-password"
                  id="secret"
                  name="secret"
                  placeholder="Nhập mật khẩu"
                  required
                  type="password"
                />
              </div>

              <input name="audience" type="hidden" value="customer-api" />
              <input name="grantType" type="hidden" value="password" />

              <Button className="w-full" type="submit">
                Đăng nhập an toàn
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
