import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * One flat card: a single hairline border, title row and content on the same
 * surface (Midday-style). Replaces ReUI's stacked frame, where the header sat on
 * a tinted rail and the content on a second raised panel.
 *
 * The old props (spacing, dense, variant, stacked) are still accepted so call
 * sites keep compiling; the card looks the same whatever they say.
 */
type FrameProps = React.ComponentProps<"div"> & {
  spacing?: "xs" | "sm" | "default" | "lg"
  dense?: boolean
  variant?: "default" | "inverse" | "ghost"
  stacked?: boolean
}

function Frame({ className, spacing: _spacing, dense: _dense, variant: _variant, stacked: _stacked, ...props }: FrameProps) {
  return (
    <div
      className={cn("bg-card text-card-foreground relative flex flex-col overflow-hidden rounded-lg border", className)}
      data-slot="frame"
      {...props}
    />
  )
}

function FramePanel({ className, fit, ...props }: React.ComponentProps<"div"> & { fit?: boolean }) {
  return (
    <div
      className={cn(
        "relative px-4 pt-2 pb-4",
        !fit && "grow",
        // Flush content (tables, lists) gets a hairline under the title row instead of padding.
        "[&.p-0:not(:first-child)]:border-t",
        className
      )}
      data-slot="frame-panel"
      {...props}
    />
  )
}

function FrameHeader({ className, ...props }: React.ComponentProps<"header">) {
  return <header className={cn("flex flex-col gap-0.5 px-4 pt-3.5 pb-1.5", className)} data-slot="frame-panel-header" {...props} />
}

function FrameTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("text-sm font-medium", className)} data-slot="frame-panel-title" {...props} />
}

function FrameDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("text-muted-foreground text-sm", className)} data-slot="frame-panel-description" {...props} />
}

function FrameFooter({ className, ...props }: React.ComponentProps<"footer">) {
  return <footer className={cn("flex flex-col gap-1 border-t px-4 py-2.5", className)} data-slot="frame-panel-footer" {...props} />
}

export { Frame, FramePanel, FrameHeader, FrameTitle, FrameDescription, FrameFooter }
