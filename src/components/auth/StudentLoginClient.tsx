"use client";

import React, { useState } from "react";
import {
  Lock,
  UserCheck,
  ArrowRight,
  BookOpen,
  Award,
  Clock,
  Sparkles,
  Eye,
  EyeOff,
  GraduationCap,
} from "lucide-react";

type LoginProps = {
  backgroundUrl?: string;
  schoolName?: string;
  showSchoolName?: boolean;
};

export default function StudentLoginClient({
  backgroundUrl,
  schoolName,
  showSchoolName = true,
}: LoginProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [identifier, setIdentifier] = useState("");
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
        body: JSON.stringify({ identifier, email: identifier, password, portal: "student" }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to login");
      }

      window.location.href = data.redirectTo || "/student-portal/home";
    } catch (err: any) {
      setError(err.message);
      setIsLoading(false);
    }
  };

  // Distinct modern student library & digital learning background image
  const bgImage =
    backgroundUrl ||
    "https://images.unsplash.com/photo-1523240795612-9a054b0db644?q=80&w=2070&auto=format&fit=crop";

  return (
    <div className="min-h-screen w-full relative flex items-center justify-center overflow-hidden font-sans bg-[#0f0614]">
      {/* Background Image + Deep Midnight Plum / Sky Overlay */}
      <div className="absolute inset-0 z-0">
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: `url('${bgImage}')` }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#260818]/95 via-[#3a1127]/80 to-[#0f172a]/70" />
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
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#e11d48]/20 border border-[#e11d48]/40 text-rose-200 text-[11px] font-black uppercase tracking-[0.18em] mb-5">
            <Sparkles className="w-3.5 h-3.5 text-[#fca05f]" />
            Student Learning Portal
          </div>

          <h2 className="text-4xl lg:text-[48px] font-black text-white leading-[1.08] tracking-tight mb-4">
            Your classes,{" "}
            <span className="text-[#e83e60]">grades</span> &amp;{" "}
            <span className="text-[#fca05f]">campus life</span>
            <br />
            in one place.
          </h2>

          <p className="text-white/85 text-[15px] max-w-lg font-medium leading-relaxed mb-6">
            Check your exam results, class schedule, attendance record, library loans, and school clubs anytime from your Student Portal.
          </p>

          <div className="flex flex-wrap gap-2.5 max-w-xl">
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl border border-white/15 bg-[#260818]/80 text-white text-xs font-bold shadow-sm">
              <Award className="w-4 h-4 text-[#fca05f]" />
              Grades &amp; Report Cards
            </div>
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl border border-white/15 bg-[#260818]/80 text-white text-xs font-bold shadow-sm">
              <Clock className="w-4 h-4 text-[#e83e60]" />
              Attendance &amp; Timetable
            </div>
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-2xl border border-white/15 bg-[#260818]/80 text-white text-xs font-bold shadow-sm">
              <BookOpen className="w-4 h-4 text-sky-400" />
              Library &amp; Resources
            </div>
          </div>
        </div>

        {/* Right Card */}
        <div className="w-full md:w-[44%] flex items-center justify-center md:justify-end">
          <div className="w-full max-w-[380px] bg-white/10 backdrop-blur-xl rounded-[28px] p-7 shadow-2xl border border-white/25">
            <div className="flex flex-col items-center mb-6">
              <div className="h-12 w-12 rounded-2xl bg-[#3a1127] border border-[#e83e60]/50 flex items-center justify-center mb-3 shadow-lg">
                <GraduationCap className="w-6 h-6 text-[#fca05f]" />
              </div>
              <span className="text-[10px] font-black tracking-[0.2em] text-[#e83e60] uppercase mb-1">
                STUDENT PORTAL
              </span>
              <h3 className="text-white text-xl font-black tracking-tight text-center">
                Student Sign In
              </h3>
              <p className="text-white/75 text-xs font-medium text-center mt-1">
                Sign in with your school email or admission number
              </p>
            </div>

            <form className="space-y-4" onSubmit={handleLogin}>
              {error && (
                <div className="bg-rose-500/20 border border-rose-400/40 rounded-xl p-3 text-center">
                  <p className="text-rose-100 text-xs font-bold">{error}</p>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold text-white/90 mb-1.5 uppercase tracking-wider">
                  Email or Admission Number
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <UserCheck className="h-4 w-4 text-slate-400" />
                  </div>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                    className="block w-full pl-11 pr-4 py-2.5 border-0 rounded-full bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#e83e60] text-sm font-medium"
                    placeholder="e.g. ADM-P1-001 or student@myshule.ke"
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
                    className="block w-full pl-11 pr-12 py-2.5 border-0 rounded-full bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#e83e60] text-sm font-bold"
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
                  className="w-full flex justify-center items-center gap-2 py-3 px-4 rounded-full shadow-lg text-sm font-black text-white bg-[#e11d48] hover:bg-[#be123c] transition-all active:scale-[0.98] disabled:opacity-70"
                >
                  {isLoading ? "Signing in..." : "Sign in to Student Portal"}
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
