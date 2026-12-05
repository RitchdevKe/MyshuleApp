"use client";

import React, { useState } from "react";
import { LogOut } from "lucide-react";
import { performLogout } from "@/lib/auth-client";

export default function StudentLogoutButton() {
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  return (
    <button
      type="button"
      disabled={isLoggingOut}
      onClick={async () => {
        setIsLoggingOut(true);
        await performLogout("/login");
      }}
      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/20 text-white text-xs font-bold border border-white/15 transition-colors disabled:opacity-50"
    >
      <LogOut className="w-3.5 h-3.5 text-rose-300" />
      <span>{isLoggingOut ? "Signing out..." : "Sign Out"}</span>
    </button>
  );
}
