import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const [{ stdout: modified }, { stdout: untracked }] = await Promise.all([
  execFileAsync("git", ["diff", "--name-only", "--", "dist"], {
    cwd: repositoryRoot,
  }),
  execFileAsync(
    "git",
    ["ls-files", "--others", "--exclude-standard", "--", "dist"],
    { cwd: repositoryRoot },
  ),
]);

const staleFiles = `${modified}${untracked}`;
if (staleFiles.length > 0) {
  process.stderr.write("Generated dist files are not up to date:\n");
  process.stderr.write(staleFiles);
  process.exitCode = 1;
}

const distUrl = new URL("../dist/", import.meta.url);
const expectedFiles = [
  "extension-manifest.json",
  "extension-package.json",
  "turbowarp-realtime-motion-capture.js",
  "turbowarp-realtime-motion-capture.startup-flags.js",
];
const files = (await readdir(distUrl)).sort();
if (JSON.stringify(files) !== JSON.stringify(expectedFiles)) {
  throw new Error(
    `dist must contain only ${expectedFiles.join(", ")}; found ${files.join(", ")}`,
  );
}

const bundle = await readFile(
  new URL("turbowarp-realtime-motion-capture.js", distUrl),
  "utf8",
);
const variant = await readFile(
  new URL("turbowarp-realtime-motion-capture.startup-flags.js", distUrl),
  "utf8",
);
if (
  !variant.startsWith("// Name: ") ||
  !variant.includes("// ID: kubohiroyarealtimemotioncapture\n") ||
  !variant.includes(bundle)
) {
  throw new Error(
    "dist/turbowarp-realtime-motion-capture.startup-flags.js must be the bundle wrapped with its startup flags.",
  );
}
