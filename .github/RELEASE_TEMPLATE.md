Self-hosted travel planner. Setup and configuration: see the [README](https://github.com/{{REPOSITORY}}#setup).

## Install or update

```yaml
image: ghcr.io/{{IMAGE}}:{{VERSION}}
```

```bash
docker compose pull && docker compose up -d
```

Back up the database and uploads volume before updating; migrations run automatically and downgrades aren't supported.

**Android:** install [wegmarkerl-{{VERSION}}.apk](https://github.com/{{REPOSITORY}}/releases/download/v{{VERSION}}/wegmarkerl-{{VERSION}}.apk). It works without a server; installed apps offer the update themselves.

## Changes in {{VERSION}}

{{CHANGES}}
