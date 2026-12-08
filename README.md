# Wealthai

A portfolio tracker on your own server: stocks, ETFs, funds and crypto across
brokers, exchanges and wallets, with average cost or FIFO, realized and
unrealized results, fees, dividends, allocation and a REST API that scripts and
agents can use. No login and no cloud: data stays in your SQLite database.

> Wealthai is in early development; see the [roadmap](ROADMAP.md).

**Three tracks (do not mix them):**

| Track | What you do |
|-------|-------------|
| **Install / self-host** | Empty folder + the two files below -> published Docker image |
| **Develop** | Git clone -> `npm start` (no Docker required) |
| **Ship** | Version tag -> CI publishes `dockersette/wealthai` |

---

## Install (Docker Compose)

Create an empty directory with two files. No Node.js and no git checkout.

**compose.yaml**: copy [`deploy/compose.yaml`](deploy/compose.yaml).

**.env**

```bash
# Pin a release instead of latest for controlled upgrades, e.g.
# WEALTHAI_IMAGE=dockersette/wealthai:0.1
WEALTHAI_IMAGE=dockersette/wealthai:latest
WEALTHAI_BIND_ADDRESS=127.0.0.1
WEALTHAI_HTTP_PORT=3193
```

Then:

```bash
chmod 600 .env
docker compose pull
docker compose up -d --wait
```

Open `http://localhost:3193`. Data lives in the `wealthai_data` volume and
survives upgrades (`docker compose pull && docker compose up -d --wait`).

Wealthai has no login: keep it on a trusted LAN or VPN, or behind an
authenticating reverse proxy. See [security](docs/security.md) and
[configuration](docs/configuration.md).

## What it does

- Accounts with their own currency and cost method (average or FIFO), added
  together on the overview.
- Assets found at Yahoo Finance (stocks, ETFs, funds) or CoinGecko (coins), or
  described and priced by hand.
- Buys, sells, transfers, splits, staking rewards, dividends with withheld tax,
  interest, fees, deposits and withdrawals; CSV import with a preview and
  duplicate detection.
- Holdings, average cost, unrealized and realized results, fees, dividends and
  income, in one base currency at ECB rates of each day.
- Allocation by asset class, account, currency, country and sector; a price
  chart per asset.
- Privacy mode hides amounts on screen. Read-only API keys for agents.

Prices come from free public sources, which can be late or change; any price
can be set by hand. Wealthai tracks, it does not advise.

## API

Every action in the web app is a REST endpoint, listed in
[docs/modules.md](docs/modules.md). Create a key in Settings and send it as
`Authorization: Bearer wealthai_...`. A read-only key can see everything and
change nothing:

```bash
curl -H "Authorization: Bearer $KEY" http://localhost:3193/api/portfolio/summary
```

---

## Develop from source

```bash
git clone https://github.com/sette7blo/wealthai.git
cd wealthai
cp .env.example .env
npm ci
npm run check
npm start
```

`npm run dev` starts the Vite dev server with the API proxied to `npm start`.

Before working on the code, read [AGENTS.md](AGENTS.md). The product spec is
[docs/instruction.md](docs/instruction.md); ownership is in
[docs/modules.md](docs/modules.md); boundaries in
[docs/architecture.md](docs/architecture.md).

---

## Roadmap

Direction and order: [ROADMAP.md](ROADMAP.md). Work items:
[GitHub issues](https://github.com/sette7blo/wealthai/issues).

## Publish

CI (`.github/workflows/docker.yml`) runs `npm run check`, smoke-tests the image,
and pushes multi-arch images to `dockersette/wealthai`: `latest` from `main`,
semver tags from `vX.Y.Z` tags, which also create a GitHub Release from
`CHANGELOG.md`.

## License

MIT
