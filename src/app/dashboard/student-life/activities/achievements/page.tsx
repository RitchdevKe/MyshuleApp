import Link from "next/link";
import { Trophy } from "lucide-react";

/**
 * There is no achievements / awards table in the database yet, so this page shows an honest
 * empty state instead of sample data. (Schema request: an ActivityAchievement model.)
 */
export default function AchievementsPage() {
  return (
    <div className="p-8 space-y-6 bg-white/30 backdrop-blur-md rounded-3xl min-h-[600px]">
      <div className="flex items-center gap-2 bg-white/60 p-4 rounded-2xl border border-white/60 shadow-sm">
        <div className="w-10 h-10 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center">
          <Trophy className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-black text-slate-800">Achievements</h2>
          <p className="text-xs font-bold text-slate-500">Trophies, medals and certificates won by students, clubs and teams</p>
        </div>
      </div>
      <div className="py-16 px-6 text-center bg-white/50 rounded-3xl border border-slate-200 border-dashed">
        <Trophy className="w-10 h-10 text-amber-400 mx-auto mb-3" />
        <h3 className="font-black text-slate-800">Achievement records are not available yet</h3>
        <p className="text-sm text-slate-500 mt-2 max-w-lg mx-auto">
          Recording awards needs a new database table, which has been requested. Until then, you can log results as completed
          events on the{" "}
          <Link href="/dashboard/student-life/activities/events" className="font-bold text-indigo-600 hover:underline">
            Events &amp; Trips
          </Link>{" "}
          tab.
        </p>
      </div>
    </div>
  );
}
