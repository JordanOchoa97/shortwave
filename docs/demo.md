# Demo recording plan

Target 90–120 seconds within the challenge’s 1–3 minute limit. Use a clean browser window and a dedicated local D1 state. Follow the [README setup](../README.md#quick-start) before recording.

## Prepare the local destination

In the repository, create one harmless destination page and serve it on loopback. Keep the destination and demo database under ignored `.local/` paths.

```sh
mkdir -p .local/demo-destination
printf '%s\n' '<!doctype html><html lang="en"><meta charset="utf-8"><title>Shortwave demo destination</title><h1>Shortwave demo destination</h1><p>The short link reached this local page.</p></html>' > .local/demo-destination/index.html
python3 -m http.server 8090 --bind 127.0.0.1 --directory .local/demo-destination
```

In a second terminal, create fresh demo state and run the Worker. The same terminal retains `demo_state` for both commands.

```sh
demo_state=$(mktemp -d .local/demo-d1.XXXXXX)
make migrate STATE_DIR="$demo_state"
make start STATE_DIR="$demo_state"
```

Open `http://127.0.0.1:8787/` in the clean browser and enter `http://127.0.0.1:8090/` when prompted below. Stop each local process with Ctrl+C after recording.

## Recording sequence

| Time | Show | Optional English narration |
| --- | --- | --- |
| 0:00–0:20 | Start on the empty dashboard. Enter the loopback destination, shorten it, and show the saved link and zero clicks. | “Shortwave creates and stores a short link for this local destination.” |
| 0:20–0:40 | Use the Open action. Show the destination page loading, close its tab, and show the dashboard’s updated count. | “The Worker issued a redirect, and the count refreshed when I returned.” |
| 0:40–0:55 | Submit `example.com` without a scheme and show the validation message. | “Invalid URLs get a field-level explanation.” |
| 0:55–1:10 | Navigate to `http://127.0.0.1:8787/NoLink`, provided `NoLink` differs from the generated short code. Show the 404 and use Back to Shortwave. | “An unknown code returns a genuine 404.” |
| 1:10–1:45 | Open the stored link’s analytics. Show lifetime clicks, today’s count, the average, and all seven readable UTC values. | “Shortwave stores daily totals, without visitor identifiers. These are recorded redirects.” |

Show the genuine single click and zero-count days. If you record across UTC midnight, the click will appear in the preceding day's bucket.

## Recording privacy checklist

- Use a clean browser window with no personal tabs, bookmarks, account avatars, autofill, or notifications visible.
- Capture the application area and destination page. Keep unrelated repositories, terminal history, credentials, personal URLs, and private AI sessions out of the frame.
- Play the finished recording back. Confirm its duration, all required scenes, legible text at normal size, and the absence of personal data.
- Confirm the required video format and submission channel with the original challenge instructions. [Submission checklist](submission.md)
