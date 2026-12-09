# solarhell/.github

Shared Mend Renovate configuration preset for repositories under `solarhell`, `wolotech`, `loomagent`, and `wcproto`.

## Usage

In any repository's `renovate.json` (including Vite+ repositories):

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": [
    "github>solarhell/.github"
  ]
}
```

New repositories under GitHub organizations (`wolotech`, `loomagent`, and `wcproto`) automatically receive an onboarding PR extending `github>solarhell/.github` via each org's `renovate-config` (`org-inherited-config.json`). Personal repositories under `solarhell` do not use `org-inherited-config.json` and must be updated to extend `github>solarhell/.github` manually on their onboarding PR.

## Policy

- **Schedule**: At any time (`at any time`, `Asia/Shanghai`) — open/update PRs as soon as Renovate scans an update.
- **Limits**: No PR limits (`prConcurrentLimit: 0`, `prHourlyLimit: 0`). Renovate's built-in default would cap open PRs at 10, so the 0 is explicit.
- **Grouping**: All `minor`, `patch`, `pin`, and `digest` updates are grouped into a single PR (`all non-major dependencies`).
- **Major updates**: Kept in separate PRs and labeled `major`.
- **Vite+ lockstep**: `vite-plus` and `/^@voidzero-dev\/vite-plus-/` are grouped into `vite+ packages` (`vite-plus`) with `separateMajorMinor: false` and `separateMultipleMajor: false` so core and CLI updates never split across major jumps.
- **BSR SDK**: `/^buf\.build\/gen\//` and `/^@buf\//` are grouped into a dedicated `BSR SDK` (`bsr-sdk`) PR (following BSR `master` updates without mixing into regular library bumps).
- **Go toolchain**: `golang-version` updates are separated into a dedicated `Go toolchain` (`go-version`) PR.
- **Ignored paths**: `ignorePaths` stays at preset level (preserving `:ignoreModulesAndTests` defaults plus `.mise/locks`, `third-party`, `references`, `originals`, `workbench`). Child repositories needing extra exclusions without replacing `ignorePaths` can use `packageRules` (`matchFileNames` + `enabled: false`).
- **Vulnerability alerts**: Run at any time (`schedule: ["at any time"]`) and labeled `security`.
- **Post-update options**: `gomodTidy`, `gomodUpdateImportPaths`, `pnpmDedupe`, `npmDedupe` (multi-module Go repos add `gomodTidyAll`).
