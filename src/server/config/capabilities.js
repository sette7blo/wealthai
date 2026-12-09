// What the client and integrations may offer. Never includes configuration
// values: only whether an optional feature can be used.
export function getCapabilities(config) {
  return {
    marketData: config.marketData.enabled,
    adviser: Boolean(config.ai.enabled && config.ai.baseUrl && config.ai.textModel && config.ai.apiKey)
  }
}
