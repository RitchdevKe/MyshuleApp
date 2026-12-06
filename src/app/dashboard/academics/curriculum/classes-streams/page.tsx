import React from "react";
import { getClassesAndStreams, getBranches, getTeachingStaff } from "@/app/actions/classes";
import ClassesStreamsClient from "./ClassesStreamsClient";

export default async function ClassesStreamsPage() {
  const [classes, branches, teachers] = await Promise.all([getClassesAndStreams(), getBranches(), getTeachingStaff()]);
  return <ClassesStreamsClient classes={classes} branches={branches} teachers={teachers} />;
}
