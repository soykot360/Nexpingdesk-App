import { useState } from "react";
import { api } from "../lib/api";
import { useToast } from "../lib/toast";
import { Icon, PlatformIcon } from "../components/icons";
import { ago, healthLabel, healthTone } from "../lib/format";
import type { AgentStatus, ClientEntry, Config, DeviceId, RemapPreset } from "../lib/types";
import { Badge, Button, Dot, EmptyState, Modal, NumberInput, Page, Row, Section, Select, Switch, TextInput } from "../components/ui";

type Update = (m: (c: Config) => void, now?: boolean) => void;

function ClientSettings({ entry, update }: { entry: ClientEntry; update: Update }) {
  const set = <K extends keyof ClientEntry>(k: K, v: ClientEntry[K]) =>
    update((c) => {
      const e = c.server.clients.find((x) => x.id === entry.id);
      if (e) e[k] = v;
    });
  const macOk = entry.mac_address === "" || /^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/.test(entry.mac_address);
  return (
    <>
      <Section title="Pointer">
        <Row label="Mouse speed" hint="1× feels like on this computer (screen sizes and scaling are matched automatically, per screen).">
          <NumberInput label="Mouse speed" value={entry.mouse_speed} min={0.1} max={10} step={0.1} unit="×" onChange={(v) => set("mouse_speed", v)} />
        </Row>
        <Row label="Scroll speed">
          <NumberInput label="Scroll speed" value={entry.scroll_speed} min={0.1} max={10} step={0.1} unit="×" onChange={(v) => set("scroll_speed", v)} />
        </Row>
        <Row label="Reverse scrolling" hint="Scrolling goes the same way as on this computer (natural scrolling included). Turn on to flip it for that computer.">
          <Switch label="Reverse scrolling" checked={entry.scroll_invert} onChange={(v) => set("scroll_invert", v)} />
        </Row>
        <Row label="Relative mouse (games)" hint="Sends movement instead of positions. Use for full-screen games.">
          <Switch label="Relative mouse" checked={entry.relative_mouse} onChange={(v) => set("relative_mouse", v)} />
        </Row>
      </Section>
      <Section title="Keyboard">
        <Row label="Cmd / Ctrl" hint="Native: each key works as on that computer's own keyboard (⌘ = Windows key, ⌥ = Alt). Swap keeps Mac shortcuts on a PC.">
          <Select<RemapPreset>
            label="Modifier mapping"
            value={entry.key_remap}
            onChange={(v) => set("key_remap", v)}
            options={[
              ["none", "Native (like a keyboard plugged into it)"],
              ["auto", "Swap Cmd and Ctrl between Mac and PC"],
              ["swap-ctrl-meta", "Always swap Cmd and Ctrl"],
            ]}
          />
        </Row>
      </Section>
      <Section title="Sharing">
        <Row label="Clipboard">
          <Switch label="Clipboard" checked={entry.clipboard} onChange={(v) => set("clipboard", v)} />
        </Row>
        <Row label="Files">
          <Switch label="Files" checked={entry.files} onChange={(v) => set("files", v)} />
        </Row>
        <Row label="Notifications" hint="Online / offline messages for this computer.">
          <Switch label="Notifications" checked={entry.notifications} onChange={(v) => set("notifications", v)} />
        </Row>
      </Section>
      <Section title="Wake-on-LAN">
        <Row label="MAC address" hint="Lets you wake this computer from the tray when it is offline.">
          <TextInput label="MAC address" width="w-full sm:w-48" value={entry.mac_address} placeholder="aa:bb:cc:dd:ee:ff" invalid={!macOk} onChange={(v) => set("mac_address", v.trim())} />
        </Row>
      </Section>
    </>
  );
}

export function ComputersPage({ status, config, update }: { status: AgentStatus; config: Config; update: Update }) {
  const [open, setOpen] = useState<DeviceId | null>(null);
  const { run } = useToast();
  const views = status.server?.clients ?? [];
  const entry = config.server.clients.find((c) => c.id === open);
  // Live clients the settings copy doesn't list yet (it reloads on its own) still show.
  const known = new Set(config.server.clients.map((c) => c.id));
  const rows: { id: DeviceId; name: string; blocked: boolean; mac_address: string; configured: boolean }[] = [
    ...config.server.clients.map((c) => ({ ...c, configured: true })),
    ...views.filter((v) => !known.has(v.id)).map((v) => ({ id: v.id, name: v.name, blocked: v.blocked, mac_address: "", configured: false })),
  ];

  return (
    <Page title="Computers" subtitle="Every computer this server has seen. Offline ones stay here with their settings.">
      {rows.length === 0 ? (
        <EmptyState title="No computers yet">
          Install Nexpingdesk on another computer and choose <b>Client</b>. It appears here automatically and is placed on a free side of
          this screen.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line border-y border-line" aria-label="Computers">
          {rows.map((c) => {
            const v = views.find((x) => x.id === c.id);
            const state = v?.state ?? "never-connected";
            const online = ["online", "degraded", "locked"].includes(state);
            const focused = status.server?.focus === c.id;
            const screens = v?.monitors.length ?? 0;
            const facts = [
              online ? v?.latency_ms != null && `${v.latency_ms.toFixed(1)} ms` : `Last seen ${ago(v?.last_seen ?? null)}`,
              v?.address,
              screens > 0 && `${screens} ${screens === 1 ? "screen" : "screens"}`,
              v?.app_version && `Version ${v.app_version}`,
            ].filter(Boolean) as string[];
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
                <div className={`flex h-10 w-14 shrink-0 items-center justify-center rounded border-[3px] border-bezel ${online ? "bg-screen text-[#10211f]" : "bg-screen-off text-mat-text"}`}>
                  <PlatformIcon platform={v?.platform} size={18} />
                </div>
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 text-[15px] font-semibold break-words">{v?.name || c.name}</span>
                    <Badge tone={healthTone(state)}>
                      <Dot tone={healthTone(state)} /> {healthLabel(state)}
                    </Badge>
                    {c.blocked && <Badge tone="bad">Blocked</Badge>}
                    {focused && <Badge tone="accent">Cursor is here</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 text-[13px] text-muted tabular-nums">
                    {facts.map((f) => (
                      <span key={f}>{f}</span>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {online && !focused && (
                    <Button variant="ghost" icon={<Icon.Eye size={16} />} onClick={() => void run(() => api.switchTo(c.id))}>
                      Go there
                    </Button>
                  )}
                  {!online && c.mac_address && (
                    <Button variant="ghost" icon={<Icon.Power size={16} />} onClick={() => void run(() => api.wake(c.id), `Wake-up sent to ${c.name}`)}>
                      Wake
                    </Button>
                  )}
                  <Button icon={<Icon.Settings size={16} />} disabled={!c.configured} onClick={() => setOpen(c.id)}>
                    Settings
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Modal
        open={!!entry}
        onClose={() => setOpen(null)}
        title={`Settings for ${entry?.name ?? ""}`}
        footer={
          entry && (
            <>
              <Button
                variant="danger"
                onClick={() =>
                  void run(() => api.forget(entry.id), `${entry.name} removed. It joins again only if someone presses Reconnect on it.`).then(
                    (ok) => ok && setOpen(null),
                  )
                }
              >
                Forget
              </Button>
              <Button variant="danger" onClick={() => void run(() => api.setBlocked(entry.id, !entry.blocked))}>
                {entry.blocked ? "Unblock" : "Block"}
              </Button>
              <Button onClick={() => void run(() => api.disconnect(entry.id))}>Disconnect</Button>
              <Button variant="primary" onClick={() => setOpen(null)}>
                Done
              </Button>
            </>
          )
        }
      >
        {entry && (
        <>
          {!views.some((v) => v.id === entry.id && ["online", "degraded", "locked"].includes(v.state)) && (
            <p className="mb-3 text-[12.5px] text-muted">{entry.name} is offline. Changes are saved now and apply when it connects.</p>
          )}
          <ClientSettings entry={entry} update={update} />
        </>
      )}
      </Modal>
    </Page>
  );
}
