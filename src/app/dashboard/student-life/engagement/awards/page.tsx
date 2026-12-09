import React from "react";
import { Award } from "lucide-react";
import ComingSoon from "../_components/ComingSoon";

export default function EngagementAwardsPage() {
  return (
    <ComingSoon
      icon={Award}
      title="Awards & Recognition"
      description="Record awards given to students (title, category, date, who awarded it) and show them on the student passport."
      needs="the school's database has no awards table yet."
      links={[
        { href: "/dashboard/student-life/activities/achievements", label: "Activity achievements" },
        { href: "/dashboard/student-life/engagement/overview", label: "Student passport" },
      ]}
    />
  );
}
