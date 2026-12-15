# Contributing

Thanks for looking. Wegmarkerl is a personal project that I share as-is, so please keep expectations relaxed: answers can take a while, and not every idea will land.

## Issues

- **Bugs and ideas:** open an issue using one of the templates. Screenshots and exact steps help most.
- **Security problems:** report them privately, as described in [SECURITY.md](SECURITY.md), never as an issue.

## Pull requests

Pull requests are welcome. Once CI is green and I've reviewed the change, it's squash-merged into `main` and ships with the next release.

Before opening one:

1. For anything bigger than a small fix, open an issue first so we can agree on the approach.
2. Follow [AGENTS.md](AGENTS.md): layer rules, conventions, and the security rules that must not regress.
3. Run `bash scripts/gate.sh`. It must pass.
4. Keep the change focused, with tests for the behaviour you change.

### Commit messages

The changelog is generated from commit messages (the squash-merge title of a PR), so use a short [conventional commit](https://www.conventionalcommits.org/) subject:

| Prefix | Changelog section |
|---|---|
| `security:` | Security |
| `feat:` | Added |
| `fix:` | Fixed |
| `perf:` | Changed |
| `deps:` | Dependencies |
| `docs:` `ci:` `test:` `chore:` `refactor:` | not listed |

A scope is optional: `fix(atlas): …`. Mark breaking changes with `!`, as in `feat!: …`.

## Releasing (maintainer)

1. `scripts/changelog.sh 0.1.3 --dry-run` previews the section; without `--dry-run` it adds it to `CHANGELOG.md` under `[Unreleased]`. It uses `git-cliff`, or its Docker image if that isn't installed.
2. Edit the wording if needed, bump the version in the README, commit as `chore: release 0.1.3`.
3. Tag and push: `git tag -a v0.1.3 -m v0.1.3 && git push origin main v0.1.3`. The tag builds the image and the release page from that section.

## License

Wegmarkerl is licensed under AGPL-3.0-only. By contributing, you agree that your contribution is licensed the same way.
