// Hand a file, an image (with a post's text) or a PDF, to the device's share
// sheet, or download it where files cannot be shared (most desktops). Nothing
// goes through the server.
export type ShareResult = 'shared' | 'downloaded' | 'cancelled'

function download(file: File): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

// With text, the share sheet carries it too, for the post.
export async function shareFile(file: File, text?: string): Promise<ShareResult> {
  const payload: ShareData = text ? { files: [file], text } : { files: [file] }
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
