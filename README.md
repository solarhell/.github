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

## Policy

- **Schedule**: Daily `07:00–08:59` (`Asia/Shanghai`, `* 7-8 * * *`).
- **Grouping**: All `minor`, `patch`, `pin`, and `digest` updates are grouped into a single daily PR (`all non-major dependencies`).
- **Major updates**: Kept in separate PRs and labeled `major`.
- **Vulnerability alerts**: Run at any time (`schedule: ["at any time"]`) and labeled `security`.
- **Post-update options**: `gomodTidy`, `gomodUpdateImportPaths`, `pnpmDedupe`, `npmDedupe` (multi-module Go repos add `gomodTidyAll`).
- **Ignored packages**: Internal BSR generated proto stubs (`/^buf\.build\/gen\/go\/wolowork\//`, `@buf/wolowork_api.bufbuild_es`).
