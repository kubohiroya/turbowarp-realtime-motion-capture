# TurboWarp機能拡張API

[利用ガイド](../README.ja.md) | [English](turbowarp-extension-api.md) | [アーキテクチャ](architecture.ja.md)

これは`@kubohiroya/turbowarp-realtime-motion-capture` 0.7.0の公開APIリファレンスです。正式な公開面は、
サンドボックスなしで動作するTurboWarp機能拡張のID、opcode、引数、reporter、JSON契約、runtime
capabilityです。`src/`以下のTypeScript classは実装詳細であり、npm packageのexportではありません。

## APIの識別情報と読み込み

| 項目         | 契約                                                 |
| ------------ | ---------------------------------------------------- |
| Extension ID | `kubohiroyarealtimemotioncapture`                            |
| Bundle       | `dist/turbowarp-realtime-motion-capture.js`          |
| 機械可読API  | `dist/extension-manifest.json`（`formatVersion: 1`） |
| 実行mode     | サンドボックスなしのみ                               |
| 機能選択     | 起動時固定、すべて既定OFF                            |

必要なprovider拡張を先に読み込み、bundleを読み込む前に使う機能を1回の代入で設定します。

```js
globalThis.__TWMP_FEATURE_FLAGS__ = {
  qrCourierPairing: true,
  webgpuMoveNetMultiPose: true,
  protocolV1Codec: true,
  cameraCalibrationV1: true,
  avatarRetargetV1: true,
  frameSyncPatternV1: true,
  poseFusion3D: true,
  glowStickMarkers: true,
};
globalThis.__TWMP_QR_CONFIG__ = { errorCorrectionLevel: "M" };
```

有効な機能のblockだけがpaletteに現れます。拡張読み込み後にglobal objectを変更しても反映されません。
flag変更後はprojectと拡張を再読み込みしてください。

### MoveNetのmodelの読込み元

MoveNet MultiPose Lightningは、既定ではTF Hubから読み込むため、pipelineを始めるたびにinternet接続が
必要です。オフラインで動かすアプリは`__TWMP_POSE_MODEL__`でmodelを渡します。modelを読み込む時点で
読むので、`startWebGpuMoveNetMultiPose`より前ならいつ設定してもかまいません。

```js
// アプリが配信するTF.jsのgraph model。weight shardはmodel.jsonと同じ場所に置く。
globalThis.__TWMP_POSE_MODEL__ = { url: "/models/movenet-multipose-lightning/model.json" };

// またはmemory上のmodel。解析済みのmodel.jsonと、manifestの順に並べたshardのbytes。
globalThis.__TWMP_POSE_MODEL__ = { modelJson, weights: [shard1, shard2, shard3] };
```

設定されているのに形が正しくない場合は、TF Hubへ戻らずに`model-load-failed`でpipelineを止めます。
オフラインの会場で、無いnetworkを待ち続けて理由が分からない、ということを避けるためです。

### frame syncとcalibration profileの委譲

起動時固定のflagがもう2つあります（既定はどちらもOFF）。この拡張の一部を、いまはそれを持つ兄弟拡張へ引き渡します。ほかのflagと同じく`__TWMP_FEATURE_FLAGS__`に入れます。

```js
globalThis.__TWMP_FEATURE_FLAGS__ = {
  timeSpaceSyncDelegateV1: true,   // frame syncのpatternとdecoder -> Time Space Sync
  cameraCalibrationDelegateV1: true, // calibration profile -> Camera Source
};
```

- `timeSpaceSyncDelegateV1`は、既存の`frameSyncPatternV1`のblock（patternの表示・非表示、decoderの開始・再校正・停止、状態・error・観測・timestampのreporter）を、turbowarp-time-space-syncのruntime capabilityで答えます。既存のprojectはそのまま動きます。先にTime Space Syncを読み込み、`opticalTimeSyncV1`をONにしてください。このflagのときだけ、`acknowledge that the frame sync pattern flashes`（これを実行しないとTime Space Syncはpatternを表示しません）と`set frame sync display refresh to [REFRESH_US] us`（patternを別のコンピューターが表示する場合に必要。更新間隔が分からないあいだdecoderは開始を拒否します）の2つのblockが加わります。decode rateのreporterは常に`0`を返し、decoderを再校正するとcameraはいったん解放されて取り直されます。`frameSyncPatternV1`がOFFでも、旧blockはpaletteに残ります。
- `cameraCalibrationDelegateV1`は、calibration profileをCamera Sourceの共有registryに置きます。`import CameraCalibration v1`、妥当性の確認、`camera calibration ready?`、`CameraCalibration v1 JSON`がそれを使います。校正の実行（開始・sample・solve）は、この拡張自身のOpenCV経路のままです。Camera Sourceを読み込んでください。このflagだけでも校正のblockは表示されます。

同じ経路を持つflagと委譲のflagは同時にONにできません。`frameSyncPatternV1`と`timeSpaceSyncDelegateV1`、`cameraCalibrationV1`と`cameraCalibrationDelegateV1`です。同じcameraを2回leaseし、overlayを2枚描いてしまうため、拡張を構築するときにOFFにすべきflagの名前を添えて例外を投げます。兄弟拡張が読み込まれていないときは、旧経路へ戻らず、委譲したblockがerrorを報告します。

## Runtime依存関係

| 機能                     | 必要なprovider                | Runtime境界                            |
| ------------------------ | ----------------------------- | -------------------------------------- |
| `qrCourierPairing`       | TurboWarp-WebRTC 0.3.0        | `kubohiroyaWebRtcCapability` version 2 |
| `webgpuMoveNetMultiPose` | TurboWarp-Camera-Source 0.5.0 | `acquireCamera({owner, cameraId})`     |
| `protocolV1Codec`        | なし                          | local validationのみ                   |
| `cameraCalibrationV1`    | TurboWarp-Camera-Source 0.5.0 | 共有named camera lease                 |
| `avatarRetargetV1`       | TurboWarp-A-Frame 0.5.0       | scene capability version 2のみ         |
| `frameSyncPatternV1`     | Camera Source 0.5.0とWebRTC 0.3.0 | camera frameと同期時刻              |
| `poseFusion3D`           | なし                          | blockから渡すPoseFrame2D／calibration JSON |
| `glowStickMarkers`       | pose／fusion機能              | camera pixel、Performance DSL palette、identity fusion |

この拡張は`getUserMedia()`を呼びません。姿勢推定とcalibrationはCamera Sourceが所有するcameraを
leaseします。MoveNetはTensorFlow.jsの`webgpu` backend限定で、CPU／WASM／WebGL fallbackは
ありません。初回model loadにはnetwork接続が必要な場合があります。

## 呼び出し規約

- commandは失敗時に例外となります。結果を読む前にcommand blockの完了を待ちます。
- 値やerrorがない文字列reporterは`""`、count reporterは`0`を返します。
- JSON引数にはJavaScript objectではなくJSON文字列を渡します。
- pose、calibration、avatarのIDは1〜64文字の英数字、`.`、`_`、`-`です。
- offer QRの`PEER`は前後の空白を除いて1〜128文字です。この拡張では、それ以外の文字種制限を
  加えません。
- 同時に行ったpose inference、calibration sampling／solveは、実行中の1処理を共有します。
- project停止、再読み込み、runtime破棄時にskin、detector、camera lease、一時sample、生成avatarと
  retargetのmemory stateを解放します。

## Stateと診断

| 領域        | state                                                                                                                       | error code／診断                                                                                                                                                                                                                                                                            |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Offer QR    | `disabled`, `idle`, `generating-offer`, `rendering`, `displayed`, `error`                                                   | `offer QR error`                                                                                                                                                                                                                                                                            |
| Pose        | `disabled`, `idle`, `initializing-webgpu`, `loading-model`, `acquiring-camera`, `ready`, `inferencing`, `stopping`, `error` | `webgpu-unavailable`, `model-load-failed`, `camera-unavailable`, `camera-ended`, `inference-failed`, `invalid-output`                                                                                                                                                                       |
| Protocol    | 最新schema/version、または`disabled`/`0`                                                                                    | JSON Pointer pathとmessage                                                                                                                                                                                                                                                                  |
| Calibration | `disabled`, `idle`, `acquiring-camera`, `sampling`, `ready`, `solving`, `solved`, `cancelling`, `error`                     | `invalid-board`, `camera-unavailable`, `camera-ended`, `resolution-mismatch`, `board-not-found`, `sample-low-quality`, `sample-too-similar`, `sample-limit`, `sample-insufficient`, `sample-failed`, `solve-failed`, `reprojection-too-high`, `invalid-calibration`, `credential-forbidden` |
| Avatar      | `disabled`, `idle`, `configured`, `bound`, `ready`, `partial`, `error`                                                      | `avatar retarget error`内のperson別message                                                                                                                                                                                                                                                  |
| Frame sync  | `idle`, `acquiring-camera`, `calibrating`, `ready`, `error`                                                                  | `panel-not-found`, `low-contrast`, `decode-unstable`とcamera／runtime診断 |
| Pose fusion | `idle`, `buffering`, `fusing`, `ready`, `error`                                                                              | `pose fusion error code`と`pose fusion error` |

不採用のcalibration sampleはerror codeを設定しますが、有効なsessionは次のsampleを受け付けます。
`cancel camera calibration`は最後の検証済みprofileを保持し、`cleanup camera calibration`は
そのprofileも削除します。

## JSON契約

protocol codecが受け付ける組み合わせは次の5つだけです。

| `schema`                  | `version` | 主な制約                                                         |
| ------------------------- | --------: | ---------------------------------------------------------------- |
| `twrmc/session-policy`     |         1 | camera 1〜16台、performer最大6人                                 |
| `twrmc/camera-calibration` |         1 | 3x3 intrinsic、distortion最大14係数、4x4 world変換               |
| `twrmc/pose-frame-2d`      |         1 | person最大6人、順序固定COCO-17、pixel座標                        |
| `twrmc/pose-frame-2d`      |         2 | version 1のfieldとsample済みcolor marker                          |
| `twrmc/pose-frame-3d`      |         1 | person最大6人、重複なしcamera ID 2〜16個、順序固定COCO-17、meter |
| `twrmc/performance-dsl`    |         1 | performer 1〜6人とサイリウム色                                   |

unknown field／schema／versionは拒否します。WebRTC pairing secretに関係するkey（offer、answer、
SDP、ICE、DTLS、credentialの各形式）も入れ子の深さに関係なく拒否します。timestampは非負の
safe integerのmicrosecondsで、不透明値のまま運びます。時刻同期は外部serviceの責務です。

17 keypointは次の順序に固定されています。

```text
nose, left_eye, right_eye, left_ear, right_ear,
left_shoulder, right_shoulder, left_elbow, right_elbow,
left_wrist, right_wrist, left_hip, right_hip,
left_knee, right_knee, left_ankle, right_ankle
```

## Avatar rig JSON

`register avatar asset`にはVRMのURLとrig mappingを渡します。personをbindすると空のA-Frame nodeを
作り、TurboWarp-A-Frame capability v2でVRMを読み込んで、準備ができるまで待ちます。Kalidokitの
出力はVRMのヒューマノイドのボーンを直接動かすため、mappingはboneを持たず、rootの配置と
recognition eventだけを持ちます。どのfieldも省略できます。

VRMのURLは2048文字までです。ただし`data:` URLは、アバターを同梱するプロジェクトがVRM全体を渡すため、
16 MiBまで受け付けます。

```json
{
  "root": "kalidokit",
  "rootScale": 1,
  "rootOffset": [0, 0, 0],
  "recognitionStartEvent": "twmp-recognition-start",
  "recognitionEndEvent": "twmp-recognition-end"
}
```

`root`はアバターの立ち位置を選びます。既定の`kalidokit`は、Kalidokitが画面から推定した腰を使います。
`world`はPoseFrame3Dの両腰の中点を使います。統合したフレームなら会場で測った位置なので、複数の演者の
位置関係が保たれます。PoseFrame3Dの座標はKalidokitの軸（x が見る人の右、y が下、z が見る人から遠ざかる
向き）で読むため、シーンの位置は`(x, -y, -z) × rootScale + rootOffset`です。`world`は3Dの腰だけが
bindingのthresholdを満たせば使えます。

以前のselector rigの`bones`を含むmappingは拒否します。`rootScale`は正数、confidenceは0〜1です。
recognition eventのdataは`personId`、`avatarInstanceId`と、PoseFrame3Dに値がある場合の
`timestampUs`を持つJSONです。

Kalidokitは鏡に映した自撮りの視点で解きます。`Right*`の出力は演者の左のlandmarkから計算されます。
adapterは演者自身の側を動かすため、`RightUpperArm`はVRMの`leftUpperArm`を回し、腕・手・脚も
同様に左右を入れ替えます。`Spine`と`Hips`は`spine`と`hips`を回します。各出力は、計算元の関節が
bindingのthresholdを満たすときだけ適用します。たとえば`left_shoulder`か`left_elbow`が不確かなら
`RightUpperArm`を飛ばします。

`set avatar expression [NAME] to [WEIGHT] for person [PERSON_ID]`は、personにbindしたアバターへ
`happy`や`blink`などのVRMの表情を設定し、`avatar expressions for person [PERSON_ID]`はそのVRMが
持つ表情名を返します。重みは0〜1に丸め、存在しない名前は例外にし、VRMを読み込み中のアバターは
飛ばします。Performance DSLのstart／end effectを表情へつなぐのはapplicationの役割です。たとえば
recognition start eventを受けたscriptが、DSLのeffectが指す表情を設定します。

## Blockリファレンス

全blockの表示文、opcode、型、引数ID、既定値は[英語版の自動生成リファレンス](turbowarp-extension-api.md#block-reference)を参照してください。
`dist/extension-manifest.json`は同じopcodeと引数を機械可読形式で提供します。

機能別のcommandの流れは次のとおりです。

| 機能        | 開始                                         | 主処理                                                          | 終了／cleanup                                             |
| ----------- | -------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------- |
| QR          | `prepareOfferQr`または`createAndShowOfferQr` | `showOfferQrPart`, `showNextOfferQrPart`                        | `endOfferQrDisplay`                                       |
| Pose        | `startWebGpuMoveNetMultiPose`                | `inferNextPoseFrame`                                            | `stopWebGpuMoveNetMultiPose`                              |
| Protocol    | —                                            | `protocolJsonValid`, `decodeProtocolJson`, `encodeProtocolJson` | —                                                         |
| Calibration | `startCameraCalibration`                     | `addCameraCalibrationSample`, `solveCameraCalibration`          | `cancelCameraCalibration`または`cleanupCameraCalibration` |
| Avatar      | `registerAvatarAsset`, `bindAvatarPerson`    | `applyPoseFrame3DToAvatars`                                     | `unbindAvatarPerson`または`resetAvatarRetarget`           |
| Frame sync  | `showFrameSyncPattern`, `startFrameSyncDecoder` | `takeFrameSyncObservation`                                   | `hideFrameSyncPattern`, `stopFrameSyncDecoder`            |
| Pose fusion | `startPoseFusion`, `loadFusionCameraCalibration` | `bufferPoseFrame2D`, `fuseBufferedPoseFrame3D`                | `stopPoseFusion`または`cleanupPoseFusion`                 |
| Markers     | `enableGlowStickMarkers`, `loadGlowStickPalette` | pose frame生成とfusion時に自動処理                            | `disableGlowStickMarkers`                                 |

## 互換性方針

block追加は後方互換です。extension ID、opcode、argument IDの変更は保存済み`.sb3` projectを壊す
可能性があり、migrationが必要です。manifestの`formatVersion`変更はmanifest形式の非互換revisionを
表します。consumerはunknown versionを拒否し、private runtime fieldを連携APIにしないでください。
