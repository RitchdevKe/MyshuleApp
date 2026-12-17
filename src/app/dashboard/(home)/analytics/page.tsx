import React from 'react';
import AnalyticsClient from './AnalyticsClient';
import { getAnalyticsData } from './actions';

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const yearId = typeof sp.yearId === 'string' ? sp.yearId : undefined;
  const termId = typeof sp.termId === 'string' ? sp.termId : undefined;

  const initialData = await getAnalyticsData(yearId, termId);

  return <AnalyticsClient initialData={initialData} />;
}
