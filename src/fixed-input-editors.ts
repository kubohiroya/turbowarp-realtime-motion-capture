import { createFixedInputOwnerEditors } from "@kubohiroya/turbowarp-extension-data-editor";
import schemas from "../schemas/block-editor-fixed-inputs.schema.json" with { type: "json" };
import { extensionConfig } from "./config.js";

/** What the editing form calls each input, and the rules its schema cannot state. */
const inputTexts: Readonly<
  Record<
    string,
    Record<"ja" | "en", { readonly label: string; readonly help?: string }>
  >
> = {
  INDEX: {
    ja: { label: "表示するQRの番号", help: "用意したQRの枚数以下にします。" },
    en: {
      label: "QR part to show",
      help: "Must not exceed the number of parts prepared.",
    },
  },
  CAPTURE_TIMESTAMP_US: {
    ja: { label: "撮影時刻（マイクロ秒）" },
    en: { label: "Capture time (µs)" },
  },
  COLUMNS: {
    ja: {
      label: "列の内部コーナー数",
      help: "マス目の数ではなく、内側の角の数です。",
    },
    en: {
      label: "Inner corners per row",
      help: "Count the inner corners, not the squares.",
    },
  },
  ROWS: {
    ja: {
      label: "行の内部コーナー数",
      help: "マス目の数ではなく、内側の角の数です。",
    },
    en: {
      label: "Inner corners per column",
      help: "Count the inner corners, not the squares.",
    },
  },
  SQUARE_METERS: {
    ja: { label: "マスの一辺（m）" },
    en: { label: "Square side (m)" },
  },
  MAX_ERROR_PX: {
    ja: { label: "再投影誤差の上限（px）" },
    en: { label: "Largest reprojection error (px)" },
  },
  CONFIDENCE: {
    ja: { label: "信頼度の下限" },
    en: { label: "Lowest confidence" },
  },
  WEIGHT: {
    ja: {
      label: "表情の強さ",
      help: "0から1の範囲の外は、0か1として扱います。",
    },
    en: {
      label: "Expression weight",
      help: "Values outside 0 to 1 are treated as 0 or 1.",
    },
  },
  SECONDS: {
    ja: {
      label: "校正の時間（秒）",
      help: "6.2秒以上にします。短いと校正に失敗します。",
    },
    en: {
      label: "Calibration time (s)",
      help: "Use at least 6.2 seconds, or calibration fails.",
    },
  },
  REFRESH_US: {
    ja: {
      label: "表示のリフレッシュ間隔（マイクロ秒）",
      help: "0より大きくします。60Hzの画面では16667です。",
    },
    en: {
      label: "Display refresh interval (µs)",
      help: "Use a value greater than 0. A 60 Hz display uses 16667.",
    },
  },
  DELAY_MS: {
    ja: {
      label: "統合の遅れ（ミリ秒）",
      help: "最新のフレームから、この時間だけ前の姿勢を統合します。",
    },
    en: {
      label: "Fusion delay (ms)",
      help: "Fuses the pose this long before the newest frame.",
    },
  },
  JITTER_MS: {
    ja: { label: "ジッターの許容幅（ミリ秒）" },
    en: { label: "Jitter window (ms)" },
  },
  MIN_SCORE: {
    ja: { label: "キーポイントのスコアの下限" },
    en: { label: "Lowest keypoint score" },
  },
  TIMESTAMP_US: {
    ja: { label: "統合する時刻（マイクロ秒）" },
    en: { label: "Time to fuse (µs)" },
  },
  KEYPOINT: {
    ja: { label: "サイリウムを持つ位置" },
    en: { label: "Where the glow stick is held" },
  },
};

// The schema states every rule. Clamps, fallbacks and session prerequisites stay runtime behavior.
export const createFixedInputEditors = (japanese: boolean) =>
  createFixedInputOwnerEditors({
    extensionId: extensionConfig.id,
    repository: "turbowarp-realtime-motion-capture",
    schemas,
    projectChoice: (_opcode, _argument, value) => value.trim(),
    describe: (_opcode, argument) =>
      inputTexts[argument]?.[japanese ? "ja" : "en"],
  }).options();
