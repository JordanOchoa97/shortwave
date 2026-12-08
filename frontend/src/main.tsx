import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

type Probe = { shortUrl: string; clickCount: number; pythonVersion: string };

function App() {
  const [probe, setProbe] = useState<Probe>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function loadProbe() {
      try {
        const response = await fetch("/api/probe", { signal: controller.signal });
        if (!response.ok) throw new Error("Worker request failed");
        setProbe(await response.json());
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void loadProbe();
    return () => controller.abort();
  }, []);

  return (
    <main>
      <h1>Shortwave compatibility probe</h1>
      {error && <p role="alert">Could not reach the local Worker.</p>}
      {!probe && !error && <p role="status">Loading the Worker response…</p>}
      {probe && (
        <>
          <p>The Python {probe.pythonVersion} Worker read {probe.clickCount} clicks from D1.</p>
          <a href={probe.shortUrl}>Open the fixture short link</a>
        </>
      )}
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");
createRoot(root).render(<App />);
