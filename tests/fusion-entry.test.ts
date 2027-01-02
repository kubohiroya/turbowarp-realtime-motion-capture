import { describe, expect, it } from "vitest";
import * as fusion from "../src/fusion/index.js";
import type { CameraModel } from "../src/fusion/index.js";
import { createCameraModel } from "../src/fusion/geometry.js";
import {
  lookAtCalibration,
  poseFrame2D,
  projectPerson,
  skeleton,
} from "./fusion-fixtures.js";

const calibrations = [
  lookAtCalibration("camera-1", { x: -3, y: 1.5, z: 3 }),
  lookAtCalibration(
    "camera-2",
    { x: 3, y: 1.5, z: 3 },
    undefined,
    [0.05, -0.02, 0.001, 0.001],
  ),
  lookAtCalibration("camera-3", { x: 0, y: 2, z: -4 }),
];

/** A model as a consumer writes it: plain values, no calibration document. */
function consumerModels(): Map<string, CameraModel> {
  return new Map(
    calibrations.map((calibration) => [
      calibration.cameraId,
      structuredClone(createCameraModel(calibration)),
    ]),
  );
}

describe("fusion entry", () => {
  it("publishes exactly the arithmetic", () => {
    expect(Object.keys(fusion).sort()).toEqual([
      "DEFAULT_FUSION_GEOMETRY_OPTIONS",
      "DEFAULT_JITTER_BUFFER_OPTIONS",
      "MultiCameraJitterBuffer",
      "PoseFrameRingBuffer",
      "depthOf",
      "distortNormalized",
      "fuseSynchronizedSample",
      "meanReprojectionError",
      "normalizedFromPixel",
      "pixelFromNormalized",
      "projectPoint",
      "requireOrthonormal",
      "triangulate",
    ]);
  });

  it("recovers people from v1 frames without glow sticks", () => {
    const people = [
      skeleton({ x: -0.6, y: 0, z: 0 }),
      skeleton({ x: 0.7, y: 0, z: 0.3 }),
    ];
    const buffer = new fusion.MultiCameraJitterBuffer(
      fusion.DEFAULT_JITTER_BUFFER_OPTIONS,
    );
    for (const timestampUs of [1_000_000, 1_040_000]) {
      for (const calibration of calibrations) {
        const frame = poseFrame2D(
          calibration.cameraId,
          timestampUs,
          people.map((points, index) =>
            projectPerson(calibration, `t${index}`, points),
          ),
        );
        expect(buffer.ingest(frame)).toBe("accepted");
      }
    }

    const fused = fusion.fuseSynchronizedSample(
      buffer.sampleAt(1_020_000),
      consumerModels(),
      fusion.DEFAULT_FUSION_GEOMETRY_OPTIONS,
    );

    expect(fused).toHaveLength(2);
    for (const person of fused) {
      expect(person.performerId).toBeUndefined();
      expect(person.cameraIds).toEqual(["camera-1", "camera-2", "camera-3"]);
      const truth = people[Number(person.members[0]?.trackingId.slice(1))];
      person.keypoints.forEach((keypoint, index) => {
        expect(keypoint.point?.x).toBeCloseTo(truth?.[index]?.x ?? NaN, 5);
        expect(keypoint.point?.y).toBeCloseTo(truth?.[index]?.y ?? NaN, 5);
        expect(keypoint.point?.z).toBeCloseTo(truth?.[index]?.z ?? NaN, 5);
      });
    }
  });

  it("refuses a scaled or mirrored rotation", () => {
    expect(() =>
      fusion.requireOrthonormal([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    ).not.toThrow();
    expect(() =>
      fusion.requireOrthonormal([2, 0, 0, 0, 1, 0, 0, 0, 1]),
    ).toThrow();
    expect(() =>
      fusion.requireOrthonormal([-1, 0, 0, 0, 1, 0, 0, 0, 1]),
    ).toThrow();
  });
});
