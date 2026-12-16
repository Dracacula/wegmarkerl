# Contributing

Wegmarkerl is a spare-time personal project, so replies can take a while and not every proposal will be merged.

## Issues

- **Bugs and feature requests:** Use the issue templates. Screenshots and exact reproduction steps help most.
- **Security issues:** Report privately via [SECURITY.md](SECURITY.md), never as a public issue.

## Pull requests

PRs are squash-merged into `main` once CI passes and they're reviewed. Before opening one:

1. Open an issue first for anything larger than a small fix.
2. Follow [AGENTS.md](AGENTS.md) (layer rules, conventions, security invariants).
3. Run `bash scripts/gate.sh` and make sure it passes.
4. Keep changes scoped and include tests for changed behavior.

### Commit messages

Changelogs are generated from commit subjects (PR squash-merge titles) using [Conventional Commits](https://www.conventionalcommits.org/):

| Prefix | Changelog section |
| :--- | :--- |
| `security:` | Security |
| `feat:` | Added |
| `fix:` | Fixed |
| `perf:` | Changed |
| `deps:` | Dependencies |
| `docs:` `ci:` `test:` `chore:` `refactor:` | omitted |

Scopes are optional (`fix(atlas): …`); mark breaking changes with `!` (`feat!: …`).

## Releasing (maintainer)

1. Preview with `scripts/changelog.sh <version> --dry-run`; run without `--dry-run` to update `CHANGELOG.md` (uses `git-cliff` or its Docker image).
2. Polish wording if needed, bump the version in `README.md`, and commit as `chore: release <version>`.
3. Tag and push: `git tag -a v<version> -m v<version> && git push origin main v<version>`.

## License

Wegmarkerl is licensed under `AGPL-3.0-only`. Contributions are submitted under the same license.
