// Runs inside the image without extra packages or disclosure of configuration.
try {
  const port = process.env.WEALTHAI_PORT || '3193'
  const response = await fetch(`http://127.0.0.1:${port}/api/capabilities`, {
    signal: AbortSignal.timeout(4000)
  })
  if (!response.ok) throw new Error('Unavailable')
  const capabilities = await response.json()
  if (typeof capabilities.marketData !== 'boolean') {
    throw new Error('Unexpected response')
  }
} catch {
  console.error('Wealthai health check failed.')
  process.exitCode = 1
}
