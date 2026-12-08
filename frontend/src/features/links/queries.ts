import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { createLink, getLinks } from "./api";

export const linksKey = ["links"] as const;

export function useLinks() {
  const client = useQueryClient();
  useEffect(() => {
    const isActive = () => document.visibilityState === "visible" && document.hasFocus();
    let wasActive = isActive();
    const refreshOnReturn = async () => {
      const active = isActive();
      const returned = active && !wasActive;
      wasActive = active;
      if (!returned) return;

      // A pending read may predate the redirect, even when no listing has loaded yet.
      const listing = { queryKey: linksKey, type: "active", stale: true } as const;
      await client.cancelQueries(listing);
      await client.refetchQueries(listing);
    };
    // A tab return can fire both events. Refetch once when the dashboard becomes active.
    window.addEventListener("focus", refreshOnReturn);
    window.addEventListener("blur", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("focus", refreshOnReturn);
      window.removeEventListener("blur", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [client]);
  return useQuery({ queryKey: linksKey, queryFn: ({ signal }) => getLinks(signal), refetchOnWindowFocus: false });
}

export function useCreateLink() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createLink,
    retry: false,
    onSuccess: async () => {
      // A listing started before this write may still contain the old totals.
      await client.cancelQueries({ queryKey: linksKey });
      void client.invalidateQueries({ queryKey: linksKey });
    },
  });
}
