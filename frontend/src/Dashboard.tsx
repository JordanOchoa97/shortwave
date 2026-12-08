import { CalendarDays, CircleAlert, Link2, MousePointer2, RotateCw } from "lucide-react";
import { useState } from "react";
import { Button, Card } from "./ui";
import { AnalyticsDialog } from "./features/links/AnalyticsDialog";
import type { ShortLink } from "./features/links/api";
import { CreateLink } from "./features/links/CreateLink";
import { countFormat, EmptyLinks, LinksList } from "./features/links/LinksList";
import { useLinks } from "./features/links/queries";

function Metrics({ links, clicks, today, loading }: { links?: number; clicks?: number; today?: number; loading: boolean }) {
  const metrics = [
    { label: "Total links", value: links, Icon: Link2 },
    { label: "Total clicks", value: clicks, Icon: MousePointer2 },
    { label: "Clicks today", value: today, Icon: CalendarDays, timezone: "UTC" },
  ];
  return (
    <dl className="metrics" aria-label="Link summary" aria-busy={loading}>
      {metrics.map(({ label, value, Icon, timezone }) => (
        <div className="sw-card metric" key={label}>
          <dt><span className="metric-icon" aria-hidden="true"><Icon /></span>{label}{timezone && <small>{timezone}</small>}</dt>
          <dd>
            {value !== undefined
              ? countFormat.format(value)
              : loading ? <span aria-hidden="true" className="skeleton metric-skeleton" /> : <><span aria-hidden="true">—</span><span className="sr-only">Unavailable</span></>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Dashboard() {
  const query = useLinks();
  const data = query.data;
  const [selection, setSelection] = useState<{ link: ShortLink; opener: HTMLButtonElement }>();
  return (
    <>
      <header className="topbar">
        <div className="page-shell topbar-inner">
          <div className="wordmark"><span className="brand-mark" aria-hidden="true"><Link2 /></span>shortwave</div>
          <span className="topbar-label">Link management</span>
        </div>
      </header>
      <main className="page-shell dashboard">
        <div className="intro">
          <h1>Your links.</h1>
          <p>Shorter links. Clearer insights.</p>
        </div>
        <Metrics links={data?.summary.totalLinks} clicks={data?.summary.totalClicks} today={data?.summary.clicksToday} loading={query.isPending} />
        <CreateLink />
        <Card className="links-card" aria-labelledby="links-heading">
          <div className="links-heading">
            <h2 id="links-heading">All links</h2>
            <p role="status" className="refresh-status">{data && query.isFetching ? "Refreshing…" : ""}</p>
          </div>
          {query.isPending && <p className="list-loading" role="status">Loading links…</p>}
          {query.isError && (
            <div className="list-error">
              <CircleAlert aria-hidden="true" />
              <div role="alert">
                <strong>{data ? "Couldn’t refresh links" : "Couldn’t load your links"}</strong>
                <p>{query.error.message}</p>
              </div>
              <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
                <RotateCw aria-hidden="true" /> Try again
              </Button>
            </div>
          )}
          {data && (data.links.length > 0
            ? <LinksList links={data.links} onAnalytics={(link, opener) => setSelection({ link, opener })} />
            : <EmptyLinks />)}
        </Card>
      </main>
      <footer className="page-shell site-footer">Shortwave <span aria-hidden="true">·</span> Make every link count.</footer>
      {selection && <AnalyticsDialog {...selection} dismiss={() => setSelection(undefined)} />}
    </>
  );
}
