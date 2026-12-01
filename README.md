# TurboWarp Realtime Motion Capture

<img src="assets/block-icon.svg" alt="" width="48" height="48">

English | [日本語](README.ja.md)

**Documentation:** [TurboWarp extension API](docs/turbowarp-extension-api.md) ·
[Architecture](docs/architecture.md) ·
[Machine-readable manifest](dist/extension-manifest.json)

Composite TurboWarp blocks for camera and fusion applications using multiview pose estimation.

## Runnable sample

[**Try the pose and beat matching demo**](https://kubohiroya.github.io/turbowarp-realtime-motion-capture/samples/radio-beat/?lang=en). This unofficial motion recognition demo is inspired by Exercise 2 of Radio Taiso No. 1. Watch the animated guide or try the sample skeleton data without a camera. For live capture and synchronized playback, use a WebGPU-capable browser and allow camera access.

[**Open the demo in TurboWarp Editor**](https://turbowarp.org/editor?project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-realtime-motion-capture%2Fsamples%2Fpose-protocol-roundtrip.sb3) · [Download the SB3](https://kubohiroya.github.io/turbowarp-realtime-motion-capture/samples/pose-protocol-roundtrip.sb3)

Select **Run without sandbox**, then **Allow**, and click the green flag.
Valid and roundtrip equal are true; schema is pose-frame-2d, version 1. A fixed, schema-valid PoseFrame2D v1 with zero detected people is encoded and decoded. No camera, WebGPU, external hardware, or credentials are required.

This sample enables only its listed startup flag while constructing the extension, then restores the original global descriptor. The extension defaults remain OFF.

Editable sources and expected results: [`samples/README.md`](samples/README.md).
`pnpm run samples:build` / `pnpm run samples:check` / `pnpm run pages:build`

## What it does

- Displays WebRTC offer pairing codes as multipart QR sprites.
- Runs WebGPU MoveNet MultiPose for up to six people and reports PoseFrame2D v1/v2 JSON.
- Validates the owned multiview-pose JSON contracts.
- Calibrates shared cameras with a chessboard and OpenCV.js.
- Retargets external PoseFrame3D v1 data to VRM avatars in A-Frame.
- Measures camera timing, fuses synchronized 2D poses into 3D, and identifies performers by glow sticks.

## Requirements and safety

- TurboWarp with trusted unsandboxed custom extensions enabled.
- WebRTC 0.3.0 for QR/time, Camera Source 0.5.0 for video, and A-Frame 0.5.0 for avatars.
- TensorFlow.js WebGPU support for pose and WebAssembly support for calibration.

All features are startup-fixed and OFF by default. MoveNet has no CPU, WASM, or WebGL fallback. The
model loads from TF Hub unless the application supplies it through `__TWMP_POSE_MODEL__`, which a venue
without internet access needs (see the API reference). Pairing QR codes can expose ICE credentials and
local addresses; display and retain them only in a trusted environment. See the
[API reference](docs/turbowarp-extension-api.md) for exact dependencies and cleanup behavior.

## Installation

Load provider extensions first, then load `dist/turbowarp-realtime-motion-capture.js` as an unsandboxed custom
extension. The usual order is Camera Source, WebRTC, A-Frame, then Realtime Motion Capture; providers that are
not used may be omitted. A version-pinned package URL is:

```text
https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-realtime-motion-capture@0.13.2/dist/turbowarp-realtime-motion-capture.js
```

The npm package distributes a standalone browser bundle, schemas, and documentation. It does not
publish a JavaScript or TypeScript Composition API. Integrate through the TurboWarp blocks and the
versioned runtime capabilities described in the [API reference](docs/turbowarp-extension-api.md).

Set the required features once before loading the extension:

```js
globalThis.__TWMP_FEATURE_FLAGS__ = {
  qrCourierPairing: true,
  webgpuMoveNetMultiPose: true,
  frameSyncPatternV1: true,
  poseFusion3D: true,
  glowStickMarkers: true,
};
```

Omitted features remain disabled. Reload the editor and extension after changing the object.

## Quick start

```text
prepare offer QR for peer [camera-1]
show offer QR part [1] on this sprite
repeat until courier photography is complete:
  show next offer QR part on this sprite
end offer QR display
```

Part indices exposed to blocks are one-based. Continue with the feature-specific workflows in the
[API reference](docs/turbowarp-extension-api.md).

## Block reference

This section is generated from `src/block-definitions.json`. For lifecycle values, errors, JSON
contracts, and avatar rig format, see the [complete API reference](docs/turbowarp-extension-api.md).

<!-- BEGIN GENERATED BLOCKS -->

See the [TurboWarp extension API](docs/turbowarp-extension-api.md) for every block.

<!-- END GENERATED BLOCKS -->

## Compatibility

| Identifier         | Value                                            |
| ------------------ | ------------------------------------------------ |
| npm package        | `@kubohiroya/turbowarp-realtime-motion-capture`           |
| Extension ID       | `kubohiroyarealtimemotioncapture`                        |
| WebRTC capability  | `kubohiroyaWebRtcCapability`, version 2          |
| Extension manifest | `dist/extension-manifest.json`, format version 1 |

## Development

Use Node.js 24 or later and the pnpm version declared in `package.json`.

```bash
npm install --global corepack@latest
corepack enable
pnpm install --frozen-lockfile
pnpm run check
```

Implementation and release details are documented in [Architecture](docs/architecture.md).

## Rollback

Set the affected startup flag to `false`, stop the project to release temporary resources, and reload
the editor. The eight feature groups are independent; QR pairing can fall back to WebRTC's manual
offer/answer blocks. Detailed rollback behavior is in the [API reference](docs/turbowarp-extension-api.md).

## License

[Mozilla Public License 2.0](LICENSE) (SPDX: `MPL-2.0`). Bundled third-party software is listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Fixed input editing uses the optional editor API present at extension construction; late API replacement requires GUI reload and instance reconstruction. Dialogs and FixedInputs are startup flags, both off by default. Unchanged literals stay raw; reporters are never evaluated. Device/session prerequisites remain runtime checks. The canonical fixed field schema is `schemas/block-editor-fixed-inputs.schema.json`; `docs/schemas/` is generated by `scripts/generate-fixed-input-docs.mjs`. The schema URI identifies the contract and is not fetched during editing.

This S3-4 candidate pins Camera Source to the immutable Git commit `e23f2e1e3db28c5b7e0290949cf99004b689d90c`. Its manifest, lockfile, installed package bytes and transitive C3 dependency are verified together. The earlier `e11cc43ec35ff333bbefd50e8dcb461ee939c102` remains the rollback baseline. PR creation, merge, npm publication and S3-5 remain separate steps and have not been performed.
