import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { isAdminAuthenticated, isAdminConfigured } from "@/lib/admin-auth";
import { getDashboardStats, normalizePeriod } from "@/lib/analytics";

export const metadata: Metadata = {
  title: "Administration",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
};

type AdminPageProps = {
  searchParams: Promise<{ period?: string | string[] }>;
};

function AdminSkeleton() {
  return (
    <div className="wrap py-8 md:py-10" aria-hidden>
      <div className="border-b border-line pb-7">
        <div className="h-3 w-44 animate-pulse rounded bg-paper-deep" />
        <div className="mt-4 h-10 w-72 max-w-full animate-pulse rounded bg-paper-deep" />
        <div className="mt-3 h-4 w-full max-w-xl animate-pulse rounded bg-paper-deep" />
      </div>
      <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="panel h-[178px] animate-pulse" />
        ))}
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="panel h-[360px] animate-pulse" />
        <div className="panel h-[360px] animate-pulse" />
      </div>
    </div>
  );
}

async function AdminGate({ searchParams }: AdminPageProps) {
  await connection();

  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return <AdminLoginForm configured={isAdminConfigured()} />;
  }

  const params = await searchParams;
  const periodParam = Array.isArray(params.period) ? params.period[0] : params.period;
  const days = normalizePeriod(periodParam);
  const stats = await getDashboardStats({ days });

  return <AdminDashboard stats={stats} />;
}

export default function AdminPage({ searchParams }: AdminPageProps) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <AdminGate searchParams={searchParams} />
    </Suspense>
  );
}
