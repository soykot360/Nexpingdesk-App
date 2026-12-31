import { useState } from "react";
import type { AgentStatus, Config } from "../lib/types";
import { useToast } from "../lib/toast";
import { checkForUpdate, installUpdate, parseNotes, useUpdates } from "../lib/updates";
import { Button, Callout, Page, Row, Section, Spinner, Switch } from "../components/ui";

type Update = (m: (c: Config) => void, now?: boolean) => void;

export function UpdatesPage({ status, config, update }: { status: AgentStatus; config: Config; update: Update }) {
  const { found, installing, supported, progress, error } = useUpdates();
  const { run, show } = useToast();
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    await run(async () => {
      if (!(await checkForUpdate())) show("Nexpingdesk is up to date", "success");
    });
    setChecking(false);
  };
  const step = progress === 100 ? "Installing. Your system may ask for an administrator's approval." : "Downloading";

  return (
    <Page title="Updates" subtitle={`This computer runs Nexpingdesk ${status.version}.`}>
      {error && <Callout tone="bad">{error}</Callout>}
      {found ? (
        <section className="mb-4 rounded-lg bg-mat px-5 py-6 text-on-mat sm:px-8" aria-label="Available update">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[21px] font-semibold tracking-[-0.01em]">Nexpingdesk {found.version} is available</h2>
              <p className="mt-1 text-mat-text">Your settings and layout stay. Sharing stops for a few seconds while the app restarts.</p>
            </div>
            {/* Stays in place while it works, so the keyboard focus does too. */}
            <button
              type="button"
              aria-disabled={installing}
              onClick={() => !installing && void installUpdate()}
              className="rounded-lg bg-on-mat px-4 py-2 font-semibold text-[#10211f] hover:bg-white focus-on-mat aria-disabled:opacity-50 aria-disabled:hover:bg-on-mat"
            >
              Install update
            </button>
          </div>
          {installing && (
            <div className="mt-5">
              <div className="mb-2 flex justify-between gap-4">
                <span role="status">{step}</span>
                {progress != null && progress < 100 && <span className="tabular-nums">{progress}%</span>}
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-screen-off" role="progressbar" aria-label="Download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress ?? undefined}>
                <div className="h-full bg-on-mat transition-[width]" style={{ width: `${progress ?? 0}%` }} />
              </div>
            </div>
          )}
        </section>
      ) : null}
      {found && found.notes && (
        <Section title="What's new">
          <div className="max-w-[68ch] space-y-3 py-2.5 select-text">
            {parseNotes(found.notes).map((b, i) =>
              b.kind === "list" ? (
                <ul key={i} className="list-disc space-y-1.5 pl-5">
                  {b.items.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              ) : b.kind === "heading" ? (
                <h3 key={i} className="font-semibold">
                  {b.text}
                </h3>
              ) : (
                <p key={i}>{b.text}</p>
              ),
            )}
          </div>
        </Section>
      )}
      <Section title="Checking">
        <Row
          label="Check for updates automatically"
          hint="Every six hours while Nexpingdesk runs. You choose when to install. Each computer updates itself."
        >
          <Switch label="Check for updates automatically" checked={config.general.auto_update} onChange={(v) => update((c) => void (c.general.auto_update = v), true)} />
        </Row>
        <Row label="Check now" hint={supported ? "Asks GitHub for the newest release." : "This copy was not installed from a Nexpingdesk package, so it can't update itself."}>
          <Button disabled={checking || installing || !supported} icon={checking ? <Spinner size={14} /> : undefined} onClick={() => void check()}>
            {checking ? "Checking…" : "Check for updates"}
          </Button>
        </Row>
      </Section>
    </Page>
  );
}
