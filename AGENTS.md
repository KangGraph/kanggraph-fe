<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project guidance

- This project uses pnpm; `.nvmrc` pins Node, and `package.json` pins pnpm and defines scripts and dependencies.
- Before changing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` for the installed Next.js version. Prefer those docs over remembered conventions or skill guidance.
- For Next.js routing, data fetching, caching, or rendering decisions, consult `.agents/skills/next-best-practices/SKILL.md`. For React rendering or performance work, consult `.agents/skills/vercel-react-best-practices/SKILL.md`. For new UI or visual redesigns, consult `.agents/skills/frontend-design/SKILL.md`. For shadcn/ui components, registries, or configuration, consult `.agents/skills/shadcn/SKILL.md`.
- Keep changes aligned with the existing App Router structure and avoid adding dependencies unless needed.
- For application changes, run `pnpm run lint` and `pnpm run build`.
