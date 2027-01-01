import { useRef } from "react";
import { HostsPanel } from "./HostsPanel";

export function HostsScreen() {
  const viewport = useRef<HTMLDivElement>(null);
  return (
    <div className="relative h-full overflow-hidden bg-background">
      <div ref={viewport} className="h-full overflow-y-auto px-7 py-5">
        <HostsPanel viewport={viewport} />
      </div>
    </div>
  );
}
