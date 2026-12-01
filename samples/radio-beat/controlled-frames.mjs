import { demoBeatMs, demoCues } from "./beat-match.mjs";

const crossed = { reach: -22, y: 193 };
const lowered = { reach: 62, y: 275 };
const open = { reach: 156, y: 150 };

function interpolate(from, to, amount) {
  return {
    reach: from.reach + (to.reach - from.reach) * amount,
    y: from.y + (to.y - from.y) * amount,
  };
}

function wristAt(offset, skipOutwardLow, skipReturnLow) {
  if (offset < -750 || offset >= 1000) return crossed;
  if (offset < -160) {
    if (skipOutwardLow) return crossed;
    return interpolate(crossed, lowered, (offset + 750) / 590);
  }
  if (offset < 216) {
    return interpolate(
      skipOutwardLow ? crossed : lowered,
      open,
      (offset + 160) / 376,
    );
  }
  if (offset <= 316) return open;
  if (skipReturnLow) return interpolate(open, crossed, (offset - 316) / 684);
  if (offset < 650) return interpolate(open, lowered, (offset - 316) / 334);
  return interpolate(lowered, crossed, (offset - 650) / 350);
}

export function controlledFrames(
  timing,
  { framing = "normal", skipOutwardLow = false, skipReturnLow = false } = {},
) {
  const width = framing === "wrists-outside" ? 202 : 640;
  const center = width / 2;
  const height = 480;
  const origin = 1_795_000_000_000_000;
  const delay = timing === "one-beat-late" ? demoBeatMs : 0;
  const openings = demoCues.openings.map(
    (index) => demoCues.beats[index] + delay,
  );
  const observations = [];
  for (let time = -300; time <= demoCues.beats.at(-1) + 100; time += 25) {
    const keypoints = [
      { id: "nose", x: center, y: 90, score: 0.98 },
      { id: "left_eye", x: center + 12, y: 80, score: 0.98 },
      { id: "right_eye", x: center - 12, y: 80, score: 0.98 },
      { id: "left_ear", x: center + 30, y: 92, score: 0.98 },
      { id: "right_ear", x: center - 30, y: 92, score: 0.98 },
    ];
    const active = openings.find(
      (opening) => time >= opening - 750 && time < opening + 1000,
    );
    const wrist =
      active === undefined
        ? crossed
        : wristAt(time - active, skipOutwardLow, skipReturnLow);
    for (const [side, direction] of [
      ["left", 1],
      ["right", -1],
    ]) {
      const outside = framing === "elbow-outside" && side === "left";
      keypoints.push(
        {
          id: `${side}_shoulder`,
          x: center + direction * 60,
          y: 150,
          score: 0.98,
        },
        { id: `${side}_hip`, x: center + direction * 42, y: 272, score: 0.98 },
        { id: `${side}_knee`, x: center + direction * 48, y: 355, score: 0.98 },
        {
          id: `${side}_ankle`,
          x: center + direction * 48,
          y: 437,
          score: 0.98,
        },
        {
          id: `${side}_elbow`,
          x: outside
            ? width + 1
            : center + direction * (60 + (wrist.reach - 60) * 0.42),
          y: (wrist.y + 150) / 2,
          score: 0.98,
        },
        {
          id: `${side}_wrist`,
          x: outside ? width + 1 : center + direction * wrist.reach,
          y: wrist.y,
          score: 0.98,
        },
      );
    }
    observations.push({
      musicTimeMs: time,
      frame: {
        schema: "twrmc/pose-frame-2d",
        version: 1,
        cameraId: "sample",
        peerId: "local",
        calibrationId: "sample",
        sequence: observations.length,
        captureTimestampUs: origin + time * 1000,
        frameWidth: width,
        frameHeight: height,
        persons: [{ trackingId: "sample", score: 0.98, keypoints }],
      },
    });
  }
  return observations;
}
