"use client";

import { useLeaves } from "@/app/leaves";

// useLeaves kept under another name: refused.
const keep = useLeaves;

export function LeavesKept() {
  return keep("kept", ["x"])("x");
}
