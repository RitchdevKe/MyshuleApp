"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { NewEnrollmentFullPageWizard } from "@/components/NewEnrollmentFullPageWizard";
import { createApplication, getApplicationFormOptions, getApplications } from "@/app/actions/applications";

type Options = { grades: string[]; streams: string[]; applicants: { name: string; parent: string }[] };

export default function NewApplicationPage() {
  const router = useRouter();
  const [options, setOptions] = useState<Options | null>(null);

  // The wizard reads its grade/stream lists once on mount, so load the school's
  // real classes and streams (and existing applicants for duplicate warnings) first.
  useEffect(() => {
    Promise.all([getApplicationFormOptions(), getApplications()]).then(([opts, apps]) => {
      setOptions({
        grades: opts.grades,
        streams: opts.streams,
        applicants: (apps.data || []).map((a: any) => ({ name: a.studentName, parent: a.parentName })),
      });
    });
  }, []);

  const handleWizardSubmit = async (payload: any) => {
    const res = await createApplication(payload);
    if (!res.success) throw new Error(res.error || "Failed to submit application");
    window.dispatchEvent(new Event("admissions:changed"));
    alert(`Application ${res.data?.admissionNumber} submitted.`);
    router.push("/dashboard/registration/admissions/applications");
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto min-h-screen space-y-6">
      {!options ? (
        <div className="p-10 text-center text-sm font-bold text-slate-400">Loading classes...</div>
      ) : options.grades.length === 0 ? (
        <div className="p-10 text-center text-sm font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl">
          No classes are set up yet. Add classes under Registration → School Structure → Classes &amp; Streams first.
        </div>
      ) : (
        <NewEnrollmentFullPageWizard
          onClose={() => router.push("/dashboard/registration/admissions/applications")}
          onSubmit={handleWizardSubmit}
          existingGrades={options.grades}
          existingStreams={options.streams}
          existingApplicants={options.applicants}
        />
      )}
    </div>
  );
}
