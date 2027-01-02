// What only this extension needs. `turbowarp-extension-tools repo check` runs first and checks
// what the whole family shares.
import { readdir, readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  protocolSchemaFiles,
  protocolSchemas,
} from "../src/protocol/schemas.ts";

interface PackageMetadata {
  files?: string[];
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

interface PackResult {
  version: string;
  files: { path: string }[];
}

const execFileAsync = promisify(execFile);
const errors: string[] = [];

const packageMetadata = JSON.parse(
  await readFile("package.json", "utf8"),
) as PackageMetadata;
const poseAdapter = await readFile("src/pose/tfjs-movenet.ts", "utf8");
const poseController = await readFile("src/pose/controller.ts", "utf8");
const calibrationBackend = await readFile(
  "src/calibration/opencv-backend.ts",
  "utf8",
);
const calibrationController = await readFile(
  "src/calibration/controller.ts",
  "utf8",
);
const avatarCapability = await readFile("src/avatar/aframe-port.ts", "utf8");
const avatarController = await readFile("src/avatar/controller.ts", "utf8");
const kalidokitAdapter = await readFile(
  "src/avatar/kalidokit-adapter.ts",
  "utf8",
);
const fusionController = await readFile("src/fusion/controller.ts", "utf8");
const markerSampler = await readFile("src/markers/canvas-sampler.ts", "utf8");
const fusionBuffer = await readFile("src/fusion/jitter-buffer.ts", "utf8");
const featureFlagSource = await readFile("config/feature-flags.ts", "utf8");
const protocolCodec = await readFile("src/protocol/codec.ts", "utf8");

checkPosePolicy();
checkCalibrationPolicy();
checkAvatarPolicy();
checkFusionPolicy();
checkGlowStickPolicy();
await checkProtocolOwnership();
await checkPackContents();

if (errors.length > 0) {
  throw new Error(`Repository policy check failed:\n- ${errors.join("\n- ")}`);
}

process.stdout.write("Repository policy is aligned.\n");

function checkPosePolicy() {
  const exactDependencies = {
    "@tensorflow-models/pose-detection": "2.1.3",
    "@tensorflow/tfjs-backend-webgpu": "4.22.0",
    "@tensorflow/tfjs-converter": "4.22.0",
    "@tensorflow/tfjs-core": "4.22.0",
  };
  for (const [name, version] of Object.entries(exactDependencies)) {
    if (packageMetadata.dependencies?.[name] !== version) {
      errors.push(`package.json must pin ${name} exactly to ${version}`);
    }
  }
  if (!poseAdapter.includes('setBackend("webgpu")')) {
    errors.push("MoveNet adapter must explicitly select the webgpu backend");
  }
  for (const required of [
    "MULTIPOSE_LIGHTNING",
    "enableTracking: true",
    "TrackerType.BoundingBox",
  ]) {
    if (!poseAdapter.includes(required)) {
      errors.push(`MoveNet adapter must configure ${required}`);
    }
  }
  if (/tfjs-backend-(?:cpu|wasm|webgl)/u.test(poseAdapter)) {
    errors.push(
      "MoveNet adapter must not import CPU, WASM, or WebGL fallback backends",
    );
  }
  if (
    poseAdapter.includes("getUserMedia(") ||
    poseController.includes("getUserMedia(")
  ) {
    errors.push(
      "MoveNet pipeline must acquire frames only through Camera Source",
    );
  }
}

function checkCalibrationPolicy() {
  if (
    packageMetadata.dependencies?.["@techstark/opencv-js"] !==
    "4.12.0-release.1"
  ) {
    errors.push(
      "package.json must pin @techstark/opencv-js exactly to 4.12.0-release.1",
    );
  }
  for (const required of [
    "findChessboardCorners",
    "cornerSubPix",
    "calibrateCamera",
    "Rodrigues",
  ]) {
    if (!calibrationBackend.includes(required)) {
      errors.push(`OpenCV calibration backend must call ${required}`);
    }
  }
  if (
    calibrationBackend.includes("getUserMedia(") ||
    calibrationController.includes("getUserMedia(")
  ) {
    errors.push("Calibration must acquire frames only through Camera Source");
  }
  if (!featureFlagSource.includes("cameraCalibrationV1")) {
    errors.push("Camera calibration must have a startup-fixed feature flag");
  }
}

function checkAvatarPolicy() {
  if (packageMetadata.dependencies?.kalidokit !== "1.1.5") {
    errors.push("package.json must pin Kalidokit exactly to 1.1.5");
  }
  if (
    packageMetadata.peerDependencies?.["@kubohiroya/turbowarp-aframe"] !==
    "^0.14.0"
  ) {
    errors.push(
      "package.json must use the TurboWarp-A-Frame peer caret range ^0.14.0",
    );
  }
  if (!featureFlagSource.includes("avatarRetargetV1")) {
    errors.push("Avatar retargeting must have a startup-fixed feature flag");
  }
  if (
    !avatarCapability.includes(
      'AFRAME_CAPABILITY_KEY = "turbowarpAFrameCapability"',
    ) ||
    !avatarCapability.includes("requireVersion.call(candidate, 2)") ||
    avatarCapability.includes("requireVersion(1)")
  ) {
    errors.push(
      "Avatar retargeting must require A-Frame scene capability v2 only",
    );
  }
  if (
    /ext_turbowarpaframe|object3D|querySelector|getElementById/u.test(
      avatarController,
    )
  ) {
    errors.push(
      "Avatar retargeting must not use private A-Frame or DOM internals",
    );
  }
  if (
    /triangulat|time.?offset|frame.?history|history.?query/u.test(
      avatarController,
    )
  ) {
    errors.push(
      "Avatar retargeting must not implement 3D fusion or time synchronization",
    );
  }
  if (
    !kalidokitAdapter.includes('from "kalidokit"') ||
    !kalidokitAdapter.includes("this.solver.solve(") ||
    !kalidokitAdapter.includes('runtime: "tfjs"') ||
    !kalidokitAdapter.includes("enableLegs: true")
  ) {
    errors.push(
      "Avatar retargeting must use the exact-pinned Kalidokit Pose.solve adapter",
    );
  }
  if (/Math\.(?:atan2|acos|asin)/u.test(avatarController)) {
    errors.push("Avatar retargeting must not add a custom rotation solver");
  }
}

function checkFusionPolicy() {
  if (!featureFlagSource.includes("poseFusion3D")) {
    errors.push("Pose fusion must have a startup-fixed feature flag");
  }
  if (!fusionController.includes("PoseFrame3DSchema")) {
    errors.push(
      "Fusion must validate every fused frame against the pinned PoseFrame3D v1 schema",
    );
  }
  for (const [name, source] of [
    ["src/fusion/controller.ts", fusionController],
    ["src/fusion/jitter-buffer.ts", fusionBuffer],
  ] as const) {
    if (/performance\.(?:timeOrigin|now)|clockId|clock-probe/u.test(source)) {
      errors.push(
        `${name} must carry external timestamps without implementing a clock`,
      );
    }
    if (source.includes("getUserMedia(")) {
      errors.push(`${name} must not capture media directly`);
    }
  }
}

function checkGlowStickPolicy() {
  if (!featureFlagSource.includes("glowStickMarkers")) {
    errors.push("Glow stick markers must have a startup-fixed feature flag");
  }
  if (markerSampler.includes("getUserMedia(")) {
    errors.push("Glow stick sampling must read the leased camera frame only");
  }
  if (
    !JSON.stringify(protocolSchemas["twrmc/pose-frame-2d"][2]).includes(
      "markers",
    )
  ) {
    errors.push("PoseFrame2D v2 must carry glow stick markers");
  }
}

async function checkProtocolOwnership() {
  if (packageMetadata.dependencies?.["@sinclair/typebox"] !== "0.34.52") {
    errors.push("package.json must pin @sinclair/typebox exactly to 0.34.52");
  }
  if (Reflect.has(protocolSchemas, "twmp/clock-probe")) {
    errors.push("ClockProbe belongs to the external synchronized time service");
  }
  if (
    JSON.stringify(protocolSchemas["twrmc/pose-frame-2d"]).includes("clockId")
  ) {
    errors.push("PoseFrame2D must not contain clockId");
  }
  // Timestamps in pose frames come from outside: the synchronized time service,
  // or Camera Source's capture time for a frame. Nothing under src/pose reads a
  // clock; an inference duration is measured through an injected function.
  for (const name of await readdir("src/pose")) {
    const source = await readFile(`src/pose/${name}`, "utf8");
    if (
      /performance\.(?:timeOrigin|now)|Date\.now|requestVideoFrameCallback|clockId|clock-probe/u.test(
        source,
      )
    ) {
      errors.push(
        `src/pose/${name} must carry external timestamps without implementing a clock`,
      );
    }
  }

  // This package owns the application contracts. Nothing here may treat the
  // application repository as their source of truth. The needle is assembled at
  // runtime so this guard does not match its own source.
  const applicationProtocolPath = [
    "multiview-pose",
    "packages",
    "protocol",
  ].join("/");
  for (const [name, source] of [
    ["scripts/check-repo.ts", await readFile("scripts/check-repo.ts", "utf8")],
    [
      "src/protocol/schemas.ts",
      await readFile("src/protocol/schemas.ts", "utf8"),
    ],
    ["src/protocol/codec.ts", protocolCodec],
    ["repo-policy.json", await readFile("repo-policy.json", "utf8")],
  ] as const) {
    if (source.includes(applicationProtocolPath)) {
      errors.push(
        `${name} must not depend on the application repository for schema definitions`,
      );
    }
  }
  if (packageMetadata.files?.includes("schemas/") !== true) {
    errors.push("package.json files must publish schemas/ for consumers");
  }

  for (const [filename, schema] of Object.entries(protocolSchemaFiles)) {
    let generated: string;
    try {
      generated = await readFile(`schemas/${filename}`, "utf8");
    } catch {
      errors.push(`schemas/${filename} is missing; run pnpm run schemas`);
      continue;
    }
    if (generated !== `${JSON.stringify(schema, null, 2)}\n`) {
      errors.push(
        `schemas/${filename} does not match its definition; run pnpm run schemas`,
      );
    }
    const identifier = (schema as { $id?: string }).$id ?? "";
    if (!identifier.endsWith(`/${filename}`)) {
      errors.push(`schemas/${filename} does not match its $id ${identifier}`);
    }
    const version = Number(/-v(\d+)\.json$/u.exec(filename)?.[1] ?? "0");
    const declared = (
      schema as { properties?: { version?: { const?: number } } }
    ).properties?.version?.const;
    if (version < 1 || declared !== version) {
      errors.push(
        `schemas/${filename} declares version ${String(declared)} but its filename says ${version}`,
      );
    }
  }

  const fileCount = Object.keys(protocolSchemaFiles).length;
  const versionCount = Object.values(protocolSchemas).reduce(
    (total, versions) => total + Object.keys(versions).length,
    0,
  );
  if (fileCount !== versionCount) {
    errors.push(
      `every dispatched contract version needs one published schema file (${versionCount} versions, ${fileCount} files)`,
    );
  }
}

async function checkPackContents() {
  const { stdout } = await execFileAsync("npm", [
    "pack",
    "--dry-run",
    "--ignore-scripts",
    "--foreground-scripts=false",
    "--json",
  ]);
  const [pack] = JSON.parse(stdout) as PackResult[];
  if (!pack) {
    errors.push("npm pack must report a package");
    return;
  }
  const files = new Set(pack.files.map((file) => file.path));
  const fusionFiles = [...files].filter((file) => file.startsWith("lib/"));
  for (const file of ["lib/fusion/index.js", "lib/fusion/index.d.ts"]) {
    if (!files.has(file)) errors.push(`npm pack must include ${file}`);
  }
  for (const file of fusionFiles) {
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(
      /(?:from|import\()\s*["']([^"']+)["']/gu,
    )) {
      if (!match[1]?.startsWith(".")) {
        errors.push(`${file} must not depend on ${match[1]}`);
      }
    }
  }
}
