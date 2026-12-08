function parseBoolean(value, fallback = false) {
  if (value === undefined || value === '') return fallback
  return value.toLowerCase() === 'true'
}

function parsePort(value, fallback) {
  if (!value) return fallback
  const port = Number.parseInt(value, 10)
  // 0 asks the OS for a free port (used by tests).
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('WEALTHAI_PORT must be a valid port number')
  }
  return port
}

export function loadConfig(env = process.env) {
  const dataDir = env.WEALTHAI_DATA_DIR || './data'

  return {
    version: env.WEALTHAI_VERSION || 'dev',

    server: {
      host: env.WEALTHAI_HOST || '0.0.0.0',
      port: parsePort(env.WEALTHAI_PORT, 3193),
      dataDir,
      dbPath: env.WEALTHAI_DB_PATH || `${dataDir}/wealthai.db`
    },

    // Prices and exchange rates come from public sources (docs/configuration.md 2).
    marketData: {
      enabled: parseBoolean(env.MARKET_DATA_ENABLED, true),
      coingeckoApiKey: env.COINGECKO_API_KEY || ''
    }
  }
}
