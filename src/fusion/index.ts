/**
 * The fusion arithmetic, published as `@kubohiroya/turbowarp-realtime-motion-capture/fusion`.
 *
 * Time alignment, association across cameras and triangulation, for an application that runs them
 * outside this extension, such as in a Worker. Nothing here reaches for a document, a camera, a
 * clock or another package.
 *
 * How a camera is described stays with the caller: build a `CameraModel` from whatever document you
 * have, and use `requireOrthonormal` to refuse a rotation that is not one.
 */
export {
  DEFAULT_FUSION_GEOMETRY_OPTIONS,
  fuseSynchronizedSample,
  type FusionGeometryOptions,
} from "./fuse.js";
export {
  depthOf,
  distortNormalized,
  meanReprojectionError,
  normalizedFromPixel,
  pixelFromNormalized,
  projectPoint,
  requireOrthonormal,
  triangulate,
} from "./geometry.js";
export type { GlowStickAssignment } from "./glow-stick.js";
export {
  DEFAULT_JITTER_BUFFER_OPTIONS,
  MultiCameraJitterBuffer,
  PoseFrameRingBuffer,
  type IngestOutcome,
  type JitterBufferOptions,
} from "./jitter-buffer.js";
export type {
  CameraModel,
  FusedPerson,
  FusedPersonMember,
  KeypointObservation,
  SynchronizedCameraSample,
  SynchronizedKeypoint2D,
  SynchronizedPerson2D,
  SynchronizedPoseSample,
  TimedKeypoint2D,
  TimedPerson2D,
  TimedPoseFrame2D,
  Vector3,
} from "./types.js";
