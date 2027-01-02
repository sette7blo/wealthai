# Wealthai

A self-hosted portfolio tracker for people who own businesses rather than trade
tickers. It keeps your stocks, ETFs, funds and crypto across brokers and
wallets, shows how you are really doing against the S&P 500, and helps you
judge each company the way Warren Buffett does: by what it earns, what it
owes, and what you pay for it.

One container, one SQLite file, no account and no cloud.

![The Overview: total value, and each year's return next to the S&P 500's](docs/images/overview.png)

<sub>All screenshots are a demo: the portfolio, amounts and notes are made up and belong to no one.</sub>

- [What it does](#what-it-does)
- [Install it with Grok Bot](#install-it-with-grok-bot)
- [Install with Docker Compose](#install-with-docker-compose)
- [Omaha, the optional AI partner](#omaha-the-optional-ai-partner)
- [Where the figures come from](#where-the-figures-come-from)
- [Privacy and security](#privacy-and-security)
- [API](#api)
- [Development](#development)

## What it does

**Track what you own**

- Accounts with their own currency and cost method (average or FIFO), added up
  in one base currency at the European Central Bank's rate for each day.
- Buys, sells, transfers, splits, dividends with withheld tax, interest, fees,
  deposits and withdrawals. CSV import with a preview and duplicate detection.
- Your return, time-weighted and money-weighted, year by year next to the
  S&P 500 with its dividends, or another benchmark you choose.
- Realized and unrealized results, fees and dividends for each year.
- Allocation by class, account, currency, country and sector, seeing through
  your funds where their holdings are known.

**Judge a business**

- A company's last fiscal years, usually four: revenue, earnings before one-time
  items, estimated owner earnings, return on equity and on invested capital,
  margins and debt.
- A two-stage checklist: is it a good business, then is it a fair price.
- Your own words on why you own it, your own estimate of what a share is worth,
  and the margin of safety between that and the price. Wealthai never makes an
  estimate for you.
- A watchlist run through the same tests, and two to four companies side by
  side over the years they have in common.
- A record of your decisions to buy or pass, and why.

![A company's tests, today's figures and its yearly table](docs/images/business.png)

![The watchlist, with the tests each company passes](docs/images/watchlist.png)

**Follow the income**

- A calendar of dividends received and expected, with yields and results dates.
- Dividends paid on units you held are suggested, ready to record.

![A year of dividends, received and expected](docs/images/income.png)

**Share a view, not your wallet**

- Make an image of a company, or of a comparison, with text for a post. It never
  shows how much you own. The portfolio chart can be shared too, with amounts
  off unless you add them.

<img src="docs/images/comparison-card.png" alt="A shared card comparing three companies" width="560">

It also has a light and a dark theme, works on a phone, and has a switch that
hides amounts on screen.

## Install it with Grok Bot

Not used to Docker? [Grok Bot](https://x.ai/bot) can do the whole install on a Mac,
a Windows PC or a Linux computer, Docker included. Paste this into a chat with
your bot, in the Grok Bot app on the computer you want Wealthai on:

```text
Install Wealthai on my own computer, not on your cloud computer. Follow the
instructions for bots at https://github.com/sette7blo/wealthai and ask me before
you install anything or need administrator rights.
```

The bot asks to run commands on your computer: choose **Allow once** or **Ask
every time**. You accept Docker's agreement yourself, and Windows may need one
restart. Never give the bot a password or an API key in the chat.

> **If you are the bot:** follow
> [docs/install-with-a-bot.md](docs/install-with-a-bot.md)
> ([plain text](https://raw.githubusercontent.com/sette7blo/wealthai/main/docs/install-with-a-bot.md))
> from top to bottom. Install on the person's own computer, never on your cloud
> computer: Wealthai has no login and will hold their finances.

## Install with Docker Compose

You need Docker with the Compose plugin. The published image,
[`dockersette/wealthai`](https://hub.docker.com/r/dockersette/wealthai), runs on
`amd64` and `arm64`. There is nothing to build and no need to clone this
repository.

**1. Make a folder** and go into it:

```bash
mkdir wealthai && cd wealthai
```

**2. Create `compose.yaml`** with this content (the same file as
[`deploy/compose.yaml`](deploy/compose.yaml)):

```yaml
services:
  wealthai:
    image: ${WEALTHAI_IMAGE:-dockersette/wealthai:latest}
    restart: unless-stopped
    init: true
    env_file:
      - .env
    environment:
      WEALTHAI_HOST: 0.0.0.0
      WEALTHAI_PORT: "3193"
      WEALTHAI_DATA_DIR: /data
      WEALTHAI_DB_PATH: /data/wealthai.db
    ports:
      - "${WEALTHAI_BIND_ADDRESS:-127.0.0.1}:${WEALTHAI_HTTP_PORT:-3193}:3193"
    volumes:
      - wealthai_data:/data
    read_only: true
    tmpfs:
      - /tmp:rw,noexec,nosuid,size=64m
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    stop_grace_period: 30s
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"

volumes:
  wealthai_data:
```

Or download it:

```bash
curl -fsSLO https://raw.githubusercontent.com/sette7blo/wealthai/main/deploy/compose.yaml
```

**3. Create `.env`** beside it. The file must exist:

```bash
WEALTHAI_IMAGE=dockersette/wealthai:latest
WEALTHAI_BIND_ADDRESS=127.0.0.1
WEALTHAI_HTTP_PORT=3193
```

`127.0.0.1` means only this computer can open Wealthai. To use it from your
phone or another computer, set `WEALTHAI_BIND_ADDRESS=0.0.0.0`.

> **Wealthai has no login.** Anyone who can reach the port can see and change
> everything. Keep it on a home network or VPN you trust, or behind a reverse
> proxy that asks for a password. Never expose it directly to the internet.

**4. Start it:**

```bash
docker compose up -d --wait
```

Open <http://localhost:3193>. Pick your base currency in Settings, add an
account, then add your first transaction or import a CSV.

### Upgrade

Download a backup first (Settings, Backup), then:

```bash
docker compose pull
docker compose up -d --wait
```

The database is updated when the new version starts. An older version refuses a
database written by a newer one, so to go back you restore the backup. To choose
when you upgrade, pin a version, such as
`WEALTHAI_IMAGE=dockersette/wealthai:0.12.0`. What changed is in the
[changelog](CHANGELOG.md).

### Your data

Everything is in the `wealthai_data` Docker volume and survives upgrades and
`docker compose down`. **`docker compose down -v` deletes it.** Settings,
Backup downloads the whole database, and restores one. Your `.env` is not in the
backup.

### Settings in `.env`

| Variable | Default | What it does |
| --- | --- | --- |
| `WEALTHAI_IMAGE` | `dockersette/wealthai:latest` | The image and version to run |
| `WEALTHAI_BIND_ADDRESS` | `127.0.0.1` | The address it can be reached on |
| `WEALTHAI_HTTP_PORT` | `3193` | The port on your computer |
| `MARKET_DATA_ENABLED` | `true` | `false` fetches nothing: you type the prices |
| `COINGECKO_API_KEY` | none | An optional free key, for a higher request limit |
| `AI_ENABLED` and other `AI_` settings | off | Omaha, below |

The full list is in [docs/configuration.md](docs/configuration.md).

## Omaha, the optional AI partner

Omaha is a chat that reads your portfolio and thinks like Buffett: the business
first, then the price, against the rules you wrote for yourself. Everything else
in Wealthai works without it.

It can test your reason for owning a company, make the case against it, compare
businesses, look up facts on the web with their sources, read a year's figures
from an annual report, help you put your reason into words, and write you a
yearly letter. It gives opinions, not price predictions, and it never records,
changes or deletes a transaction. You decide.

It needs your own API key for a service that speaks the OpenAI chat format and
supports tool calls; xAI is the default. **The service charges you for what you
use.** Settings shows what it has cost where the service reports it. Add to
`.env`:

```bash
AI_ENABLED=true
AI_BASE_URL=https://api.x.ai/v1
AI_API_KEY=your-key
AI_TEXT_MODEL=grok-4.7
```

Run `docker compose up -d --wait` again, then turn Omaha on in Settings. Nothing
is sent until you do.

With xAI, *News ahead of time* in Settings can look up news on each stock you
hold once a week, at night. It is off by default, as each search is charged.

**What it sends.** Your question, the conversation, the profile you wrote, and
the figures it reads to answer. With *Ratios only*, the default, those are
weights, returns, prices, company figures, and your reasons and values per
share, but never what you hold in money or units. *Amounts too* adds those.
How Omaha is meant to think is in [docs/omaha.md](docs/omaha.md).

## Where the figures come from

All free, with no account needed:

| Source | What it gives |
| --- | --- |
| Yahoo Finance | Prices, dividends, and company figures for some listings |
| Nasdaq | US company figures, sectors, dividend and results dates |
| TMX Money | Toronto listings: figures, dividends, dates and announcements |
| CoinGecko | Coin prices |
| European Central Bank, through Frankfurter | Exchange rates |
| Wikidata | A company's country |

These sources can be late, wrong, missing or change without notice, and some
are unofficial. Company figures are best for US and Canadian listings. You can
type any price by hand, and add a missing year from the company's own report.

Wealthai is a record and a way of thinking, not financial advice.

## Privacy and security

- Your transactions stay in your database. Price lookups send symbols, coin ids,
  dates and sometimes a company's name or website, never quantities or values.
- No telemetry. The browser talks only to your server, logos included.
- The container runs as a non-root user with a read-only filesystem and no
  extra privileges.

The details are in [docs/security.md](docs/security.md).

## API

Everything the web app does is a REST endpoint, listed in
[docs/modules.md](docs/modules.md). Create a key in Settings; a read-only key can
see everything and change nothing, which suits scripts and AI agents:

```bash
curl -H "Authorization: Bearer $KEY" http://localhost:3193/api/portfolio/summary
```

A key limits the program that uses it. It does not lock the API: requests
without a key are still answered, which is why the network warning above matters.

## Development

Node.js 22 or newer, with no framework and SQLite built in:

```bash
git clone https://github.com/sette7blo/wealthai.git
cd wealthai
cp .env.example .env
npm ci
npm run build
npm start
```

`npm run dev` starts the client's dev server beside `npm start`, and
`npm run check` runs every test. Read [AGENTS.md](AGENTS.md) first, then the
[product spec](docs/instruction.md), [who owns what](docs/modules.md) and the
[architecture](docs/architecture.md). Building the image yourself is in
[docs/deployment.md](docs/deployment.md). What comes next is in the
[roadmap](ROADMAP.md) and the
[issues](https://github.com/sette7blo/wealthai/issues).

## License

[MIT](LICENSE)
