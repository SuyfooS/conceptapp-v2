import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DepartmentView } from "../../../../(app)/departments/department-view";
import { baseWording } from "../../../../(app)/wording";
import { demoDepartmentScreen, demoDepartmentScreens } from "../data";

export const generateStaticParams = () =>
  demoDepartmentScreens.map((d) => ({ key: d.department.key }));

type Props = {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ as?: string }>;
};

// A department's screen (the departments plan's D2c), designed before it is
// built: the kitchen with someone not clocked in, a list late and an order
// that came not as given, the bar with what came to confirm, the storeroom
// asked of by the others, the floor with no orders and more shifts than the
// screen shows at once. `?as=worker`: a worker in the department, who sees
// the shifts but no one's punches, and no way back to the board.
export default function DemoDepartmentPage({ params, searchParams }: Props) {
  return (
    <Suspense>
      <Demo params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ params, searchParams }: Props) {
  const [{ key }, { as }] = await Promise.all([params, searchParams]);
  const worker = as === "worker";
  const data = demoDepartmentScreen(key, worker ? "worker" : "manager");
  if (!data) notFound();
  const t = await getTranslations("app.departments.screen.board");
  return (
    <DepartmentView
      wording={baseWording}
      data={data}
      back={
        worker
          ? undefined
          : { href: "/design/shell/departments", label: t("back") }
      }
    />
  );
}
