import { useMemo, useState } from "react";
import { api } from "../lib/api";
import { useToast } from "../lib/toast";
import { Icon } from "../components/icons";
import type { AgentStatus, Config, DeviceId } from "../lib/types";
import { Button, Callout, Page } from "../components/ui";
import { LayoutEditor, useBoxes } from "../layout/LayoutEditor";
import { LinkPanel } from "../layout/LinkPanel";
import { placeAll } from "../layout/geometry";

export function LayoutPage({ status, config, update }: { status: AgentStatus; config: Config; update: (m: (c: Config) => void, now?: boolean) => void }) {
  const [selected, setSelected] = useState<DeviceId | null>(null);
  const { run } = useToast();
  const boxes = useBoxes(status, config);
  const placement = useMemo(() => placeAll(config.device.id, boxes, config.layout.link), [config, boxes]);
  const server = status.server;
  const setLinks = (links: Config["layout"]["link"]) => update((c) => void (c.layout.link = links), true);
  const selectedClient = selected && selected !== config.device.id ? selected : null;

  return (
    <Page
      title="Layout"
      subtitle="Arrange the screens as they stand on your desk. The cursor crosses wherever two are joined by a yellow edge."
      bleed
      actions={
        <Button icon={<Icon.Eye size={16} />} onClick={() => void run(() => api.identify())} disabled={!status.running}>
          Identify screens
        </Button>
      }
    >
      {!!server?.warnings.length && (
        <div className="px-4 md:px-9">
          {server.warnings.map((w) => (
            <Callout key={w} tone="warn">
              {w}
            </Callout>
          ))}
        </div>
      )}
      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <div className="relative h-[360px] shrink-0 sm:h-[440px] lg:h-auto lg:min-w-0 lg:flex-1 lg:shrink">
          <LayoutEditor status={status} config={config} selected={selected} onSelect={setSelected} onLinks={setLinks} />
          {server?.locked && (
            <div className="absolute top-3 left-3 rounded-md bg-seam px-2.5 py-1 font-semibold text-[#10211f]" role="status">
              Cursor locked to this screen
            </div>
          )}
        </div>
        <aside className="w-full shrink-0 bg-panel p-5 lg:w-[300px] lg:overflow-y-auto" aria-label="Selected computer">
          {selectedClient ? (
            <>
              <h2 className="mb-3 text-[17px] font-semibold break-words">{boxes.get(selectedClient)?.name}</h2>
              <LinkPanel id={selectedClient} config={config} boxes={boxes} placement={placement} onLinks={setLinks} />
            </>
          ) : (
            <div className="space-y-2 text-muted">
              <h2 className="text-[17px] font-semibold text-fg">Select a computer</h2>
              <p>Choose which screen edges lead to it, or move it with the arrow keys.</p>
              <p>A new computer appears here by itself once Nexpingdesk runs on it as a client.</p>
            </div>
          )}
        </aside>
      </div>
    </Page>
  );
}
