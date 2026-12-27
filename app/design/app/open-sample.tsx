"use client";

import { Button } from "@ui/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { setLook } from "../look";

const HOME = "/design/shell";

/** Goes on by itself; the link is there while it does. */
export function OpenSample({ label }: { label: string }) {
  const router = useRouter();
  useEffect(() => {
    setLook("new");
    router.replace(HOME);
  }, [router]);
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <h1>
        <Button asChild size="lg">
          <Link href={HOME}>{label}</Link>
        </Button>
      </h1>
    </main>
  );
}
