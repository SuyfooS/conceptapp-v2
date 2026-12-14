import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { currentWording } from "../current-wording";
import { baseWording, translator } from "../wording";
import { DepartmentBoard } from "./department-view";
import { currentDepartmentBoard } from "./departments";

export async function generateMetadata(): Promise<Metadata> {
  // Page titles stay in the app's own words.
  const t = translator(baseWording, "app.departments.screen.board");
  return { title: t("title") };
}

// The business's departments today, side by side (the departments plan's
// D2c), for whoever reaches the management page; anyone else sees the
// departments they are in, and someone in one goes straight to it.
export default async function DepartmentsPage() {
  const [board, wording] = await Promise.all([
    currentDepartmentBoard(),
    currentWording(),
  ]);
  if (!board) notFound();
  if ("only" in board) redirect(board.only);
  return <DepartmentBoard wording={wording} departments={board.screens} />;
}
