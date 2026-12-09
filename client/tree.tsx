import { errorKey, useText } from "./messages";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from "react-native";
import {
  getPaseoClient,
  useAgents,
  useProjects,
  useWorkspaces,
  useHosts,
  usePaseo,
  useRpc,
  useSettings,
  type AgentRef,
  type ProjectRef,
  type WorkspaceRef,
  type PluginSidebarViewProps,
} from "@getpaseo/plugin/client";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { MenuPopup } from "./menu-popup";
import { IconPicker } from "./icon-picker";
import {
  tree,
  viewState,
  renameChat,
  groupColors,
  type GroupColor,
  type ItemIcon,
} from "../shared/contracts";
import { DragSurface, type Drag, type Target, type DragActions } from "./drag";
import { useTouchDrag } from "./touch-drag";
import { FoldToolbar, isFolded } from "./fold-toolbar";
import {
  canMove,
  groupPath,
  move,
  ordered,
  place,
  unreadBranches,
  type Groups,
} from "../shared/tree";

type Ref = WorkspaceRef | AgentRef | ProjectRef;
type Entry = {
  id: string;
  title: string;
  kind: "group" | "host" | Ref["kind"];
  parent: string;
  ref?: Ref;
  offline?: boolean;
  color?: GroupColor;
};
type Edit = {
  kind: "menu" | "add" | "rename" | "move" | "create" | "archive" | "icon";
  item?: Entry;
  initial?: string;
  revision?: string;
};
const root = "";
const disclosureWidth = 24;
const titleIconSlot = 19;
// Paseo's project identity fills.
const palette: Record<GroupColor, [GroupColor, string]> = {
  red: ["red", "#b06260"],
  orange: ["orange", "#a4673a"],
  yellow: ["yellow", "#8f7838"],
  green: ["green", "#388068"],
  teal: ["teal", "#368080"],
  blue: ["blue", "#5179b0"],
  indigo: ["indigo", "#6a70b8"],
  purple: ["purple", "#7a6aa8"],
  pink: ["pink", "#b05c80"],
};
const idOf = (ref: Ref) => ref.kind + ref.key;
const hostKey = (id: string) => "host:" + id;

export function TreeView(view: PluginSidebarViewProps) {
  const t = useText();
  const data = useSettings(tree);
  const prefs = useSettings(viewState);
  const hosts = useHosts();
  const paseo = usePaseo();
  const rename = useRpc(renameChat);
  const projects = useProjects({
    orderBy: "displayName",
    groupBy: (p) => ({ key: p.ref.key, title: p.displayName }),
  });
  const workspaceNames = useWorkspaces({ groupBy: (w) => w.title || w.name });
  const chatNames = useAgents({ groupBy: (a) => a.title || t("new_chat") });
  const chatActivity = useAgents({
    where: (a) => !a.background,
    groupBy: (a) => a.lastActivityAt,
  });
  const runningChats = useAgents({
    where: (a) => !a.background && a.status === "running",
  });
  const finishedUnread = useAgents({
    where: (a) =>
      !a.background && a.requiresAttention && a.attentionReason === "finished",
  });
  const workspaces = useWorkspaces({
    where: (w) => !w.background,
    orderBy: "name",
    groupBy: (w) => idOf(w.project),
  });
  const agents = useAgents({
    where: (a) => !a.background,
    orderBy: ["createdAt", "desc"],
    groupBy: (a) => ({
      key: idOf(a.workspace),
      title: a.model ? a.provider + "/" + a.model : a.provider,
    }),
  });
  function lastProvider(workspaceId?: string) {
    return agents.find((group) => group.key === workspaceId)?.title || "codex";
  }
  const [edit, setEdit] = useState<Edit>();
  const trigger = useRef<HTMLElement | null>(null);
  const [value, setValue] = useState("");
  const [provider, setProvider] = useState("codex");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [openAfterCreate, setOpenAfterCreate] = useState<{
    hostId: string;
    id: string;
  }>();
  const drag = useRef<Drag | null>(null);
  const touch = useTouchDrag(view.layout.platform === "web");
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (mounted) setReducedMotion(v);
    });
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReducedMotion,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  const [dragging, setDragging] = useState(false);
  const [hint, setHint] = useState<Target | null>(null);
  const [peek, setPeek] = useState<string[]>([]);
  useEffect(() => {
    if (!dragging || !hint?.id || hint.zone !== "inside") return;
    const id = hint.id;
    const timer = setTimeout(
      () =>
        setPeek((previous) =>
          previous.includes(id) ? previous : [...previous, id],
        ),
      650,
    );
    return () => clearTimeout(timer);
  }, [dragging, hint]);
  const [width, setWidth] = useState(260);
  const { fontScale } = useWindowDimensions();
  const c = view.theme.colors;
  const touchLayout = view.layout.compact || view.layout.platform !== "web";
  const actionWidth = touchLayout ? 44 : 30;
  const actionGap = touchLayout ? 0 : 4;
  const lampWidth = touchLayout ? 20 : 16;
  const activeChat = view.active.agent && idOf(view.active.agent);
  const previousChat = useRef(activeChat);
  useEffect(() => {
    if (data.status !== "ready") return;
    if (previousChat.current === activeChat) return;
    previousChat.current = activeChat;
    if (!activeChat || !data.values.readMarks[activeChat]?.unread) return;
    const readMarks = { ...data.values.readMarks };
    delete readMarks[activeChat];
    void data.save({ ...data.values, readMarks }, data.revision).then((ok) => {
      if (!ok) setError(t("could_not_save_the_read_status"));
    });
  }, [activeChat, data]);

  useEffect(() => {
    if (!openAfterCreate) return;
    const ref = agents
      .flatMap((group) => group.items)
      .find(
        (ref) =>
          ref.id === openAfterCreate.id &&
          ref.hostId === openAfterCreate.hostId,
      );
    if (ref) {
      setOpenAfterCreate(undefined);
      view.navigation.openAgent(ref);
    }
  }, [agents, openAfterCreate, view.navigation]);

  function button(
    label: string,
    symbol: string,
    action: (event: GestureResponderEvent) => void,
    wide = false,
    expanded?: boolean,
    iconOffset = 0,
  ) {
    return (
      <Pressable
        key={expanded === undefined ? label : "disclosure"}
        accessibilityRole="button"
        accessibilityLabel={label}
        aria-expanded={expanded}
        accessibilityState={{ disabled: busy, expanded }}
        disabled={busy}
        onPress={action}
        style={({ pressed }) => ({
          minHeight: touchLayout ? 44 : 30,
          width: wide
            ? undefined
            : expanded === undefined
              ? actionWidth
              : disclosureWidth,
          flexShrink: wide ? 1 : 0,
          justifyContent: "center",
          alignItems: wide ? "flex-start" : "center",
          paddingLeft: wide ? 7 : touchLayout ? 4 + iconOffset : 2,
          paddingRight: wide ? 7 : touchLayout ? 4 - iconOffset : 2,
          borderRadius: 4,
          backgroundColor: pressed ? c.surface2 : "transparent",
        })}
      >
        {wide ? (
          <Text numberOfLines={1} style={{ color: c.foreground, fontSize: 13 }}>
            {symbol}
          </Text>
        ) : (
          <Icon name={symbol} size={14} color={c.foregroundMuted} />
        )}
      </Pressable>
    );
  }
  function start(next: Edit, event?: GestureResponderEvent) {
    if (!edit && view.layout.platform === "web") {
      const target: unknown = event?.currentTarget;
      trigger.current =
        target instanceof HTMLElement
          ? target
          : document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
    }
    setEdit({
      ...next,
      revision: data.status === "ready" ? data.revision : undefined,
    });
    setValue(next.initial || "");
    setError("");
    if (next.kind === "create") {
      setProvider(lastProvider(next.item?.id));
    }
  }
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      setEdit(undefined);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      setError(errorKey[message] ? t(errorKey[message]) : message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (data.status === "loading" || prefs.status === "loading")
    return (
      <Text style={{ color: c.foregroundMuted }}>{t("loading_groups")}</Text>
    );
  if (data.status !== "ready" || prefs.status !== "ready")
    return (
      <View style={{ padding: 12 }}>
        <Text style={{ color: c.foreground }}>
          {t(
            "could_not_load_groups_you_can_select_the_default_sidebar_in_settings",
          )}
        </Text>
        {button(
          t("retry"),
          t("retry"),
          () => {
            void data.reload();
            void prefs.reload();
          },
          true,
        )}
      </View>
    );
  const treeRevision = data.revision,
    deviceRevision = prefs.revision;
  const layout = data.values;
  const devicePrefs = prefs.values;
  const folded = prefs.values.folded;
  async function save(next: Groups, revision = edit?.revision ?? treeRevision) {
    if (
      !(await data.save({ ...next, readMarks: next.readMarks ?? {} }, revision))
    ) {
      await data.reload();
      throw Error(t("could_not_save_check_the_latest_layout_and_try_again"));
    }
  }
  async function saveFolded(next: Record<string, boolean>) {
    if (!(await prefs.save({ ...devicePrefs, folded: next }, deviceRevision))) {
      await prefs.reload();
      throw Error(t("could_not_save_the_expanded_state"));
    }
  }
  async function fold(id: string, closed: boolean) {
    await saveFolded({ ...folded, [id]: closed });
  }
  const names = new Map<string, string>();
  for (const group of [...workspaceNames, ...chatNames]) {
    for (const ref of group.items) names.set(idOf(ref), group.key);
  }
  const entries: Entry[] = [
    ...layout.groups.map((g) => ({
      ...g,
      kind: "group" as const,
      parent: root,
    })),
    ...hosts.map((h) => ({
      id: hostKey(h.serverId),
      title: h.label,
      kind: "host" as const,
      parent: root,
      offline: h.status !== "online",
    })),
    ...projects.map((g) => ({
      id: idOf(g.items[0]),
      title: g.title!,
      kind: "project" as const,
      ref: g.items[0],
      parent: hostKey(g.items[0].hostId),
    })),
    ...[...workspaces, ...agents].flatMap((group) =>
      group.items.map((ref) => ({
        id: idOf(ref),
        title: names.get(idOf(ref)) || ref.id,
        kind: ref.kind,
        parent: group.key,
        ref,
      })),
    ),
  ];
  const byId = new Map(entries.map((e) => [e.id, e]));
  const natural = new Map(entries.map((e) => [e.id, e.parent]));
  const containers = entries.filter((e) => e.kind !== "agent");
  const children = new Map<string, Entry[]>();
  const displayParents = new Map<string, string>();
  for (const e of entries) {
    const target = layout.parents[e.id] ?? e.parent;
    const parent = byId.has(target) ? target : root;
    displayParents.set(e.id, parent);
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(e);
  }
  for (const [parent, items] of children) ordered(items, layout.orders[parent]);
  const activityById = new Map<string, string>();
  for (const group of chatActivity)
    for (const ref of group.items) activityById.set(idOf(ref), group.key);
  const nativeUnread = new Set(finishedUnread.map(idOf));
  const unreadChats = new Set(nativeUnread);
  for (const [id, mark] of Object.entries(layout.readMarks)) {
    if (activityById.get(id) !== mark.activity) continue;
    if (mark.unread) unreadChats.add(id);
    else unreadChats.delete(id);
  }
  const online = new Set(
    hosts.filter((h) => h.status === "online").map((h) => h.serverId),
  );
  const working = unreadBranches(
    runningChats.filter((a) => online.has(a.hostId)).map(idOf),
    displayParents,
  );
  const unread = unreadBranches(unreadChats, displayParents);
  const rows: { e: Entry; depth: number; closed: boolean }[] = [];
  const pending = [...(children.get(root) || [])]
    .reverse()
    .map((e) => ({ e, depth: 0 }));
  const visited = new Set<string>();
  const iconDepths = new Set<number>();
  while (pending.length) {
    const { e, depth } = pending.pop()!;
    if (visited.has(e.id)) continue;
    visited.add(e.id);
    const closed = !peek.includes(e.id) && isFolded(e, folded);
    rows.push({ e, depth, closed });
    if (layout.icons?.[e.id]) iconDepths.add(depth);
    if (!closed)
      for (const child of [...(children.get(e.id) || [])].reverse())
        pending.push({ e: child, depth: depth + 1 });
  }
  function open(e: Entry, closed: boolean) {
    if (e.ref?.kind === "agent") {
      const ref = e.ref;
      if (layout.readMarks[e.id]?.unread)
        void run(async () => {
          await setReadState([e.id], false);
          view.navigation.openAgent(ref);
        });
      else view.navigation.openAgent(ref);
    } else if (e.ref?.kind === "workspace")
      view.navigation.openWorkspace(e.ref);
    else void run(() => fold(e.id, !closed));
  }
  const indentStep = width < 240 ? 6 : 8;
  const indentLimit = Math.max(
    0,
    Math.min(
      72,
      width -
        (2 * actionWidth +
          actionGap +
          disclosureWidth +
          lampWidth +
          12 +
          56 * fontScale),
    ),
  );
  const activeChatVisible =
    activeChat && rows.some(({ e }) => e.id === activeChat);
  const item = edit?.item;
  const menuChats: string[] = [];
  if (edit?.kind === "menu" && item) {
    const pending = [item],
      seen = new Set<string>();
    while (pending.length) {
      const entry = pending.pop()!;
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      if (entry.kind === "agent") menuChats.push(entry.id);
      else
        for (const child of children.get(entry.id) ?? []) pending.push(child);
    }
  }
  async function setReadState(ids: string[], nextUnread: boolean) {
    const readMarks = { ...layout.readMarks };
    for (const id of ids) {
      const activity = activityById.get(id);
      if (!activity) continue;
      if (nativeUnread.has(id) === nextUnread) delete readMarks[id];
      else readMarks[id] = { activity, unread: nextUnread };
    }
    await save({ ...layout, readMarks });
  }
  function chooseColor(itemId: string, color?: GroupColor) {
    if (item?.kind !== "group") {
      const markers = { ...layout.markers };
      if (color) markers[itemId] = color;
      else delete markers[itemId];
      void run(() => save({ ...layout, markers }));
      return;
    }
    void run(() =>
      save({
        ...layout,
        groups: layout.groups.map((group) => {
          if (group.id !== itemId) return group;
          const { color: previous, ...rest } = group;
          return color ? { ...rest, color } : rest;
        }),
      }),
    );
  }
  function chooseIcon(id: string, icon?: ItemIcon) {
    const icons = { ...layout.icons };
    if (icon) icons[id] = icon;
    else delete icons[id];
    void run(() => save({ ...layout, icons }));
  }
  async function submit() {
    const name = value.trim();
    if (!name) throw Error(t("enter_a_name"));
    if (edit?.kind === "create" && item) {
      await createChat(item, provider, name);
    } else if (edit?.kind === "add") {
      const id =
        "group:" +
        Date.now().toString(36) +
        "-" +
        Math.random().toString(36).slice(2);
      await save(
        move(
          { ...layout, groups: [...layout.groups, { id, title: name }] },
          id,
          item?.id || root,
          natural,
        ),
      );
    } else if (edit?.kind === "rename" && item) {
      if (item.kind === "group")
        await save({
          ...layout,
          groups: layout.groups.map((g) =>
            g.id === item.id ? { ...g, title: name } : g,
          ),
        });
      else if (item.ref?.kind === "agent")
        await rename({
          hostId: item.ref.hostId,
          agentId: item.ref.id,
          title: name,
        });
      else if (item.ref?.kind === "workspace")
        await paseo.workspaces.ref(item.ref).setTitle(name);
    }
  }
  async function createChat(
    entry: Entry,
    requestedProvider?: string,
    title = t("new_chat"),
  ) {
    if (entry.ref?.kind !== "workspace") throw Error(t("workspace_not_found"));
    let selection = requestedProvider?.trim() || lastProvider(entry.id);
    if (!selection.includes("/")) {
      const catalog = await getPaseoClient(
        entry.ref.hostId,
      ).providers.listModels(selection);
      if (!catalog.models.length)
        throw Error(catalog.error || t("no_models_are_available"));
      selection += "/" + catalog.models[0].id;
    }
    await fold(entry.id, false);
    const created = await paseo.workspaces
      .ref(entry.ref)
      .agents.create({ config: { provider: selection }, title });
    setOpenAfterCreate({ hostId: entry.ref.hostId, id: created.id });
  }
  function dropParent(hit: Target) {
    if (hit.zone === "inside") return hit.id;
    const row = byId.get(hit.id);
    if (!row) return undefined;
    const parent = layout.parents[row.id] ?? row.parent;
    return byId.has(parent) ? parent : root;
  }
  function endDrag() {
    drag.current = null;
    setDragging(false);
    setPeek([]);
    setHint(null);
  }
  const actions: DragActions = {
    start(id) {
      if (lock.current || drag.current) return false;
      drag.current = { id, revision: treeRevision };
      setDragging(true);
      setError("");
      return true;
    },
    end: endDrag,
    preview(next) {
      setHint((old) =>
        old?.id === next?.id && old?.zone === next?.zone ? old : next,
      );
    },
    accepts(hit) {
      const src = drag.current;
      if (
        !src ||
        !byId.has(src.id) ||
        src.id === hit.id ||
        (hit.id && !byId.has(hit.id))
      )
        return false;
      const parent = dropParent(hit);
      return parent !== undefined && canMove(src.id, parent, layout, natural);
    },
    drop(hit) {
      const src = drag.current,
        parent = dropParent(hit);
      if (!src || parent === undefined) return;
      endDrag();
      void run(async () => {
        const next = place(
          layout,
          src.id,
          parent,
          natural,
          (children.get(parent) || []).map((e) => e.id),
          hit.zone === "inside" ? undefined : { id: hit.id, zone: hit.zone },
        );
        await save(next, src.revision);
        // Keep only the destination ancestry open; cancelled hovers are temporary.
        const expanded = { ...folded };
        let ancestor = parent;
        let changed = false;
        while (ancestor) {
          const row = byId.get(ancestor);
          if (!row) break;
          if (
            expanded[ancestor] ??
            (row.kind === "workspace" || row.kind === "project")
          ) {
            expanded[ancestor] = false;
            changed = true;
          }
          ancestor = layout.parents[ancestor] ?? row.parent;
        }
        if (
          changed &&
          !(await prefs.save(
            { ...devicePrefs, folded: expanded },
            deviceRevision,
          ))
        )
          throw Error(
            t("item_moved_but_the_expanded_state_could_not_be_saved"),
          );
      });
    },
  };
  touch.actions.current = actions;
  let boundary = hint ? rows.findIndex(({ e }) => e.id === hint.id) : -1;
  if (hint?.id === "") boundary = rows.length;
  else if (hint && boundary >= 0 && hint.zone !== "before") {
    const depth = rows[boundary++].depth;
    while (boundary < rows.length && rows[boundary].depth > depth) boundary++;
  }
  const dragProps = {
    web: view.layout.platform === "web",
    accent: c.accent,
    actions,
    nativeRows: touch.rows.current,
    reducedMotion,
  };
  const itemButton = (label: string, kind: Edit["kind"], initial?: string) =>
    button(label, label, () => start({ kind, item, initial }), true);
  return (
    <View
      {...touch.nativeEvents}
      style={{ flex: 1, minWidth: 0 }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <View ref={touch.header} collapsable={false}>
        <DragSurface
          {...dragProps}
          id=""
          container
          active={hint?.id === "" ? hint.zone : undefined}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingLeft: 8,
              paddingRight: 4,
            }}
          >
            <Text
              numberOfLines={1}
              style={{ flex: 1, color: c.foregroundMuted, fontSize: 12 }}
            >
              {dragging ? t("drop_at_top_level") : t("workspaces")}
            </Text>
            {button(t("add_top_level_group"), "Plus", (event) =>
              start({ kind: "add" }, event),
            )}
          </View>
        </DragSurface>
      </View>
      <FoldToolbar
        order={devicePrefs.toolbarOrder}
        reducedMotion={reducedMotion}
        saveOrder={(toolbarOrder) =>
          run(async () => {
            if (
              !(await prefs.save(
                { ...devicePrefs, toolbarOrder },
                deviceRevision,
              ))
            ) {
              await prefs.reload();
              throw Error(t("could_not_save_the_button_order_try_again"));
            }
          })
        }
        containers={containers.filter((entry) => children.has(entry.id))}
        folded={folded}
        save={(next) => void run(() => saveFolded(next))}
        disabled={busy || !!edit || dragging}
        colors={c}
        compact={touchLayout}
        web={view.layout.platform === "web"}
      />
      {error && !edit ? (
        <Text
          accessibilityRole="alert"
          style={{ color: c.statusDanger, paddingHorizontal: 8 }}
        >
          {error}
        </Text>
      ) : null}
      {edit && (
        <MenuPopup
          compact={touchLayout}
          stage={edit.kind}
          title={item?.title || t("add_top_level_group")}
          colors={c}
          anchor={trigger.current}
          dismiss={() => {
            if (!busy) {
              setEdit(undefined);
              setError("");
            }
          }}
        >
          {error && (
            <Text
              accessibilityRole="alert"
              style={{ color: c.statusDanger, paddingHorizontal: 7 }}
            >
              {error}
            </Text>
          )}
          {edit.kind === "menu" && item && (
            <>
              {item.kind !== "agent" && itemButton(t("add_subgroup"), "add")}
              {["group", "workspace", "agent"].includes(item.kind) &&
                itemButton(t("rename"), "rename", item.title)}
              {item.kind === "workspace" &&
                itemButton(
                  t("add_chat_with_provider"),
                  "create",
                  t("new_chat"),
                )}
              {itemButton(t("move_to_group"), "move")}
              {itemButton(t("icon"), "icon")}
              {menuChats.length > 0 &&
                (() => {
                  const nextUnread = !unread.has(item.id);
                  const label =
                    item.kind === "agent"
                      ? nextUnread
                        ? t("mark_as_unread")
                        : t("mark_as_read")
                      : nextUnread
                        ? t("mark_all_unread")
                        : t("mark_all_read");
                  return button(
                    label,
                    label,
                    () => void run(() => setReadState(menuChats, nextUnread)),
                    true,
                  );
                })()}
              {item.kind === "workspace" &&
                itemButton(t("archive_workspace"), "archive")}
              {
                <View
                  style={{
                    borderTopColor: c.border,
                    borderTopWidth: 1,
                    marginTop: 4,
                    paddingHorizontal: 7,
                    paddingTop: 8,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      color: c.foregroundMuted,
                      marginBottom: 4,
                    }}
                  >
                    {t("marker")}
                  </Text>
                  {[0, 3, 6].map((offset) => (
                    <View key={offset} style={{ flexDirection: "row" }}>
                      {groupColors.slice(offset, offset + 3).map((color) => {
                        const [name, fill] = palette[color];
                        const selected =
                          (item.color ?? layout.markers?.[item.id]) === color;
                        return (
                          <Pressable
                            key={color}
                            accessibilityRole="button"
                            accessibilityLabel={t(name)}
                            accessibilityState={{ selected, disabled: busy }}
                            aria-pressed={selected}
                            disabled={busy}
                            onPress={() => chooseColor(item.id, color)}
                            style={({ pressed }) => ({
                              flex: 1,
                              minHeight: 42,
                              alignItems: "center",
                              justifyContent: "center",
                              borderRadius: 4,
                              backgroundColor: pressed
                                ? c.surface2
                                : "transparent",
                            })}
                          >
                            <View
                              style={{
                                width: 18,
                                height: 18,
                                borderRadius: 9,
                                backgroundColor: fill,
                              }}
                            >
                              {selected && (
                                <View
                                  pointerEvents="none"
                                  style={{
                                    position: "absolute",
                                    top: -4,
                                    left: -4,
                                    width: 26,
                                    height: 26,
                                    borderRadius: 13,
                                    borderWidth: 2,
                                    borderColor: fill,
                                  }}
                                />
                              )}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                  {button(
                    t("no_marker"),
                    (item.color ?? layout.markers?.[item.id])
                      ? t("no_marker")
                      : "✓ " + t("no_marker"),
                    () => chooseColor(item.id),
                    true,
                  )}
                </View>
              }
            </>
          )}
          {edit.kind === "icon" && item && (
            <IconPicker
              colors={c}
              selected={layout.icons?.[item.id]}
              busy={busy}
              choose={(icon) => chooseIcon(item.id, icon)}
            />
          )}
          {edit.kind === "archive" && item?.ref?.kind === "workspace" && (
            <>
              <Text style={{ color: c.foreground, fontSize: 13 }}>
                {t("archive_this_workspace_and_its_chats")}
              </Text>
              {button(
                t("archive"),
                t("archive"),
                () =>
                  void run(async () => {
                    const ref = item.ref;
                    if (ref?.kind !== "workspace") return;
                    const result = await getPaseoClient(
                      ref.hostId,
                    ).workspaces.archive(ref.id);
                    if (result.error) throw Error(result.error);
                  }),
                true,
              )}
            </>
          )}
          {edit.kind === "move" &&
            item &&
            [
              { id: root, title: t("default_position") },
              ...containers.map((e) => ({
                id: e.id,
                title: groupPath(e.id, layout, byId),
              })),
            ]
              .filter((g) =>
                canMove(item.id, g.id || item.parent, layout, natural),
              )
              .map((g) => (
                <View key={g.id}>
                  {button(
                    t("move_to") + g.title,
                    g.title,
                    () =>
                      void run(() =>
                        save(move(layout, item.id, g.id, natural)),
                      ),
                    true,
                  )}
                </View>
              ))}
          {["add", "rename", "create"].includes(edit.kind) && (
            <>
              <Text style={{ color: c.foreground, fontSize: 13 }}>
                {edit.kind === "add"
                  ? t("new_group")
                  : edit.kind === "create"
                    ? t("new_chat")
                    : t("rename")}
              </Text>
              <TextInput
                autoFocus
                accessibilityLabel={t("name")}
                value={value}
                onChangeText={setValue}
                maxLength={200}
                placeholder={t("name")}
                placeholderTextColor={c.foregroundMuted}
                onSubmitEditing={() => void run(submit)}
                style={{
                  color: c.foreground,
                  borderWidth: 1,
                  borderColor: c.border,
                  borderRadius: 5,
                  padding: 7,
                }}
              />
              {edit.kind === "create" && (
                <TextInput
                  accessibilityLabel={t("chat_provider")}
                  value={provider}
                  onChangeText={setProvider}
                  style={{
                    color: c.foreground,
                    borderWidth: 1,
                    borderColor: c.border,
                    borderRadius: 5,
                    padding: 7,
                  }}
                />
              )}
              {button(t("save"), t("save"), () => void run(submit), true)}
            </>
          )}
          {button(
            edit.kind === "archive" ? t("cancel") : t("close"),
            edit.kind === "archive" ? t("cancel") : t("close"),
            () => {
              setEdit(undefined);
              setError("");
            },
            true,
          )}
        </MenuPopup>
      )}
      <View ref={touch.viewport} collapsable={false} style={{ flex: 1 }}>
        <ScrollView
          ref={touch.scroll}
          scrollEnabled={!touch.gesture.current?.active}
          onScroll={(e) => {
            touch.offset.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          onContentSizeChange={(_, h) => {
            touch.contentHeight.current = h;
          }}
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1 }}
        >
          {rows.map(({ e, depth, closed }, index) => {
            const project = e.ref?.kind === "project" ? e.ref : undefined;
            const canAdd = !!project || e.kind === "workspace";
            const active =
              e.ref?.kind === "agent"
                ? e.ref.key === view.active.agent?.key
                : e.ref?.kind === "workspace" &&
                  !activeChatVisible &&
                  e.ref.key === view.active.workspace?.key;
            const icon = layout.icons?.[e.id];
            const marker = e.color ?? layout.markers?.[e.id];
            const showBranchStatus = e.kind === "agent" || closed;
            const showUnread = showBranchStatus && unread.has(e.id);
            const showWorking =
              showBranchStatus && working.has(e.id);
            const hasIconSlot = iconDepths.has(depth);
            const inset = Math.min(
              depth * indentStep,
              Math.max(0, indentLimit - (hasIconSlot ? titleIconSlot : 0)),
            );
            return (
              <DragSurface
                key={e.id}
                {...dragProps}
                id={e.id}
                inset={inset}
                container={e.kind !== "agent"}
                source={dragging && drag.current?.id === e.id}
                shift={
                  hint && boundary >= 0
                    ? index === boundary
                      ? 5
                      : index === boundary - 1 && hint.zone !== "inside"
                        ? -5
                        : 0
                    : 0
                }
                active={hint?.id === e.id ? hint.zone : undefined}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    minHeight: 30,
                    marginHorizontal: 4,
                    borderRadius: 5,
                    paddingLeft: 4 + inset,
                    backgroundColor: active ? c.surface2 : "transparent",
                  }}
                >
                  {marker && (
                    <View
                      testID="group-color-marker"
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        left: 0,
                        width: 3,
                        height: 14,
                        borderRadius: 2,
                        backgroundColor: palette[marker][1],
                      }}
                    />
                  )}
                  {e.kind !== "agent" ? (
                    button(
                      (closed ? t("expand") : t("collapse")) + e.title,
                      closed ? "ChevronRight" : "ChevronDown",
                      () => void run(() => fold(e.id, !closed)),
                      false,
                      !closed,
                    )
                  ) : (
                    <View style={{ width: disclosureWidth }} />
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={
                      (showUnread
                        ? e.title +
                          (e.kind === "agent"
                            ? t("unread_response")
                            : t("unread_response_in_a_chat"))
                        : e.title) +
                      (showWorking
                        ? e.kind === "agent"
                          ? t("working")
                          : t("chat_working")
                        : "")
                    }
                    onTouchStart={
                      e.kind === "agent"
                        ? undefined
                        : (event) => touch.start(e.id, event)
                    }
                    onPress={() => {
                      if (
                        touch.suppress.current?.id === e.id &&
                        Date.now() <= touch.suppress.current.until
                      ) {
                        touch.suppress.current = null;
                        return;
                      }
                      open(e, closed);
                    }}
                    onLongPress={
                      view.layout.platform === "web" || e.kind !== "agent"
                        ? undefined
                        : () => start({ kind: "menu", item: e })
                    }
                    style={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: touchLayout ? 44 : 30,
                      flexDirection: "row",
                      alignItems: "center",
                    }}
                  >
                    {hasIconSlot && (
                      <View
                        testID="tree-item-icon-slot"
                        pointerEvents="none"
                        style={{ width: titleIconSlot, flexShrink: 0 }}
                      >
                        {icon && (
                          <View testID="tree-item-icon">
                            <Icon
                              name={icon}
                              size={14}
                              color={c.foregroundMuted}
                            />
                          </View>
                        )}
                      </View>
                    )}
                    <Text
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={{
                        flexShrink: 1,
                        color: e.offline ? c.foregroundMuted : c.foreground,
                        fontSize: 13,
                        fontWeight:
                          e.kind === "group" || e.kind === "host"
                            ? "600"
                            : "400",
                      }}
                    >
                      {e.title}
                    </Text>
                    {showWorking && (
                      <View
                        testID="tree-working"
                        pointerEvents="none"
                        style={{ marginLeft: 6, flexShrink: 0 }}
                      >
                        {reducedMotion ? (
                          <View
                            style={{
                              width: 10,
                              height: 10,
                              borderWidth: 2,
                              borderRadius: 5,
                              borderColor: c.foregroundMuted,
                              borderRightColor: "transparent",
                            }}
                          />
                        ) : (
                          <ActivityIndicator
                            size={12}
                            color={c.foregroundMuted}
                          />
                        )}
                      </View>
                    )}
                  </Pressable>
                  <View
                    pointerEvents="none"
                    style={{
                      width: lampWidth,
                      flexShrink: 0,
                      alignItems: "center",
                    }}
                  >
                    {showUnread && (
                      <View
                        testID="unread-response-dot"
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: "#3a83f7",
                        }}
                      />
                    )}
                  </View>
                  <View
                    pointerEvents={canAdd ? "auto" : "none"}
                    style={{
                      width: actionWidth,
                      flexShrink: 0,
                      marginRight: actionGap,
                    }}
                  >
                    {canAdd &&
                      button(
                        (project ? t("add_workspace_to") : t("add_chat_to")) +
                          e.title,
                        "Plus",
                        project
                          ? () => view.navigation.openProject(project)
                          : () => void run(() => createChat(e)),
                        false,
                        undefined,
                        4,
                      )}
                  </View>
                  {button(
                    t("menu_for") + e.title,
                    "Ellipsis",
                    (event) => start({ kind: "menu", item: e }, event),
                    false,
                    undefined,
                    -4,
                  )}
                </View>
              </DragSurface>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}
