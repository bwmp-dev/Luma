import type { Host, HostGroup } from "../../lib/hosts";

function childIndex(groups: HostGroup[]) {
  const children = new Map<string | null, HostGroup[]>();
  for (const group of groups) {
    const siblings = children.get(group.parentId);
    if (siblings) siblings.push(group);
    else children.set(group.parentId, [group]);
  }
  return children;
}

/** A folder cannot become its own ancestor when changing its parent. */
export function parentChoices(groups: HostGroup[], id: string | undefined): HostGroup[] {
  if (!id) return groups;
  const children = childIndex(groups);
  const excluded = new Set([id]);
  for (const parent of excluded) {
    for (const child of children.get(parent) ?? []) excluded.add(child.id);
  }
  return groups.filter((group) => !excluded.has(group.id));
}

export function hostFolderView(hosts: Host[], groups: HostGroup[], selected: string | null) {
  const byId = new Map(groups.map((group) => [group.id, group]));
  const children = childIndex(groups);
  const currentGroup = selected ? byId.get(selected) : undefined;
  const breadcrumbs: HostGroup[] = [];
  const visited = new Set<string>();
  for (let group = currentGroup; group && !visited.has(group.id);) {
    visited.add(group.id);
    breadcrumbs.push(group);
    group = group.parentId ? byId.get(group.parentId) : undefined;
  }
  breadcrumbs.reverse();

  const folders = (children.get(currentGroup?.id ?? null) ?? []).map((group) => ({
    id: group.id,
    group,
    subgroups: children.get(group.id)?.length ?? 0,
    containedHosts: 0,
  }));
  // Each visible card owns a whole branch. Map iteration includes newly
  // added descendants, so every group and host needs only one visit.
  const owner = new Map(folders.map((folder) => [folder.id, folder]));
  for (const [parentId, folder] of owner) {
    for (const child of children.get(parentId) ?? []) {
      if (!owner.has(child.id)) owner.set(child.id, folder);
    }
  }
  const visibleHosts = hosts.filter((host) => {
    const folder = host.groupId ? owner.get(host.groupId) : undefined;
    if (folder) folder.containedHosts++;
    return !currentGroup || host.groupId === currentGroup.id || !!folder;
  });

  return { currentGroup, breadcrumbs, folders, visibleHosts };
}
