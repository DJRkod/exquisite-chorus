// Starts fetching every icon in assets/icons once, ahead of use. Icon draws
// them as CSS mask images, which the browser fetches only when an element
// first uses one, so without this the skill picker (sign-up step 2) shows
// its 44 instrument icons a moment after its text on a first visit.
const ICON_URLS = Object.values(
  import.meta.glob<string>('../assets/icons/*.png', { eager: true, query: '?url', import: 'default' }),
)

// Held so the loaded images stay in memory.
let preloaded: HTMLImageElement[] | null = null

export function preloadIcons(): void {
  if (preloaded) return
  preloaded = ICON_URLS.map((src) => {
    const image = new Image()
    image.src = src
    return image
  })
}
