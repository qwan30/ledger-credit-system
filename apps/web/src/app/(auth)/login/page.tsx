import Link from "next/link";
import { redirect } from "next/navigation";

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
    <main className="grid-sheen flex min-h-screen items-center justify-center px-6 py-16">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-emerald-100 px-3 py-1 font-mono text-xs font-semibold text-emerald-900">
              HMAC-SHA256 Signed BFF Session
            </span>
            <Link
              className="text-xs font-semibold text-emerald-800 hover:underline"
              href="/"
            >
              ← Về Sổ Cái Sạch 2026
            </Link>
          </div>
          <CardTitle className="pt-2">Đăng nhập Cổng Khách Hàng (BFF)</CardTitle>
          <CardDescription>
            Xác thực qua BFF máy chủ với cookie phiên được ký HMAC-SHA256 chống
            giả mạo trước khi truy cập các tuyến bảo vệ.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action="/api/auth/login" className="space-y-4" method="post">
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="loginId">
                Tài khoản đăng nhập
              </label>
              <Input
                id="loginId"
                name="loginId"
                placeholder="merchant@phobatu.vn"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="secret">
                Mật khẩu
              </label>
              <Input
                id="secret"
                name="secret"
                placeholder="Nhập mật khẩu"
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
    </main>
  );
}
