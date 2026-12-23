import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { RestaurantWords } from "../order-taking/restaurant-words";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("design.register");
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false },
  };
}

// The register's sample: a system beside the app, over waiter mode's demo
// orders and menu. In memory only: it charges nothing, reaches no provider
// and makes no tax document. `?state=` is read inside Suspense, as the other
// demos' is.
export default function RegisterDemoLayout({
  children,
}: LayoutProps<"/design/register">) {
  return (
    <Suspense>
      <RestaurantWords>{children}</RestaurantWords>
    </Suspense>
  );
}
