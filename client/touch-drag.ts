import { useEffect, useRef } from "react";
import {
  AppState,
  Vibration,
  type GestureResponderEvent,
  type LayoutRectangle,
  type ScrollView,
  type View,
} from "react-native";
import { dropZone, type DragActions, type Target } from "./drag";

type Point = { x: number; y: number };
type Row = { layout: LayoutRectangle; container: boolean };
type Gesture = {
  id: string;
  origin: Point;
  point: Point;
  active: boolean;
  moved: boolean;
};

export function useTouchDrag(web: boolean) {
  const current = useRef<DragActions | null>(null);

  const rows = useRef(new Map<string, Row>());
  const viewport = useRef<View>(null);
  const header = useRef<View>(null);
  const scroll = useRef<ScrollView>(null);
  const offset = useRef(0);
  const contentHeight = useRef(0);
  const frame = useRef<LayoutRectangle | null>(null);
  const top = useRef<LayoutRectangle | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tick = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const suppress = useRef<{ id: string; until: number } | null>(null);

  function hit(p: Point): Target | null {
    if (web) {
      const el = document
        .elementFromPoint(p.x, p.y)
        ?.closest<HTMLElement>("[data-tree-row]");
      if (!el || !viewport.current) return null;
      const id = el.dataset.treeRow;
      if (
        id === "root" &&
        (header.current as unknown as HTMLElement | null)?.contains(el)
      )
        return { id: "", zone: "inside" };
      if (!id || !(viewport.current as unknown as HTMLElement).contains(el))
        return null;
      const rect = el.getBoundingClientRect();
      return {
        id,
        zone: dropZone(
          el.dataset.container === "true",
          (p.y - rect.top) / rect.height,
        ),
      };
    }
    const inside = (r: LayoutRectangle | null) =>
      r &&
      p.x >= r.x &&
      p.x < r.x + r.width &&
      p.y >= r.y &&
      p.y < r.y + r.height;
    if (inside(top.current)) return { id: "", zone: "inside" };
    if (!inside(frame.current)) return null;
    const y = p.y - frame.current!.y + offset.current;
    for (const [id, { layout, container }] of rows.current) {
      if (y >= layout.y && y < layout.y + layout.height)
        return {
          id,
          zone: dropZone(container, (y - layout.y) / layout.height),
        };
    }
    return null;
  }
  function preview(g: Gesture) {
    const t = g.moved ? hit(g.point) : null;
    current.current!.preview(t && current.current!.accepts(t) ? t : null);
  }
  function finish(drop: boolean, point?: Point) {
    clearTimeout(hold.current);
    clearInterval(tick.current);
    const g = gesture.current;
    gesture.current = null;
    if (!g?.active) return;
    suppress.current = { id: g.id, until: Date.now() + 350 };
    const t = drop && g.moved ? hit(point ?? g.point) : null;
    if (t && current.current!.accepts(t)) current.current!.drop(t);
    else current.current!.end();
  }
  function move(p: Point) {
    const g = gesture.current;
    if (!g) return;
    g.point = p;
    if (Math.hypot(p.x - g.origin.x, p.y - g.origin.y) > 7) {
      if (!g.active) {
        finish(false);
        return;
      }
      g.moved = true;
    }
    if (g.active) preview(g);
  }
  function start(id: string, e: GestureResponderEvent) {
    finish(false);
    suppress.current = null;
    if (e.nativeEvent.touches.length !== 1) return;
    const finger = e.nativeEvent.touches[0];
    const point = { x: finger.pageX, y: finger.pageY };
    const g = { id, origin: point, point, active: false, moved: false };
    gesture.current = g;
    hold.current = setTimeout(() => {
      if (gesture.current !== g || !current.current!.start(id)) return;
      g.active = true;
      suppress.current = { id, until: Infinity };
      if (web) navigator.vibrate?.(24);
      else Vibration.vibrate(24);
      viewport.current?.measure((_x, _y, width, height, x, y) => {
        frame.current = { x, y, width, height };
      });
      header.current?.measure((_x, _y, width, height, x, y) => {
        top.current = { x, y, width, height };
      });
      tick.current = setInterval(() => {
        const r = frame.current;
        if (!r || !g.moved) return;
        const { x, y } = g.point;
        if (x < r.x || x > r.x + r.width || y < r.y || y > r.y + r.height)
          return;
        const edge = y < r.y + 28 ? -8 : y > r.y + r.height - 28 ? 8 : 0;
        if (edge) {
          const next = Math.max(
            0,
            Math.min(contentHeight.current - r.height, offset.current + edge),
          );
          if (next !== offset.current)
            scroll.current?.scrollTo({ y: next, animated: false });
        }
        preview(g);
      }, 60);
    }, 450);
  }
  useEffect(() => {
    const cancel = () => finish(false);
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") cancel();
    });
    if (!web)
      return () => {
        sub.remove();
        cancel();
      };
    const moving = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        cancel();
        return;
      }
      if (gesture.current?.active && e.cancelable) e.preventDefault();
      move({ x: e.touches[0].clientX, y: e.touches[0].clientY });
    };
    const ending = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      finish(e.touches.length === 0, t && { x: t.clientX, y: t.clientY });
    };
    const extra = (e: TouchEvent) => {
      if (e.touches.length > 1) cancel();
    };
    document.addEventListener("touchstart", extra, true);
    document.addEventListener("touchmove", moving, {
      passive: false,
      capture: true,
    });
    document.addEventListener("touchend", ending, true);
    document.addEventListener("touchcancel", cancel, true);
    window.addEventListener("blur", cancel);
    return () => {
      sub.remove();
      document.removeEventListener("touchstart", extra, true);
      document.removeEventListener("touchmove", moving, true);
      document.removeEventListener("touchend", ending, true);
      document.removeEventListener("touchcancel", cancel, true);
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, [web]);
  return {
    actions: current,
    start,
    viewport,
    header,
    scroll,
    offset,
    contentHeight,
    rows,
    gesture,
    suppress,
    nativeEvents: web
      ? {}
      : {
          onTouchMove: (e: GestureResponderEvent) => {
            if (e.nativeEvent.touches.length === 1)
              move({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
            else finish(false);
          },
          onTouchEnd: (e: GestureResponderEvent) =>
            finish(!e.nativeEvent.touches.length, {
              x: e.nativeEvent.pageX,
              y: e.nativeEvent.pageY,
            }),
          onTouchCancel: () => finish(false),
        },
  };
}
