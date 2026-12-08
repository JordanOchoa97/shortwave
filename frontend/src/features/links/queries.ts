import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { createLink, getAnalytics, getLinks } from "./api";
import { untilNextUtcDay } from "./dates";

export const linksKey = ["links"] as const;

export function useLinks() {
  const client = useQueryClient();
  useEffect(() => {
    const isActive = () => document.visibilityState === "visible" && document.hasFocus();
    let wasActive = isActive();
    const refresh = async () => {
      // A pending read may predate the redirect or midnight.
      const activeLinks = { queryKey: linksKey, type: "active", stale: true } as const;
      await client.cancelQueries(activeLinks);
      await client.refetchQueries(activeLinks);
    };
    const refreshOnReturn = () => {
      const active = isActive();
      const returned = active && !wasActive;
      wasActive = active;
      if (returned) void refresh();
    };
    // A tab return can fire both events. Refetch once when the dashboard becomes active.
    window.addEventListener("focus", refreshOnReturn);
    window.addEventListener("blur", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    let midnight: number;
    const scheduleMidnight = () => {
      midnight = window.setTimeout(() => {
        void refresh();
        scheduleMidnight();
      }, untilNextUtcDay(Date.now()));
    };
    scheduleMidnight();
    return () => {
      window.clearTimeout(midnight);
      window.removeEventListener("focus", refreshOnReturn);
      window.removeEventListener("blur", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [client]);
  return useQuery({ queryKey: linksKey, queryFn: ({ signal }) => getLinks(signal), refetchOnWindowFocus: false });
}

export function useAnalytics(code: string) {
  return useQuery({
    queryKey: [...linksKey, code, "analytics"],
    queryFn: ({ signal }) => getAnalytics(code, signal),
    refetchOnWindowFocus: false,
    refetchOnMount: "always",
  });
}

export function useCreateLink() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createLink,
    retry: false,
    onSuccess: async () => {
      // A listing started before this write may still contain the old totals.
      await client.cancelQueries({ queryKey: linksKey, exact: true });
      void client.invalidateQueries({ queryKey: linksKey, exact: true });
    },
  });
}
