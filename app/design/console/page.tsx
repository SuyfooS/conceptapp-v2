import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BusinessesView } from "../../(admin)/admin/businesses-view";
import { demoSignOut } from "./actions";
import { businesses, consoleUser, demoHealth, demoStorage } from "./data";

type Props = { searchParams: Promise<{ storage?: string; health?: string }> };

// The console's real first screen, with mock businesses, the site's errors
// and the database's jobs as a platform admin sees them (calm: the 401s of
// before the secret was fixed, in plain words; `?health=trouble`: every call
// of the jobs refused with 401, a job failing, one stopped, one off, one
// missing, and a bad day of errors; `?health=quiet`: Vault without
// `cron_secret`, so no call at all; `?health=unread`: the jobs, pg_net's
// answers and Vault not readable, and no error), and how full the free plan is
// (`?storage=high`: past 700 MB, the businesses' space adding up past the
// 900 MB where new chat files stop; `?storage=full`: past those 900 MB, new
// chat files refused now; `?storage=quota`: a quiet project where businesses
// near their own spaces, one's documents full).
export default function ConsoleDemo({ searchParams }: Props) {
  return (
    <Suspense>
      <Demo searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ searchParams }: Props) {
  const [{ storage, health }, t] = await Promise.all([
    searchParams,
    getTranslations("admin.roles"),
  ]);
  return (
    <BusinessesView
      businesses={businesses}
      canCreate
      basePath="/design/console"
      account={{ name: consoleUser.name, role: t("platform_admin") }}
      signOut={demoSignOut}
      health={demoHealth(
        health === "trouble" || health === "quiet" || health === "unread"
          ? health
          : "calm",
      )}
      storage={demoStorage(
        storage === "high" || storage === "full" || storage === "quota"
          ? storage
          : "low",
      )}
    />
  );
}
