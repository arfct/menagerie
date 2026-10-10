# CLAUDE.md

This repo follows the Artifact Primer: https://github.com/arfct/ops/tree/main/primer

- Standards (style, commits, branches): https://github.com/arfct/ops/blob/main/primer/standards.md
- Work tracking: GitHub Issues in this repo — https://github.com/arfct/ops/blob/main/primer/issues.md
- Bugs: https://github.com/arfct/ops/blob/main/primer/bugs.md · Deployment: https://github.com/arfct/ops/blob/main/primer/deployment.md
- Agent conventions and boundaries: https://github.com/arfct/ops/blob/main/primer/agents.md

## This repo

Menagerie (menagerie.fyi): keep things, make lists, share them. A product Worker (`worker/`: API, web UI, MCP server) and a render origin (`render/`) on Cloudflare, with the OpenAPI document in `spec/` generating types, validation, and the MCP tool list, and renderers in `renderers/`. The plans in `plans/` hold every decision; read `plans/00-summary.md` first and the plan a task names. Run with `npm install && npm run dev` (plus `npm run dev -w render`); check with `npm run typecheck && npm run lint && npm test`; deploys run automatically when a push to `main` passes CI (`docs/deploy.md`); deploy by hand only when Actions can't, migrating first as that doc says. Name the organization "Artifact" everywhere except legal pages. The Worker, database, and buckets keep the name `collections`; renaming them would create new ones. Commit on a branch; open or merge a PR only when asked.
