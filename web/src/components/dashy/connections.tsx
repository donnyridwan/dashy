import { useState } from "react"
import { ChevronDownIcon, DatabaseIcon, PencilIcon, PlugIcon, TrashIcon } from "lucide-react"

import { Badge } from "@/components/reui/badge"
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
import { Button } from "@/components/ui/button"
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame"
import { IconTile } from "@/components/reui/icon-tile"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import type { Backend, NewConnection } from "@/lib/api"
import { useT } from "@/lib/i18n"
import type { Connection } from "@/lib/types"

const CATALOG = [
  { kind: "postgres", name: "Postgres", desc: ["Database Postgres apa pun yang bisa diakses dari internet", "Any Postgres database reachable from the internet"], on: true },
  { kind: "supabase", name: "Supabase", desc: ["Database Postgres di project Supabase", "The Postgres database of a Supabase project"], on: true },
  { kind: "neon", name: "Neon", desc: ["Database Postgres di project Neon", "The Postgres database of a Neon project"], on: true },
  { kind: "mysql", name: "MySQL", desc: ["MySQL atau MariaDB", "MySQL or MariaDB"], on: false },
  { kind: "bigquery", name: "BigQuery", desc: ["Gudang data Google", "Google's data warehouse"], on: false },
  { kind: "csv", name: "CSV / Excel", desc: ["Unggah file sebagai tabel", "Upload a file as a table"], on: false },
] as const
const LABEL: Record<string, string> = { postgres: "Postgres", supabase: "Supabase", neon: "Neon" }
const HINT: Record<string, [string, string]> = {
  supabase: [
    "Di Supabase, buka Connect lalu salin string Session pooler (alamat langsungnya hanya IPv6). Sertifikat Supabase memakai CA sendiri, jadi koneksi tetap terenkripsi tanpa pengecekan sertifikat.",
    "In Supabase, open Connect and copy the Session pooler string (the direct address is IPv6 only). Supabase signs its certificates with its own CA, so the connection stays encrypted without a certificate check.",
  ],
  neon: [
    "Di Neon, buka Connect lalu salin connection string. Pilih user yang hanya bisa membaca kalau ada.",
    "In Neon, open Connect and copy the connection string. Pick a read-only user if you have one.",
  ],
  postgres: [
    "Database harus bisa diakses dari internet. Koneksi diuji dulu sebelum disimpan.",
    "The database must be reachable from the internet. The connection is tested before it is saved.",
  ],
}
const READONLY_SQL = `create role dashy_reader login password 'ganti-password-ini';
grant connect on database postgres to dashy_reader;
grant usage on schema public to dashy_reader;
grant select on all tables in schema public to dashy_reader;
alter default privileges in schema public
  grant select on tables to dashy_reader;`

const empty = (kind: string): NewConnection & { url: string } => ({
  kind,
  url: "",
  name: "",
  host: "",
  port: "5432",
  database: "",
  user: "",
  password: "",
  ssl: kind === "postgres" ? "verify" : "no-verify",
})

export function ConnectionsView({
  backend,
  connections,
  onChanged,
  toast,
}: {
  backend: Backend
  connections: Connection[]
  onChanged: () => Promise<void>
  toast: (msg: string, tone?: "error") => void
}) {
  const [form, setForm] = useState<(NewConnection & { url: string }) | null>(null)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState<Connection | null>(null)
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null)
  const t = useT()

  const set = (k: keyof NewConnection | "url", v: string) => setForm((f) => (f ? { ...f, [k]: v } : f))

  function parseUrl(raw: string) {
    setForm((f) => {
      if (!f) return f
      const next = { ...f, url: raw }
      try {
        const u = new URL(raw.trim().replace(/^postgres(ql)?:/, "http:"))
        next.host = u.hostname
        next.port = u.port || "5432"
        next.database = decodeURIComponent(u.pathname.slice(1)) || "postgres"
        next.user = decodeURIComponent(u.username)
        next.password = decodeURIComponent(u.password)
        if (!f.name) next.name = (LABEL[f.kind] ?? "Postgres") + " · " + next.database
        if (u.searchParams.get("sslmode") === "disable") next.ssl = "off"
      } catch {
        /* not a URL yet */
      }
      return next
    })
  }

  async function save() {
    if (!form) return
    setBusy(true)
    setErr("")
    try {
      const { url: _url, ...payload } = form
      void _url
      const r = await backend.addConnection(payload)
      setForm(null)
      await onChanged()
      toast(r.warnings?.length ? t("Tersambung. ", "Connected. ") + r.warnings[0] : t("Tersambung dan tersimpan", "Connected and saved"))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // renames Dashy's label only; the database keeps its own name
  async function rename() {
    if (!edit) return
    const name = edit.name.trim()
    const old = connections.find((c) => c.id === edit.id)
    if (!name || name === old?.name) return setEdit(null)
    setBusy(true)
    try {
      await backend.renameConnection(edit.id, name)
      setEdit(null)
      await onChanged()
      toast(t("Nama koneksi diganti", "Connection renamed"))
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!del) return
    setBusy(true)
    try {
      await backend.deleteConnection(del.id)
      setDel(null)
      await onChanged()
      toast(t("Koneksi dihapus", "Connection deleted"))
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Frame spacing="sm">
        <FrameHeader className="flex-row items-center gap-3">
          <div className="min-w-0 flex-1">
            <FrameTitle className="font-medium">{t("Koneksi kamu", "Your connections")}</FrameTitle>
            <FrameDescription className="text-xs">{t("Query baca saja. Password terenkripsi di server dan tidak pernah dikirim ke browser.", "Read-only queries. Passwords are encrypted on the server and never sent to the browser.")}</FrameDescription>
          </div>
          <Badge variant="outline">{connections.length} {t("sumber", connections.length === 1 ? "source" : "sources")}</Badge>
        </FrameHeader>
        <FramePanel className="p-0">
          {connections.length ? (
            <ul className="divide-y">
              {connections.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                  <IconTile variant="frame" size="sm">
                    <DatabaseIcon />
                  </IconTile>
                  <div className="min-w-0 flex-1">
                    {edit?.id === c.id ? (
                      <Input
                        autoFocus
                        value={edit.name}
                        maxLength={80}
                        disabled={busy}
                        onChange={(e) => setEdit({ id: c.id, name: e.target.value })}
                        onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void rename()
                          if (e.key === "Escape") setEdit(null)
                        }}
                        onBlur={() => void rename()}
                        aria-label={t("Nama tampilan koneksi", "Connection display name")}
                        className="h-7 max-w-sm text-sm"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEdit({ id: c.id, name: c.name })}
                        className="group/name hover:text-foreground flex max-w-full items-center gap-1.5 text-left text-sm font-medium"
                        title={t("Ganti nama tampilan", "Rename")}
                      >
                        <span className="truncate">{c.name}</span>
                        <PencilIcon className="text-muted-foreground size-3.5 shrink-0 opacity-0 transition-opacity group-hover/name:opacity-100 group-focus-visible/name:opacity-100" />
                      </button>
                    )}
                    <div className="text-muted-foreground truncate text-xs">
                      {LABEL[c.kind] ?? c.kind} · {c.summary.user}@{c.summary.host} / {c.summary.database}
                    </div>
                  </div>
                  <Badge variant="success-light" size="sm" className="hidden sm:inline-flex">
                    {t("Tersambung", "Connected")}
                  </Badge>
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={() => setEdit({ id: c.id, name: c.name })} aria-label={t(`Ganti nama ${c.name}`, `Rename ${c.name}`)}>
                    <PencilIcon />
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setDel(c)}>
                    <TrashIcon /> <span className="hidden sm:inline">{t("Hapus", "Delete")}</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground p-8 text-center text-sm">{t("Belum ada koneksi. Pilih jenis database di bawah.", "No connections yet. Pick a database type below.")}</p>
          )}
        </FramePanel>
      </Frame>

      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle className="font-medium">{t("Tambah koneksi", "Add a connection")}</FrameTitle>
          <FrameDescription className="text-xs">{t("Postgres, Supabase dan Neon sudah bisa dipakai.", "Postgres, Supabase and Neon are available now.")}</FrameDescription>
        </FrameHeader>
        <FramePanel className="p-0">
          <ul className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-x xl:grid-cols-3 [&>li]:border-b-0 sm:[&>li]:border-b">
            {CATALOG.map((c) => (
              <li key={c.kind} className="flex items-center gap-3 px-4 py-3">
                <IconTile variant={c.on ? "frame" : "outline"} size="sm" className={c.on ? undefined : "opacity-60"}>
                  <DatabaseIcon />
                </IconTile>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{c.name}</div>
                  <div className="text-muted-foreground truncate text-xs">{t(c.desc[0], c.desc[1])}</div>
                </div>
                {c.on ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setErr("")
                      setForm(empty(c.kind))
                    }}
                  >
                    <PlugIcon /> {t("Hubungkan", "Connect")}
                  </Button>
                ) : (
                  <Badge variant="outline" size="sm">
                    {t("Segera", "Soon")}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </FramePanel>
      </Frame>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
            className="grid gap-5"
          >
            <DialogHeader>
              <DialogTitle>{t("Hubungkan", "Connect")} {form ? LABEL[form.kind] : ""}</DialogTitle>
              <DialogDescription>{t("Dashy hanya menjalankan query baca.", "Dashy only runs read queries.")} {form ? t(HINT[form.kind][0], HINT[form.kind][1]) : ""}</DialogDescription>
            </DialogHeader>
            {form ? (
              <FieldGroup className="gap-4">
                <Field>
                  <FieldLabel htmlFor="c-url">Connection string</FieldLabel>
                  <Input id="c-url" value={form.url} onChange={(e) => parseUrl(e.target.value)} placeholder="postgres://user:password@host:5432/database" spellCheck={false} />
                  <FieldDescription>{t("Tempel di sini untuk mengisi kolom di bawah otomatis, atau isi sendiri.", "Paste it here to fill in the fields below, or fill them in yourself.")}</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="c-name">{t("Nama", "Name")}</FieldLabel>
                  <Input id="c-name" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder={t("mis. Supabase · Toko", "e.g. Supabase · Shop")} />
                </Field>
                <div className="grid grid-cols-[1fr_96px] gap-3">
                  <Field>
                    <FieldLabel htmlFor="c-host">Host</FieldLabel>
                    <Input id="c-host" required value={form.host} onChange={(e) => set("host", e.target.value)} spellCheck={false} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="c-port">Port</FieldLabel>
                    <Input id="c-port" required inputMode="numeric" value={form.port} onChange={(e) => set("port", e.target.value)} />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel htmlFor="c-db">Database</FieldLabel>
                    <Input id="c-db" required value={form.database} onChange={(e) => set("database", e.target.value)} spellCheck={false} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="c-user">User</FieldLabel>
                    <Input id="c-user" required value={form.user} onChange={(e) => set("user", e.target.value)} spellCheck={false} />
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="c-pw">Password</FieldLabel>
                  <Input id="c-pw" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="c-ssl">SSL</FieldLabel>
                  <NativeSelect id="c-ssl" value={form.ssl} onChange={(e) => set("ssl", e.target.value)} className="w-full">
                    <NativeSelectOption value="verify">{t("Terenkripsi, cek sertifikat", "Encrypted, verify certificate")}</NativeSelectOption>
                    <NativeSelectOption value="no-verify">{t("Terenkripsi, tanpa cek sertifikat", "Encrypted, no certificate check")}</NativeSelectOption>
                    <NativeSelectOption value="off">{t("Mati", "Off")}</NativeSelectOption>
                  </NativeSelect>
                </Field>
                <Collapsible className="rounded-lg border">
                  <CollapsibleTrigger className="group flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium">
                    {t("Pakai user read-only (disarankan)", "Use a read-only user (recommended)")}
                    <ChevronDownIcon className="text-muted-foreground size-4 transition-transform group-data-[state=open]:rotate-180" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-2 border-t px-3 py-3">
                    <p className="text-muted-foreground text-xs">{t("Jalankan sekali di database kamu sebagai admin, lalu sambungkan dengan user ini:", "Run this once on your database as an admin, then connect with this user:")}</p>
                    <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs leading-relaxed">{READONLY_SQL}</pre>
                  </CollapsibleContent>
                </Collapsible>
                {/^db\.[a-z0-9]{20}\.supabase\.co$/i.test(form.host.trim()) ? (
                  <p className="bg-muted/60 text-muted-foreground rounded-lg border px-3 py-2 text-xs">
                    {t(
                      "Ini alamat langsung Supabase (hanya IPv6). Dashy akan otomatis memakai Session pooler-nya, jadi kamu bisa langsung simpan.",
                      "This is Supabase's direct address (IPv6 only). Dashy switches to its Session pooler automatically, so you can save right away.",
                    )}
                  </p>
                ) : null}
                {err ? <FieldError>{err}</FieldError> : null}
              </FieldGroup>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setForm(null)}>
                {t("Batal", "Cancel")}
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? (
                  <>
                    <Spinner /> {t("Menguji koneksi…", "Testing the connection…")}
                  </>
                ) : (
                  t("Uji & simpan", "Test & save")
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Hapus koneksi", "Delete connection")} “{del?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>{t("Dashboard yang memakai koneksi ini tidak bisa memuat datanya lagi. Database kamu sendiri tidak tersentuh.", "Dashboards that use this connection can no longer load their data. Your database itself is not touched.")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Batal", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                void remove()
              }}
            >
              {t("Hapus", "Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
