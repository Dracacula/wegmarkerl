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

## License

Wegmarkerl is licensed under AGPL-3.0-only. By contributing, you agree that your contribution is licensed the same way.
