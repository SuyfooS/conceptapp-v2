import { DepartmentBoard } from "../../../(app)/departments/department-view";
import { baseWording } from "../../../(app)/wording";
import { demoDepartmentScreens } from "./data";

// The restaurant's departments side by side (the departments plan's D2c),
// as an owner or a manager reads them: a column each on the desktop, a row
// each below it.
export default function DemoDepartmentsPage() {
  return (
    <DepartmentBoard
      wording={baseWording}
      departments={demoDepartmentScreens}
    />
  );
}
