type TurboWarpExtension =
  import("@kubohiroya/turbowarp-runtime-adapter/extension").TurboWarpExtension;

interface TurboWarpRenderer {
  createSVGSkin?(svg: string): number;
  destroySkin?(skinId: number): void;
  updateDrawableSkinId?(drawableId: number, skinId: number): void;
  _allDrawables?: Array<{ _skin?: { _id?: number } } | undefined>;
}

interface TurboWarpTarget {
  drawableID?: number | null;
  isStage?: boolean;
  isOriginal?: boolean;
}

interface TurboWarpBlockUtility {
  target?: TurboWarpTarget;
}

interface TurboWarpRuntime {
  renderer?: TurboWarpRenderer;
  targets?: TurboWarpTarget[];
  requestRedraw?(): void;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  off?(event: string, listener: (...args: unknown[]) => void): void;
  [key: string]: unknown;
}

type ExtensionHost =
  import("@kubohiroya/turbowarp-runtime-adapter/extension").ExtensionHost;

interface ScratchApi extends ExtensionHost {
  vm?: { runtime?: TurboWarpRuntime };
}

declare const Scratch: ScratchApi;

declare module "@kubohiroya/turbowarp-zxing/zxing.js";
