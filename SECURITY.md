# Security policy

## Supported versions

Wegmarkerl is a spare-time project. Security fixes go into the newest release only, so please stay on the latest `ghcr.io/…/wegmarkerl` image or tag.

## Reporting a vulnerability

**Please don't open a public issue for security problems.** Report them privately instead:

1. Open the repository's **Security** tab.
2. Click **Report a vulnerability**.

Only you and the maintainer can see that report.

Please include:

- the Wegmarkerl version (shown in Admin Settings, or the image tag)
- how it's deployed (the provided Docker Compose file or something else, and the reverse proxy if there is one)
- steps to reproduce it, and what an attacker gains (for example another user's trips, admin rights, or server-side requests)

You can expect an answer within about a week. Once a fix is released, the advisory is published with credit to you, unless you'd rather stay anonymous.

## Scope

In scope:

- anything that lets someone see or change data they shouldn't: other users' trips, share links beyond their scope, attachments, admin settings
- authentication, sessions, invitations and the first-admin setup token
- requests the server makes on someone's behalf (SSRF), and upload handling

Out of scope:

- deployments that ignore the README, for example exposing port 8080 without HTTPS or trusting forwarded headers from any network
- rate limits that a self-hoster has raised on purpose
- vulnerabilities in third-party providers (OSRM, Photon, Open-Meteo, Google) themselves

The README's *Security notes* section lists known trade-offs, such as share links being stored as-is in the database.
