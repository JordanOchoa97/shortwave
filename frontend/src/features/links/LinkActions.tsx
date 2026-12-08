import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, ButtonLink, Input } from "../../ui";
import type { ShortLink } from "./api";

export function LinkActions({ link, labeled = false, children }: { link: ShortLink; labeled?: boolean; children?: ReactNode }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const size = labeled ? "default" : "icon";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.shortUrl);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="link-actions">
      <div className="flex gap-2">
        <Button
          variant="outline" size={size} title="Copy short link"
          aria-label={`Copy short link ${link.shortCode}`} onClick={() => void copy()}
        >
          {state === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {labeled && "Copy"}
        </Button>
        <ButtonLink
          variant="outline" size={size} title="Open short link in a new tab"
          aria-label={`Open short link ${link.shortCode} in a new tab`}
          href={link.shortUrl} target="_blank" rel="noopener noreferrer"
        >
          <ArrowUpRight aria-hidden="true" />{labeled && "Open"}
        </ButtonLink>
        {children}
      </div>
      <p role="status" className={state === "idle" ? "sr-only" : `copy-feedback ${state}`}>
        {state === "copied" && "Copied"}
        {state === "failed" && "Couldn’t copy. Select the short URL to copy it manually."}
      </p>
      {state === "failed" && (
        <Input className="manual-copy" aria-label={`Short URL to copy for ${link.shortCode}`} value={link.shortUrl}
          readOnly onFocus={(event) => event.currentTarget.select()} />
      )}
    </div>
  );
}
