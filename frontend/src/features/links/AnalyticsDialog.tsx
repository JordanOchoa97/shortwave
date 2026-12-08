import { X } from "lucide-react";
import { Component, lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { Button } from "../../ui";
import { ApiError, type LinkAnalytics, type ShortLink } from "./api";
import { formatDay } from "./dates";
import { countFormat } from "./LinksList";
import { useAnalytics } from "./queries";

const ActivityChart = lazy(() => import("./ActivityChart"));
const averageFormat = new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

class ChartErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed
      ? <p className="analytics-status" role="status">Chart unavailable. Daily counts are available below. Reload this page to try the chart again.</p>
      : this.props.children;
  }
}

function Activity({ data }: { data: LinkAnalytics }) {
  return (
    <>
      <dl className="analytics-totals">
        <div><dt>Lifetime clicks</dt><dd>{countFormat.format(data.totalClicks)}</dd></div>
        <div><dt>Clicks today</dt><dd>{countFormat.format(data.clicksToday)}</dd></div>
        <div><dt>Daily average</dt><dd>{averageFormat.format(data.dailyAverage)}</dd></div>
      </dl>
      <div className="analytics-heading">
        <h3 id="activity-heading">Last seven calendar days</h3>
        <span>UTC</span>
      </div>
      {data.dailyAverage === 0 && <p className="section-description">No clicks in this period.</p>}
      <ChartErrorBoundary>
        <div className="activity-chart" role="group" aria-label="Daily clicks bar chart">
          <Suspense fallback={null}><ActivityChart days={data.dailyClicks} /></Suspense>
        </div>
      </ChartErrorBoundary>
      <table className="activity-data" aria-label="Daily click counts in UTC">
        <thead><tr><th scope="col">Date (UTC)</th><th scope="col">Clicks</th></tr></thead>
        <tbody>
          {data.dailyClicks.map(({ date, clickCount }) => (
            <tr key={date}>
              <th scope="row"><time dateTime={date}>{formatDay(date)}</time></th>
              <td>{countFormat.format(clickCount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function AnalyticsDialog({ link, opener, dismiss }: { link: ShortLink; opener: HTMLButtonElement; dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const query = useAnalytics(link.shortCode);
  const missing = query.error instanceof ApiError && query.error.code === "NOT_FOUND";

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => {
      if (modal?.open) modal.close();
    };
  }, []);

  return (
    <dialog ref={dialog} className="analytics-dialog" aria-labelledby="analytics-title" aria-describedby="analytics-privacy"
      onClose={() => { dismiss(); opener.focus(); }}>
      <div className="analytics-header">
        <div className="min-w-0">
          <h2 id="analytics-title">Link analytics</h2>
          <p className="short-url">{link.shortUrl}</p>
        </div>
        <Button variant="outline" size="icon" aria-label="Close analytics" onClick={() => dialog.current?.close()}>
          <X aria-hidden="true" />
        </Button>
      </div>
      {query.isPending && <p className="analytics-status" role="status">Loading analytics…</p>}
      {query.data && query.isFetching && <p className="analytics-status" role="status">Refreshing analytics…</p>}
      {query.isError && (
        <div className="analytics-error">
          <p role="alert">{missing ? "This link is unavailable." : query.error.message}</p>
          {!missing && <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>Try again</Button>}
        </div>
      )}
      {query.data && !missing && <Activity data={query.data} />}
      <footer id="analytics-privacy" className="analytics-privacy">
        <p>Privacy-friendly analytics. No visitor identifiers stored.</p>
        <p>Clicks count recorded redirects. Daily activity begins when aggregation starts.</p>
      </footer>
    </dialog>
  );
}
