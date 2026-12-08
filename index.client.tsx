import { messages } from "./client/messages";
import { Component, type ReactNode } from "react";
import { Text } from "react-native";
import type {
  PluginClientContext,
  PluginSidebarViewProps,
} from "@getpaseo/plugin/client";
import { TreeView } from "./client/tree";

class ViewBoundary extends Component<
  { children: ReactNode; recover(): void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.recover();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function contribute(client: PluginClientContext) {
  let removeNotice: (() => unknown) | undefined;
  let removeView: (() => unknown) | undefined;
  function recover() {
    if (!removeNotice && typeof client.addSidebarHeaderItem === "function") {
      removeNotice = client.addSidebarHeaderItem({
        id: "compatibility",
        title: messages.message("workspace_tree_compatibility"),
        Component: ({ theme }) => (
          <Text
            accessibilityRole="alert"
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: 12,
              paddingHorizontal: 12,
              paddingVertical: 6,
            }}
          >
            {client.i18n.t(
              messages,
              "the_default_sidebar_is_shown_because_workspace_tree_could_not_load_check_the_plugin_version",
            )}
          </Text>
        ),
      });
    }
    removeView?.();
  }
  if (typeof client.addSidebarView === "function") {
    removeView = client.addSidebarView({
      id: "tree",
      title: messages.message("workspace_tree"),
      Component: (props: PluginSidebarViewProps) => (
        <ViewBoundary recover={recover}>
          <TreeView {...props} />
        </ViewBoundary>
      ),
    });
  } else recover();
  return () => {
    removeView?.();
    removeNotice?.();
  };
}
