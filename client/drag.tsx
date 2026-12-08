import { useEffect, useRef, type DragEvent, type ReactNode } from "react";
import { Animated, View, type LayoutRectangle } from "react-native";
import type { DropZone } from "../shared/tree";

export type Drag = { id: string; revision: string };
export type Target = { id: string; zone: DropZone };
export type DragActions = {
  start(id: string): boolean;
  end(): void;
  preview(target: Target | null): void;
  accepts(target: Target): boolean;
  drop(target: Target): void;
};

export function dropZone(container: boolean, fraction: number): DropZone {
  return container && fraction >= 0.25 && fraction <= 0.75
    ? "inside"
    : fraction < 0.5
      ? "before"
      : "after";
}

// Electron on Windows and macOS uses the browser drag session. Nothing from an
// external drag is used as an ID; the tree owns the source and its revision.
export function DragSurface({
  web,
  id,
  container,
  inset = 0,
  active,
  accent,
  actions,
  children,
  shift = 0,
  reducedMotion,
  source,
  nativeRows,
}: {
  web: boolean;
  id: string;
  container: boolean;
  inset?: number;
  active?: DropZone;
  accent: string;
  actions: DragActions;
  children: ReactNode;
  shift?: number;
  reducedMotion: boolean;
  source?: boolean;
  nativeRows: Map<string, { layout: LayoutRectangle; container: boolean }>;
}) {
  const position = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (web) return;
    if (reducedMotion) {
      position.setValue(0);
      return;
    }
    const animation = Animated.timing(position, {
      toValue: shift,
      duration: 140,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [web, position, shift, reducedMotion]);
  useEffect(
    () => () => {
      nativeRows.delete(id);
    },
    [id, nativeRows],
  );
  if (!web)
    return (
      <View
        collapsable={false}
        onLayout={(e) => {
          if (id)
            nativeRows.set(id, { layout: e.nativeEvent.layout, container });
        }}
      >
        <Animated.View
          style={{
            transform: [{ translateY: position }],
            opacity: source ? 0.55 : 1,
          }}
        >
          {children}
        </Animated.View>
        {active && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: active === "inside" ? 0 : inset + 4,
              right: 4,
              top: active === "after" ? undefined : 0,
              bottom: active === "before" ? undefined : 0,
              height: active === "inside" ? undefined : 2,
              borderRadius: active === "inside" ? 5 : 1,
              borderWidth: active === "inside" ? 1 : 0,
              borderColor: accent,
              backgroundColor: active === "inside" ? "transparent" : accent,
            }}
          />
        )}
      </View>
    );
  function target(event: DragEvent<HTMLDivElement>): Target {
    if (!id) return { id, zone: "inside" };
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientY - rect.top) / Math.max(1, rect.height);
    const zone = dropZone(container, fraction);
    return { id, zone };
  }
  return (
    <div
      draggable={!!id}
      data-tree-row={id || "root"}
      data-container={container}
      onPointerDownCapture={(e) => {
        e.currentTarget.draggable = !!id && e.pointerType === "mouse";
      }}
      onContextMenu={(e) => {
        if (!e.currentTarget.draggable) e.preventDefault();
      }}
      style={{
        minWidth: 0,
        position: "relative",
        borderRadius: 5,
        boxShadow:
          active === "inside" ? "inset 0 0 0 1px " + accent : undefined,
      }}
      onDragStart={(event) => {
        if (!id) return;
        event.stopPropagation();
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData(
          "application/x-paseo-workspace-tree",
          "move",
        );
        actions.start(id);
      }}
      onDragEnd={actions.end}
      onDragOver={(event) => {
        const hit = target(event);
        if (!actions.accepts(hit)) {
          actions.preview(null);
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        actions.preview(hit);
      }}
      onDragLeave={(event) => {
        const to = event.relatedTarget;
        if (!(to instanceof Node) || !event.currentTarget.contains(to))
          actions.preview(null);
      }}
      onDrop={(event) => {
        const hit = target(event);
        if (!actions.accepts(hit)) return;
        event.preventDefault();
        event.stopPropagation();
        actions.drop(hit);
      }}
    >
      <div
        style={
          {
            opacity: source ? 0.55 : 1,
            transform:
              shift && !reducedMotion ? `translateY(${shift}px)` : undefined,
            transition: reducedMotion ? "none" : "transform 140ms ease-out",
            userSelect: "none",
            WebkitTouchCallout: "none",
          } as React.CSSProperties
        }
      >
        {children}
      </div>
      {(active === "before" || active === "after") && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: inset + 4,
            right: 4,
            [active === "before" ? "top" : "bottom"]: 0,
            height: 2,
            backgroundColor: accent,
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
}
