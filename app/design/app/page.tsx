import { TodayDemo } from "../shell/today/demo";
import { managerToday } from "../shell/today/scenarios";

// The real Today, as the shift manager sees it, in the sample's look.
export default function AppSampleHome() {
  return <TodayDemo data={managerToday()} />;
}
