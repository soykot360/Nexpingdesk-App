// Small accessible building blocks. Native elements first (a11y for free,
// tiny bundle); roles/ARIA only where native elements do not exist.
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "./icons";

export function Page({ title, subtitle, actions, bleed, children }: { title: string; subtitle?: string; actions?: ReactNode; /** The content fills the page edge to edge. */ bleed?: boolean; children: ReactNode }) {
  return (
    <main className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
      <header data-tauri-drag-region className="flex flex-wrap items-end justify-between gap-3 px-4 pt-5 pb-4 md:px-9 md:pt-8 md:pb-5">
        <div className="min-w-0 flex-1 basis-72" data-tauri-drag-region>
          <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.02em] md:text-[27px]">{title}</h1>
          {subtitle && <p className="mt-1 max-w-[68ch] text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {bleed ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
      ) : (
        <div className="@container flex-1 overflow-y-auto px-4 pb-10 md:px-9">
          <div className="max-w-[940px]">{children}</div>
        </div>
      )}
    </main>
  );
}

/** A part of a settings sheet: its name on the left, its rows on the right (stacked when narrow). */
export function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-1 border-t border-line py-6 first:border-t-0 first:pt-2 @3xl:grid-cols-[200px_minmax(0,1fr)]">
      <div className="@3xl:py-2.5">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
      </div>
      <div className="min-w-0 divide-y divide-line/70">{children}</div>
    </section>
  );
}

export function Row({ label, hint, children, htmlFor }: { label: ReactNode; hint?: ReactNode; children?: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <label htmlFor={htmlFor} className="block font-medium">
          {label}
        </label>
        {hint && <div className="mt-0.5 max-w-[58ch] text-[13px] leading-snug text-muted">{hint}</div>}
      </div>
      {children != null && <div className="flex max-w-full flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">{children}</div>}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-[22px] w-[38px] rounded-full transition-colors disabled:opacity-40 ${checked ? "bg-accent" : "bg-control"}`}
    >
      <span className={`absolute top-[3px] h-4 w-4 rounded-full bg-panel transition-all ${checked ? "left-[19px]" : "left-[3px]"}`} />
    </button>
  );
}

export function Button({
  children,
  onClick,
  variant = "default",
  disabled,
  title,
  type = "button",
  icon,
  autoFocus,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "default" | "primary" | "danger" | "ghost";
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
  icon?: ReactNode;
  autoFocus?: boolean;
}) {
  const styles = {
    default: "border border-control/50 bg-panel hover:bg-panel-2",
    primary: "bg-accent text-on-accent hover:brightness-110",
    danger: "border border-bad/40 bg-panel text-bad hover:bg-bad/10",
    ghost: "text-fg/80 hover:bg-panel-2 hover:text-fg",
  }[variant];
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      autoFocus={autoFocus}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-bg focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40 ${styles}`}
    >
      {icon}
      {children}
    </button>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border-t border-line py-10">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {children && <div className="mt-1 max-w-[60ch] text-muted">{children}</div>}
    </div>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <svg className="animate-spin text-accent" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" fill="none" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Badge({ tone, children }: { tone: "ok" | "warn" | "muted" | "busy" | "bad" | "accent"; children: ReactNode }) {
  const t = {
    ok: "bg-ok/15 text-ok",
    warn: "bg-warn/15 text-warn",
    muted: "bg-panel-2 text-muted",
    busy: "bg-accent-soft text-accent",
    bad: "bg-bad/15 text-bad",
    accent: "bg-accent-soft text-accent",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12.5px] font-medium ${t}`}>{children}</span>;
}

export function Dot({ tone }: { tone: "ok" | "warn" | "muted" | "busy" | "bad" }) {
  const c = { ok: "bg-ok", warn: "bg-warn", muted: "bg-muted/60", busy: "bg-accent animate-pulse", bad: "bg-bad" }[tone];
  return <span aria-hidden className={`inline-block h-2 w-2 rounded-full ${c}`} />;
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  label,
  width = "w-24",
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  label: string;
  width?: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        aria-label={label}
        type="number"
        className={`${width} rounded-md border border-control/60 bg-panel px-2 py-1 text-right tabular-nums`}
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
        }}
      />
      {unit && <span className="text-muted">{unit}</span>}
    </span>
  );
}

export function Slider({ value, onChange, min, max, step, label, format }: { value: number; onChange: (v: number) => void; min: number; max: number; step: number; label: string; format?: (v: number) => string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <input aria-label={label} type="range" className="w-40 accent-accent" value={value} min={min} max={max} step={step} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="w-12 text-right tabular-nums text-muted">{format ? format(value) : value}</span>
    </span>
  );
}

export function Select<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <select aria-label={label} className="max-w-full rounded-md border border-control/60 bg-panel px-2 py-1" value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  label,
  width = "w-64",
  invalid,
  type = "text",
  autoComplete,
  describedBy,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label: string;
  width?: string;
  invalid?: boolean;
  type?: "text" | "password";
  /** For password fields: "new-password" (setting one) or "current-password" (entering one). */
  autoComplete?: "new-password" | "current-password";
  describedBy?: string;
}) {
  return (
    <input
      type={type}
      autoComplete={autoComplete}
      aria-describedby={describedBy}
      aria-label={label}
      aria-invalid={invalid || undefined}
      className={`${width} max-w-full rounded-md border bg-panel px-2 py-1 ${invalid ? "border-bad" : "border-control/60"}`}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement;
      d.showModal();
      // Focus the primary action (last footer button) rather than the first control.
      const target = d.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ?? d.querySelector<HTMLElement>("footer button:last-child");
      target?.focus();
    }
    if (!open && d.open) {
      d.close();
      if (opener.current instanceof HTMLElement) opener.current.focus();
    }
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} className="m-auto w-[560px] max-w-[92vw] rounded-xl border border-line bg-panel p-0 text-fg shadow-2xl backdrop:bg-bezel/60">
      <div className="border-b border-line px-5 py-3.5">
        <h2 id={id} className="text-[17px] font-semibold">
          {title}
        </h2>
      </div>
      <div className="@container max-h-[60vh] overflow-y-auto px-5 py-3">{children}</div>
      {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-3 py-3 sm:px-5">{footer}</footer>}
    </dialog>
  );
}

export function Callout({ tone, children }: { tone: "warn" | "bad" | "info"; children: ReactNode }) {
  const t = { warn: "border-warn/40 bg-warn/10", bad: "border-bad/40 bg-bad/10", info: "border-accent/25 bg-accent-soft" }[tone];
  const I = { warn: Icon.Warning, bad: Icon.Error, info: Icon.Info }[tone];
  const c = { warn: "text-warn", bad: "text-bad", info: "text-accent" }[tone];
  return (
    <div className={`mb-5 flex gap-3 rounded-lg border px-4 py-3 ${t}`}>
      <I className={`mt-0.5 shrink-0 ${c}`} />
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
    </div>
  );
}

/** Two computers side by side on the mat, with the seam between them: how a client sees its server. */
export function Seam({ left, right, state }: { left: { name: string; lit: boolean }; right: { name: string; lit: boolean }; state: "joined" | "searching" | "off" }) {
  const screen = (m: { name: string; lit: boolean }, side: string) => (
    <div
      className={`flex h-24 min-w-0 flex-1 items-center justify-center rounded-md border-[5px] border-bezel px-3 text-center font-semibold sm:h-32 ${side} ${
        m.lit ? "bg-screen text-[#10211f]" : "bg-screen-off text-mat-text"
      }`}
    >
      <span className="line-clamp-2 break-words">{m.name}</span>
    </div>
  );
  return (
    <div className="flex items-center gap-2 rounded-lg bg-mat px-5 py-7 sm:px-10">
      {screen(left, "max-w-60 ml-auto")}
      <span aria-hidden className={`h-20 w-1.5 rounded-full sm:h-28 ${state === "joined" ? "bg-seam" : state === "searching" ? "seam-search bg-seam" : "bg-screen-off"}`} />
      {screen(right, "max-w-60 mr-auto")}
    </div>
  );
}
