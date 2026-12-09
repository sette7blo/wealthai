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

Prices are fetched at startup, every four hours, when an asset is added and when
a transaction is recorded. Sources: Yahoo Finance (stocks, ETFs, funds; an
unofficial endpoint that can change), CoinGecko (coins), and ECB reference rates
through the Frankfurter API. A stock's country comes from Wikidata and its
sector from Nasdaq's public company profile, looked up once per stock.
Dividends come with Yahoo's prices; pay dates, upcoming dividends and earnings
dates come weekly from TMX Money (TSX listings) and Nasdaq (US listings),
both keyless, and so do company figures, monthly; nothing needs configuring. Logos
are fetched once by the server (site icons through Google's favicon service,
coin images from CoinGecko) and kept in the database.
