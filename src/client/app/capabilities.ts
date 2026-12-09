export interface Capabilities {
  marketData: boolean
  adviser: boolean
}

const NONE: Capabilities = { marketData: false, adviser: false }

// Optional features stay hidden when the server cannot be asked.
export async function loadCapabilities(): Promise<Capabilities> {
  try {
    const response = await fetch('/api/capabilities')
    if (!response.ok) return NONE
    const body = await response.json() as Partial<Capabilities>
    return { marketData: body.marketData === true, adviser: body.adviser === true }
  } catch {
    return NONE
  }
}
