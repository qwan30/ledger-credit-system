import { SoCaiSachExperience } from "@/components/so-cai-sach/so-cai-sach-experience";
import { loadInitialMerchantDemo } from "@/lib/merchants/server-loader";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { state, source } = await loadInitialMerchantDemo();

  return (
    <section className="space-y-4">
      <SoCaiSachExperience
        compactShell
        initialSource={source}
        initialState={state}
      />
    </section>
  );
}
