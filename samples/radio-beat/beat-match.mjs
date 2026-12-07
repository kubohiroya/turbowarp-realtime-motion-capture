const poseSchema = "twrmc/pose-frame-2d";
const sides = ["left", "right"];
const shoulderJoints = sides.map((side) => `${side}_shoulder`);
const armJoints = sides.flatMap((side) =>
  ["shoulder", "wrist", "elbow"].map((part) => `${side}_${part}`),
);
const upperBodyJoints = new Set([
  ...armJoints,
  "nose",
  "left_eye",
  "right_eye",
  "left_ear",
  "right_ear",
]);
const minimumJointScore = 0.15;
const reliableJointScore = 0.35;
const jointMemoryUs = 180_000;
const openThreshold = 0.85;
export const maximumFrameGapMs = 250;
const weakMovementConfirmationMs = 55;

export const demoBeatMs = 1500;
export const demoCues = {
  beats: Array.from({ length: 10 }, (_, index) => index * demoBeatMs),
  openings: [2, 4, 6],
};

export function readCueSheet({ beats, openings }) {
  if (
    !Array.isArray(beats) ||
    beats.length < 2 ||
    !beats.every(
      (time, index) =>
        Number.isFinite(time) &&
        time >= 0 &&
        (index === 0 || time > beats[index - 1]),
    ) ||
    !Array.isArray(openings) ||
    !openings.length ||
    !openings.every(
      (index, position) =>
        Number.isInteger(index) &&
        index >= 1 &&
        index < beats.length - 1 &&
        (position === 0 || index - openings[position - 1] >= 2),
    )
  ) {
    throw new TypeError(
      "拍の時刻は昇順とし、腕を開く拍は前後に余裕を取り、2拍以上離してください。",
    );
  }
  return { beats, openings };
}

export function upperBodyPoints(frame, person) {
  const { frameWidth: width, frameHeight: height } = frame;
  const keypoints = Array.isArray(person?.keypoints) ? person.keypoints : [];
  return new Map(
    keypoints.flatMap((point) =>
      point &&
      upperBodyJoints.has(point.id) &&
      point.score >= minimumJointScore &&
      point.x >= 0 &&
      point.x < width &&
      point.y >= 0 &&
      point.y < height
        ? [
            [
              point.id,
              {
                ...point,
                source: point.score >= reliableJointScore ? "observed" : "weak",
              },
            ],
          ]
        : [],
    ),
  );
}

function measureArms({ frameWidth: width }, points) {
  const left = points.get("left_shoulder");
  const right = points.get("right_shoulder");
  const span = Math.abs(left.x - right.x);
  if (span < width * 0.035) return null;
  const center = (left.x + right.x) / 2;
  const outwardDirection = Math.sign(left.x - right.x);
  const arms = sides.map((side, index) => {
    const shoulder = points.get(`${side}_shoulder`);
    const wrist = points.get(`${side}_wrist`);
    const elbow = points.get(`${side}_elbow`);
    const direction = outwardDirection * (index === 0 ? 1 : -1);
    const wristReach = wrist ? ((wrist.x - center) * direction) / span : 0;
    const wristDrop = wrist ? (wrist.y - shoulder.y) / span : 0;
    const wristScore = Math.abs(wristDrop) <= 0.65 ? wristReach : 0;
    const elbowReach = elbow ? ((elbow.x - shoulder.x) * direction) / span : 0;
    const elbowDrop = elbow ? (elbow.y - shoulder.y) / span : 0;
    const elbowScore =
      (openThreshold * elbowReach) / Math.max(0.22, Math.abs(elbowDrop) * 1.2);
    // An outward upper arm can bridge the transition as the wrist leaves the frame.
    const elbowShowsDirection =
      elbow &&
      elbow.source !== "recent" &&
      elbowReach >= 0.08 &&
      Math.abs(elbowDrop) <= 0.7;
    const wristLooksUncertain =
      wrist &&
      (wrist.source === "weak" ||
        (wrist.score < 0.55 &&
          elbow?.score - wrist.score >= 0.1 &&
          wristReach < 0.5 + elbowReach - 0.15));
    const useElbow =
      elbowShowsDirection &&
      (!wrist ||
        wrist.source === "recent" ||
        (wristLooksUncertain &&
          wristScore < openThreshold &&
          elbowScore >= openThreshold));
    const point = useElbow ? elbow : wrist;
    return {
      point,
      wristReach,
      wristDrop,
      score: useElbow ? elbowScore : wristScore,
      elbowId: useElbow ? elbow.id : null,
      missingJoints: point
        ? []
        : elbow
          ? [`${side}_wrist`]
          : [`${side}_wrist`, `${side}_elbow`],
    };
  });
  const missingJoints = arms.flatMap((arm) => arm.missingJoints);
  const elbowJoints = arms.flatMap(({ elbowId }) => (elbowId ? [elbowId] : []));
  const usedJoints = arms.flatMap(({ point }) => (point ? [point.id] : []));
  const score = Math.min(...arms.map((arm) => arm.score));
  let pose = "unknown";
  if (!missingJoints.length) {
    if (score >= openThreshold) pose = "open";
    else if (
      arms.every(({ elbowId, wristDrop }) => !elbowId && wristDrop >= 0.73)
    )
      pose = "lowered";
    else if (
      arms.every(({ elbowId, wristReach }) => !elbowId && wristReach <= 0.2)
    )
      pose = "crossed";
    else pose = "moving";
  }
  return { score, pose, missingJoints, usedJoints, elbowJoints };
}

/** A single capture's upper-body observations, with short gaps filled for the same person. */
export function createPoseRecognizer() {
  const remembered = new Map();
  let trackingId;
  let lastCaptureUs = -Infinity;
  let frameWidth;
  let frameHeight;

  return (frame) => {
    const personCount = frame.persons.length;
    const person = personCount === 1 ? frame.persons[0] : null;
    const id = person?.trackingId;
    const timestamp = frame.captureTimestampUs;
    const points = upperBodyPoints(frame, person);
    if (
      id &&
      (id !== trackingId ||
        timestamp < lastCaptureUs ||
        frameWidth !== frame.frameWidth ||
        frameHeight !== frame.frameHeight)
    ) {
      remembered.clear();
      trackingId = id;
      frameWidth = frame.frameWidth;
      frameHeight = frame.frameHeight;
    }
    if (id) {
      lastCaptureUs = timestamp;
      for (const joint of armJoints) {
        const point = points.get(joint);
        const previous = remembered.get(joint);
        const recentlySeen =
          previous && timestamp - previous.timestamp <= jointMemoryUs;
        if (point) {
          // A weak current observation still moves the joint, with less weight against recent evidence.
          if (point.source === "weak" && recentlySeen) {
            point.x = point.x * 0.75 + previous.point.x * 0.25;
            point.y = point.y * 0.75 + previous.point.y * 0.25;
          }
          remembered.set(joint, { point, timestamp });
        } else if (recentlySeen) {
          points.set(joint, { ...previous.point, source: "recent" });
        }
      }
    }

    const missingShoulders = person
      ? shoulderJoints.filter((joint) => !points.has(joint))
      : [];
    const arms =
      person && !missingShoulders.length ? measureArms(frame, points) : null;
    const missingJoints = [...missingShoulders, ...(arms?.missingJoints ?? [])];
    const usedJoints = [...shoulderJoints, ...(arms?.usedJoints ?? [])];
    const jointsFrom = (source) =>
      usedJoints.filter((joint) => points.get(joint)?.source === source);
    const hasCurrentPoint = (joint) =>
      points.has(joint) && points.get(joint).source !== "recent";
    const canConfirmMovement =
      arms?.usedJoints.some(hasCurrentPoint) &&
      shoulderJoints.some(hasCurrentPoint);
    let reason = null;
    if (!personCount) reason = "no-person";
    else if (!person) reason = "multiple-people";
    else if (missingJoints.length) reason = "missing-joints";
    else if (!arms) reason = "body-shape";
    else if (!id) reason = "tracking-missing";

    return {
      personCount,
      trackingId: id,
      armPose: arms?.pose ?? "unknown",
      missingJoints,
      weakJoints: jointsFrom("weak"),
      recentJoints: jointsFrom("recent"),
      reason,
      canConfirmMovement: Boolean(canConfirmMovement),
      elbowJoints: arms?.elbowJoints ?? [],
      score: reason ? null : arms.score,
      points,
    };
  };
}

function hasCoverage(samples, start, end) {
  return (
    samples.length >= 2 &&
    samples[0].time - start <= maximumFrameGapMs &&
    end - samples.at(-1).time <= maximumFrameGapMs &&
    samples.every(
      ({ time }, index) =>
        index === 0 || time - samples[index - 1].time <= maximumFrameGapMs,
    )
  );
}

function cueEvidence(samples, start, end) {
  const first = samples.findLastIndex(({ time }) => time < start) + 1;
  const pastLast = samples.findLastIndex(({ time }) => time <= end) + 1;
  const frames = samples.slice(first, pastLast);
  const visible = frames.filter(({ score }) => score !== null);
  const coverage = hasCoverage(visible, start, end);
  const reliable = visible.filter(
    ({ weakJoints, recentJoints }) =>
      !weakJoints.length && !recentJoints.length,
  );
  const reasons = new Map();
  for (const { reason } of frames) {
    if (reason) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  const observedJoints = (source) => [
    ...new Set(frames.flatMap((frame) => frame[source])),
  ];
  const mostFrequentReason = [...reasons].sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    coverage,
    reliableCoverage: hasCoverage(reliable, start, end),
    frames: frames.length,
    detectedFrames: frames.filter(({ personCount }) => personCount > 0).length,
    usableFrames: visible.length,
    openFrames: frames.filter(({ armPose }) => armPose === "open").length,
    elbowJoints: [
      ...new Set(
        visible.flatMap(({ armPose, elbowJoints }) =>
          armPose === "open" ? elbowJoints : [],
        ),
      ),
    ],
    missingJoints: observedJoints("missingJoints"),
    weakJoints: observedJoints("weakJoints"),
    recentJoints: observedJoints("recentJoints"),
    reason: coverage
      ? null
      : frames.length
        ? (mostFrequentReason ?? "frame-gap")
        : "no-frames",
  };
}

function beatMatchWindow(beats, index) {
  const expected = beats[index];
  const nextBeat = beats[index + 1];
  const tolerance = Math.min(
    150,
    (nextBeat - expected) / 4,
    (expected - beats[index - 1]) / 4,
    ((beats[index + 2] ?? Infinity) - nextBeat) / 4,
  );
  return { start: expected - tolerance, end: nextBeat + tolerance, tolerance };
}

export function createBeatMatcher(cueSheet) {
  const { beats, openings } = readCueSheet(cueSheet);
  const firstRelevantBeat = beats[openings[0] - 1];
  const samples = [];
  const events = [];
  const recognizePose = createPoseRecognizer();
  let sequence = -1;
  let lastCapture = -Infinity;
  let trackingId;
  let motion = "waiting-for-cross";
  let lastUsable = -Infinity;
  let preceding;
  let candidate;

  function add({ frame, musicTimeMs }) {
    if (
      frame?.schema !== poseSchema ||
      ![1, 2].includes(frame.version) ||
      !Array.isArray(frame.persons) ||
      !Number.isSafeInteger(frame.sequence) ||
      !Number.isSafeInteger(frame.captureTimestampUs) ||
      !Number.isFinite(musicTimeMs) ||
      musicTimeMs < firstRelevantBeat ||
      frame.sequence <= sequence ||
      frame.captureTimestampUs <= lastCapture ||
      musicTimeMs <= (samples.at(-1)?.time ?? -Infinity)
    )
      return;
    sequence = frame.sequence;
    lastCapture = frame.captureTimestampUs;
    const recognition = recognizePose(frame);
    const trackChanged =
      recognition.score !== null &&
      trackingId !== undefined &&
      recognition.trackingId !== trackingId;
    const score = trackChanged ? null : recognition.score;
    if (score !== null) trackingId ??= recognition.trackingId;
    samples.push({
      time: musicTimeMs,
      personCount: recognition.personCount,
      armPose: recognition.armPose,
      elbowJoints: recognition.elbowJoints,
      weakJoints: score === null ? [] : recognition.weakJoints,
      recentJoints: score === null ? [] : recognition.recentJoints,
      missingJoints: recognition.missingJoints,
      score,
      reason: trackChanged ? "tracking-changed" : recognition.reason,
    });

    if (musicTimeMs - lastUsable > maximumFrameGapMs) {
      motion = "waiting-for-cross";
      preceding = undefined;
      candidate = undefined;
    }
    if (score === null) {
      preceding = undefined;
      candidate = undefined;
      return;
    }
    lastUsable = musicTimeMs;
    const { armPose, canConfirmMovement, elbowJoints } = recognition;
    const elbowSource = elbowJoints.join(",");
    if (canConfirmMovement) {
      if (armPose === "open" && motion !== "outward") motion = "opened";
      if (armPose === "crossed" && motion !== "opened") motion = "crossed";
      if (armPose === "lowered") {
        if (motion === "crossed") motion = "outward";
        else if (motion === "opened") motion = "returning";
      }
    }
    if (armPose !== "open") candidate = undefined;
    if (motion === "outward" && armPose === "open" && canConfirmMovement) {
      const enteredAt =
        preceding?.elbowSource === elbowSource &&
        preceding.score < openThreshold
          ? preceding.time +
            ((musicTimeMs - preceding.time) *
              (openThreshold - preceding.score)) /
              (score - preceding.score)
          : musicTimeMs;
      candidate ??= { time: enteredAt, firstSeen: musicTimeMs };
      const reliable =
        !elbowJoints.length &&
        !recognition.weakJoints.length &&
        !recognition.recentJoints.length;
      if (
        reliable ||
        musicTimeMs - candidate.firstSeen >= weakMovementConfirmationMs
      ) {
        events.push(candidate.time);
        motion = "opened";
        candidate = undefined;
      }
    }
    preceding = { time: musicTimeMs, score, elbowSource };
  }

  function resultForBeat(index, live = false) {
    const expected = beats[index];
    const nextBeat = beats[index + 1];
    const { start, end, tolerance } = beatMatchWindow(beats, index);
    const throughMs = live ? (samples.at(-1)?.time ?? -Infinity) : Infinity;
    // An interpolated event near the end can need later frames to confirm it.
    const provisional =
      throughMs < end + 2 * maximumFrameGapMs + weakMovementConfirmationMs;
    const evidence = cueEvidence(samples, start, Math.min(end, throughMs));
    const base = {
      beat: index + 1,
      expectedMs: expected,
      evidence,
      ...(provisional && { provisional: true }),
    };
    if (!evidence.coverage)
      return { ...base, status: provisional ? "measuring" : "undetermined" };
    const matches = events.filter((time) => time >= start && time <= end);
    if (provisional && matches.length !== 1)
      return { ...base, status: "measuring" };
    if (!matches.length && !evidence.reliableCoverage) {
      return {
        ...base,
        evidence: { ...evidence, reason: "weak-coverage" },
        status: "undetermined",
      };
    }
    if (matches.length !== 1) return { ...base, status: "off-beat" };
    const observed = matches[0];
    const status =
      Math.abs(observed - expected) <= tolerance
        ? "on-time"
        : Math.abs(observed - nextBeat) <= tolerance
          ? "one-beat-late"
          : "off-beat";
    return {
      ...base,
      status,
      observedMs: Math.round(observed),
      offsetMs: Math.round(observed - expected),
    };
  }

  function result() {
    const cues = openings.map((index) => resultForBeat(index));
    const statuses = new Set(cues.map(({ status }) => status));
    return { status: statuses.size === 1 ? cues[0].status : "mixed", cues };
  }

  return { add, resultForBeat, result };
}

/** Compare timed PoseFrame2D observations against one track's authored beat positions. */
export function matchBeats(observations, cueSheet) {
  const matcher = createBeatMatcher(cueSheet);
  for (const observation of observations) matcher.add(observation);
  return matcher.result();
}

const ease = (progress) => progress * progress * (3 - 2 * progress);
const instructorArrowLeadMs = 300;

/** At progress 0 the wrists cross, at 0.5 they are below the shoulders, and at 1 they are open. */
export function instructorAtTime({ beats, openings }, timeMs) {
  const beat = beats.findLastIndex((position) => position <= timeMs) + 1;
  let phase = beat <= openings[0] ? "ready" : "hold";
  let openness = 0;
  let currentSwing = null;
  let nextSwing = null;
  for (const index of openings) {
    const target = beats[index];
    const swingBeat = beats[index - 1];
    const lead = (target - swingBeat) * 0.68;
    const start = target - lead;
    const lowestGoingOut = target - lead * 0.2;
    const followingBeat = beats[index + 1];
    const release = target + Math.min(100, (followingBeat - target) * 0.16);
    const lowestComingBack = release + (followingBeat - release) * 0.45;
    if (nextSwing === null) {
      const nextStart = timeMs < start ? start : release;
      if (timeMs < nextStart && nextStart - timeMs <= instructorArrowLeadMs) {
        nextSwing = timeMs < start ? "outward" : "return";
      }
    }
    if (timeMs >= swingBeat && timeMs < start) phase = "swing-down";
    if (timeMs < start || timeMs >= followingBeat) continue;

    currentSwing = timeMs < release ? "outward" : "return";
    if (timeMs < lowestGoingOut) {
      phase = "swing-down";
      openness = ease((timeMs - start) / (lowestGoingOut - start)) / 2;
    } else if (timeMs < target) {
      phase = "open";
      openness =
        (1 + ease((timeMs - lowestGoingOut) / (target - lowestGoingOut))) / 2;
    } else if (timeMs < release) {
      phase = "open";
      openness = 1;
    } else if (timeMs < lowestComingBack) {
      phase = "return-down";
      openness =
        1 - ease((timeMs - release) / (lowestComingBack - release)) / 2;
    } else {
      phase = "return";
      openness =
        (1 -
          ease(
            (timeMs - lowestComingBack) / (followingBeat - lowestComingBack),
          )) /
        2;
    }
  }
  return { beat, phase, openness, arrow: nextSwing ?? currentSwing };
}

export function pageMusicTimeMs(pageTimeMs, audioTimestamp, audioStartSeconds) {
  return (
    (audioTimestamp.contextTime - audioStartSeconds) * 1000 +
    (pageTimeMs - audioTimestamp.performanceTime)
  );
}

/** The audio output timestamp and Camera Source's frame timestamp share the page clock. */
export function frameMusicTimeMs(
  captureTimestampUs,
  timeOriginMs,
  audioTimestamp,
  audioStartSeconds,
) {
  return pageMusicTimeMs(
    captureTimestampUs / 1000 - timeOriginMs,
    audioTimestamp,
    audioStartSeconds,
  );
}
