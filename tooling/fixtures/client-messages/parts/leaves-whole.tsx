"use client";

// useLeaves read through the whole module: refused.
import * as leaves from "@/app/leaves";

export function LeavesWhole() {
  return leaves.useLeaves("whole", ["x"])("x");
}
