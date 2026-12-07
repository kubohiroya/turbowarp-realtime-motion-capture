import {
  createBeatMatcher,
  createPoseRecognizer,
  demoCues,
  frameMusicTimeMs,
  instructorAtTime,
  matchBeats,
  maximumFrameGapMs,
  pageMusicTimeMs,
  readCueSheet,
  upperBodyPoints,
} from "./beat-match.mjs";
import { controlledFrames } from "./controlled-frames.mjs";

const english = new URLSearchParams(location.search).get("lang") === "en";
const tr = (ja, en) => (english ? en : ja);
const detailSeparator = tr("／", " / ");
const partSeparator = tr("・", " · ");
const beatLabel = (beat) => tr(`${beat}拍目`, `Beat ${beat}`);

document.documentElement.lang = tr("ja", "en");
if (english) {
  for (const element of document.querySelectorAll("[data-en]")) {
    element.textContent = element.dataset.en;
  }
  for (const element of document.querySelectorAll("[data-en-label]")) {
    element.setAttribute("aria-label", element.dataset.enLabel);
  }
  document.querySelector('[hreflang="ja"]').removeAttribute("aria-current");
  document
    .querySelector('[hreflang="en"]')
    .setAttribute("aria-current", "page");
}

const labels = {
  "on-time": tr("拍どおり", "On beat"),
  "one-beat-late": tr("1拍遅れ", "One beat late"),
  undetermined: tr("判定不能", "Unable to judge"),
  "off-beat": tr("拍との一致なし", "Off beat"),
  mixed: tr("拍ごとに異なる結果", "Mixed results"),
  measuring: tr("計測中", "Measuring"),
};
const capture = document.querySelector("#capture");
const practice = document.querySelector("#practice");
const review = document.querySelector("#review");
const instructorCanvas = document.querySelector("#instructor");
const instructorPhase = document.querySelector("#instructor-phase");
const instructorBeat = document.querySelector("#instructor-beat");
const status = document.querySelector("#status");
const beatResults = document.querySelector("#results");
const beatResultTemplate = document.querySelector("#beat-result-template");
const download = document.querySelector("#download");
const demoPanel = document.querySelector("#demo-panel");
const demos = document.querySelector("#demos");
const demoGroups = demos.querySelectorAll("fieldset");
const demoSource = tr("制御した骨格データ", "Sample skeleton data");
const recordedPose = document.querySelector("#recorded-pose");
const recordedScreen = document.querySelector("#recorded-screen");
const cameraScreen = document.querySelector("#camera-screen");
const posePanelTitle = document.querySelector("#pose-panel-title");
const preview = document.querySelector("#preview");
const cameraPlaceholder = document.querySelector("#camera-placeholder");
const overlay = document.querySelector("#pose-overlay");
const recognitionStatus = document.querySelector("#recognition-status");
const recognitionDetail = document.querySelector("#recognition-detail");
const poseFpsValue = document.querySelector("#pose-fps-value");
const poseFpsAverage = document.querySelector("#pose-fps-average");
const cameraArgs = {
  CAMERA_ID: "default",
  PEER_ID: "local",
  CALIBRATION_ID: "uncalibrated",
};
const guideLeadInMs = 550;
let saved;
let recording;
let libraries;
let guideFrame = null;

const guideLabels = {
  ready: tr("前で腕を交差", "Cross your arms in front"),
  hold: tr("前で腕を交差", "Cross your arms in front"),
  "swing-down": tr("両腕を下に振る", "Swing both arms down"),
  open: tr("反動で両腕を横へ", "Swing both arms out to the sides"),
  "return-down": tr("下を通って戻す", "Swing down to return"),
  return: tr("前で腕を交差", "Cross your arms in front"),
  finished: tr("お手本終了", "Guide finished"),
};

function drawSwingArrows(drawing, direction) {
  const color = "#a13b18";
  const outline = "#fff7e5";
  const centerX = 88;
  const centerY = 174;
  const radius = 76;
  const outerAngle = -0.2;
  const innerAngle = Math.PI - 0.45;
  const outward = direction === "outward";
  const headAngle = outward ? outerAngle : innerAngle;
  for (const side of [-1, 1]) {
    drawing.save();
    drawing.translate(240, 0);
    drawing.scale(side, 1);
    drawing.lineCap = "round";
    drawing.lineJoin = "round";
    drawing.beginPath();
    drawing.arc(centerX, centerY, radius, outerAngle, innerAngle);
    drawing.strokeStyle = outline;
    drawing.lineWidth = 10;
    drawing.stroke();
    drawing.strokeStyle = color;
    drawing.lineWidth = 5;
    drawing.stroke();

    drawing.translate(
      centerX + radius * Math.cos(headAngle),
      centerY + radius * Math.sin(headAngle),
    );
    drawing.rotate(headAngle + (outward ? -Math.PI / 2 : Math.PI / 2));
    drawing.beginPath();
    drawing.moveTo(5, 0);
    drawing.lineTo(-15, -10);
    drawing.lineTo(-15, 10);
    drawing.closePath();
    drawing.strokeStyle = outline;
    drawing.lineWidth = 4;
    drawing.stroke();
    drawing.fillStyle = color;
    drawing.fill();
    drawing.restore();
  }
}

function drawInstructor({ beat, phase, openness, arrow }) {
  const beatText = beat ? beatLabel(beat) : "";
  if (instructorPhase.dataset.phase !== phase) {
    instructorPhase.dataset.phase = phase;
    instructorPhase.textContent = guideLabels[phase];
  }
  if (instructorBeat.textContent !== beatText)
    instructorBeat.textContent = beatText;
  const arrowLabel =
    arrow === "outward"
      ? tr("両腕を下から横へ", "both arms down and out to the sides")
      : tr("両腕を下から体の前へ", "both arms down and back in front");
  const canvasLabel = arrow
    ? tr(
        `指導者の人形。矢印は${arrowLabel}`,
        `Animated guide. Arrows show ${arrowLabel}.`,
      )
    : tr("指導者の人形", "Animated guide");
  if (instructorCanvas.getAttribute("aria-label") !== canvasLabel) {
    instructorCanvas.setAttribute("aria-label", canvasLabel);
  }

  const drawing = instructorCanvas.getContext("2d");
  const skin = "#e8aa77";
  const shirt = "#086c61";
  const trousers = "#243b57";
  const bodyY = 15 * (1 - openness);
  const mix = (from, to, fraction = openness) => from + (to - from) * fraction;
  const swing = (side, crossed, lowered, open) => {
    const downwardProgress = openness * 2;
    const angle = ((downwardProgress - 1) * Math.PI) / 2;
    const [x, y] =
      openness <= 0.5
        ? [
            mix(crossed[0], lowered[0], downwardProgress),
            mix(crossed[1], lowered[1], downwardProgress),
          ]
        : [
            mix(lowered[0], open[0], Math.sin(angle)),
            mix(open[1], lowered[1], Math.cos(angle)),
          ];
    return [240 + side * x, y + bodyY];
  };
  const ellipse = (x, y, radiusX, radiusY, color) => {
    drawing.fillStyle = color;
    drawing.beginPath();
    drawing.ellipse(x, y, radiusX, radiusY, 0, 0, 2 * Math.PI);
    drawing.fill();
  };
  const stroke = (points, color, width) => {
    drawing.strokeStyle = color;
    drawing.lineWidth = width;
    drawing.lineCap = "round";
    drawing.lineJoin = "round";
    drawing.beginPath();
    drawing.moveTo(...points[0]);
    for (const point of points.slice(1)) drawing.lineTo(...point);
    drawing.stroke();
  };

  drawing.clearRect(0, 0, instructorCanvas.width, instructorCanvas.height);
  ellipse(240, 329, 94, 10, "#79bdb163");
  for (const side of [-1, 1]) {
    const ankle = [240 + side * 38, 308];
    const knee = [240 + side * mix(58, 35), 266 + bodyY * 0.35];
    stroke([[240 + side * 23, 218 + bodyY], knee, ankle], trousers, 24);
    stroke(
      [
        [ankle[0] - 6, 317],
        [ankle[0] + 10, 317],
      ],
      "#172d45",
      15,
    );
  }

  drawing.fillStyle = shirt;
  drawing.beginPath();
  drawing.roundRect(194, 120 + bodyY, 92, 110, 24);
  drawing.fill();
  stroke(
    [
      [240, 111 + bodyY],
      [240, 123 + bodyY],
    ],
    skin,
    25,
  );
  for (const side of [-1, 1]) {
    const shoulder = [240 + side * 42, 140 + bodyY];
    const elbow = swing(side, [38, 192], [43, 194], [87, 143]);
    const hand = swing(side, [-24, 161], [47, 248], [138, 140]);
    stroke([shoulder, elbow, hand], skin, 18);
    stroke(
      [
        shoulder,
        [(shoulder[0] * 2 + elbow[0]) / 3, (shoulder[1] * 2 + elbow[1]) / 3],
      ],
      shirt,
      25,
    );
    ellipse(hand[0], hand[1], 11, 10, skin);
  }

  ellipse(240, 80 + bodyY, 34, 33, "#233a4a");
  ellipse(240, 87 + bodyY, 30, 30, skin);
  ellipse(211, 87 + bodyY, 6, 8, skin);
  ellipse(269, 87 + bodyY, 6, 8, skin);
  ellipse(230, 87 + bodyY, 2.6, 3.4, "#233a4a");
  ellipse(250, 87 + bodyY, 2.6, 3.4, "#233a4a");
  stroke(
    [
      [234, 101 + bodyY],
      [240, 103 + bodyY],
      [246, 101 + bodyY],
    ],
    "#7e4737",
    2.5,
  );
  if (arrow) drawSwingArrows(drawing, arrow);
}

function stopGuide(phase = "ready") {
  if (guideFrame !== null) cancelAnimationFrame(guideFrame);
  guideFrame = null;
  practice.setAttribute("aria-pressed", "false");
  drawInstructor({ beat: 0, phase, openness: 0 });
}

function playGuide(cues, readTime, onTime) {
  const duration = cues.beats.at(-1) + 400;
  function update(pageTimeMs) {
    const timeMs = Math.min(readTime(pageTimeMs), duration);
    onTime?.(timeMs);
    if (timeMs >= duration) {
      stopGuide("finished");
      return;
    }
    drawInstructor(instructorAtTime(cues, timeMs));
    guideFrame = requestAnimationFrame(update);
  }
  guideFrame = requestAnimationFrame(update);
}

function clearRecognition() {
  recognitionStatus.textContent = "";
  recognitionDetail.textContent = "";
}

function showFps(fps, average = false) {
  poseFpsValue.textContent = fps === undefined ? "—" : fps.toFixed(1);
  poseFpsAverage.hidden = !average || fps === undefined;
}

function setPosePanel(showRecording) {
  posePanelTitle.textContent = showRecording
    ? tr("撮影したポーズ", "Recorded poses")
    : tr("カメラ映像", "Camera feed");
  cameraScreen.hidden = showRecording;
  recordedScreen.hidden = !showRecording;
  clearRecognition();
}

practice.onclick = () => {
  const wasPracticing = practice.getAttribute("aria-pressed") === "true";
  stopGuide();
  if (wasPracticing) return;
  setPosePanel(false);
  const start = performance.now() + guideLeadInMs;
  practice.setAttribute("aria-pressed", "true");
  playGuide(demoCues, (pageTimeMs) => pageTimeMs - start);
};
stopGuide();

const jointLabels = {
  shoulder: tr("肩", "shoulder"),
  elbow: tr("肘", "elbow"),
  wrist: tr("手首", "wrist"),
};
const recognitionReasons = {
  "no-person": tr("人物を検出できませんでした", "No person was detected"),
  "multiple-people": tr("複数人が映っています", "Multiple people are in frame"),
  "body-shape": tr(
    "体の向きや大きさから両腕の形を確認できません",
    "The body angle or size obscures the arm pose",
  ),
  "tracking-missing": tr(
    "人物を追跡できませんでした",
    "Could not track the person",
  ),
  "tracking-changed": tr(
    "追跡していた人物を見失いました",
    "Lost track of the person",
  ),
  "frame-gap": tr(
    "判定に使える骨格が途切れました",
    "A gap interrupted the usable skeleton frames",
  ),
  "weak-coverage": tr(
    "肩や腕の位置がはっきりせず、動きを確かめられませんでした",
    "Shoulder or arm positions were too uncertain to verify the movement",
  ),
  "no-frames": tr(
    "照合する時間帯の映像フレームがありません",
    "No frames were recorded in the matching window",
  ),
};

function jointNames(joints) {
  return Object.entries(jointLabels)
    .flatMap(([joint, label]) => {
      const left = joints.includes(`left_${joint}`);
      const right = joints.includes(`right_${joint}`);
      if (left && right) return [tr(`両${label}`, `both ${label}s`)];
      if (left) return [tr(`左${label}`, `left ${label}`)];
      return right ? [tr(`右${label}`, `right ${label}`)] : [];
    })
    .join(tr("、", ", "));
}

function describeReason(reason, missingJoints) {
  return reason === "missing-joints"
    ? tr(
        `位置を確認できない関節 ${jointNames(missingJoints)}`,
        `Joints unavailable: ${jointNames(missingJoints)}`,
      )
    : (recognitionReasons[reason] ?? "");
}

function describeJointSupport({ weakJoints, recentJoints }) {
  return [
    weakJoints.length &&
      tr(
        `信頼度が低い観測も使用 ${jointNames(weakJoints)}`,
        `Low-confidence observations used: ${jointNames(weakJoints)}`,
      ),
    recentJoints.length &&
      tr(
        `直前の位置で補完 ${jointNames(recentJoints)}`,
        `Recent positions reused: ${jointNames(recentJoints)}`,
      ),
  ]
    .filter(Boolean)
    .join(detailSeparator);
}

function describeElbowSupport({ elbowJoints }) {
  return elbowJoints.length
    ? tr(
        `横上げの確認に使用 ${jointNames(elbowJoints)}`,
        `Side raise checked using: ${jointNames(elbowJoints)}`,
      )
    : "";
}

function appendRecognitionNote(element, text) {
  const note = document.createElement("span");
  note.className = "recognition-note";
  note.textContent = text;
  element.append(note);
}

const beatTimeFormat = new Intl.NumberFormat(document.documentElement.lang, {
  maximumFractionDigits: 3,
});

function setupBeatRows({ beats, openings }) {
  const rows = openings.map((index) => {
    const row = beatResultTemplate.content.firstElementChild.cloneNode(true);
    const seconds = beatTimeFormat.format(beats[index] / 1000);
    row.querySelector(".beat-name").textContent = beatLabel(index + 1);
    row.querySelector(".beat-time").textContent = tr(
      `${seconds}秒`,
      `${seconds} s`,
    );
    const verdict = row.querySelector(".beat-verdict");
    verdict.textContent = tr("未計測", "Awaiting measurement");
    return {
      row,
      verdict,
      offset: row.querySelector(".beat-offset"),
      details: row.querySelector(".beat-details"),
    };
  });
  beatResults.replaceChildren(...rows.map(({ row }) => row));
  return rows;
}

function updateBeatRow({ row, verdict, offset, details }, cue) {
  row.dataset.result = cue.status;
  const label = labels[cue.status];
  const text =
    cue.provisional && cue.status !== "measuring"
      ? tr(`${label}（暫定）`, `${label} (provisional)`)
      : label;
  if (verdict.textContent !== text) verdict.textContent = text;
  offset.textContent =
    cue.offsetMs === undefined
      ? ""
      : `${cue.offsetMs > 0 ? "+" : ""}${cue.offsetMs} ms`;
  const { evidence } = cue;
  details.textContent = "";
  if (evidence.frames) {
    details.textContent = tr(
      `人物を検出 ${evidence.detectedFrames}/${evidence.frames}フレーム`,
      `Person detected in ${evidence.detectedFrames}/${evidence.frames} frames`,
    );
  }
  if (evidence.openFrames) {
    appendRecognitionNote(
      details,
      tr(
        `両腕を横に上げた形 ${evidence.openFrames}フレーム`,
        `Arms raised to the sides in ${evidence.openFrames} frames`,
      ),
    );
  }
  const elbowSupport = describeElbowSupport(evidence);
  if (elbowSupport) appendRecognitionNote(details, elbowSupport);
  const support = describeJointSupport(evidence);
  if (support) appendRecognitionNote(details, support);
  if (evidence.reason) {
    const reason = describeReason(evidence.reason, evidence.missingJoints);
    appendRecognitionNote(
      details,
      evidence.frames
        ? tr(
            `${reason}（判定に使えた骨格 ${evidence.usableFrames}/${evidence.frames}）`,
            `${reason} (${evidence.usableFrames}/${evidence.frames} usable frames)`,
          )
        : reason,
    );
  }
}

function liveBeatUpdater(cues, matcher) {
  const rows = setupBeatRows(cues);
  let firstUnsettled = 0;
  let currentBeat = -1;
  let lastUpdate = -Infinity;
  return (timeMs) => {
    const beat = cues.beats.findLastIndex((time) => time <= timeMs);
    if (beat === currentBeat && timeMs - lastUpdate < 125) return;
    currentBeat = beat;
    lastUpdate = timeMs;
    for (let i = firstUnsettled; cues.openings[i] <= beat; i += 1) {
      const cue = matcher.resultForBeat(cues.openings[i], true);
      updateBeatRow(rows[i], cue);
      if (!cue.provisional) firstUnsettled = i + 1;
    }
  };
}

setupBeatRows(demoCues);

function show(
  observations,
  cues,
  source,
  result = matchBeats(observations, cues),
) {
  const recognized = result.cues.some(({ evidence }) => evidence.openFrames)
    ? tr("両腕を横に上げた形を検出", "Both arms raised to the sides")
    : result.cues.some(({ evidence }) => evidence.detectedFrames)
      ? tr("人物を検出", "Person detected")
      : "";
  const summary =
    result.status === "undetermined" && recognized
      ? `${partSeparator}${recognized}`
      : "";
  const verdict = `${labels[result.status]}${summary}`;
  status.textContent = tr(`${verdict}（${source}）`, `${verdict} (${source})`);
  const rows = setupBeatRows(cues);
  result.cues.forEach((cue, index) => updateBeatRow(rows[index], cue));
  saved = { source, cues, observations, result };
  download.hidden = false;
}

const skeletonEdges = [
  ["left_shoulder", "right_shoulder"],
  ...["left", "right"].flatMap((side) => [
    [`${side}_shoulder`, `${side}_elbow`],
    [`${side}_elbow`, `${side}_wrist`],
  ]),
];

function drawSkeleton(surface, { frame, people }) {
  const drawing = surface.getContext("2d");
  const scale = Math.min(
    surface.width / frame.frameWidth,
    surface.height / frame.frameHeight,
  );
  const left = (surface.width - frame.frameWidth * scale) / 2;
  const top = (surface.height - frame.frameHeight * scale) / 2;
  const position = (point) => [left + point.x * scale, top + point.y * scale];
  drawing.clearRect(0, 0, surface.width, surface.height);
  for (const points of people) {
    drawing.beginPath();
    for (const [from, to] of skeletonEdges) {
      const start = points.get(from);
      const end = points.get(to);
      if (!start || !end) continue;
      drawing.moveTo(...position(start));
      drawing.lineTo(...position(end));
    }
    drawing.strokeStyle = "#132c2e";
    drawing.lineWidth = 5;
    drawing.stroke();
    drawing.strokeStyle = "#5dffda";
    drawing.lineWidth = 2.5;
    drawing.stroke();

    drawing.strokeStyle = "#132c2e";
    drawing.lineWidth = 1.5;
    for (const point of points.values()) {
      drawing.fillStyle = point.source === "observed" ? "#d0fff2" : "#ffdf8e";
      drawing.beginPath();
      drawing.arc(...position(point), 3.4, 0, Math.PI * 2);
      drawing.stroke();
      drawing.fill();
    }
  }
}

const armPoseLabels = {
  crossed: tr("腕を前で交差した形", "Arms crossed in front"),
  lowered: tr("両腕を下げた形", "Arms lowered"),
  open: tr("両腕を横に上げた形", "Arms raised to the sides"),
  moving: tr("腕の位置を計測中", "Measuring arm positions"),
};

function drawFrame(surface, frame, recognition) {
  const people =
    recognition.personCount === 1
      ? [recognition.points]
      : frame.persons.map((person) => upperBodyPoints(frame, person));
  const peopleLabel = recognition.personCount
    ? tr(
        `人物を${recognition.personCount}人検出`,
        `People detected: ${recognition.personCount}`,
      )
    : tr("人物を検出できません", "No person detected");
  const arms = armPoseLabels[recognition.armPose] ?? "";
  recognitionStatus.textContent = [peopleLabel, arms]
    .filter(Boolean)
    .join(partSeparator);
  recognitionDetail.textContent =
    recognition.reason === "no-person"
      ? ""
      : [
          describeReason(recognition.reason, recognition.missingJoints),
          recognition.armPose === "open" && describeElbowSupport(recognition),
          recognition.score !== null && describeJointSupport(recognition),
        ]
          .filter(Boolean)
          .join(detailSeparator);
  drawSkeleton(surface, { frame, people });
}

review.onclick = () => {
  if (!recording) return;
  demoPanel.open = false;
  stopGuide();
  setPosePanel(true);
  const { observations, cues, source, result, fps } = recording;
  show(observations, cues, source, result);
  showFps(fps, true);

  const frames = [...observations].sort(
    (a, b) => a.musicTimeMs - b.musicTimeMs,
  );
  const recognizePose = createPoseRecognizer();
  const start = performance.now() + guideLeadInMs;
  let current = -1;
  let displayed = -1;
  let recognition;
  function clearRecordedPose() {
    recordedPose
      .getContext("2d")
      .clearRect(0, 0, recordedPose.width, recordedPose.height);
    recognitionStatus.textContent = tr(
      "この時点の骨格データがありません",
      "No skeleton data at this time",
    );
    recognitionDetail.textContent = "";
  }
  clearRecordedPose();
  playGuide(
    cues,
    (pageTimeMs) => pageTimeMs - start,
    (timeMs) => {
      while (frames[current + 1]?.musicTimeMs <= timeMs) {
        current += 1;
        recognition = recognizePose(frames[current].frame);
      }
      const visible =
        current >= 0 &&
        timeMs - frames[current].musicTimeMs <= maximumFrameGapMs;
      const display = visible ? current : -1;
      if (display === displayed) return;
      displayed = display;
      if (visible) drawFrame(recordedPose, frames[current].frame, recognition);
      else clearRecordedPose();
    },
  );
};

function loadScript(src, integrity) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    if (integrity) {
      script.integrity = integrity;
      script.crossOrigin = "anonymous";
    }
    script.onload = resolve;
    script.onerror = () =>
      reject(
        new Error(
          tr(
            "カメラ拡張のファイルを指定してプレビューを起動してください。",
            "Could not load a camera extension. Check your connection and try again.",
          ),
        ),
      );
    document.head.append(script);
  });
}

const moveNetBase =
  "https://tfhub.dev/google/tfjs-model/movenet/multipose/lightning/1/";

async function loadPoseModel() {
  const names = [
    "model.json",
    "group1-shard1of3.bin",
    "group1-shard2of3.bin",
    "group1-shard3of3.bin",
  ];
  const [model, ...weights] = await Promise.all(
    names.map(async (name) => {
      const response = await fetch(
        new URL(`${name}?tfjs-format=file`, moveNetBase),
      );
      if (!response.ok)
        throw new Error(`MoveNet ${name}: HTTP ${response.status}`);
      return response.arrayBuffer();
    }),
  );
  return { modelJson: JSON.parse(new TextDecoder().decode(model)), weights };
}

async function setupLibraries() {
  const extensions = new Map();
  globalThis.Scratch = {
    extensions: {
      unsandboxed: true,
      register: (extension) =>
        extensions.set(extension.getInfo().id, extension),
    },
    vm: { runtime: {} },
    translate: (message) =>
      typeof message === "string" ? message : message.default,
    Cast: { toString: String, toNumber: Number, toBoolean: Boolean },
    BlockType: { COMMAND: "command", REPORTER: "reporter", BOOLEAN: "boolean" },
    ArgumentType: {
      STRING: "string",
      NUMBER: "number",
      BOOLEAN: "Boolean",
      COLOR: "color",
    },
  };
  globalThis.__TWMP_FEATURE_FLAGS__ = { webgpuMoveNetMultiPose: true };
  await loadScript(
    "https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-camera-source@0.25.1/dist/camera-source.js",
    "sha384-GvTB8vnEKa+xq3bU6xNPTziuZCJUeiVvPyhEu0BeCecgHHPKeO0dTI+5n6mZkLuE",
  );
  await loadScript(
    new URL("../../dist/turbowarp-realtime-motion-capture.js", import.meta.url),
  );
  const motion = extensions.get("kubohiroyarealtimemotioncapture");
  if (typeof motion?.inferPoseCameraAtFrameTime !== "function") {
    throw new Error(
      tr(
        "撮影時刻を使う Realtime Motion Capture bundle が必要です。",
        "A Realtime Motion Capture bundle that supports camera frame timestamps is required.",
      ),
    );
  }
  try {
    globalThis.__TWMP_POSE_MODEL__ = await loadPoseModel();
  } catch (cause) {
    throw new Error(
      tr(
        "姿勢推定モデルを読み込めませんでした。",
        "Could not load the pose model.",
      ),
      { cause },
    );
  }
  return motion;
}

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(resolve));

async function readTrack(audio) {
  const [music] = document.querySelector("#music").files;
  const [sheet] = document.querySelector("#cue-sheet").files;
  if (!music && !sheet) return { cues: demoCues, music: null };
  if (!music || !sheet)
    throw new Error(
      tr(
        "音源と拍のJSONを両方指定してください。",
        "Select both an audio file and a beat timings JSON file.",
      ),
    );
  let cues;
  try {
    cues = readCueSheet(JSON.parse(await sheet.text()));
  } catch (cause) {
    throw new Error(
      tr(
        "拍のJSONを確認してください。拍の時刻は昇順とし、腕を開く拍には前後の拍があり、互いに2拍以上離れている必要があります。",
        "Check the beat timings JSON. Beat times must be in ascending order. Each opening beat needs a beat before and after it, and openings must be at least two beats apart.",
      ),
      { cause },
    );
  }
  let decoded;
  try {
    decoded = await audio.decodeAudioData(await music.arrayBuffer());
  } catch (cause) {
    throw new Error(
      tr("音源を読み込めませんでした。", "Could not read the audio file."),
      { cause },
    );
  }
  return { cues, music: decoded };
}

function scheduleTrack(audio, { cues, music }, start) {
  if (music) {
    if (music.duration * 1000 < cues.beats.at(-1))
      throw new Error(
        tr(
          "拍の時刻が音源の長さを超えています。",
          "A beat occurs after the end of the audio file.",
        ),
      );
    const buffer = audio.createBufferSource();
    buffer.buffer = music;
    buffer.connect(audio.destination);
    buffer.start(start);
    return;
  }
  cues.beats.forEach((beat, index) => {
    const when = start + beat / 1000;
    const tone = audio.createOscillator();
    const envelope = audio.createGain();
    tone.frequency.value = cues.openings.includes(index) ? 880 : 440;
    envelope.gain.setValueAtTime(0.18, when);
    envelope.gain.exponentialRampToValueAtTime(0.001, when + 0.12);
    tone.connect(envelope).connect(audio.destination);
    tone.start(when);
    tone.stop(when + 0.13);
  });
}

capture.onclick = async () => {
  stopGuide();
  setPosePanel(false);
  capture.disabled = true;
  practice.disabled = true;
  review.disabled = true;
  demoPanel.open = false;
  cameraPlaceholder.textContent = tr(
    "カメラを準備しています",
    "Preparing the camera",
  );
  recognitionStatus.textContent = tr(
    "骨格を計測しています…",
    "Measuring your pose…",
  );
  recognitionDetail.textContent = "";
  for (const group of demoGroups) group.disabled = true;
  setupBeatRows(demoCues);
  showFps();
  download.hidden = true;
  status.textContent = tr(
    "カメラと推論モデルを準備しています。",
    "Preparing the camera and pose model.",
  );
  let audio;
  let motion;
  let previewLease;
  let track;
  const observations = [];
  const recognizePose = createPoseRecognizer();
  const frameTimeSources = new Set();
  try {
    if (!navigator.gpu) {
      throw new Error(
        tr(
          "撮影にはWebGPU対応のブラウザーが必要です。",
          "Recording requires a browser that supports WebGPU.",
        ),
      );
    }
    audio = new AudioContext();
    await audio.resume();
    track = await readTrack(audio);
    const matcher = createBeatMatcher(track.cues);
    const updateLiveBeats = liveBeatUpdater(track.cues, matcher);
    libraries ??= setupLibraries().catch((error) => {
      libraries = undefined;
      throw error;
    });
    motion = await libraries;
    await motion.startPoseCamera(cameraArgs);
    const camera = globalThis.Scratch.vm.runtime.ext_kubohiroyacamerasource;
    previewLease = await camera.acquireCamera({
      owner: "radio-beat-preview",
      cameraId: cameraArgs.CAMERA_ID,
    });
    const source = previewLease.getFrameSource();
    preview.srcObject = source.element.srcObject;
    preview.hidden = false;
    cameraPlaceholder.hidden = true;

    let warmupFrame;
    const warmupDeadline = performance.now() + 10000;
    while (!warmupFrame && performance.now() < warmupDeadline) {
      await motion.inferPoseCameraAtFrameTime(cameraArgs);
      const json = motion.poseCameraFrame2D(cameraArgs);
      if (json) warmupFrame = JSON.parse(json);
      else await nextFrame();
    }
    if (!warmupFrame)
      throw new Error(
        tr(
          "時刻付きのカメラフレームを取得できませんでした。",
          "Could not get timestamped camera frames.",
        ),
      );
    drawFrame(overlay, warmupFrame, recognizePose(warmupFrame));
    overlay.hidden = false;

    const start = audio.currentTime + guideLeadInMs / 1000;
    scheduleTrack(audio, track, start);
    playGuide(
      track.cues,
      (pageTimeMs) => {
        const timestamp = audio.getOutputTimestamp();
        return timestamp.performanceTime > 0
          ? pageMusicTimeMs(pageTimeMs, timestamp, start)
          : (audio.currentTime - start) * 1000;
      },
      updateLiveBeats,
    );
    status.textContent = tr(
      "計測中。指導者のお手本に合わせて動いてください。",
      "Recording. Follow the animated guide.",
    );
    let sequence = warmupFrame.sequence;
    const end = start + track.cues.beats.at(-1) / 1000 + 0.4;
    const captureStartedAt = performance.now();
    let fpsWindowStart = captureStartedAt;
    let fpsWindowFrames = 0;
    let completedFrames = 0;
    while (audio.currentTime < end) {
      await motion.inferPoseCameraAtFrameTime(cameraArgs);
      const completedAt = performance.now();
      const json = motion.poseCameraFrame2D(cameraArgs);
      const frame = json && JSON.parse(json);
      if (frame && frame.sequence > sequence) {
        sequence = frame.sequence;
        completedFrames += 1;
        fpsWindowFrames += 1;
        drawFrame(overlay, frame, recognizePose(frame));
        const stamp = audio.getOutputTimestamp();
        if (stamp.performanceTime > 0) {
          const musicTimeMs = frameMusicTimeMs(
            frame.captureTimestampUs,
            performance.timeOrigin,
            stamp,
            start,
          );
          if (Number.isFinite(musicTimeMs)) {
            const observation = { frame, musicTimeMs };
            observations.push(observation);
            matcher.add(observation);
          }
          const stats = JSON.parse(motion.poseCameraStatusJson(cameraArgs));
          if (stats.frameTimeSource)
            frameTimeSources.add(stats.frameTimeSource);
        }
      }
      if (completedAt - fpsWindowStart >= 1000) {
        showFps((fpsWindowFrames * 1000) / (completedAt - fpsWindowStart));
        fpsWindowStart = completedAt;
        fpsWindowFrames = 0;
      }
      await nextFrame();
    }
    const fps =
      (completedFrames * 1000) / (performance.now() - captureStartedAt);
    if (!observations.length)
      throw new Error(
        tr(
          "撮影した骨格データを取得できませんでした。",
          "Could not capture any skeleton data.",
        ),
      );
    const timing = frameTimeSources.size
      ? [...frameTimeSources].join(detailSeparator)
      : tr("時刻種別不明", "Unknown timestamp source");
    const sourceLabel = tr(
      `Realtime Motion Capture・${timing}`,
      `Realtime Motion Capture · ${timing}`,
    );
    stopGuide("finished");
    recognitionStatus.textContent = tr(
      `最後の映像　${recognitionStatus.textContent}`,
      `Last frame: ${recognitionStatus.textContent}`,
    );
    const result = matcher.result();
    show(observations, track.cues, sourceLabel, result);
    showFps(fps, true);
    recording = {
      observations,
      cues: track.cues,
      source: sourceLabel,
      result,
      fps,
    };
    cameraPlaceholder.textContent = tr(
      "撮影が完了しました",
      "Recording complete",
    );
  } catch (error) {
    stopGuide();
    setupBeatRows(track?.cues ?? demoCues);
    showFps();
    if (overlay.hidden) clearRecognition();
    cameraPlaceholder.textContent = tr(
      "撮影を開始すると表示します",
      "The camera feed appears when recording begins",
    );
    status.textContent = error.message ?? String(error);
  } finally {
    preview.srcObject = null;
    preview.hidden = true;
    overlay.hidden = true;
    cameraPlaceholder.hidden = false;
    try {
      await Promise.allSettled([
        motion?.stopPoseCamera(cameraArgs),
        previewLease?.release(),
        audio?.close(),
      ]);
    } finally {
      capture.disabled = false;
      practice.disabled = false;
      review.disabled = !recording;
      for (const group of demoGroups) group.disabled = false;
    }
  }
};

function showDemo() {
  if (!demoPanel.open || capture.disabled) return;
  const choices = new FormData(demos);
  const timing = choices.get("timing");
  const framing = choices.get("framing");
  showFps();
  show(controlledFrames(timing, { framing }), demoCues, demoSource);
}

demos.addEventListener("change", showDemo);
demoPanel.addEventListener("toggle", () => {
  if (demoPanel.open) {
    showDemo();
  } else if (!capture.disabled && saved?.source === demoSource) {
    if (recording) {
      const { observations, cues, source, result, fps } = recording;
      show(observations, cues, source, result);
      showFps(fps, true);
    } else {
      saved = undefined;
      status.textContent = "";
      setupBeatRows(demoCues);
      download.hidden = true;
    }
  }
});
download.onclick = (event) => {
  if (!saved) {
    event.preventDefault();
    return;
  }
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(saved)], { type: "application/json" }),
  );
  download.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
