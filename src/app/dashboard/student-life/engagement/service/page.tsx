import React from "react";
import { Heart } from "lucide-react";
import ComingSoon from "../_components/ComingSoon";

export default function EngagementServicePage() {
  return (
    <ComingSoon
      icon={Heart}
      title="Community Service"
      description="Log community service hours per student, with a supervisor and a Pending / Verified status."
      needs="the school's database has no community service table yet."
      links={[{ href: "/dashboard/student-life/engagement/participation", label: "See activity participation" }]}
    />
  );
}
