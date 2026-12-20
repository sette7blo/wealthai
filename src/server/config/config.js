function hostOf(url) {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === '') return fallback
  return value.toLowerCase() === 'true'
}

const EFFORTS = new Set(['low', 'medium', 'high'])

function parseEffort(value) {
  const effort = String(value ?? '').trim().toLowerCase()
  return EFFORTS.has(effort) ? effort : null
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
    },

    // Omaha: any OpenAI-compatible chat endpoint with tool calls; off
    // unless switched on here and in Settings (docs/configuration.md).
    ai: {
      enabled: parseBoolean(env.AI_ENABLED, false),
      baseUrl: (env.AI_BASE_URL || 'https://api.x.ai/v1').trim(),
      apiKey: env.AI_API_KEY || '',
      textModel: (env.AI_TEXT_MODEL || '').trim(),
      reasoningEffort: parseEffort(env.AI_REASONING_EFFORT),
      // Omaha's web search uses xAI's Responses API: on by default for xAI,
      // off for any other provider unless set.
      webSearch: parseBoolean(env.AI_WEB_SEARCH, /(^|\.)x\.ai$/.test(hostOf(env.AI_BASE_URL || 'https://api.x.ai/v1')))
    }
  }
}
