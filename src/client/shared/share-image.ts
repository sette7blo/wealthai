// Hand an image to the device's share sheet, or download it where files
// cannot be shared (most desktops). Nothing goes through the server.
export type ShareResult = 'shared' | 'downloaded' | 'cancelled'

function download(file: File): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export async function shareImage(file: File): Promise<ShareResult> {
  const payload: ShareData = { files: [file] }
  const canShare = typeof navigator.share === 'function' && (typeof navigator.canShare !== 'function' || navigator.canShare(payload))
  if (canShare) {
    try {
      await navigator.share(payload)
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    }
  }
  download(file)
  return 'downloaded'
}
