"use client";

import React, { useState } from "react";
import {
  Lock,
  Mail,
  ArrowRight,
  HeartHandshake,
  CreditCard,
  BarChart3,
  MessageSquare,
  CalendarCheck,
  Eye,
  EyeOff,
  GraduationCap,
} from "lucide-react";

type LoginProps = {
  backgroundUrl?: string;
  schoolName?: string;
  showSchoolName?: boolean;
};

export default function ParentLoginClient({
  backgroundUrl,
  schoolName,
  showSchoolName = true,
}: LoginProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, portal: "parent" }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to login");
      }

      window.location.href = data.redirectTo || "/parent-portal/home";
    } catch (err: any) {
      setError(err.message);
      setIsLoading(false);
    }
  };

  // Distinct warm parent-student & school community background image
  const bgImage =
    backgroundUrl ||
    "https://images.unsplash.com/photo-1509062522246-3755977927d7?q=80&w=2070&auto=format&fit=crop";

  return (
    <div className="min-h-screen w-full relative flex items-center justify-center overflow-hidden font-sans bg-[#1b0813]">
      {/* Background Image + Warm Plum Overlay */}
      <div className="absolute inset-0 z-0">
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: `url('${bgImage}')` }}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#3a1127]/95 via-[#260818]/80 to-[#4c0519]/65" />
      </div>

      {/* Top School Title */}
      {showSchoolName && (
        <div className="absolute top-6 inset-x-0 z-10 flex justify-center pointer-events-none px-4">
          <h1 className="text-white text-2xl md:text-3xl font-black uppercase tracking-wider text-center drop-shadow-lg">
            {schoolName || "MYSHULE ACADEMY"}
          </h1>
        </div>
      )}

      {/* Main Split Container */}
      <div className="relative z-10 w-full max-w-6xl mx-auto px-6 lg:px-12 flex flex-col md:flex-row items-center justify-between gap-10">
        {/* Left Hero */}
        <div className="hidden md:flex w-full md:w-[54%] flex-col items-start text-left">
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#fca05f]/15 border border-[#fca05f]/40 text-[#fca05f] text-[11px] font-black uppercase tracking-[0.18em] mb-5">
            <HeartHandshake className="w-3.5 h-3.5" />
            Parent &amp; Guardian Portal
          </div>

          <h2 className="text-4xl lg:text-[48px] font-black text-white leading-[1.08] tracking-tight mb-4">
            Stay connected to{" "}
            <span className="text-[#fca05f]">every milestone</span>
            <br />
            in your child&apos;s <span className="text-[#e83e60]">education.</span>
          </h2>

          <p className="text-white/85 text-[15px] max-w-lg font-medium leading-relaxed mb-6">
            View real-time academic progress, download term fee statements, track attendance, and message teachers directly from one secure family portal.
          </p>

          <div className="flex flex-wrap gap-2.5 max-w-xl">
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl border border-white/15 bg-[#3a1127]/75 text-white text-xs font-bold shadow-sm">
              <CreditCard className="w-4 h-4 text-[#fca05f]" />
              Fees &amp; M-Pesa Receipts
            </div>
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl border border-white/15 bg-[#3a1127]/75 text-white text-xs font-bold shadow-sm">
              <BarChart3 className="w-4 h-4 text-[#e83e60]" />
              Exam Results &amp; Grades
            </div>
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl border border-white/15 bg-[#3a1127]/75 text-white text-xs font-bold shadow-sm">
              <CalendarCheck className="w-4 h-4 text-[#fca05f]" />
              Daily Attendance
            </div>
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl border border-white/15 bg-[#3a1127]/75 text-white text-xs font-bold shadow-sm">
              <MessageSquare className="w-4 h-4 text-[#e83e60]" />
              School Messages
            </div>
          </div>
        </div>

        {/* Right Card */}
        <div className="w-full md:w-[44%] flex items-center justify-center md:justify-end">
          <div className="w-full max-w-[380px] bg-[#260818]/75 backdrop-blur-xl rounded-[28px] p-7 shadow-2xl border border-white/20">
            <div className="flex flex-col items-center mb-6">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#fca05f] to-[#e83e60] flex items-center justify-center mb-3 shadow-lg">
                <GraduationCap className="w-6 h-6 text-white" />
              </div>
              <span className="text-[10px] font-black tracking-[0.2em] text-[#fca05f] uppercase mb-1">
                MYSHULE FAMILY
              </span>
              <h3 className="text-white text-xl font-black tracking-tight text-center">
                Parent Portal Sign In
              </h3>
              <p className="text-white/70 text-xs font-medium text-center mt-1">
                Access your children&apos;s fees, grades &amp; updates
              </p>
            </div>

            <form className="space-y-4" onSubmit={handleLogin}>
              {error && (
                <div className="bg-rose-500/15 border border-rose-400/40 rounded-xl p-3 text-center">
                  <p className="text-rose-200 text-xs font-bold">{error}</p>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold text-white/90 mb-1.5 uppercase tracking-wider">
                  Parent Email Address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Mail className="h-4 w-4 text-slate-400" />
                  </div>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="block w-full pl-11 pr-4 py-2.5 border-0 rounded-full bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#fca05f] text-sm font-medium"
                    placeholder="parent@email.com"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-white/90 mb-1.5 uppercase tracking-wider">
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Lock className="h-4 w-4 text-slate-400" />
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="block w-full pl-11 pr-12 py-2.5 border-0 rounded-full bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#fca05f] text-sm font-bold"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-500 hover:text-[#e83e60] focus:outline-none"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full flex justify-center items-center gap-2 py-3 px-4 rounded-full shadow-lg text-sm font-black text-white bg-gradient-to-r from-[#e11d48] to-[#e83e60] hover:brightness-110 transition-all active:scale-[0.98] disabled:opacity-70"
                >
                  {isLoading ? "Signing in..." : "Sign in to Parent Portal"}
                  {!isLoading && <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
