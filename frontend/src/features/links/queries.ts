import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { createLink, getLinks } from "./api";

export const linksKey = ["links"] as const;

export function useLinks() {
  const client = useQueryClient();
  useEffect(() => {
    // A tab can regain focus while staying visible, such as in a separate window.
    const refresh = () => {
      void client.refetchQueries({ queryKey: linksKey, type: "active", stale: true }, { cancelRefetch: false });
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [client]);
  return useQuery({ queryKey: linksKey, queryFn: ({ signal }) => getLinks(signal), refetchOnWindowFocus: true });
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
