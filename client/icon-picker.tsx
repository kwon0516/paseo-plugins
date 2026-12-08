import { useText } from "./messages";
import { Pressable, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { itemIcons, type ItemIcon } from "../shared/contracts";

const labels: Record<ItemIcon, import("./messages").Key> = {
  Server: "server",
  Laptop: "laptop",
  Monitor: "monitor",
  Computer: "mini_pc",
  PcCase: "pc_case",
  Cloud: "cloud",
  Container: "container",
  Cpu: "cpu",
  Terminal: "terminal",
  Folder: "folder",
  BookMarked: "repository",
  PanelsTopLeft: "panels",
  MessageSquare: "chat_bubble",
};

export function IconPicker({
  colors,
  selected,
  busy,
  choose,
}: {
  colors: PluginSidebarViewProps["theme"]["colors"];
  selected?: ItemIcon;
  busy: boolean;
  choose(icon?: ItemIcon): void;
}) {
  const t = useText();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
      {[...itemIcons, undefined].map((icon) => {
        const label = icon ? t(labels[icon]) : t("no_icon");
        const active = icon === selected;
        return (
          <Pressable
            key={icon ?? "none"}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: active, disabled: busy }}
            aria-pressed={active}
            disabled={busy}
            onPress={() => choose(icon)}
            style={({ pressed }) => ({
              width: "31%",
              minHeight: 52,
              alignItems: "center",
              justifyContent: "center",
              gap: 3,
              paddingVertical: 4,
              borderRadius: 5,
              borderWidth: 1,
              borderColor: active ? colors.accent : "transparent",
              backgroundColor:
                active || pressed ? colors.surface2 : "transparent",
            })}
          >
            <Icon name={icon ?? "Ban"} size={17} color={colors.foreground} />
            <Text
              style={{
                fontSize: 11,
                color: colors.foreground,
                textAlign: "center",
              }}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
