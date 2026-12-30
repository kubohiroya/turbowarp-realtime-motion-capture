import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import definitions from "../src/block-definitions.json" with { type: "json" };

// The build that TurboWarp Plus Editor offers to people who cannot set startup flags.
const url = new URL(
  "../dist/turbowarp-realtime-motion-capture.startup-flags.js",
  import.meta.url,
);

interface Registered {
  getInfo(): { blocks: { opcode?: string }[] };
}

async function paletteOf(source: string): Promise<string[]> {
  const registered: Registered[] = [];
  const names = new Proxy({}, { get: (_, key) => key });
  const context: Record<string, unknown> = {
    Scratch: {
      extensions: {
        unsandboxed: true,
        register: (extension: Registered) => registered.push(extension),
      },
      vm: { runtime: { on: () => {}, off: () => {}, targets: [] } },
      BlockType: names,
      ArgumentType: names,
      translate: Object.assign(
        (text: string | { default: string }) =>
          typeof text === "string" ? text : text.default,
        { setup: () => {} },
      ),
    },
    console,
    setTimeout,
    clearTimeout,
    performance,
    TextEncoder,
    TextDecoder,
    URL,
  };
  context.self = context;
  runInNewContext(source, context);
  expect(registered).toHaveLength(1);
  // The flags are set only while the extension is constructed.
  expect(context).not.toHaveProperty("__TWMP_FEATURE_FLAGS__");
  return registered[0]!
    .getInfo()
    .blocks.flatMap(({ opcode }) => (opcode ? [opcode] : []));
}

describe("the build with startup flags", () => {
  it("shows the blocks of pose estimation and the protocol, and no others", async () => {
    const expected = definitions.blocks.flatMap((block) =>
      "opcode" in block &&
      "feature" in block &&
      ["webgpuMoveNetMultiPose", "protocolV1Codec"].includes(
        String(block.feature),
      )
        ? [block.opcode]
        : [],
    );
    expect(expected).toContain("startPoseCamera");
    expect(await paletteOf(await readFile(url, "utf8"))).toEqual(expected);
  });
});
