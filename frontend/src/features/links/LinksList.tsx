import { ChartNoAxesColumn, Link2 } from "lucide-react";
import { useState } from "react";
import { Button, ButtonLink } from "../../ui";
import { CopyFallback, LinkActions } from "./LinkActions";
import type { ShortLink } from "./api";
import { formatDate } from "./dates";

export const countFormat = new Intl.NumberFormat("en");

export function EmptyLinks() {
  return (
    <div className="empty-links">
      <span aria-hidden="true" className="empty-icon"><Link2 /></span>
      <h3>No links yet</h3>
      <p>Create your first short link to start tracking clicks.</p>
      <ButtonLink href="#destination-url" variant="outline">Create a link</ButtonLink>
    </div>
  );
}

type OnAnalytics = (link: ShortLink, opener: HTMLButtonElement) => void;

function LinkRow({ link, onAnalytics }: { link: ShortLink; onAnalytics: OnAnalytics }) {
  const [copyFailed, setCopyFailed] = useState(false);
  return (
    <>
      <tr role="row">
        <td role="cell"><span className="mobile-label">Short link</span><span className="short-url">{link.shortUrl}</span></td>
        <td role="cell"><span className="mobile-label">Destination</span><span className="destination">{link.originalUrl}</span></td>
        <td role="cell"><span className="mobile-label">Clicks</span><strong className="tabular-nums">{countFormat.format(link.clickCount)}</strong></td>
        <td role="cell"><span className="mobile-label">Created (UTC)</span><time dateTime={link.createdAt}>{formatDate(link.createdAt)}</time></td>
        <td role="cell">
          <LinkActions link={link} onCopyFailure={setCopyFailed}>
            <Button variant="outline" size="icon" aria-label={`View analytics for ${link.shortCode}`}
              title="View link analytics" onClick={(event) => onAnalytics(link, event.currentTarget)}>
              <ChartNoAxesColumn aria-hidden="true" />
            </Button>
          </LinkActions>
        </td>
      </tr>
      {copyFailed && <tr className="copy-fallback-row" role="row"><td colSpan={5} role="cell"><CopyFallback link={link} /></td></tr>}
    </>
  );
}

export function LinksList({ links, onAnalytics }: {
  links: ShortLink[];
  onAnalytics: OnAnalytics;
}) {
  return (
    <table className="links-table" role="table" aria-labelledby="links-heading">
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col">Short link</th>
          <th role="columnheader" scope="col">Destination</th>
          <th role="columnheader" scope="col">Clicks</th>
          <th role="columnheader" scope="col">Created (UTC)</th>
          <th role="columnheader" scope="col">Actions</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {links.map((link) => <LinkRow key={link.shortCode} link={link} onAnalytics={onAnalytics} />)}
      </tbody>
    </table>
  );
}
