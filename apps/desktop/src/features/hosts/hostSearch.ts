import type { Host } from "../../lib/hosts";

/** Keep host matching consistent across the saved list and both pickers. */
export function searchHosts(hosts: Host[], query: string): Host[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return hosts;
  return hosts.filter(
    (host) =>
      host.name.toLowerCase().includes(needle) ||
      host.hostname.toLowerCase().includes(needle) ||
      host.username?.toLowerCase().includes(needle) ||
      host.tags.some((tag) => tag.toLowerCase().includes(needle)),
  );
}
