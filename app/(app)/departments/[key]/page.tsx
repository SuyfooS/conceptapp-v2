import { departmentKey } from "@domain/departments";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentWording } from "../../current-wording";
import { baseWording, translator } from "../../wording";
import { DepartmentView } from "../department-view";
import {
  currentDepartmentScreen,
  departmentPaths,
  departmentsAccess,
} from "../departments";

export async function generateMetadata(): Promise<Metadata> {
  // Page titles stay in the app's own words.
  const t = translator(baseWording, "app.departments.screen.board");
  return { title: t("title") };
}

// One department today (the departments plan's D2c): who is at work, the
// orders between departments, its lists and its chat. Whoever sees every
// department, or more than one of their own, goes back to the board.
export default async function DepartmentPage({
  params,
}: PageProps<"/departments/[key]">) {
  const parsed = departmentKey.safeParse((await params).key);
  if (!parsed.success) notFound();
  const [data, access, wording] = await Promise.all([
    currentDepartmentScreen(parsed.data),
    departmentsAccess(),
    currentWording(),
  ]);
  if (!data) notFound();
  const t = translator(wording, "app.departments.screen.board");
  return (
    <DepartmentView
      wording={wording}
      data={data}
      back={
        access && (access.seesAll || access.departments.length > 1)
          ? { href: departmentPaths.board, label: t("back") }
          : undefined
      }
    />
  );
}
