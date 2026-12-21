// Minimal stand-in for Tremor's Tooltip, on the app's Radix tooltip.
import type { ReactNode } from "react"
import { Tooltip as Root, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

export function Tooltip({ content, children, triggerAsChild }: { content: ReactNode; children: ReactNode; triggerAsChild?: boolean }) {
  return (
    <Root>
      <TooltipTrigger asChild={triggerAsChild}>{children}</TooltipTrigger>
      <TooltipContent>{content}</TooltipContent>
    </Root>
  )
}
