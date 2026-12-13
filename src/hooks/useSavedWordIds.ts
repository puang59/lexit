import { useQuery } from "convex/react";
import { useMemo } from "react";
import { api } from "../../convex/_generated/api";

/** Set of word ids the signed-in user saved to their vault from others. */
export function useSavedWordIds(userId: string | undefined) {
  const ids = useQuery(api.study.getSavedWordIds, userId ? { userId } : "skip");
  return useMemo(() => new Set<string>(ids ?? []), [ids]);
}
