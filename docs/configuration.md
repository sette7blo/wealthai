# Wealthai Configuration

Configuration comes from the environment (a `.env` file next to the compose
file). Everything has a default; an empty `.env` works.

| Variable | Default | Meaning |
| --- | --- | --- |
| `WEALTHAI_HOST` | `0.0.0.0` | Address the server listens on. |
| `WEALTHAI_PORT` | `3193` | Port the server listens on. |
| `WEALTHAI_DATA_DIR` | `./data` | Database, backups and safety backups. |
| `WEALTHAI_DB_PATH` | `<data>/wealthai.db` | Explicit database path. |

## Install (deploy/compose.yaml only)

| Variable | Default | Meaning |
| --- | --- | --- |
| `WEALTHAI_IMAGE` | `dockersette/wealthai:latest` | Image to run; pin a version for controlled upgrades. |
| `WEALTHAI_BIND_ADDRESS` | `127.0.0.1` | Host address to publish on. `0.0.0.0` makes it reachable on the LAN. |
| `WEALTHAI_HTTP_PORT` | `3193` | Host port. |

## Market data

| Variable | Default | Meaning |
| --- | --- | --- |
| `MARKET_DATA_ENABLED` | `true` | Fetch prices and exchange rates. `false` keeps Wealthai offline: assets are added and priced by hand, and totals in other currencies than the base stay unknown. |
| `COINGECKO_API_KEY` | empty | Optional free CoinGecko demo key, sent as `x-cg-demo-api-key`. Raises the request limit; history is still at most a year. |

## Omaha

| Variable | Default | Meaning |
| --- | --- | --- |
| `AI_ENABLED` | `false` | Master switch for Omaha. |
| `AI_BASE_URL` | `https://api.x.ai/v1` | Any OpenAI-compatible chat completions endpoint that streams and calls tools. |
| `AI_API_KEY` | empty | Secret, sent as a Bearer token to `AI_BASE_URL` only. |
| `AI_TEXT_MODEL` | empty | The chat model, for example `grok-4.7`. |
| `AI_REASONING_EFFORT` | empty | `low`, `medium` or `high` for a reasoning model; empty for the provider's default. |
| `AI_WEB_SEARCH` | `true` for xAI, else `false` | Lets Omaha search the web through xAI's Responses API (`/v1/responses`, tool `web_search`; xAI charges per search and for the pages it reads, so a search takes two steps at most, at low effort when `AI_REASONING_EFFORT` is set). Only the search query is sent. Set `false` to turn it off. |

Omaha is available when `AI_ENABLED=true` and a key and model are set; it
is then turned on, and told whether it may see amounts, in Settings. Off,
nothing is sent and every other feature works the same. What it sends is in
`docs/security.md` (Omaha).

Prices are fetched at startup, every four hours, when an asset is added and when
a transaction is recorded. Sources: Yahoo Finance (stocks, ETFs, funds; an
unofficial endpoint that can change), CoinGecko (coins), and ECB reference rates
through the Frankfurter API. A stock's country comes from Wikidata and its
sector from Nasdaq's public company profile, looked up once per stock.
Dividends come with Yahoo's prices; pay dates, upcoming dividends and earnings
dates come weekly from TMX Money (TSX listings) and Nasdaq (US listings),
both keyless, and so do company figures, monthly; a stock's own announcements
come from TMX Money when its page is opened, kept six hours; nothing needs
configuring. Logos
are fetched once by the server (site icons through Google's favicon service,
coin images from CoinGecko) and kept in the database.
