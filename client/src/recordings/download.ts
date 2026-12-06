/**
 * Saves the file at `url` under `fileName`. A cross-origin link ignores
 * `download`, so the file is fetched and saved from memory; if that fails,
 * it opens in a new tab instead.
 */
export async function saveFromUrl(url: string, fileName: string): Promise<void> {
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const blob = URL.createObjectURL(await response.blob())
    const a = document.createElement('a')
    a.href = blob
    a.download = fileName
    a.click()
    URL.revokeObjectURL(blob)
  } catch {
    window.open(url, '_blank', 'noopener')
  }
}
