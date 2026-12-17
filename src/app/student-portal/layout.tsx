import React from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { getTenantProfile } from "@/app/actions/tenant";
import StudentLogoutButton from "./components/StudentLogoutButton";

export default async function StudentPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Suspended or removed accounts lose access at once; the logout route clears the cookie.
  if (!(await getSession())) redirect("/api/auth/logout");
  const profile = await getTenantProfile();

  return (
    <div className="flex flex-col min-h-screen bg-[#3a1127] text-slate-100 font-sans">
      <header className="sticky top-0 bg-primary-950 text-white border-b-2 border-secondary-500 shadow-md z-40">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-secondary-500 flex items-center justify-center flex-shrink-0">
              <GraduationCap className="w-4 h-4 text-white" />
            </div>
            <div className="truncate">
              <span className="font-black text-sm tracking-wide uppercase">
                {profile?.name || "MYSHULE"}
              </span>
              <span className="ml-2 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/10 text-amber-300">
                Student Portal
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/student-portal/home"
              className="text-xs font-bold text-white/80 hover:text-white transition-colors hidden sm:inline"
            >
              Dashboard
            </Link>
            <StudentLogoutButton />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full p-4 sm:p-6">
        {children}
      </main>
    </div>
  );
}
