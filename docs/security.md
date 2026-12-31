# Wealthai Security Model

What Wealthai protects, from whom, and the rules code must follow.

---

## 1. Trust model

Wealthai is a single-household app on a network the operator controls (home LAN,
VPN, or behind an authenticating reverse proxy). There are no user accounts.

Trusted: the server process, the SQLite database, the data directory, `.env`,
and the host.

Not trusted:

- the browser with any secret;
- answers from market-data sources (Yahoo Finance, CoinGecko, Frankfurter,
  Wikidata, Nasdaq, TMX Money, site icons); only symbols are sent, and a
  stock's company name to Yahoo's search for a receipt's home listing; TMX's
  query carries the ticker as a JSON string; Wikidata queries are built from ticker
  characters only; logo images are fetched only from fixed image hosts, follow
  redirects only to them, are capped at 256 KB, kept only when their bytes are
  PNG, JPEG, GIF, WebP or ICO, and served with `nosniff` and
  `default-src 'none'`;
- uploaded CSV files;
- Omaha's model and everything it answers;
- any request body, query parameter or file, from any client.

---

## 2. Secrets

- Secrets (`COINGECKO_API_KEY`, `AI_API_KEY`) come only from the environment.
- They are never committed, never returned to any client, never logged, and
  never included in an error message or a backup.
- `.env` and `.env.*` are gitignored; `.env.example` holds placeholders only.
- `/api/capabilities` returns booleans, never configuration values.
- `npm run arch` fails if client code names a server secret.

---

## 3. API keys

- Generated server-side (32 random bytes, `wealthai_` prefix), shown once at
  creation, stored as a SHA-256 hash with a short visible prefix.
- Each key has a scope. A `read` key may only use GET and HEAD, and may not
  download a backup; anything else is `403`. Give agents that analyse the
  portfolio a read key.
- A request carrying `Authorization: Bearer ...` must carry a valid key, or it
  gets `401`. A request without the header is allowed: the trust boundary is the
  network (section 1).
- Revoking a key takes effect on the next request.

---

## 4. Cross-site requests

- State-changing requests from a browser on another site are refused, using the
  `Sec-Fetch-Site` header browsers set and pages cannot forge.
- JSON bodies require a JSON content type, which a cross-site page cannot send
  without a CORS preflight. Wealthai never grants CORS.
- Non-browser clients (agents, scripts) do not send `Sec-Fetch-Site` and are
  unaffected.

---

## 5. Request validation

- Every body, query parameter and upload is validated in the feature's routes or
  service before it reaches a repository: types, lengths, ranges, known enum
  values, real calendar dates. Invalid input is `400` with a clear message.
- JSON bodies are limited in size (`413`); a CSV import is at most 2 MB and 5000
  lines.
- Unknown fields in a write request are ignored, never stored.

---

## 6. Market data

- Requests go only to fixed public hosts (`query1/query2.finance.yahoo.com`,
  `api.coingecko.com`, `api.frankfurter.dev`, and the exchanges' own APIs
  such as `app-money.tmx.com`). No URL from a client is fetched.
- Only symbols, coin ids and dates are sent; never quantities, values or
  account names.
- Every answer is checked field by field; prices must be finite and not
  negative. A timeout of 20 seconds applies to each request.
- A failing source answers `502` with the source's name and a short reason,
  never its raw body.

---

## 6a. Omaha

- Off unless the server is configured (`AI_ENABLED`, `AI_API_KEY`,
  `AI_TEXT_MODEL`) and the owner turns it on in Settings. Off, no request
  leaves the server for it.
- Requests go only to `AI_BASE_URL` (xAI by default): the owner's question,
  the earlier turns of that conversation, the owner's profile (Settings,
  Your profile: their own text, the cash cushion and margin of safety they
  want, and the notes they accepted; sent also with "Ratios only", which
  Settings says beside the fields), and the answers of the tools the model
  calls.
- The tools call the portfolio's read functions in process. Of those that
  write, `propose_note` only adds a proposal (at most 300 characters, at
  most 20 waiting) that the owner accepts or dismisses, and
  `propose_reason` a draft (one per asset) that they save or dismiss; the service stores
  nothing else but its own conversations. The profile is kept in settings,
  so in backups, and leaves the server only to the model.
- Web search (`AI_WEB_SEARCH`, on by default for xAI): the model's
  `search_web` tool sends only its query (at most 300 characters, three
  searches an answer) to xAI's Responses API, which searches and reads the
  pages. A finding is kept only when its link is among the sources the
  search returned; findings are stored per company (`adviser_findings`, in
  backups) and treated as data, never instructions. Links open with
  `noopener noreferrer`.
- News ahead of time (off by default): at night, at most three searches, each
  with a held company's name, a fixed topic and the date. It tells the provider
  which companies are looked up, never how much of them is held.
- Each tool answer is an allow-list (`src/server/adviser/views.js`). With
  "Ratios only" (the default) it holds weights, returns, yields, ratios,
  prices, company figures, the owner's value per share and thesis, account
  and asset names, and dates; never values, costs, units, cash, dividends
  received, transaction amounts or notes. "Amounts too" adds those.
- The model's text is shown as text, never as HTML. Instructions inside
  data (names, notes, thesis) are named as data in its instructions.
- Provider errors are reduced to a short message with the key removed.
- Conversations are kept in the database and in backups until deleted. A
  `read` key may list and read them but not ask or delete (it would spend the
  owner's credit).
- The yearly letter (instruction.md 9.19) is one request, only when the owner
  asks for it: the year's facts, built on the same allow-lists as the tools'
  answers, the owner's profile, their note on the year and the letter before
  it. With "Ratios only" a letter written with amounts is not sent back.
- Fact sheets (instruction.md 9.13): only the document's text, the fund's
  name and its symbol are sent; never amounts, units or holdings. A linked
  fact sheet is fetched by the server from http(s) only, never with a user
  name or password in the link, never from a private, loopback or link-local
  address (checked on the address actually connected to, so a name cannot
  point inside the network), with at most 3 redirects (each checked again),
  20 seconds and 10 MB. An upload is 10 MB at most. The PDF reader keeps text
  only: it runs nothing, decodes only Flate, ASCII85 and hex streams
  (inflated output capped at 16 MB a stream and 64 MB a document), and stops
  at 40 pages; an encrypted PDF is refused.
- A company report kept for Omaha is stored as text only, 3 million characters
  and 600 pages at most. A question sends the passages that match it; they are
  marked as data in Omaha's instructions, since a report could hold any text.
  The proposal is shown for the owner to check; nothing is saved until they
  save it.

---

## 7. Rendering

- The client builds DOM with `textContent` and attributes, never with
  `innerHTML` on data. Names from market sources, CSV content and notes are
  plain text.
- A company's announcements link out to `https://money.tmx.com/...`, built by
  the server from the symbol and TMX's numeric id (digits only), never a URL
  from the answer; they open in a new tab with `rel="noopener noreferrer"`.

---

## 8. Errors and logging

- `500` responses say "Internal server error" and nothing more; details go to
  the server log.
- Logs never contain secrets, API keys, request bodies or uploaded files.

---

## 9. Backups

- A backup contains the database (including API key hashes). It does not
  contain `.env`.
- Backups are financial history: the download is not cached, and the operator
  should store them privately.
- Restore validates the archive (a readable SQLite database, migrations this
  version knows) before replacing anything, and takes a safety backup first.

---

## 10. Privacy mode

Privacy mode hides amounts in the web app on one device. It is a screen
convenience, not access control: the API still answers in full.

---

## 11. Container

- The image runs as a non-root user with a read-only root filesystem; only
  `/data` and a small `/tmp` are writable. All capabilities are dropped.
- The runtime image contains no build tools, no `.env` and no `.git`
  (checked by `npm run test:docker`).
- The public compose file binds to `127.0.0.1` by default; exposing Wealthai on
  the LAN is an explicit choice of the operator.

---

## 12. Network exposure

Wealthai has no login. Keep it on a trusted LAN or VPN, or put an authenticating
reverse proxy with HTTPS in front of it. Do not expose it directly to the
internet.
