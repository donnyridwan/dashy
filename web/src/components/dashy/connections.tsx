import { useState } from "react"
import { ChevronDownIcon, DatabaseIcon, PlugIcon, TrashIcon } from "lucide-react"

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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import type { Backend, NewConnection } from "@/lib/api"
import type { Connection } from "@/lib/types"

const CATALOG = [
  { kind: "postgres", name: "Postgres", desc: "Database Postgres apa pun yang bisa diakses dari internet", on: true },
  { kind: "supabase", name: "Supabase", desc: "Database Postgres di project Supabase", on: true },
  { kind: "neon", name: "Neon", desc: "Database Postgres di project Neon", on: true },
  { kind: "mysql", name: "MySQL", desc: "MySQL atau MariaDB", on: false },
  { kind: "bigquery", name: "BigQuery", desc: "Gudang data Google", on: false },
  { kind: "csv", name: "CSV / Excel", desc: "Unggah file sebagai tabel", on: false },
]
const LABEL: Record<string, string> = { postgres: "Postgres", supabase: "Supabase", neon: "Neon" }
const HINT: Record<string, string> = {
  supabase:
    "Di Supabase, buka Connect lalu salin string Session pooler (alamat langsungnya hanya IPv6). Sertifikat Supabase memakai CA sendiri, jadi koneksi tetap terenkripsi tanpa pengecekan sertifikat.",
  neon: "Di Neon, buka Connect lalu salin connection string. Pilih user yang hanya bisa membaca kalau ada.",
  postgres: "Database harus bisa diakses dari internet. Koneksi diuji dulu sebelum disimpan.",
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
      toast(r.warnings?.length ? "Tersambung. " + r.warnings[0] : "Tersambung dan tersimpan")
    } catch (e) {
      setErr((e as Error).message)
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
      toast("Koneksi dihapus")
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Koneksi data</h1>
        <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
          Dashy hanya menjalankan query baca (read-only) ke database kamu. Password disimpan terenkripsi di server dan tidak pernah dikirim balik ke browser.
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-semibold">Koneksi kamu</h2>
          <span className="text-muted-foreground text-sm">{connections.length} sumber</span>
        </div>
        {connections.length ? (
          <ItemGroup className="gap-2">
            {connections.map((c) => (
              <Item key={c.id} variant="outline">
                <ItemMedia variant="icon">
                  <DatabaseIcon />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>
                    {c.name}
                    <Badge variant="success-light" size="sm">
                      Tersambung
                    </Badge>
                  </ItemTitle>
                  <ItemDescription className="truncate">
                    {LABEL[c.kind] ?? c.kind} · {c.summary.user}@{c.summary.host} / {c.summary.database}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button variant="outline" size="sm" onClick={() => setDel(c)}>
                    <TrashIcon /> Hapus
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        ) : (
          <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">Belum ada koneksi. Pilih jenis database di bawah.</p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-semibold">Tambah koneksi</h2>
          <span className="text-muted-foreground text-sm">Postgres, Supabase dan Neon sudah bisa dipakai</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {CATALOG.map((c) => (
            <Card key={c.kind} size="sm" className={c.on ? "hover:border-foreground/20 transition-colors" : "opacity-70"}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {c.name}
                  {c.on ? null : (
                    <Badge variant="outline" size="sm">
                      Segera
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>{c.desc}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  variant={c.on ? "default" : "outline"}
                  size="sm"
                  disabled={!c.on}
                  onClick={() => {
                    setErr("")
                    setForm(empty(c.kind))
                  }}
                >
                  <PlugIcon /> {c.on ? "Hubungkan" : "Belum tersedia"}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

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
              <DialogTitle>Hubungkan {form ? LABEL[form.kind] : ""}</DialogTitle>
              <DialogDescription>Dashy hanya menjalankan query baca. {form ? HINT[form.kind] : ""}</DialogDescription>
            </DialogHeader>
            {form ? (
              <FieldGroup className="gap-4">
                <Field>
                  <FieldLabel htmlFor="c-url">Connection string</FieldLabel>
                  <Input id="c-url" value={form.url} onChange={(e) => parseUrl(e.target.value)} placeholder="postgres://user:password@host:5432/database" spellCheck={false} />
                  <FieldDescription>Tempel di sini untuk mengisi kolom di bawah otomatis, atau isi sendiri.</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="c-name">Nama</FieldLabel>
                  <Input id="c-name" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="mis. Supabase · Toko" />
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
                    <NativeSelectOption value="verify">Terenkripsi, cek sertifikat</NativeSelectOption>
                    <NativeSelectOption value="no-verify">Terenkripsi, tanpa cek sertifikat</NativeSelectOption>
                    <NativeSelectOption value="off">Mati</NativeSelectOption>
                  </NativeSelect>
                </Field>
                <Collapsible className="rounded-lg border">
                  <CollapsibleTrigger className="group flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium">
                    Pakai user read-only (disarankan)
                    <ChevronDownIcon className="text-muted-foreground size-4 transition-transform group-data-[state=open]:rotate-180" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-2 border-t px-3 py-3">
                    <p className="text-muted-foreground text-xs">Jalankan sekali di database kamu sebagai admin, lalu sambungkan dengan user ini:</p>
                    <pre className="bg-muted overflow-x-auto rounded-md p-3 font-mono text-xs leading-relaxed">{READONLY_SQL}</pre>
                  </CollapsibleContent>
                </Collapsible>
                {err ? <FieldError>{err}</FieldError> : null}
              </FieldGroup>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setForm(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? (
                  <>
                    <Spinner /> Menguji koneksi…
                  </>
                ) : (
                  "Uji & simpan"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus koneksi “{del?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>Dashboard yang memakai koneksi ini tidak bisa memuat datanya lagi. Database kamu sendiri tidak tersentuh.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                void remove()
              }}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
