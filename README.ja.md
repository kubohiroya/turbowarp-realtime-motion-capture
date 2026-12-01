# TurboWarp Realtime Motion Capture

<img src="assets/block-icon.svg" alt="" width="48" height="48">

[English](README.md) | 日本語

**ドキュメント:** [TurboWarp機能拡張API](docs/turbowarp-extension-api.ja.md) ·
[アーキテクチャ](docs/architecture.ja.md) ·
[機械可読manifest](dist/extension-manifest.json)

multiview pose estimationを使うcamera／fusion application向けの複合TurboWarp機能拡張です。

## 実行できるサンプル

[**ポーズと拍の照合デモを試す**](https://kubohiroya.github.io/turbowarp-realtime-motion-capture/samples/radio-beat/?lang=ja)。ラジオ体操第一の第2運動を参考にした非公式の動作認識デモです。カメラなしでお手本や動作確認用の骨格データを試せます。撮影と同期再生にはWebGPU対応のブラウザーとカメラへのアクセス許可が必要です。

[**TurboWarp Editorでデモを開く**](https://turbowarp.org/editor?project_url=https%3A%2F%2Fkubohiroya.github.io%2Fturbowarp-realtime-motion-capture%2Fsamples%2Fpose-protocol-roundtrip.sb3) · [SB3をダウンロード](https://kubohiroya.github.io/turbowarp-realtime-motion-capture/samples/pose-protocol-roundtrip.sb3)

**Run without sandbox**を選び**Allow**し、緑の旗を押します。
入力検証と往復一致がtrue、schemaがtwrmc/pose-frame-2d、versionが1になります。固定の人物0人の仕様適合PoseFrame2D v1 JSONを使います。カメラ・WebGPU・外部機器・認証情報は不要です。

このサンプルの起動設定だけを拡張構築中に有効にし、直後に元のglobal descriptorへ復元します。本体の既定OFFは変更しません。

元データと期待結果: [`samples/README.md`](samples/README.md).
`pnpm run samples:build` / `pnpm run samples:check` / `pnpm run pages:build`

## できること

- WebRTC offer pairing codeを複数のQR spriteとして表示します。
- WebGPU MoveNet MultiPoseで最大6人を追跡し、PoseFrame2D v1／v2 JSONを返します。
- このpackageが所有するmultiview-pose JSON contractを検証します。
- chessboardとOpenCV.jsで共有cameraをcalibrationします。
- 外部PoseFrame3D v1をA-FrameのVRMアバターへretargetします。
- camera timingを計測し、同期した2D poseを3Dへ統合して、サイリウムで演者を識別します。

## 要件と安全性

- 信頼できるunsandboxed custom extensionを利用できるTurboWarp
- QR／時刻用WebRTC 0.3.0、video用Camera Source 0.5.0、avatar用A-Frame 0.5.0
- 姿勢推定用TensorFlow.js WebGPUとcalibration用WebAssembly

全機能は起動時固定・既定OFFです。MoveNetにCPU／WASM／WebGL fallbackはありません。modelは、
アプリが`__TWMP_POSE_MODEL__`で渡さなければTF Hubから読み込みます。internetの無い会場ではこれが必要です
（APIリファレンスを参照）。QRにはICE credentialやlocal addressが含まれ得るため、
信頼できる環境だけで表示・保管してください。正確な依存関係とcleanupは
[APIリファレンス](docs/turbowarp-extension-api.ja.md)を参照してください。

## 使い方

provider拡張を先に読み込み、その後に`dist/turbowarp-realtime-motion-capture.js`をサンドボックスなしの
custom extensionとして読み込みます。通常の順序はCamera Source、WebRTC、A-Frame、Realtime Motion Capture
です。使わないproviderは省略できます。

version固定CDN URL:

```text
https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-realtime-motion-capture@0.13.2/dist/turbowarp-realtime-motion-capture.js
```

npm packageが公開するのはbrowser向けstandalone bundle、schema、文書です。Composition APIは
公開していません。TurboWarp blockとversion管理されたruntime capabilityを通じて連携します。

拡張を読み込む前に、必要な機能を1回だけ設定します。

```js
globalThis.__TWMP_FEATURE_FLAGS__ = {
  qrCourierPairing: true,
  webgpuMoveNetMultiPose: true,
  frameSyncPatternV1: true,
  poseFusion3D: true,
  glowStickMarkers: true,
};
```

省略した機能は無効です。変更後はeditorと拡張を再読み込みしてください。

```text
prepare offer QR for peer [camera-1]
show offer QR part [1] on this sprite
show next offer QR part on this sprite
end offer QR display
```

block上のpart番号は1始まりです。姿勢推定、protocol、calibration、avatarのworkflowは
[APIリファレンス](docs/turbowarp-extension-api.ja.md)へまとめています。

## 開発

```bash
npm install --global corepack@latest
corepack enable
pnpm install --frozen-lockfile
pnpm run check
```

実装・releaseの詳細は[アーキテクチャ](docs/architecture.ja.md)に記載しています。

## ロールバック

対象feature flagを`false`にし、projectを停止して一時resourceを解放してからeditorを再読み込み
します。8つの機能は独立しています。QRはWebRTCのmanual offer／answer blockへ切り戻せます。
詳細は[APIリファレンス](docs/turbowarp-extension-api.ja.md)を参照してください。

## ライセンス

[Mozilla Public License 2.0](LICENSE)（SPDX: `MPL-2.0`）。third-party softwareは
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)に記載します。

固定入力の編集は拡張構築時の任意editor APIを使います。後からのAPI追加・差替えにはGUI再読込と拡張インスタンス再構築が必要です。Dialogs/FixedInputsは起動時既定OFFです。未変更rawは保持し、reporterは評価しません。機器・sessionの実行条件は実行時検証の責務です。固定fieldのSchema正本は`schemas/block-editor-fixed-inputs.schema.json`、`docs/schemas/`は`scripts/generate-fixed-input-docs.mjs`による生成物です。Schema URIは識別子で、編集時に取得しません。

今回のS3-4候補はCamera Sourceをimmutable Git commit `e23f2e1e3db28c5b7e0290949cf99004b689d90c`へ固定し、manifest・lock・実解決のbytes・間接C3依存を一緒に検証します。旧`e11cc43ec35ff333bbefd50e8dcb461ee939c102`は切戻し基準として保持します。PR作成・merge・npm公開・S3-5は別工程であり、まだ実施していません。
