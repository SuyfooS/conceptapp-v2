import ShellSchedule from "../../shell/schedule/page";

// The real schedule tab, with the shell demo's week, in the sample's look.
export default function AppSampleSchedule(
  props: PageProps<"/design/app/schedule">,
) {
  return <ShellSchedule {...props} />;
}
