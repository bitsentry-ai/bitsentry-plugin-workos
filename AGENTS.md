# WorkOS plugin

`@bitsentry/plugin-workos` calls the WorkOS management API from BitSentry Desktop runbooks and incident workflows. People run these actions against production identity systems, so validation, confirmation, and error reporting fail closed.

## Hard stops

- Requests go only to `https://api.workos.com` with `redirect: "manual"`, and a 3xx answer is a failure. Never make the base URL configurable or follow redirects.
- `api_get` is a read action, so it refuses paths that return secrets or end sessions (`API_GET_REFUSED_PREFIXES` in `src/escape-hatch.ts`). Add to that list when WorkOS adds such an endpoint.
- Never log, return, or include `apiKey` in any error message, summary, or thrown exception.
- Never add plaintext password fields to user actions. Passwords do not belong in runbooks.
- Every delete action (and `api_request` with method `DELETE`) requires `confirm: true`. Refuse before any network call otherwise.
- Read-only actions (`GET`) have `riskLevel: "read"`; all mutating actions have `riskLevel: "write"`.
- Validate all inputs, path parameters, and `api_get`/`api_request` paths before calling `fetch`. Refuse `.` and `..` path segments, protocol prefixes, duplicate slashes, and `?` or `#` in paths.
- The only runtime dependency is `@bitsentry/plugin-sdk`, imported at runtime only through its zod-free subpaths (`/http`, `/parsers`, `/runtime`); the package root is type-only outside tests. Send requests with plain `fetch`, never SDK `fetchJson`, which uses `redirect: "error"` and retries.
- Tests stub `globalThis.fetch`. Never call the real WorkOS API from tests.

## Verify

CI (`ci.yml`, `knip.yml`):

```sh
pnpm install --frozen-lockfile && pnpm run format && pnpm run lint && pnpm test && pnpm run build && pnpm pack --dry-run && pnpm knip
```

## Commits and PRs

- `change-guardrails.yml` checks the PR title and every commit subject: lowercase `type(scope): description`, the description starting with `a-z` and using only `a-z`, `0-9`, spaces and `. ( ) / _ -`. Example: `fix: validate organization membership role fields`.
- Never push to `main`. Branch from the latest `origin/main` and open a draft PR only when asked.
- Push a `v*` tag or run `release.yml` only when asked. Bump `version` in `package.json` and the `src/plugin.ts` descriptor together.
- No `Co-Authored-By` lines or AI attribution. Do not request reviewers or assign anyone.
