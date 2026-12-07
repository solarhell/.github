# solarhell/.github

Shared Mend Renovate configuration preset for repositories under `solarhell`, `wolotech`, `loomagent`, and `wcproto`.

## Usage

In any repository's `renovate.json`:

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": [
    "github>solarhell/.github"
  ]
}
```

For Vite+ repositories (`vite-plus` + `@voidzero-dev/vite-plus-core` catalog alias):

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": [
    "github>solarhell/.github",
    "group:vitePlus"
  ]
}
```

New repositories under `solarhell`, `wolotech`, `loomagent`, and `wcproto` automatically receive an onboarding PR extending `github>solarhell/.github` via each account/org's `renovate-config` (`org-inherited-config.json`).

## Policy

- **Schedule**: At any time (`at any time`, `Asia/Shanghai`) — open/update PRs as soon as Renovate scans an update.
- **Limits**: No PR limits (`prConcurrentLimit: 0`, `prHourlyLimit: 0`). Renovate's built-in default would cap open PRs at 10, so the 0 is explicit.
- **Grouping**: All `minor`, `patch`, `pin`, and `digest` updates are grouped into a single PR (`all non-major dependencies`).
- **Major updates**: Kept in separate PRs and labeled `major`.
- **Vite+ lockstep**: `monorepo:vite-plus` stays grouped into `Vite+ packages` even across major jumps (`separateMajorMinor: false`, `separateMultipleMajor: false`).
- **Ignored paths**: Preserves `:ignoreModulesAndTests` defaults plus `**/third-party/**`, `**/references/**`, `**/originals/**`, `**/workbench/**`.
- **Vulnerability alerts**: Run at any time (`schedule: ["at any time"]`) and labeled `security`.
- **Post-update options**: `gomodTidy`, `gomodUpdateImportPaths`, `pnpmDedupe`, `npmDedupe` (multi-module Go repos add `gomodTidyAll`).
- **Ignored packages**: Internal BSR generated proto stubs (`/^buf\.build\/gen\/go\/wolowork\//`, `@buf/wolowork_api.bufbuild_es`).
