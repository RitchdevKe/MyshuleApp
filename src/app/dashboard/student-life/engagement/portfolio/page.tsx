import React from "react";
import { BookOpen } from "lucide-react";
import ComingSoon from "../_components/ComingSoon";

export default function EngagementPortfolioPage() {
  return (
    <ComingSoon
      icon={BookOpen}
      title="Student Portfolio"
      description="Keep each student's skills, achievements and teacher recommendations in one portfolio."
      needs="the school's database has no portfolio tables (skills, achievements, recommendations) yet."
      links={[{ href: "/dashboard/student-life/engagement/overview", label: "Open the student passport (live data)" }]}
    />
  );
}
