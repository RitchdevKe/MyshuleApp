import React from "react";
import DocumentsClient from "./components/documents-client";
import { getDocumentTemplates, getRecentDocuments } from "./actions";
import { readFilter } from "../_lib/scope";

export default async function AcademicDocumentsTab({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [filter, templates, recentDocuments] = await Promise.all([readFilter(searchParams), getDocumentTemplates(), getRecentDocuments()]);
  return <DocumentsClient templates={templates} recentDocuments={recentDocuments} classId={filter.classId ?? ""} termId={filter.termId ?? ""} />;
}
