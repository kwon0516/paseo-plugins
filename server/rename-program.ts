// Passed intact to Node on the owning host. Request data is a separate base64 argument.
export const renameProgram = String.raw`
// Run on the owning machine. Titles always travel as data, including on Windows.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");

try {
  const { hostId, agentId, title } = JSON.parse(Buffer.from(process.argv[2], "base64").toString("utf8"));
  const home = process.env.PASEO_HOME || path.join(os.homedir(), ".paseo");
  if (fs.readFileSync(path.join(home, "server-id"), "utf8").trim() !== hostId ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(agentId) ||
      typeof title !== "string" || !title.trim() || title.length > 200) throw Error("Invalid rename request.");
  const dirs = [path.dirname(process.execPath), ...(process.env.PATH || "").split(path.delimiter), path.join(os.homedir(), ".local/bin")];
  const candidates = dirs.flatMap(dir => [path.join(dir, "node_modules/@getpaseo/cli/bin/paseo"),
    path.resolve(dir, "../lib/node_modules/@getpaseo/cli/bin/paseo"), path.join(dir, "paseo")]);
  const bin = candidates.find(file => {
    try { return fs.realpathSync(file).replaceAll("\\","/").endsWith("/@getpaseo/cli/bin/paseo"); }
    catch { return false; }
  });
  if (!bin) throw Error("Paseo CLI not found.");
  execFileSync(process.execPath, [bin, "agent", "update", agentId, "--name=" + title, "--home", home, "--json"],
    { windowsHide: true, timeout: 15000, stdio: ["ignore", "ignore", "pipe"] });
} catch (error) {
  process.stderr.write(error.status === undefined ? error.message : "Paseo declined the rename.");
  process.exitCode = 1;
}
`;
