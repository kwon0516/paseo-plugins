import type { PluginServerContext } from "@getpaseo/plugin/server";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { renameProgram } from "./server/rename-program";
import { tree, renameChat } from "./shared/contracts";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(tree);
  server.handle(renameChat, async (input) => {
    const home = process.env.PASEO_HOME || join(homedir(), ".paseo");
    const local = (await readFile(join(home, "server-id"), "utf8")).trim();
    const request = Buffer.from(JSON.stringify(input), "utf8").toString(
      "base64",
    );
    let program = process.execPath;
    let args = ["-", request];
    if (input.hostId !== local) {
      // Only administrator-provisioned SSH aliases can receive a rename request.
      const routes = JSON.parse(
        await readFile(join(home, "workspace-tree-routes.json"), "utf8"),
      );
      const route = routes[input.hostId];
      if (
        !route ||
        typeof route.alias !== "string" ||
        !/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(route.alias)
      )
        throw Error("Remote rename is not configured for this machine.");
      program = "ssh";
      args = [
        "-T",
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=5",
        route.alias,
        route.mac ? "~/.local/bin/node" : "node",
        "-",
        request,
      ];
    }
    await new Promise<void>((resolve, reject) => {
      const child = spawn(program, args, {
        windowsHide: true,
        timeout: 20000,
        stdio: ["pipe", "ignore", "pipe"],
      });
      let detail = "";
      child.stderr.setEncoding("utf8").on("data", (text) => {
        detail = (detail + text).slice(-400);
      });
      child.once("error", reject);
      child.stdin.on("error", reject);
      child.once("close", (code) =>
        code === 0
          ? resolve()
          : reject(Error(detail.trim() || "Chat rename failed.")),
      );
      child.stdin.end(renameProgram);
    });
    return true;
  });
  return () => {};
}
