# KangGraph frontend

The frontend runs on port 3000 and calls the Nest API directly (default `http://localhost:3001/api/v1`). Copy `.env.example` to `.env.local` to override `NEXT_PUBLIC_API_BASE_URL`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Authentication uses same-site HttpOnly cookies. Never put provider API keys in frontend environment variables.

## Fly.io deployment

Pushes to `main` deploy the `kanggraph-fe` app in Singapore (`sin`) using Fly.io. Configure the GitHub Actions repository secret `FLY_API_TOKEN` with a Fly API token before enabling deployments. One-time setup: create the Fly app named `kanggraph-fe` in `sin` (for example, `fly apps create kanggraph-fe`). The workflow does not create Fly resources or deploy on pull requests.
