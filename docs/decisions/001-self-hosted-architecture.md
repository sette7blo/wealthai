# ADR 001: Self-hosted, API-first architecture

## Status

Accepted

## Context

Wealthai tracks a personal portfolio: accounts, trades, prices and the results
they add up to. It is the third app of a family (Setrai for training, Platai for
food) that share one way of building: a small Node server, SQLite, a vanilla
TypeScript client, Docker, and agents that read and act through the same API as
the web app.

Portfolio data is sensitive. Hosted trackers hold it on someone else's servers
and lock the analysis inside their product.

## Decision

- One container, one SQLite file in a mounted data folder, no login. It is meant
  for a home network or behind the owner's own reverse proxy.
- Node with `node:sqlite` and no runtime dependencies; a Vite-built TypeScript
  client with no framework.
- Every action in the web app is a documented REST endpoint. Scripts and agents
  use the same endpoints with an API key; a read-only key can never change data.
- Market data comes from free public sources behind swappable providers, and
  only symbols leave the server, never amounts.
- AI (the Adviser) is optional, comes later, and reads the same API.

## Consequences

- There are no private routes to keep in step with a second API.
- Free price sources can be late, wrong or change shape; every provider checks
  what it gets, failures are reported per asset, and any price can be set by hand.
- Without login, exposing Wealthai to the internet needs the owner's own
  authentication in front of it (docs/security.md).
