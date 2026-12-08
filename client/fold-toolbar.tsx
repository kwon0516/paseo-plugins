import { useText } from "./messages";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  AppState,
  Pressable,
  Text,
  View,
  Vibration,
} from "react-native";
import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { foldKinds, type FoldKind as Kind } from "../shared/contracts";

const controls = {
  group: { icon: "Folders" },
  host: { icon: "Monitor" },
  project: { icon: "FolderGit2" },
  workspace: { icon: "PanelsTopLeft" },
};
type Container = { id: string; kind: string };
type Folded = Record<string, boolean>;
export function isFolded(entry: Container, folded: Folded) {
  return (
    folded[entry.id] ?? (entry.kind === "project" || entry.kind === "workspace")
  );
}

function Shift({
  x,
  moving,
  web,
  children,
}: {
  x: number;
  moving: boolean;
  web: boolean;
  children: ReactNode;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!moving) {
      v.setValue(x);
      return;
    }
    const a = Animated.timing(v, {
      toValue: x,
      duration: 110,
      useNativeDriver: !web,
    });
    a.start();
    return () => a.stop();
  }, [moving, v, web, x]);
  return (
    <Animated.View style={{ transform: [{ translateX: v }] }}>
      {children}
    </Animated.View>
  );
}

type Gesture = {
  kind: Kind;
  x: number;
  y: number;
  from: number;
  to: number;
  active: boolean;
  touch: boolean;
};
export function FoldToolbar({
  containers,
  folded,
  save,
  order,
  saveOrder,
  reducedMotion,
  disabled,
  colors,
  compact,
  web,
}: {
  containers: readonly Container[];
  folded: Folded;
  save(next: Folded): void;
  order?: Kind[];
  saveOrder(next: Kind[]): Promise<void>;
  reducedMotion: boolean;
  disabled: boolean;
  colors: PluginSidebarViewProps["theme"]["colors"];
  compact: boolean;
  web: boolean;
}) {
  const t = useText();
  function label(k: Kind, collapse: boolean) {
    return t(`${collapse ? "collapse" : "expand"}_${k}`);
  }
  const kinds = [...new Set([...(order ?? []), ...foldKinds])];
  const size = compact ? 44 : 38;
  const [hovered, hover] = useState<Kind | null>(null),
    [focused, focus] = useState<Kind | null>(null),
    [dismissed, dismiss] = useState<Kind | null>(null);
  const [preview, setPreview] = useState<Kind[] | null>(null);
  const keyboard = useRef(false),
    gesture = useRef<Gesture | null>(null),
    hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    skipClick = useRef(false);
  const active = preview || disabled ? null : (hovered ?? focused);
  const tip = web && active !== dismissed ? active : null;
  function cancel() {
    clearTimeout(hold.current);
    gesture.current = null;
    setPreview(null);
  }
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") cancel();
    });
    const cleanup = () => {
      sub.remove();
      clearTimeout(hold.current);
    };
    if (!web) return cleanup;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cancel();
        dismiss(hovered ?? focused);
        return;
      }
      if (e.key === "Enter" || e.key === " ") skipClick.current = false;
      if (e.key === "Tab") {
        keyboard.current = true;
        skipClick.current = false;
        hover(null);
      }
    };
    const pointer = () => {
      keyboard.current = false;
      focus(null);
    };
    const blur = () => {
      cancel();
      hover(null);
      focus(null);
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", pointer, true);
    window.addEventListener("blur", blur);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("blur", blur);
      sub.remove();
    };
  }, [web, hovered, focused]);
  useEffect(() => () => clearTimeout(hold.current), []);
  function arranged(from: number, to: number) {
    const next = [...kinds];
    next.splice(to, 0, next.splice(from, 1)[0]);
    return next;
  }
  function begin(kind: Kind, x: number, y: number, touch: boolean) {
    cancel();
    skipClick.current = false;
    if (disabled) return;
    const from = kinds.indexOf(kind);
    const g = { kind, x, y, from, to: from, active: false, touch };
    gesture.current = g;
    if (touch)
      hold.current = setTimeout(() => {
        if (gesture.current !== g) return;
        g.active = true;
        skipClick.current = true;
        hover(null);
        focus(null);
        setPreview([...kinds]);
        if (web) navigator.vibrate?.(20);
        else Vibration.vibrate(20);
      }, 450);
  }
  function move(x: number, y: number) {
    const g = gesture.current;
    if (!g) return;
    const dx = x - g.x,
      dy = y - g.y;
    if (!g.active) {
      if (g.touch) {
        if (Math.hypot(dx, dy) > 7) {
          skipClick.current = true;
          cancel();
        }
        return;
      }
      if (Math.abs(dx) < 5) return;
      g.active = true;
      skipClick.current = true;
      focus(null);
      hover(null);
      setPreview([...kinds]);
    }
    const to = Math.max(
      0,
      Math.min(kinds.length - 1, g.from + Math.round(dx / size)),
    );
    if (to !== g.to) {
      g.to = to;
      setPreview(arranged(g.from, to));
    }
  }
  function finish(x: number, y: number) {
    move(x, y);
    const g = gesture.current;
    cancel();
    if (g?.active && g.from !== g.to && Math.abs(y - g.y) <= size * 1.5)
      void saveOrder(arranged(g.from, g.to));
  }
  const buttons = kinds.map((kind, index) => {
    const targets = containers.filter((e) => e.kind === kind),
      close = targets.some((e) => !isFolded(e, folded));
    const action = label(kind, close),
      inactive = disabled || !targets.length;
    const control = (
      <Shift
        x={preview ? (preview.indexOf(kind) - index) * size : 0}
        moving={!!preview && !reducedMotion}
        web={web}
      >
        <Pressable
          testID={"fold-toolbar-" + kind}
          accessibilityRole="button"
          accessibilityLabel={action}
          accessibilityState={{ disabled: inactive }}
          disabled={inactive}
          onFocus={() => {
            if (keyboard.current) {
              focus(kind);
              dismiss(null);
            }
          }}
          onBlur={() => focus(null)}
          onPress={() => {
            if (skipClick.current) {
              skipClick.current = false;
              return;
            }
            dismiss(kind);
            const next = { ...folded };
            for (const t of targets) next[t.id] = close;
            save(next);
          }}
          style={({ pressed }) => ({
            width: size,
            minHeight: compact ? 44 : 28,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 4,
            opacity: inactive ? 0.4 : 1,
            backgroundColor:
              !inactive &&
              (pressed ||
                active === kind ||
                (gesture.current?.active && gesture.current.kind === kind))
                ? colors.surface2
                : "transparent",
          })}
        >
          <Icon
            name={controls[kind].icon}
            size={15}
            color={colors.foregroundMuted}
          />
          <Icon
            name={close ? "ChevronUp" : "ChevronDown"}
            size={10}
            color={colors.foregroundMuted}
          />
        </Pressable>
      </Shift>
    );
    if (web)
      return (
        <div
          key={kind}
          style={{
            touchAction: "pan-y",
            userSelect: "none",
            zIndex: gesture.current?.kind === kind ? 1 : 0,
          }}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse" && !gesture.current?.active) {
              hover(kind);
              dismiss(null);
            }
          }}
          onPointerLeave={() => hover(null)}
          onPointerDownCapture={(e) => {
            if (!e.isPrimary || e.button !== 0) {
              cancel();
              return;
            }
            begin(kind, e.clientX, e.clientY, e.pointerType !== "mouse");
            const target =
              e.target instanceof Element
                ? e.target.closest("[role=button],button")
                : null;
            (target ?? e.currentTarget).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!gesture.current || !e.isPrimary) return;
            move(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (e.isPrimary) finish(e.clientX, e.clientY);
          }}
          onPointerCancel={cancel}
          onLostPointerCapture={() => {
            if (gesture.current) cancel();
          }}
          onContextMenu={(e) => {
            if (gesture.current?.touch) e.preventDefault();
          }}
          onKeyDown={(e) => {
            if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
              e.preventDefault();
              const to = index + (e.key === "ArrowLeft" ? -1 : 1);
              if (!disabled && to >= 0 && to < kinds.length)
                void saveOrder(arranged(index, to));
            }
          }}
        >
          {control}
        </div>
      );
    return (
      <View
        key={kind}
        onTouchStart={(e) => {
          const ts = e.nativeEvent.touches;
          if (ts.length === 1) begin(kind, ts[0].pageX, ts[0].pageY, true);
          else cancel();
        }}
        onTouchMove={(e) => {
          const ts = e.nativeEvent.touches;
          if (ts.length === 1) move(ts[0].pageX, ts[0].pageY);
          else cancel();
        }}
        onTouchEnd={(e) => finish(e.nativeEvent.pageX, e.nativeEvent.pageY)}
        onTouchCancel={cancel}
      >
        {control}
      </View>
    );
  });
  const tipIndex = tip ? kinds.indexOf(tip) : -1;
  return (
    <View
      style={{
        flexDirection: "row",
        paddingHorizontal: 6,
        alignItems: "center",
        zIndex: 1,
      }}
    >
      {buttons}
      {tip && tipIndex >= 0 && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: "100%",
            left: 6 + Math.round((tipIndex * size) / 2),
            right: 4,
            alignItems: "flex-start",
          }}
        >
          <Text
            role="tooltip"
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 4,
              backgroundColor: colors.surface1,
              color: colors.foreground,
              fontSize: 12,
            }}
          >
            {label(
              tip,
              containers.some((e) => e.kind === tip && !isFolded(e, folded)),
            )}
          </Text>
        </View>
      )}
    </View>
  );
}
