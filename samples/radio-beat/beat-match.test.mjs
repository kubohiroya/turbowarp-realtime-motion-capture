import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createBeatMatcher,
  createPoseRecognizer,
  demoBeatMs,
  demoCues,
  frameMusicTimeMs,
  instructorAtTime,
  matchBeats,
  pageMusicTimeMs,
  readCueSheet,
} from "./beat-match.mjs";
import { controlledFrames } from "./controlled-frames.mjs";

const firstOpening = demoCues.beats[demoCues.openings[0]];
const fullyOpenMs = firstOpening + 250;

for (const [timing, framing, expectedStatus, expectedOffset] of [
  ["on-time", "normal", "on-time", 0],
  ["one-beat-late", "normal", "one-beat-late", demoBeatMs],
  ["on-time", "elbow-outside", "undetermined", null],
  ["one-beat-late", "elbow-outside", "undetermined", null],
]) {
  test(`reports ${expectedStatus} for ${timing} / ${framing} across all three cues`, () => {
    const result = matchBeats(controlledFrames(timing, { framing }), demoCues);
    assert.equal(result.status, expectedStatus);
    assert.deepEqual(
      result.cues.map(({ beat, status }) => [beat, status]),
      [3, 5, 7].map((beat) => [beat, expectedStatus]),
    );
    for (const cue of result.cues) {
      if (expectedOffset === null) assert.equal(cue.observedMs, undefined);
      else assert.ok(Math.abs(cue.offsetMs - expectedOffset) <= 5);
    }
  });
}

test("shows a provisional result as each opening is observed during recording", () => {
  for (const timing of ["on-time", "one-beat-late"]) {
    const observations = controlledFrames(timing);
    const matcher = createBeatMatcher(demoCues);
    let cursor = 0;
    function advance(timeMs) {
      while (observations[cursor]?.musicTimeMs <= timeMs) {
        matcher.add(observations[cursor++]);
      }
    }
    for (const index of demoCues.openings) {
      const targetMs = demoCues.beats[index];
      advance(targetMs + 120);
      const atTarget = matcher.resultForBeat(index, true);
      assert.equal(atTarget.provisional, true);
      assert.equal(
        atTarget.status,
        timing === "on-time" ? "on-time" : "measuring",
      );

      advance(demoCues.beats[index + 1] + 120);
      const atNextBeat = matcher.resultForBeat(index, true);
      assert.equal(atNextBeat.status, timing);
      assert.equal(atNextBeat.provisional, true);

      advance(demoCues.beats[index + 1] + 750);
      const settled = matcher.resultForBeat(index, true);
      assert.equal(settled.status, timing);
      assert.equal(settled.provisional, undefined);
    }
    advance(Infinity);
    assert.deepEqual(matcher.result(), matchBeats(observations, demoCues));
  }
});

test("does not turn a sustained open pose or a repeated frame into an opening", () => {
  const samples = controlledFrames("on-time");
  const open = samples.reduce((closest, sample) =>
    Math.abs(sample.musicTimeMs - fullyOpenMs) <
    Math.abs(closest.musicTimeMs - fullyOpenMs)
      ? sample
      : closest,
  );
  const held = samples.map(({ frame, musicTimeMs }) => ({
    frame: { ...frame, persons: open.frame.persons },
    musicTimeMs,
  }));
  assert.equal(matchBeats(held, demoCues).status, "off-beat");
  assert.equal(
    matchBeats(
      samples.flatMap((sample) => [sample, sample]),
      demoCues,
    ).status,
    "on-time",
  );
});

test("reports a hole in the observations and loss of the tracked participant", () => {
  const samples = controlledFrames("on-time");
  const lost = samples.map((sample) =>
    sample.musicTimeMs >= firstOpening - 200 &&
    sample.musicTimeMs <= firstOpening + 650
      ? { ...sample, frame: { ...sample.frame, persons: [] } }
      : sample,
  );
  assert.deepEqual(
    matchBeats(lost, demoCues).cues.map(({ status }) => status),
    ["undetermined", "on-time", "on-time"],
  );
  const replaced = samples.map((sample) =>
    sample.musicTimeMs >= firstOpening + demoBeatMs + 300
      ? {
          ...sample,
          frame: {
            ...sample.frame,
            persons: [{ ...sample.frame.persons[0], trackingId: "other" }],
          },
        }
      : sample,
  );
  assert.deepEqual(
    matchBeats(replaced, demoCues).cues.map(({ status }) => status),
    ["on-time", "undetermined", "undetermined"],
  );
});

test("maps capture time to the audible time without adding inference delay", () => {
  const origin = 1_795_000_000_000;
  const frame = (origin + 4500) * 1000;
  assert.equal(
    frameMusicTimeMs(
      frame,
      origin,
      { contextTime: 8, performanceTime: 5100 },
      6,
    ),
    1400,
  );
  assert.equal(
    frameMusicTimeMs(
      frame,
      origin,
      { contextTime: 8.25, performanceTime: 5350 },
      6,
    ),
    1400,
  );
});

test("rejects ambiguous or out-of-range cue positions", () => {
  assert.throws(
    () => readCueSheet({ beats: [0, 600, 600, 1800], openings: [1] }),
    TypeError,
  );
  assert.throws(
    () => readCueSheet({ beats: [0, 600, 1200, 1800], openings: [1, 2] }),
    TypeError,
  );
  assert.throws(
    () => readCueSheet({ beats: [0, 600, 1200], openings: [2] }),
    TypeError,
  );
});

test("ignores a participant seen before the relevant beat window", () => {
  const samples = controlledFrames("on-time");
  const [first] = samples;
  const old = {
    ...first,
    frame: {
      ...first.frame,
      persons: [{ ...first.frame.persons[0], trackingId: "old" }],
    },
  };
  assert.equal(
    matchBeats([old, ...samples.slice(1)], demoCues).status,
    "on-time",
  );
});

test("opens the instructor on the cue and returns by the following beat", () => {
  for (const index of demoCues.openings) {
    const target = demoCues.beats[index];
    assert.equal(instructorAtTime(demoCues, target - 1100).openness, 0);
    const swing = instructorAtTime(demoCues, target - 600);
    assert.equal(swing.phase, "swing-down");
    assert.ok(swing.openness > 0 && swing.openness < 0.5);
    const approaching = instructorAtTime(demoCues, target - 150);
    assert.equal(approaching.phase, "open");
    assert.ok(approaching.openness > 0 && approaching.openness < 1);
    assert.deepEqual(instructorAtTime(demoCues, target), {
      beat: index + 1,
      phase: "open",
      openness: 1,
      arrow: "return",
    });
    assert.equal(instructorAtTime(demoCues, target + 300).phase, "return-down");
    assert.equal(instructorAtTime(demoCues, target + 1000).phase, "return");
    assert.equal(
      instructorAtTime(demoCues, demoCues.beats[index + 1]).openness,
      0,
    );
  }
});

test("shows the downswing instruction as soon as its beat begins", () => {
  assert.equal(instructorAtTime(demoCues, demoBeatMs - 1).phase, "ready");
  for (const index of demoCues.openings) {
    const time = demoCues.beats[index - 1];
    assert.notEqual(instructorAtTime(demoCues, time - 1).phase, "swing-down");
    assert.deepEqual(instructorAtTime(demoCues, time), {
      beat: index,
      phase: "swing-down",
      openness: 0,
      arrow: null,
    });
  }
});

test("shows the outward and return arrows 300 ms before each swing starts", () => {
  const outwardCue = instructorAtTime(demoCues, 1680);
  assert.equal(instructorAtTime(demoCues, 1679).arrow, null);
  assert.equal(outwardCue.arrow, "outward");
  assert.equal(outwardCue.openness, 0);
  assert.equal(instructorAtTime(demoCues, 1980).phase, "swing-down");
  assert.equal(instructorAtTime(demoCues, 2799).arrow, "outward");
  assert.equal(instructorAtTime(demoCues, 2800).arrow, "return");
  assert.equal(instructorAtTime(demoCues, 3100).phase, "return-down");
  assert.equal(instructorAtTime(demoCues, 4679).arrow, null);
  assert.equal(instructorAtTime(demoCues, 4680).arrow, "outward");
  assert.equal(instructorAtTime(demoCues, 10500).arrow, null);
});

test("shows the next swing first when a faster tempo makes the arrow windows overlap", () => {
  const cues = readCueSheet({ beats: [0, 200, 400], openings: [1] });
  assert.equal(instructorAtTime(cues, -237).arrow, null);
  assert.equal(instructorAtTime(cues, -236).arrow, "outward");
  assert.equal(instructorAtTime(cues, 63).arrow, "outward");
  assert.equal(instructorAtTime(cues, 64).arrow, "return");
  assert.equal(instructorAtTime(cues, 400).arrow, null);
});

test("uses the same output clock for the instructor and the captured frame", () => {
  const timeOriginMs = 1_795_000_000_000;
  const pageTimeMs = 1000;
  const timestamp = { contextTime: 5, performanceTime: 1000 };
  const audioStartSeconds = 3.7;
  const captureTimestampUs = (timeOriginMs + pageTimeMs) * 1000;
  const guideTime = pageMusicTimeMs(pageTimeMs, timestamp, audioStartSeconds);
  assert.equal(
    guideTime,
    frameMusicTimeMs(
      captureTimestampUs,
      timeOriginMs,
      timestamp,
      audioStartSeconds,
    ),
  );
  const cues = { beats: [0, 600, 1300, 1820], openings: [2] };
  assert.equal(instructorAtTime(cues, guideTime).openness, 1);
});

function mapPoints({ frame, musicTimeMs }, map) {
  return {
    musicTimeMs,
    frame: {
      ...frame,
      persons: frame.persons.map((person) => ({
        ...person,
        keypoints: map(person.keypoints),
      })),
    },
  };
}

test("gets the same verdict with only the upper body in the frame", () => {
  const reference = controlledFrames("on-time");
  const observations = reference.map((sample) =>
    mapPoints(sample, (points) =>
      points.filter(({ id }) => !/(hip|knee|ankle)$/u.test(id)),
    ),
  );
  const open = observations.find(
    ({ musicTimeMs }) => musicTimeMs === fullyOpenMs,
  );
  const recognition = createPoseRecognizer()(open.frame);
  assert.equal(recognition.armPose, "open");
  assert.ok(recognition.score > 0.85);
  assert.deepEqual(recognition.missingJoints, []);
  assert.deepEqual(
    matchBeats(observations, demoCues),
    matchBeats(reference, demoCues),
  );
});

test("uses plausible low-confidence upper-body points to match the beat", () => {
  const observations = controlledFrames("on-time").map((sample) =>
    mapPoints(sample, (points) =>
      points.map((point) =>
        ["left_shoulder", "left_wrist"].includes(point.id)
          ? { ...point, score: 0.2 }
          : point,
      ),
    ),
  );
  const result = matchBeats(observations, demoCues);
  assert.equal(result.status, "on-time");
  for (const { evidence } of result.cues) {
    assert.deepEqual(evidence.weakJoints, ["left_shoulder", "left_wrist"]);
    assert.equal(evidence.usableFrames, evidence.frames);
  }
});

test("recovers a briefly obscured wrist without treating remembered points as a new movement", () => {
  const reference = controlledFrames("on-time");
  const observations = reference.map((sample) =>
    sample.musicTimeMs >= firstOpening + 50 &&
    sample.musicTimeMs <= firstOpening + 150
      ? mapPoints(sample, (points) =>
          points.filter(({ id }) => !["left_wrist", "left_elbow"].includes(id)),
        )
      : sample,
  );
  const result = matchBeats(observations, demoCues);
  assert.equal(result.status, "on-time");
  assert.deepEqual(result.cues[0].evidence.recentJoints, ["left_wrist"]);

  const open = reference.find(({ musicTimeMs }) => musicTimeMs === fullyOpenMs);
  const knowPose = createPoseRecognizer();
  knowPose(open.frame);
  const hidden = mapPoints(open, (points) =>
    points.filter(({ id }) => !/_(wrist|elbow)$/u.test(id)),
  ).frame;
  const brief = knowPose({
    ...hidden,
    captureTimestampUs: hidden.captureTimestampUs + 175_000,
  });
  assert.equal(brief.armPose, "open");
  assert.deepEqual(brief.recentJoints, ["left_wrist", "right_wrist"]);
  assert.equal(brief.canConfirmMovement, false);
  const expired = knowPose({
    ...hidden,
    captureTimestampUs: hidden.captureTimestampUs + 181_000,
  });
  assert.equal(expired.score, null);
  assert.deepEqual(expired.missingJoints, [
    "left_wrist",
    "left_elbow",
    "right_wrist",
    "right_elbow",
  ]);
});

test("shows that a person was detected when their wrist and elbow stay out of view", () => {
  const result = matchBeats(
    controlledFrames("on-time", { framing: "elbow-outside" }),
    demoCues,
  );
  assert.equal(result.status, "undetermined");
  for (const { evidence } of result.cues) {
    assert.equal(evidence.reason, "missing-joints");
    assert.equal(evidence.detectedFrames, evidence.frames);
    assert.equal(evidence.usableFrames, 0);
    assert.deepEqual(evidence.missingJoints, ["left_wrist", "left_elbow"]);
  }
});

test("matches the beat with elbow evidence when both wrists leave the frame", () => {
  for (const [timing, delay] of [
    ["on-time", 0],
    ["one-beat-late", demoBeatMs],
  ]) {
    const observations = controlledFrames(timing, {
      framing: "wrists-outside",
    });
    const lateralFrame = observations.find(
      ({ musicTimeMs }) => musicTimeMs === fullyOpenMs + delay,
    );
    const recognition = createPoseRecognizer()(lateralFrame.frame);
    assert.equal(recognition.armPose, "open");
    assert.deepEqual(recognition.elbowJoints, ["left_elbow", "right_elbow"]);
    assert.ok(
      !recognition.points.has("left_wrist") &&
        !recognition.points.has("right_wrist"),
    );

    const result = matchBeats(observations, demoCues);
    assert.equal(result.status, timing);
    for (const { evidence, offsetMs } of result.cues) {
      assert.deepEqual(evidence.elbowJoints, ["left_elbow", "right_elbow"]);
      assert.equal(evidence.usableFrames, evidence.frames);
      assert.ok(Math.abs(offsetMs - delay) <= 150);
    }
  }
});

test("does not count a swing without a downward motion even when both wrists leave the frame", () => {
  const observations = controlledFrames("on-time", {
    framing: "wrists-outside",
    skipOutwardLow: true,
  });
  const { status, cues } = matchBeats(observations, demoCues);
  assert.equal(status, "off-beat");
  assert.ok(
    cues.every(
      ({ evidence, observedMs }) =>
        evidence.elbowJoints.length && observedMs === undefined,
    ),
  );
});

test("distinguishes no person, no frames, a frame gap, and lost tracking", () => {
  const samples = controlledFrames("on-time");
  const empty = samples.map(({ frame, musicTimeMs }) => ({
    frame: { ...frame, persons: [] },
    musicTimeMs,
  }));
  assert.ok(
    matchBeats(empty, demoCues).cues.every(
      ({ evidence }) =>
        evidence.reason === "no-person" && evidence.detectedFrames === 0,
    ),
  );
  assert.ok(
    matchBeats([], demoCues).cues.every(
      ({ evidence }) => evidence.reason === "no-frames",
    ),
  );
  const sparse = samples.filter(
    ({ musicTimeMs }) =>
      musicTimeMs < firstOpening + 10 || musicTimeMs > firstOpening + 375,
  );
  const [first] = matchBeats(sparse, demoCues).cues;
  assert.equal(first.evidence.reason, "frame-gap");
  assert.ok(first.evidence.usableFrames > 0);
  const differentPerson = samples.map((sample) =>
    sample.musicTimeMs < firstOpening + demoBeatMs + 300
      ? sample
      : {
          ...sample,
          frame: {
            ...sample.frame,
            persons: sample.frame.persons.map((person) => ({
              ...person,
              trackingId: "replacement",
            })),
          },
        },
  );
  const [, next] = matchBeats(differentPerson, demoCues).cues;
  assert.equal(next.evidence.reason, "tracking-changed");
  assert.ok(next.evidence.detectedFrames > 0);
});

test("uses weak points as evidence without counting a single weak opening or rejecting an unseen motion", () => {
  const reference = controlledFrames("on-time");
  const closed = reference.find(
    ({ musicTimeMs }) => musicTimeMs === demoBeatMs,
  );
  const open = reference.find(({ musicTimeMs }) => musicTimeMs === fullyOpenMs);
  const observations = reference.map((sample) =>
    mapPoints(sample, () =>
      (sample.musicTimeMs < firstOpening
        ? sample
        : sample.musicTimeMs === firstOpening
          ? open
          : closed
      ).frame.persons[0].keypoints.map((point) =>
        point.id.endsWith("_wrist") ? { ...point, score: 0.2 } : point,
      ),
    ),
  );
  const result = matchBeats(observations, demoCues);
  assert.equal(result.status, "undetermined");
  const first = result.cues[0];
  assert.equal(first.evidence.openFrames, 1);
  assert.equal(first.evidence.usableFrames, first.evidence.frames);
  assert.equal(first.evidence.reason, "weak-coverage");
  assert.equal(first.observedMs, undefined);
});

test("does not match a direct crossing-to-side motion that skips the downward swing", () => {
  const observations = controlledFrames("on-time", { skipOutwardLow: true });
  const result = matchBeats(observations, demoCues);
  assert.equal(result.status, "off-beat");
  assert.ok(
    result.cues.every(
      (cue) => cue.evidence.openFrames > 0 && cue.observedMs === undefined,
    ),
  );
});

test("requires a downward return before accepting the next swing", () => {
  const observations = controlledFrames("on-time", { skipReturnLow: true });
  const result = matchBeats(observations, demoCues);
  assert.deepEqual(
    result.cues.map(({ status }) => status),
    ["on-time", "off-beat", "off-beat"],
  );
});
