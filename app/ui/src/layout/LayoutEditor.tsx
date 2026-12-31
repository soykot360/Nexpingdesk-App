// Drag computers around the server to decide which edge leads where.
// Keyboard: Tab to a computer, arrow keys move it to that side.
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent, type KeyboardEvent } from "react";
import type { AgentStatus, Config, DeviceId, LinkSpec, Side } from "../lib/types";
import { healthLabel } from "../lib/format";
import { attach, opposite, placeAll, seam, snapTarget, toBox, viewBox, type MachineBox } from "./geometry";

interface Props {
  status: AgentStatus;
  config: Config;
  selected: DeviceId | null;
  onSelect: (id: DeviceId | null) => void;
  onLinks: (links: LinkSpec[]) => void;
}

const INK = "#10211f"; // on a lit screen, in both themes

export function useBoxes(status: AgentStatus, config: Config) {
  return useMemo(() => {
    const boxes = new Map<DeviceId, MachineBox>();
    const server = status.server;
    const localId = config.device.id;
    boxes.set(localId, toBox(localId, status.device_name || "This computer", server?.local.monitors ?? [], status.platform));
    for (const c of config.server.clients) {
      const view = server?.clients.find((v) => v.id === c.id);
      boxes.set(c.id, toBox(c.id, view?.name || c.name || "Computer", view?.monitors ?? [], view?.platform ?? null));
    }
    return boxes;
  }, [status, config]);
}

export function LayoutEditor({ status, config, selected, onSelect, onLinks }: Props) {
  const boxes = useBoxes(status, config);
  const localId = config.device.id;
  const links = config.layout.link;
  const placement = useMemo(() => placeAll(localId, boxes, links), [localId, boxes, links]);
  const vb = useMemo(() => viewBox(boxes, placement), [boxes, placement]);
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: DeviceId; x: number; y: number; moved?: boolean } | null>(null);

  const clientState = (id: DeviceId) => status.server?.clients.find((c) => c.id === id)?.state ?? "never-connected";

  const toSvg = (e: { clientX: number; clientY: number }) => {
    const el = svg.current;
    if (!el) return { x: 0, y: 0 };
    const pt = el.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = el.getScreenCTM();
    const p = m ? pt.matrixTransform(m.inverse()) : pt;
    return { x: p.x, y: p.y };
  };

  const snap = drag ? snapTarget({ x: drag.x, y: drag.y }, drag.id, boxes, placement) : null;

  const startDrag = (id: DeviceId) => (e: RPointerEvent) => {
    if (id === localId) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    onSelect(id);
    setDrag({ id, ...toSvg(e) });
  };
  const moveDrag = (e: RPointerEvent) => {
    if (drag) setDrag({ ...drag, ...toSvg(e), moved: true });
  };
  const endDrag = () => {
    // A plain click only selects; only a real drag moves the computer.
    if (drag?.moved && snap) onLinks(attach(links, placement, drag.id, snap.target, snap.side));
    setDrag(null);
  };

  const onKey = (id: DeviceId) => (e: KeyboardEvent) => {
    const map: Record<string, Side> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "top", ArrowDown: "bottom" };
    const side = map[e.key];
    if (e.key === "Enter" || e.key === " ") {
      onSelect(id);
      e.preventDefault();
      return;
    }
    if (!side || id === localId) return;
    e.preventDefault();
    const parent = placement.parent.get(id)?.[0] ?? localId;
    onLinks(attach(links, placement, id, parent, side));
  };

  const tile = (id: DeviceId, x: number, y: number, ghost = false) => {
    const b = boxes.get(id);
    if (!b) return null;
    const isLocal = id === localId;
    const state = clientState(id);
    const lit = isLocal || state === "online" || state === "degraded" || state === "locked";
    const hasCursor = status.server?.focus === id || (isLocal && status.server?.focus === null);
    const main = b.monitors.find((m) => m.primary) ?? b.monitors[0];
    if (!main) return null;
    const r = main.rect;
    const fontSize = Math.max(130, Math.min(r.w, r.h) * 0.19);
    const room = Math.max(4, Math.floor(r.w / (fontSize * 0.58)));
    const name = b.name.length > room ? `${b.name.slice(0, room - 1)}…` : b.name;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    return (
      <g
        key={`${id}${ghost ? "-ghost" : ""}`}
        transform={`translate(${x} ${y})`}
        opacity={ghost ? 0.7 : 1}
        className={ghost ? "" : isLocal ? "tile" : "tile cursor-grab"}
        role={ghost ? undefined : "button"}
        tabIndex={ghost ? -1 : 0}
        aria-label={`${b.name}${isLocal ? " (this computer)" : `, ${healthLabel(state)}`}`}
        aria-pressed={selected === id}
        onPointerDown={ghost ? undefined : startDrag(id)}
        onClick={() => onSelect(id)}
        onKeyDown={ghost ? undefined : onKey(id)}
      >
        <rect className="frame" x={-34} y={-34} width={b.w + 68} height={b.h + 68} rx={70} />
        {b.monitors.map((m, i) => (
          <g key={m.id}>
            <rect
              x={m.rect.x + 14}
              y={m.rect.y + 14}
              width={Math.max(10, m.rect.w - 28)}
              height={Math.max(10, m.rect.h - 28)}
              rx={34}
              fill={lit ? "var(--screen)" : "var(--screen-off)"}
              stroke="var(--bezel)"
              strokeWidth={28}
            />
            {m !== main && (
              <text x={m.rect.x + m.rect.w / 2} y={m.rect.y + m.rect.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fontSize} fill={lit ? INK : "var(--mat-text)"} opacity={0.6}>
                {i + 1}
              </text>
            )}
          </g>
        ))}
        <text x={cx} y={cy - fontSize * 0.35} textAnchor="middle" dominantBaseline="middle" fontSize={fontSize} fontWeight={600} fill={lit ? INK : "var(--mat-text)"}>
          {name}
        </text>
        <text x={cx} y={cy + fontSize * 0.75} textAnchor="middle" dominantBaseline="middle" fontSize={fontSize * 0.72} fill={lit ? INK : "var(--mat-text)"} opacity={0.75}>
          {isLocal ? "This computer" : healthLabel(state)}
        </text>
        {hasCursor && (
          <path transform={`translate(${r.x + 90} ${r.y + 80}) scale(11)`} d="M0 0v17l4.4-4 2.9 6.6 3-1.3-2.9-6.4H13Z" fill="var(--seam)" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
        )}
      </g>
    );
  };

  // Lit where the cursor can cross now, dark where the other computer is off.
  const seams = [...placement.parent].map(([id, [from, i]]) => {
    const link = links[i];
    const [a, ab, b, bb] = [placement.pos.get(from), boxes.get(from), placement.pos.get(id), boxes.get(id)];
    if (!link || !a || !ab || !b || !bb || drag?.id === id || drag?.id === from) return null;
    const forward = link.from === from;
    const side = forward ? link.side : opposite(link.side);
    const reachable = (m: DeviceId) => m === localId || ["online", "degraded", "locked"].includes(clientState(m));
    const open = status.running && reachable(id) && reachable(from);
    // Only beside the monitors that lead across, when not all of them do.
    const sel = forward ? link.handover : link.entry;
    const across = side === "left" || side === "right";
    const parts = sel.mode === "all" ? [{ x: 0, y: 0, w: ab.w, h: ab.h }] : ab.monitors.filter((m) => sel.monitors?.includes(m.id)).map((m) => m.rect);
    return parts.map((p, k) => {
      const r = across ? seam({ x: a.x, y: a.y + p.y }, { ...ab, h: p.h }, b, bb, side) : seam({ x: a.x + p.x, y: a.y }, { ...ab, w: p.w }, b, bb, side);
      return <rect key={`${id}-${k}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={18} fill={open ? "var(--seam)" : "var(--screen-off)"} />;
    });
  });

  const preview = (() => {
    if (!drag || !snap) return null;
    const t = placement.pos.get(snap.target);
    const tb = boxes.get(snap.target);
    if (!t || !tb) return null;
    // Where the dragged computer would go: the whole edge lights up.
    const r = seam(t, tb, t, tb, snap.side);
    return <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={18} fill="var(--seam)" />;
  })();

  return (
    <div className="relative h-full min-h-[320px] w-full overflow-hidden bg-mat">
      <svg
        ref={svg}
        className="h-full w-full touch-none select-none"
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={() => setDrag(null)}
        onClick={(e) => {
          if (e.target === svg.current) onSelect(null);
        }}
      >
        {seams}
        {[...placement.pos].map(([id, p]) => (drag?.id === id ? null : tile(id, p.x, p.y)))}
        {preview}
        {drag &&
          (() => {
            const b = boxes.get(drag.id);
            return b ? tile(drag.id, drag.x - b.w / 2, drag.y - b.h / 2, true) : null;
          })()}
      </svg>
      {placement.unplaced.length > 0 && (
        <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-2 rounded-lg bg-panel px-3 py-2">
          <span className="text-muted">Not placed yet. Drag onto a side:</span>
          {placement.unplaced.map((id) => {
            const b = boxes.get(id);
            return (
              <button
                key={id}
                type="button"
                className="cursor-grab rounded-md border border-control/50 bg-panel-2 px-2.5 py-1 font-medium"
                onPointerDown={(e) => {
                  // Capture so the drag always ends, even if released outside the canvas.
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onSelect(id);
                  setDrag({ id, ...toSvg(e) });
                }}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onLinks(attach(links, placement, id, localId, "right"));
                  }
                }}
                title="Drag onto the layout, or press Enter to put it on the right"
              >
                {b?.name ?? id.slice(0, 6)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
