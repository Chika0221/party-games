import type { Place } from "@/shared/types";

export const PLACES: { id: Place; label: string }[] = [
  { id: "exact", label: "ピタリ賞" },
  { id: "near", label: "一番近い" },
  { id: "next", label: "二番目に近い" },
];
