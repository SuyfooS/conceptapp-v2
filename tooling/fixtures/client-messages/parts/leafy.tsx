"use client";

import { useLeaves } from "@/app/leaves";

export function Leafy() {
  return useLeaves("leafy", ["one", "two"])("one");
}
