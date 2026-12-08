import type { GroupColor, ItemIcon } from "./contracts";

export type Groups = {
  groups: { id: string; title: string; color?: GroupColor }[];
  parents: Record<string, string>;
  orders: Record<string, string[]>;
  icons?: Record<string, ItemIcon>;
  markers?: Record<string, GroupColor>;
  readMarks?: Record<string, { activity: string; unread: boolean }>;
};

export function canMove(
  id: string,
  destination: string,
  data: Groups,
  natural: Map<string, string>,
) {
  const seen = new Set([id]);
  let next = destination;
  while (next) {
    if (seen.has(next) || !natural.has(next)) return false;
    seen.add(next);
    next = data.parents[next] ?? natural.get(next) ?? "";
  }
  return true;
}

export function move(
  data: Groups,
  id: string,
  destination: string,
  natural: Map<string, string>,
): Groups {
  const parents = { ...data.parents };
  if (destination) parents[id] = destination;
  else delete parents[id];
  if (
    !canMove(
      id,
      destination || natural.get(id) || "",
      { ...data, parents },
      natural,
    )
  )
    throw Error("Cannot move an item into itself or one of its descendants.");
  return { ...data, parents };
}

export function groupPath(
  id: string,
  data: Groups,
  entries: Map<string, { parent: string; title: string }>,
) {
  const parts: string[] = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    const item = entries.get(id);
    if (!item) break;
    seen.add(id);
    parts.unshift(item.title);
    id = data.parents[id] ?? item.parent;
  }
  return parts.join(" › ");
}

export type DropZone = "before" | "inside" | "after";

// Shared ancestors only need to be followed once, even across many unread chats.
export function unreadBranches(
  unreadIds: Iterable<string>,
  displayParents: ReadonlyMap<string, string>,
): Set<string> {
  const marked = new Set<string>();
  for (const id of unreadIds) {
    let current = id;
    while (current && !marked.has(current)) {
      const parent = displayParents.get(current);
      if (parent === undefined) break;
      marked.add(current);
      current = parent;
    }
  }
  return marked;
}

// An empty stored parent explicitly places an item at the top level. Removing
// the override (the menu's default position) restores its natural Paseo parent.
export function place(
  data: Groups,
  id: string,
  parent: string,
  natural: Map<string, string>,
  visibleSiblings: readonly string[],
  neighbor?: { id: string; zone: "before" | "after" },
): Groups {
  if (!natural.has(id) || !canMove(id, parent, data, natural))
    throw Error("Cannot move an item into itself or one of its descendants.");
  if (
    neighbor &&
    (neighbor.id === id || !visibleSiblings.includes(neighbor.id))
  )
    throw Error("The drop target changed.");
  const orders = { ...data.orders };
  const oldParent = data.parents[id] ?? natural.get(id) ?? "";
  if (orders[oldParent])
    orders[oldParent] = orders[oldParent].filter((key) => key !== id);
  const siblings = new Set(orders[parent] || []);
  for (const key of visibleSiblings) siblings.add(key);
  siblings.delete(id);
  const next = [...siblings];
  const at = neighbor
    ? next.indexOf(neighbor.id) + Number(neighbor.zone === "after")
    : next.length;
  next.splice(at, 0, id);
  orders[parent] = next;
  return { ...data, parents: { ...data.parents, [id]: parent }, orders };
}

export function ordered<T extends { id: string }>(
  items: T[],
  ids: readonly string[] = [],
) {
  const ranks = new Map(ids.map((id, index) => [id, index]));
  return items.sort(
    (a, b) => (ranks.get(a.id) ?? ranks.size) - (ranks.get(b.id) ?? ranks.size),
  );
}
