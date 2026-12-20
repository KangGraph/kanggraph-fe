# KangGraph frontend

Next.js app for the KangGraph chat interface. It runs on port 3000 and proxies browser requests from `/api/v1/*` to the Nest API.

## Local development

Use the Node version in [.nvmrc](.nvmrc) and the pnpm version pinned in [package.json](package.json):

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`API_PROXY_TARGET` overrides the proxy target, which defaults to `http://localhost:3001`. `NEXT_PUBLIC_API_BASE_URL` overrides the `/api/v1` base URL used by the client. The [Dockerfile](Dockerfile) sets the proxy target to `https://kanggraph-be.fly.dev`, keeping session cookies same-origin in the browser.

Authentication uses same-site HttpOnly cookies. Never put provider API keys in frontend environment variables.

## Health and production proxy

- `GET /healthz` is an unauthenticated liveness endpoint that returns `{"ok":true}` with `Cache-Control: no-store`. It does not check the API, database, or providers. `fly.toml` checks this path every 15 seconds.
- Browser API calls remain same-origin at `/api/v1`. Next rewrites `/api/v1/:path*` to `${API_PROXY_TARGET}/api/v1/:path*`. The production Docker build bakes `NEXT_PUBLIC_API_BASE_URL=/api/v1` and `API_PROXY_TARGET=https://kanggraph-be.fly.dev`, so `/api/v1/healthz` reaches the backend's `/api/v1/healthz` through the frontend origin.
- Responses stream through the rewrite. `next.config.ts` raises `experimental.proxyTimeout` to 300000 ms because Next otherwise times out proxied requests after 30 seconds while document RAG can take longer. The runtime Docker image copies `next.config.ts` so `next start` loads that value. The backend's document answer stream sends `Cache-Control: private, no-store, no-transform` to avoid proxy compression buffering.
- A `429` from the chat stream or other chat API calls displays a fixed quota message instead of the upstream body text. The client sends one request and does not automatically retry; regenerating remains a manual action.

## Demo readiness and manual approval gates

Readiness in this branch:

- Health liveness, the Fly check, the same-origin `/api/v1` path, and the streaming timeout are configured and locally verifiable with a stub backend.
- The document-chat upload disclosure and default 24-hour retention copy are unchanged. Document chat remains opt-in and requires explicit consent before upload.
- No prebuilt corpus is added, seeded, or needed by this frontend; the document library starts empty and PDFs must be uploaded by consenting users.

Manual approval gates (not performed or verified by this branch):

- **Provider spending caps:** configure and approve spending caps for the LLM, parsing, and embedding providers before opening the demo. This branch did not inspect or change provider billing settings.
- **Approved deployment:** obtain explicit human approval before merging or deploying. Pushing to `main` triggers the Fly.io workflow and requires the `FLY_API_TOKEN` secret; no deployment, secret change, or live Fly verification was performed here.
- **No prebuilt corpus:** confirm that launching the demo without a prebuilt corpus is the approved scope. The frontend bundles or seeds none.

## Document upload limits

Roll out the private worker first, then the API migration and API, then the frontend. The authenticated `/api/v1/documents/config` response supplies the limits and remaining daily allowances. The demo defaults to 5 MiB and 50 pages per PDF, 5 active PDFs, 10 uploads and 100 pages per user per UTC day, and 24-hour retention. Deleting a PDF frees an active slot but does not restore daily allowances. Remaining counts refresh on successful upload or reload. Ordinary chat attachments are unaffected.

## Fly.io deployment

Pushes to `main` deploy the `kanggraph-fe` app in Singapore (`sin`) via the [deploy workflow](.github/workflows/deploy.yml). One-time setup:

1. Create the Fly app named `kanggraph-fe` (for example, `fly apps create kanggraph-fe`). [fly.toml](fly.toml) sets `primary_region = "sin"`.
2. Add the `FLY_API_TOKEN` GitHub Actions repository secret with a Fly API token.

The workflow does not create Fly resources or deploy pull requests.
