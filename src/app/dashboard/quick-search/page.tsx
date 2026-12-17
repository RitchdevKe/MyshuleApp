import React from 'react';
import QuickSearchClient from './QuickSearchClient';
import { getQuickSearchStudents, getQuickSearchCount } from './actions';

export default async function QuickSearchPage() {
  const [initialStudents, totalStudents] = await Promise.all([getQuickSearchStudents("all", ""), getQuickSearchCount()]);

  return <QuickSearchClient initialStudents={initialStudents} totalStudents={totalStudents} />;
}
