import { loadConfig } from './config/config.js'
import { openDatabase } from './db/connection.js'
import { createApp } from './app.js'

const config = loadConfig()
const REFRESH_EVERY_MS = 4 * 60 * 60 * 1000
const NEWS_EVERY_MS = 60 * 60 * 1000

let db
try {
  db = openDatabase(config.server.dbPath)
} catch (error) {
  if (error.code !== 'WEALTHAI_DATA_NOT_WRITABLE') throw error
  console.error(error.message)
  process.exit(1)
}
const server = createApp({ config, db })

// Closes change once a day; every four hours keeps the day's price fresh
// without hammering the free sources.
async function refreshMarketData() {
  try {
    const run = await server.refreshMarketData()
    if (run.errors.length) console.log(`Market data: ${run.updated}/${run.assets} assets updated, ${run.errors.length} error(s)`)
  } catch (error) {
    console.error('Market data refresh failed:', error.message)
  }
}
if (server.marketDataEnabled) {
  setTimeout(refreshMarketData, 5_000).unref()
  setInterval(refreshMarketData, REFRESH_EVERY_MS).unref()
}

// Once an hour, one company at most; it does nothing by day or while the
// owner has it off.
setInterval(async () => {
  try {
    const done = await server.lookUpNews()
    if (done) console.log(`News: ${done.symbol}, ${done.found} finding(s)`)
  } catch (error) {
    console.error('News lookup failed:', error.message)
  }
}, NEWS_EVERY_MS).unref()

server.listen(config.server.port, config.server.host, () => {
  console.log(`Wealthai listening on http://${config.server.host}:${config.server.port}`)
  console.log(`Database: ${config.server.dbPath}`)
})

function shutdown() {
  console.log('Shutting down Wealthai...')
  server.close(() => {
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
