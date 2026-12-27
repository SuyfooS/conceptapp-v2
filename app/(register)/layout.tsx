import { signInPath } from "@domain/passive-sign-in";
import { PageSkeleton } from "@ui/skeleton";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { currentWording } from "../(app)/current-wording";
import { currentMember } from "../(app)/member";
import { baseWording, translator } from "../(app)/wording";
import { WordingProvider } from "../(app)/wording-provider";
import { ClientMessages } from "../client-messages";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

// The register (R2): the counter's own screen, outside the app's frame, since
// it has a header and a dock of its own and nothing else beside a sale. Who is
// signed in is read per request, behind a Suspense boundary
// (cacheComponents). No security boundary: the page, each read and each write
// checks again.
export default function RegisterLayout({ children }: { children: ReactNode }) {
  return (
    <ClientMessages at="(register)">
      <Suspense fallback={<Opening />}>
        <SignedIn>{children}</SignedIn>
      </Suspense>
    </ClientMessages>
  );
}

// Before anyone is read: the app's own words.
function Opening() {
  const t = translator(baseWording, "app.register");
  return <PageSkeleton label={t("loading")} />;
}

async function SignedIn({ children }: { children: ReactNode }) {
  if (!(await currentMember())) redirect(signInPath);
  const wording = await currentWording();
  return (
    <WordingProvider overrides={wording.overrides}>{children}</WordingProvider>
  );
}
