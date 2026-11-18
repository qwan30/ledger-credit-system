import { SoCaiSachExperience } from "@/components/so-cai-sach/so-cai-sach-experience";
import { loadInitialMerchantDemo } from "@/lib/merchants/server-loader";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { state, source } = await loadInitialMerchantDemo();

  return (
    <main className="min-h-dvh bg-page text-ink">
      <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 lg:px-8 min-[112.5rem]:max-w-[1640px]">
        <SoCaiSachExperience initialSource={source} initialState={state} />
      </div>
    </main>
  );
}
