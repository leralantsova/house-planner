import { formatPrice, getCatalog } from '@/lib/catalog'
import { fmtCm } from '@/lib/geometry'
import type { Item } from '@/lib/types'

/** Leader-line label from the Figma frame ("Double size bed / 10 × 20m / …"). */
export function Callout({ item }: { item: Item }) {
  const c = getCatalog(item.catalogId)
  return (
    <div className="pointer-events-none relative select-none" style={{ width: 0, height: 0 }}>
      <span className="absolute -left-[3px] -top-[3px] size-[6px] rounded-full bg-brand" />
      <span className="absolute left-0 top-0 h-px w-[96px] origin-left bg-brand" />
      <div className="absolute left-[100px] -top-[13px] w-[200px] rounded-[8px] bg-white/85 px-2 py-1.5 shadow-[0_1px_3px_rgba(0,0,0,0.08)] backdrop-blur-[8px]">
        <div data-slot="heading" className="font-display text-[14px] font-medium leading-[18px] text-foreground">{item.name ?? c.name}</div>
        <div className="mt-0.5 text-[10px] leading-[1.2] text-foreground">
          {fmtCm(item.w)} × {fmtCm(item.d)} × {fmtCm(item.h)} cm · {formatPrice(c.price)}
        </div>
        <div className="mt-1 text-[10px] leading-[1.2] text-muted-foreground">
          {c.description}
        </div>
      </div>
    </div>
  )
}
