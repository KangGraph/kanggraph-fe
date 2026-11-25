# KangGraph frontend

The frontend runs on port 3000 and proxies browser API requests from `/api/v1` to the Nest API. The proxy target defaults to `http://localhost:3001`; set `API_PROXY_TARGET` to override it. Fly's Docker build targets `https://kanggraph-be.fly.dev`, keeping session cookies same-origin in the browser.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Authentication uses same-site HttpOnly cookies. Never put provider API keys in frontend environment variables.

## Fly.io deployment

Pushes to `main` deploy the `kanggraph-fe` app in Singapore (`sin`) using Fly.io. Configure the GitHub Actions repository secret `FLY_API_TOKEN` with a Fly API token before enabling deployments. One-time setup: create the Fly app named `kanggraph-fe` in `sin` (for example, `fly apps create kanggraph-fe`). The workflow does not create Fly resources or deploy on pull requests.
