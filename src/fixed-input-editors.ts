import { createFixedInputOwnerEditors } from "@kubohiroya/turbowarp-extension-data-editor";
import schemas from "../schemas/block-editor-fixed-inputs.schema.json" with { type: "json" };
import { extensionConfig } from "./config.js";

// The schema states every rule. Clamps, fallbacks and session prerequisites stay runtime behavior.
export const fixedInputEditors = createFixedInputOwnerEditors({
  extensionId: extensionConfig.id,
  repository: "turbowarp-realtime-motion-capture",
  schemas,
  projectChoice: (_opcode, _argument, value) => value.trim(),
}).options();
