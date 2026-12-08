import { useText } from "./messages";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Text, View } from "react-native";
import { Modal } from "@getpaseo/plugin/client/ui";
import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";

type Props = {
  compact: boolean;
  title: string;
  stage: string;
  anchor: HTMLElement | null;
  colors: PluginSidebarViewProps["theme"]["colors"];
  dismiss(): void;
  children: ReactNode;
};

export function MenuPopup(props: Props) {
  if (!props.compact) return <DesktopPopup {...props} />;
  return (
    <Modal
      open
      title={props.title}
      onOpenChange={(open) => {
        if (!open) props.dismiss();
      }}
    >
      <Modal.Content contentContainerStyle={{ padding: 12, gap: 0 }}>
        <View testID="tree-edit-popup" style={{ gap: 4 }}>
          {props.children}
        </View>
      </Modal.Content>
    </Modal>
  );
}

function DesktopPopup({
  title,
  stage,
  anchor,
  colors,
  dismiss,
  children,
}: Props) {
  const t = useText();
  const ref = useRef<HTMLDialogElement>(null);
  const outsidePress = useRef(false);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const position = () => {
      const r = anchor?.getBoundingClientRect();
      const pad = 8;
      const width = dialog.offsetWidth;
      const left =
        r && r.right + pad + width <= window.innerWidth - pad
          ? r.right + pad
          : (r?.left ?? window.innerWidth / 2) - width - pad;
      dialog.style.left =
        Math.max(pad, Math.min(left, window.innerWidth - width - pad)) + "px";
      dialog.style.top =
        Math.max(
          pad,
          Math.min(
            r?.top ?? pad,
            window.innerHeight - dialog.offsetHeight - pad,
          ),
        ) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(dialog);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      dialog.close();
      if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    };
  }, [anchor]);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.scrollTop = 0;
    const first =
      (stage === "archive"
        ? dialog.querySelector<HTMLElement>(`[aria-label="${t("cancel")}"]`)
        : null) ??
      dialog.querySelector<HTMLElement>("input, textarea") ??
      dialog.querySelector<HTMLElement>(
        'button:not(:disabled), [role="button"][tabindex="0"]',
      );
    first?.focus({ preventScroll: true });
  }, [stage, t]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onPointerDown={(e) => {
        outsidePress.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (!outsidePress.current || e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX >= r.right ||
          e.clientY < r.top ||
          e.clientY >= r.bottom
        )
          dismiss();
      }}
      style={{
        position: "fixed",
        inset: "auto",
        margin: 0,
        width: 244,
        maxWidth: "calc(100vw - 16px)",
        maxHeight: "calc(100vh - 16px)",
        overflowY: "auto",
        boxSizing: "border-box",
        background: colors.surface1,
        color: colors.foreground,
        border: "1px solid " + colors.border,
        borderRadius: 8,
        padding: 6,
        boxShadow: "0 4px 16px rgba(0,0,0,0.18)",
      }}
    >
      <View testID="tree-edit-popup" style={{ gap: 2 }}>
        <Text
          numberOfLines={2}
          style={{
            color: colors.foregroundMuted,
            fontSize: 12,
            marginHorizontal: 7,
            marginVertical: 5,
          }}
        >
          {title}
        </Text>
        {children}
      </View>
    </dialog>
  );
}
