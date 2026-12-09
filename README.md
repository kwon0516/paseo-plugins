# Workspace Tree for Paseo

Keep chats from several machines in one collapsible sidebar. For example, put two projects under a **Client work** group, expand a workspace to see its chats, and jump straight to the chat that just finished. Moving a row changes its place in the sidebar. Its files, chat history and owning machine stay where they are.

![Example tree with a machine, group, project, workspace and two chats](docs/sidebar.png)

## Install

Tested with Paseo **0.19.3**. Enable plugins on the daemon you want to share the layout from, then run on that machine:

~~~sh
paseo plugin install git:kwon0516/paseo-plugins --ref workspace
paseo plugin ls workspace-tree
~~~

Connect your desktop or phone to that daemon, allow Workspace Tree when prompted, then select **Workspace Tree** in **Settings → Sidebar → Sidebar view**. Pick the default view there to switch back. The interface follows the Paseo app language, with English and Korean available.

## Use the tree

| To | How |
| --- | --- |
| Organize items | Use the header **+** to create a group. Use **… → Add subgroup** to nest it. Drag onto a container to move inside, or drop between rows to reorder. On a phone, hold the title of a group, machine, project or workspace before dragging. **… → Move to group** also works. |
| Create a workspace or chat | The project **+** opens the project workspace flow. The workspace **+** creates and opens a chat. Choose **… → Add chat with provider** to specify the provider. |
| Rename or archive | Choose **… → Rename** on a group, workspace or chat. Renaming a chat updates its Paseo tab. **… → Archive workspace** asks for confirmation. |
| Find activity | A spinner marks a working chat, or the collapsed ancestor hiding it. A blue dot marks each visible unread chat. When a branch is collapsed, one dot on that row represents its hidden unread chats. Expanding or collapsing a row preserves read status. Use **…** to mark chats read or unread. |
| Customize | Use **… → Icon** or choose one of nine marker colors. The four header controls fold groups, machines, projects and workspaces independently. Drag the controls to reorder them. |

Clients connected to the same plugin host share the layout and markers. Expanded rows and toolbar order are stored per device.

## Remote chat renaming

On the plugin host, local chat rename runs the installed Paseo CLI. To rename chats owned by another machine, its administrator must configure non-interactive SSH and a Node/npm installation of the Paseo CLI there. In the plugin host’s Paseo home, add an entry to `workspace-tree-routes.json` using that daemon's server ID and an existing SSH alias:

~~~json
{ "srv_EXAMPLE": { "alias": "devbox" } }
~~~

The optional `"mac": true` setting selects `~/.local/bin/node` on the remote Mac. Clients allowed to use this plugin can request renames on the configured machines. Other tree features use the existing Paseo connections.

## Versions and development

The repository's default branch is a directory of plugins. Use the explicit `workspace` ref when installing this plugin. To reproduce this release, substitute `workspace-v0.1.1` for the branch name. [Report a problem](https://github.com/kwon0516/paseo-plugins/issues) with your Paseo version, platform and steps to reproduce.

With Node.js 24 and npm:

~~~sh
npm ci --legacy-peer-deps
npm run typecheck
npm test
~~~
