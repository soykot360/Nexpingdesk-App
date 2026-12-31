import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, onNavigate, onNotice } from "./lib/api";
import { useStatus } from "./lib/store";
import { ConfigProvider, useConfig } from "./lib/config";
import { ToastProvider, useToast } from "./lib/toast";
import { Icon } from "./components/icons";
import { useUpdates } from "./lib/updates";
import { Callout, Spinner, Switch } from "./components/ui";
import { LayoutPage } from "./pages/LayoutPage";
import { ComputersPage } from "./pages/ComputersPage";
import { SharingPage } from "./pages/SharingPage";
import { InputPage } from "./pages/InputPage";
import { NetworkPage } from "./pages/NetworkPage";
import { GeneralPage } from "./pages/GeneralPage";
import { AdvancedPage } from "./pages/AdvancedPage";
import { UpdatesPage } from "./pages/UpdatesPage";
import { ClientHome } from "./pages/ClientHome";
import { Wizard } from "./pages/Wizard";
import { Identify } from "./pages/Identify";

type PageId = "layout" | "computers" | "sharing" | "input" | "network" | "general" | "advanced" | "home" | "updates";

function route(): { page: string; params: URLSearchParams } {
  const h = window.location.hash.replace(/^#\/?/, "");
  const [page = "", query = ""] = h.split("?");
  return { page, params: new URLSearchParams(query) };
}

export function App() {
  const [r, setR] = useState(route);
  useEffect(() => {
    const on = () => setR(route());
    window.addEventListener("hashchange", on);
    const un = onNavigate((p) => {
      window.location.hash = `/${p}`;
    });
    return () => {
      window.removeEventListener("hashchange", on);
      void un.then((f) => f());
    };
  }, []);
  if (r.page === "identify") return <Identify label={r.params.get("label") ?? ""} />;
  return (
    <ToastProvider>
      <ConfigProvider>
        <Main page={r.page} />
      </ConfigProvider>
    </ToastProvider>
  );
}

function Loading({ error }: { error: string | null }) {
  return (
    <div data-tauri-drag-region className="flex h-full flex-col items-center justify-center gap-3 px-6">
      <div className="text-[27px] font-semibold tracking-[-0.02em]">Nexpingdesk</div>
      {error ? (
        <div className="max-w-md">
          <Callout tone="bad">{error}</Callout>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-muted">
          <Spinner size={16} /> Starting…
        </div>
      )}
    </div>
  );
}

function SaveIndicator() {
  const { saving, savedAt } = useConfig();
  const [, force] = useState(0);
  useEffect(() => {
    if (!savedAt) return;
    const t = setTimeout(() => force((n) => n + 1), 2200);
    return () => clearTimeout(t);
  }, [savedAt]);
  if (saving)
    return (
      <span className="inline-flex items-center gap-1.5 text-muted">
        <Spinner size={12} /> Saving…
      </span>
    );
  if (savedAt && Date.now() - savedAt < 2000)
    return (
      <span className="inline-flex items-center gap-1 text-ok">
        <Icon.Check size={14} /> Saved
      </span>
    );
  return null;
}

function NavItem({ id, label, icon, current, end }: { id: PageId; label: string; icon: ReactNode; current: boolean; end?: ReactNode }) {
  return (
    <a
      href={`#/${id}`}
      aria-current={current ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-md px-3 py-[7px] no-underline ${
        current ? "bg-accent-soft font-semibold text-fg" : "font-medium text-fg/85 hover:bg-panel-2 hover:text-fg"
      }`}
    >
      <span className={current ? "text-accent" : "text-muted"}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {end}
    </a>
  );
}

function Main({ page }: { page: string }) {
  const status = useStatus();
  const { config, update, reload, error } = useConfig();
  const toast = useToast();
  const theme = config?.general.theme ?? "system";
  useEffect(() => {
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);
  // Agent errors (e.g. clipboard unavailable) also appear as toasts while the window is open.
  useEffect(() => {
    const un = onNotice((n) => {
      if (n.kind === "error") toast.show(n.message, "error");
      else if (n.kind === "info") toast.show(n.message);
    });
    return () => void un.then((f) => f());
  }, [toast]);
  // Phones: the sections live in a drawer opened from the top bar.
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [page]);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  const role = status?.role ?? "unset";
  // Grouped by what they are about: the computers, what is shared, this app.
  const groups = useMemo<[PageId, string, ReactNode][][]>(() => {
    const app: [PageId, string, ReactNode][] = [
      ["network", "Network", <Icon.Network key="n" />],
      ["general", "General", <Icon.Settings key="g" />],
      ["advanced", "Advanced", <Icon.Wrench key="a" />],
    ];
    const files: [PageId, string, ReactNode] = ["sharing", "Clipboard & Files", <Icon.Clipboard key="c" />];
    return role === "client"
      ? [[["home", "This computer", <Icon.Home key="h" />], files], app]
      : [
          [
            ["layout", "Layout", <Icon.Layout key="l" />],
            ["computers", "Computers", <Icon.Computers key="p" />],
          ],
          [files, ["input", "Keyboard & Mouse", <Icon.Keyboard key="k" />]],
          app,
        ];
  }, [role]);
  const { found } = useUpdates();
  const pages: PageId[] = [...groups.flat().map(([id]) => id), "updates"];
  const current = pages.find((id) => id === page) ?? pages[0] ?? "layout";

  if (!status || !config) return <Loading error={status ? error : null} />;
  if (role === "unset") return <Wizard status={status} config={config} onDone={() => void reload()} />;

  const online = status.server?.clients.filter((c) => ["online", "degraded", "locked"].includes(c.state)).length ?? 0;
  const header =
    role === "server"
      ? status.running
        ? `Sharing, ${online} of ${status.server?.clients.length ?? 0} online`
        : "Stopped"
      : status.client?.state === "connected"
        ? `Connected to ${status.client.server_name ?? "server"}`
        : status.client?.state === "rejected"
          ? "Refused by the server"
          : status.running
            ? "Looking for the server…"
            : "Stopped";
  const offer = status.server?.offer ?? status.client?.offer ?? null;
  const pill =
    status.error || status.client?.state === "rejected"
      ? "bg-bad"
      : role === "client" && status.running && status.client?.state !== "connected"
        ? "bg-warn"
        : status.running
          ? "bg-ok"
          : "bg-muted/60";
  const props = { status, config, update };

  const identity = (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{status.device_name}</div>
        <div className="flex items-center gap-1.5 text-[12.5px] text-muted">
          <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${pill}`} aria-hidden />
          <span className="truncate">{header}</span>
        </div>
      </div>
      <Switch
        label={role === "server" ? "Share keyboard and mouse" : "Connect to the server"}
        checked={status.running}
        onChange={(on) => void toast.run(() => (on ? api.start() : api.stop()))}
      />
    </div>
  );

  return (
    <div className="flex h-full flex-col md:flex-row">
      {/* Phones: top bar with the menu. */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2 md:hidden">
        {identity}
        <button
          type="button"
          aria-label={menu ? "Close menu" : "Open menu"}
          aria-expanded={menu}
          aria-controls="sections"
          onClick={() => setMenu((m) => !m)}
          className="rounded-md p-2 text-fg/80 hover:bg-panel-2"
        >
          {menu ? <Icon.Close size={20} /> : <Icon.Menu size={20} />}
        </button>
      </div>
      {menu && <div className="fixed inset-0 z-20 bg-bezel/60 md:hidden" aria-hidden onClick={() => setMenu(false)} />}
      <nav
        id="sections"
        className={`${menu ? "fixed inset-y-0 left-0 z-30 flex shadow-2xl" : "hidden"} w-[260px] shrink-0 flex-col border-r border-line bg-panel px-3 pb-3 md:static md:flex md:w-[248px] md:shadow-none`}
        aria-label="Sections"
      >
        {/* Space for the macOS window buttons; draggable. */}
        <div data-tauri-drag-region className="h-4 shrink-0 md:h-9" />
        <div className="mb-5 hidden px-3 md:flex">{identity}</div>
        {groups.map((items, i) => (
          <div key={i} className="mb-4 space-y-0.5">
            {items.map(([id, label, icon]) => (
              <NavItem key={id} id={id} label={label} icon={icon} current={current === id} />
            ))}
          </div>
        ))}
        <div className="mt-auto pt-3">
          <div className="flex h-6 items-center px-3 text-[12.5px]" role="status">
            <SaveIndicator />
          </div>
          <NavItem
            id="updates"
            label={found ? `Update to ${found.version}` : "Updates"}
            icon={<Icon.Refresh />}
            current={current === "updates"}
            end={found ? <span aria-hidden className="h-2 w-2 rounded-full bg-accent" /> : <span className="text-[12.5px] font-normal text-muted">{status.version}</span>}
          />
        </div>
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {status.error && (
          <div className="flex items-center gap-2 border-b border-bad/30 bg-bad/10 px-4 py-2.5 text-bad md:px-9" role="alert">
            <Icon.Error size={16} /> {status.error}
          </div>
        )}
        {offer && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent/30 bg-accent-soft px-4 py-2.5 text-fg md:px-9" role="status">
            <Icon.Clipboard size={16} />
            <span className="min-w-0 flex-1 truncate">
              <b>{offer}</b> is ready to paste here. Press {status.platform === "macos" ? "⌘V" : "Ctrl+V"} in a folder.
            </span>
            <button className="font-medium text-accent hover:underline" onClick={() => void toast.run(() => api.fetchOffer(), "Files are on the clipboard")}>
              Get them now
            </button>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 border-b border-warn/30 bg-warn/10 px-4 py-2.5 text-warn md:px-9" role="alert">
            <Icon.Warning size={16} /> {error}
          </div>
        )}
        {current === "layout" && <LayoutPage {...props} />}
        {current === "computers" && <ComputersPage {...props} />}
        {current === "sharing" && <SharingPage {...props} />}
        {current === "input" && <InputPage config={config} update={update} />}
        {current === "network" && <NetworkPage {...props} />}
        {current === "general" && <GeneralPage {...props} />}
        {current === "advanced" && <AdvancedPage {...props} reload={() => void reload()} />}
        {current === "updates" && <UpdatesPage {...props} />}
        {current === "home" && <ClientHome {...props} />}
      </div>
    </div>
  );
}
