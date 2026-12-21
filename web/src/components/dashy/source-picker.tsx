// Data-source pills for a chat: only the picked databases show; + Tambah adds one, x removes it.
// None picked means Claude may use every connection.
import { DatabaseIcon, PlusIcon, XIcon } from "lucide-react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useT } from "@/lib/i18n"
import type { Connection } from "@/lib/types"
import { cn } from "@/lib/utils"

export function SourcePicker({
  conns,
  picked,
  onChange,
  compact,
}: {
  conns: Connection[]
  picked: string[]
  onChange: (ids: string[]) => void
  compact?: boolean
}) {
  const t = useT()
  const rest = conns.filter((c) => !picked.includes(c.id))
  const pill = cn("inline-flex items-center gap-1.5 rounded-full border", compact ? "h-7 text-xs" : "h-8 text-sm")
  const ghost = cn(pill, "text-muted-foreground hover:text-foreground hover:bg-accent border-dashed px-3 transition-colors")
  return (
    <>
      {picked.map((id) => {
        const c = conns.find((x) => x.id === id)
        if (!c) return null
        return (
          <span key={id} className={cn(pill, "bg-primary/5 border-primary/30 max-w-56 pr-1 pl-3")}>
            <DatabaseIcon className="size-3.5 shrink-0" />
            <span className="truncate">{c.name}</span>
            <button
              type="button"
              onClick={() => onChange(picked.filter((x) => x !== id))}
              className="text-muted-foreground hover:bg-accent hover:text-foreground rounded-full p-1"
              aria-label={t(`Lepas ${c.name}`, `Remove ${c.name}`)}
            >
              <XIcon className="size-3" />
            </button>
          </span>
        )
      })}
      {conns.length ? (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className={ghost} title={picked.length ? undefined : t("Tanpa pilihan, semua database boleh dipakai", "With none picked, every database may be used")}>
              <PlusIcon className="size-3.5" /> {t("Tambah", "Add")}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-1">
            <div className="text-muted-foreground px-2 py-1.5 text-xs font-medium">
              {picked.length ? t("Tambah sumber data", "Add a data source") : t("Pakai sumber data tertentu", "Use a specific data source")}
            </div>
            {rest.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onChange([...picked, c.id])}
                className="hover:bg-accent flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
              >
                <DatabaseIcon className="text-muted-foreground size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="text-muted-foreground text-xs">{c.summary.database}</span>
              </button>
            ))}
            {!rest.length ? <p className="text-muted-foreground px-2 py-1.5 text-sm">{t("Semua sumber sudah dipilih.", "Every source is already picked.")}</p> : null}
            <a href="#koneksi" className="text-muted-foreground hover:bg-accent hover:text-foreground mt-1 flex items-center gap-2 rounded-md border-t px-2 py-1.5 text-sm">
              <PlusIcon className="size-4" /> {t("Hubungkan database baru", "Connect a new database")}
            </a>
          </PopoverContent>
        </Popover>
      ) : (
        <a href="#koneksi" className={ghost}>
          <PlusIcon className="size-3.5" /> {t("Tambah sumber data", "Add a data source")}
        </a>
      )}
    </>
  )
}
