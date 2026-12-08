import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button, ButtonLink, Input } from "../../ui";
import type { ShortLink } from "./api";

export function CopyFallback({ link }: { link: ShortLink }) {
  const message = useId();
  return (
    <div className="copy-fallback">
      <p id={message} role="status">Couldn’t copy. Select the short URL to copy it manually.</p>
      <Input className="manual-copy" aria-label={`Short URL to copy for ${link.shortCode}`} aria-describedby={message}
        value={link.shortUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
    </div>
  );
}

export function LinkActions({ link, labeled = false, children, onCopyFailure }: {
  link: ShortLink;
  labeled?: boolean;
  children?: ReactNode;
  onCopyFailure?: (failed: boolean) => void;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const size = labeled ? "default" : "icon";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.shortUrl);
      setState("copied");
      onCopyFailure?.(false);
    } catch {
      setState("failed");
      onCopyFailure?.(true);
    }
  }

  return (
    <div className="link-actions">
      <div className="copy-buttons flex gap-2">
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
      <p role="status" className={state === "copied" ? "copy-feedback" : "sr-only"}>
        {state === "copied" && "Copied"}
      </p>
      {state === "failed" && !onCopyFailure && <CopyFallback link={link} />}
    </div>
  );
}
