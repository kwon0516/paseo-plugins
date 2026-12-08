import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const groupColors = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "indigo",
  "purple",
  "pink",
] as const;
export type GroupColor = (typeof groupColors)[number];

// Paseo's nine host glyphs, followed by four workspace-tree glyphs.
export const itemIcons = [
  "Server",
  "Laptop",
  "Monitor",
  "Computer",
  "PcCase",
  "Cloud",
  "Container",
  "Cpu",
  "Terminal",
  "Folder",
  "BookMarked",
  "PanelsTopLeft",
  "MessageSquare",
] as const;
export type ItemIcon = (typeof itemIcons)[number];

export const tree = defineSettings({
  id: "tree",
  version: 1,
  scope: "host",
  schema: z.object({
    groups: z
      .array(
        z.object({
          id: z.string(),
          title: z.string(),
          color: z.enum(groupColors).optional(),
        }),
      )
      .default([]),
    parents: z.record(z.string(), z.string()).default({}),
    orders: z.record(z.string(), z.array(z.string())).default({}),
    icons: z.record(z.string(), z.enum(itemIcons)).optional(),
    markers: z.record(z.string(), z.enum(groupColors)).optional(),
    readMarks: z
      .record(
        z.string(),
        z.object({ activity: z.string(), unread: z.boolean() }),
      )
      .default({}),
  }),
});
export const foldKinds = ["group", "host", "project", "workspace"] as const;
export type FoldKind = (typeof foldKinds)[number];
export const viewState = defineSettings({
  id: "view",
  version: 1,
  scope: "device",
  schema: z.object({
    folded: z.record(z.string(), z.boolean()).default({}),
    toolbarOrder: z.array(z.enum(foldKinds)).optional(),
  }),
});
export const renameChat = defineRpc({
  name: "chat.rename",
  input: z.object({
    hostId: z.string().max(128),
    agentId: z.uuid(),
    title: z.string().trim().min(1).max(200),
  }),
  output: z.boolean(),
});
