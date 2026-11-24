# KangGraph frontend

The frontend runs on port 3000 and calls the Nest API directly (default `http://localhost:3001/api/v1`). Copy `.env.example` to `.env.local` to override `NEXT_PUBLIC_API_BASE_URL`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Authentication uses same-site HttpOnly cookies. Never put provider API keys in frontend environment variables.
