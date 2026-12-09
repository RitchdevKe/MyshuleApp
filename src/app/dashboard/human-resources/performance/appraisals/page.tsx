import React, { Suspense } from "react";
import { AppraisalsClient } from "./client";
import { getAppraisalsData } from "./actions";

export default async function AppraisalsPage() {
  const { appraisals, staff } = await getAppraisalsData();

  return (
    <Suspense fallback={
      <div className="flex items-center justify-center p-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-900"></div>
      </div>
    }>
      <AppraisalsClient initialAppraisals={appraisals} staffMembers={staff} />
    </Suspense>
  );
}
