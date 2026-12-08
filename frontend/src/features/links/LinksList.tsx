import { Link2 } from "lucide-react";
import { ButtonLink } from "../../ui";
import { LinkActions } from "./LinkActions";
import type { ShortLink } from "./api";

export const countFormat = new Intl.NumberFormat("en");
const dateFormat = new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric" });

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

export function LinksList({ links }: { links: ShortLink[] }) {
  return (
    <table className="links-table" role="table" aria-labelledby="links-heading">
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col">Short link</th>
          <th role="columnheader" scope="col">Destination</th>
          <th role="columnheader" scope="col">Clicks</th>
          <th role="columnheader" scope="col">Created</th>
          <th role="columnheader" scope="col">Actions</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {links.map((link) => (
          <tr key={link.shortCode} role="row">
            <td role="cell"><span className="mobile-label">Short link</span><span className="short-url">{link.shortUrl}</span></td>
            <td role="cell"><span className="mobile-label">Destination</span><span className="destination">{link.originalUrl}</span></td>
            <td role="cell"><span className="mobile-label">Clicks</span><strong className="tabular-nums">{countFormat.format(link.clickCount)}</strong></td>
            <td role="cell"><span className="mobile-label">Created</span><time dateTime={link.createdAt}>{dateFormat.format(new Date(link.createdAt))}</time></td>
            <td role="cell"><LinkActions link={link} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
