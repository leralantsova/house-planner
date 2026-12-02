// Hand-drawn catalogue illustrations (114 x 117, centred, no card background).
const files = import.meta.glob('../../assets/catalog/*.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>

const ART: Record<string, string> = {}
for (const [path, svg] of Object.entries(files)) {
  const id = path.split('/').pop()!.replace('.svg', '')
  ART[id] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

export const catalogArt = (id: string): string | undefined => ART[id]
