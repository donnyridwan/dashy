import { useEffect, useState } from "react"
import {
  ChevronRightIcon,
  DatabaseIcon,
  LayoutDashboardIcon,
  MonitorIcon,
  MoonIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SunIcon,
  TrashIcon,
} from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar"
import type { App, DashboardSummary } from "@/lib/types"
import { cn } from "@/lib/utils"

const TONES = ["bg-chart-1", "bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-2"]

export type Theme = "light" | "dark" | "system"

export type TreeAction =
  | { kind: "new-app"; name: string }
  | { kind: "rename-app"; id: string; name: string }
  | { kind: "delete-app"; id: string }
  | { kind: "rename-dash"; id: string; name: string }
  | { kind: "delete-dash"; id: string }

interface Props {
  mode: "live" | "demo"
  apps: App[]
  dashboards: DashboardSummary[]
  connections: number
  route: string
  currentDash: string | null
  theme: Theme
  onTheme: (t: Theme) => void
  onAction: (a: TreeAction) => Promise<void>
  /** bumped by the page to open the "App baru" dialog from outside the sidebar */
  newAppSignal?: number
}

export function AppSidebar({ mode, apps, dashboards, connections, route, currentDash, theme, onTheme, onAction, newAppSignal = 0 }: Props) {
  const { setOpenMobile, isMobile } = useSidebar()
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [q, setQ] = useState("")
  const [naming, setNaming] = useState<null | { kind: "new-app" | "rename-app" | "rename-dash"; id?: string; value: string }>(null)
  const [deleting, setDeleting] = useState<null | { kind: "delete-app" | "delete-dash"; id: string; name: string }>(null)
  const [busy, setBusy] = useState(false)

  // the app of the open dashboard is always expanded
  useEffect(() => {
    const a = dashboards.find((d) => d.id === currentDash)?.app_id
    if (a) setOpen((o) => ({ ...o, [a]: true }))
  }, [currentDash, dashboards])

  const close = () => isMobile && setOpenMobile(false)

  useEffect(() => {
    if (newAppSignal) void createApp()
  }, [newAppSignal])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        if (isMobile) setOpenMobile(true)
        setTimeout(() => document.getElementById("dash-search")?.focus(), 50)
      }
    }
    addEventListener("keydown", on)
    return () => removeEventListener("keydown", on)
  }, [isMobile, setOpenMobile])
  const query = q.trim().toLowerCase()
  const visible = apps
    .map((a, ai) => ({
      a,
      tone: TONES[ai % TONES.length],
      ds: dashboards.filter((d) => d.app_id === a.id && (!query || d.title.toLowerCase().includes(query) || a.name.toLowerCase().includes(query))),
    }))
    .filter((x) => !query || x.ds.length || x.a.name.toLowerCase().includes(query))

  // a new app is created straight away with a free placeholder name; rename it from its menu
  async function createApp() {
    if (busy) return
    const names = new Set(apps.map((a) => a.name.toLowerCase()))
    let name = "App baru"
    for (let i = 2; names.has(name.toLowerCase()); i++) name = `App baru ${i}`
    setBusy(true)
    try {
      await onAction({ kind: "new-app", name })
    } catch {
      /* the page already showed the error */
    } finally {
      setBusy(false)
    }
  }

  async function submitName() {
    if (!naming) return
    const v = naming.value.trim()
    if (!v) return
    setBusy(true)
    try {
      if (naming.kind === "new-app") await onAction({ kind: "new-app", name: v })
      if (naming.kind === "rename-app") await onAction({ kind: "rename-app", id: naming.id!, name: v })
      if (naming.kind === "rename-dash") await onAction({ kind: "rename-dash", id: naming.id!, name: v })
      setNaming(null)
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!deleting) return
    setBusy(true)
    try {
      await onAction({ kind: deleting.kind, id: deleting.id })
      setDeleting(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sidebar variant="floating">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <a href="#" onClick={close}>
                <span className="bg-foreground text-background flex size-8 items-center justify-center rounded-lg text-sm font-semibold">D</span>
                <span className="grid min-w-0 flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-semibold">Dashy</span>
                  <span className="text-sidebar-foreground/70 truncate text-xs">{mode === "live" ? "Workspace Donny" : "Demo · data contoh"}</span>
                </span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="relative">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <SidebarInput
            id="dash-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQ("")}
            placeholder="Cari dashboard…"
            className="bg-background h-8 pr-10 pl-8 shadow-xs"
            aria-label="Cari dashboard"
          />
          <Kbd className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2">⌘K</Kbd>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Apps</SidebarGroupLabel>
          <SidebarGroupAction type="button" title="App baru" onClick={() => void createApp()}>
            <PlusIcon aria-hidden="true" />
            <span className="sr-only">App baru</span>
          </SidebarGroupAction>
          <SidebarGroupContent>
            <SidebarMenu>
              {visible.map(({ a, ds, tone }) => {
                const isOpen = query ? true : open[a.id] !== false
                return (
                  <SidebarMenuItem key={a.id}>
                    <SidebarMenuButton aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [a.id]: !isOpen }))}>
                      <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold text-white", tone)}>{a.name.trim()[0]?.toUpperCase()}</span>
                      <span className="truncate font-medium">{a.name}</span>
                      <ChevronRightIcon className={cn("ml-auto transition-transform", isOpen && "rotate-90")} />
                    </SidebarMenuButton>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <SidebarMenuAction showOnHover aria-label={`Aksi untuk ${a.name}`}>
                          <MoreHorizontalIcon />
                        </SidebarMenuAction>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent side="right" align="start" className="w-48">
                        <DropdownMenuGroup>
                          <DropdownMenuItem asChild>
                            <a href={`#baru/${a.id}`} onClick={close}>
                              <PlusIcon /> Dashboard baru
                            </a>
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setNaming({ kind: "rename-app", id: a.id, value: a.name })}>
                            <PencilIcon /> Ganti nama
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setDeleting({ kind: "delete-app", id: a.id, name: a.name })}>
                          <TrashIcon /> Hapus app
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    {isOpen ? (
                      <SidebarMenuSub>
                        {ds.map((d) => (
                          <SidebarMenuSubItem key={d.id} className="group/dash relative">
                            <SidebarMenuSubButton asChild isActive={d.id === currentDash} className="pr-7">
                              <a href={`#d/${d.id}`} onClick={close}>
                                <span className="truncate">{d.title}</span>
                              </a>
                            </SidebarMenuSubButton>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  aria-label={`Aksi untuk ${d.title}`}
                                  className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[state=open]:bg-sidebar-accent absolute top-1/2 right-1 flex size-5 -translate-y-1/2 items-center justify-center rounded-md opacity-100 md:opacity-0 md:group-focus-within/dash:opacity-100 md:group-hover/dash:opacity-100 md:data-[state=open]:opacity-100 [&>svg]:size-4"
                                >
                                  <MoreHorizontalIcon />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent side="right" align="start" className="w-44">
                                <DropdownMenuItem onSelect={() => setNaming({ kind: "rename-dash", id: d.id, value: d.title })}>
                                  <PencilIcon /> Ganti nama
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem variant="destructive" onSelect={() => setDeleting({ kind: "delete-dash", id: d.id, name: d.title })}>
                                  <TrashIcon /> Hapus dashboard
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </SidebarMenuSubItem>
                        ))}
                        <SidebarMenuSubItem>
                          <SidebarMenuSubButton asChild isActive={route === "baru/" + a.id} className="text-muted-foreground">
                            <a href={`#baru/${a.id}`} onClick={close}>
                              <PlusIcon /> <span>{ds.length ? "Dashboard baru" : "Buat dashboard pertama"}</span>
                            </a>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      </SidebarMenuSub>
                    ) : null}
                  </SidebarMenuItem>
                )
              })}
              {!apps.length ? (
                <SidebarMenuItem>
                  <SidebarMenuButton onClick={() => void createApp()} className="text-muted-foreground">
                    <PlusIcon /> <span>Buat app pertama</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : null}
              {query && !visible.length ? <p className="text-muted-foreground px-2 py-1.5 text-xs">Tidak ada yang cocok.</p> : null}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu className="gap-0.5">
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="sm" isActive={route === "koneksi"} className="text-sidebar-foreground/80">
              <a href="#koneksi" onClick={close}>
                <DatabaseIcon /> <span>Koneksi data</span>
              </a>
            </SidebarMenuButton>
            {connections ? <SidebarMenuBadge>{connections}</SidebarMenuBadge> : null}
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton size="sm" className="text-sidebar-foreground/80" onClick={() => onTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <SunIcon /> : <MoonIcon />} <span>{theme === "dark" ? "Mode terang" : "Mode gelap"}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarSeparator className="mx-0" />
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="aria-expanded:bg-sidebar-accent">
                  <Avatar>
                    <AvatarFallback>DR</AvatarFallback>
                  </Avatar>
                  <span className="grid min-w-0 flex-1 text-left leading-tight">
                    <span className="truncate text-sm font-medium">Donny Ridwan</span>
                    <span className="text-sidebar-foreground/70 truncate text-xs">{mode === "live" ? "Mode live" : "Mode demo"}</span>
                  </span>
                  <MoreHorizontalIcon className="ml-auto opacity-60" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side={isMobile ? "top" : "right"} align="end" className="w-52">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Tema</DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuGroup>
                  {(
                    [
                      ["light", "Terang", SunIcon],
                      ["dark", "Gelap", MoonIcon],
                      ["system", "Ikuti sistem", MonitorIcon],
                    ] as const
                  ).map(([v, label, Icon]) => (
                    <DropdownMenuItem key={v} onSelect={() => onTheme(v)} className={cn(theme === v && "bg-accent")}>
                      <Icon /> {label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <a href="#koneksi" onClick={close}>
                    <LayoutDashboardIcon /> Koneksi data
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <Dialog open={!!naming} onOpenChange={(o) => !o && setNaming(null)}>
        <DialogContent className="sm:max-w-md">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submitName()
            }}
            className="grid gap-4"
          >
            <DialogHeader>
              <DialogTitle>{naming?.kind === "new-app" ? "App baru" : naming?.kind === "rename-app" ? "Ganti nama app" : "Ganti nama dashboard"}</DialogTitle>
              <DialogDescription>
                {naming?.kind === "new-app" ? "App mengelompokkan beberapa dashboard, misalnya per bisnis atau per tim." : "Nama baru langsung tersimpan."}
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="nm">Nama</FieldLabel>
              <Input
                id="nm"
                autoFocus
                value={naming?.value ?? ""}
                onChange={(e) => setNaming((n) => (n ? { ...n, value: e.target.value } : n))}
                placeholder={naming?.kind === "new-app" ? "mis. Toko Online" : "Nama"}
                maxLength={120}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNaming(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={busy || !naming?.value.trim()}>
                {naming?.kind === "new-app" ? "Buat app" : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.kind === "delete-app"
                ? "App ini dan semua dashboard di dalamnya akan dihapus. Database kamu tidak tersentuh."
                : "Dashboard dan riwayat versinya akan dihapus. Database kamu tidak tersentuh."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                void confirmDelete()
              }}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sidebar>
  )
}

