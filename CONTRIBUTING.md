# Workflow

## Branches

- `develop` — main working branch, always kept in a working/deployable state.
- `main` — production. Only `develop` merges into it, when you're ready to deploy.
- Everything else is a short-lived branch off `develop`, named by what it does:
  - `feature/<name>` — new functionality
  - `fix/<name>` — bug fix
  - `chore/<name>` — tooling, deps, config, docs

## Making a change

1. Branch off `develop`: `git checkout -b feature/avatar-upload develop`
2. Commit as you go, in small logical commits.
3. Push and open a PR into `develop`. CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs `npm run build` on every push/PR — don't merge if it's red.
4. Merge (squash or regular), delete the branch.
5. To release, merge/PR `develop` → `main`, then deploy from `main`.

## Supabase migrations

- Live in `supabase/migrations/`, named `<UTC timestamp>_<description>.sql`, applied in filename order.
- Prefer idempotent SQL (`if not exists`, `on conflict do update`, `drop ... if exists` before `create`) so a migration is safe to re-run if a previous attempt partially failed.
- Apply to the linked project with the Supabase CLI:
  ```
  supabase login          # once, needs your Supabase access token
  supabase link --project-ref pgvzmnjfjefvzzdyyfxn   # already linked in supabase/.temp, re-run if needed
  supabase db push         # applies any migrations not yet on the remote DB
  supabase migration list  # shows local vs. remote migration status
  ```
- This sandbox has no network access to the Supabase CLI, so migration pushes have to be run from your own machine after pulling.
