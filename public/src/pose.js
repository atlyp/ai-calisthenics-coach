// Thin wrapper around MediaPipe's on-device Pose Landmarker. Runs entirely in the
// browser (video never leaves the device). Loaded from a CDN so there's no build step.
const VISION_VERSION = '0.10.14';
const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}`;
export const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export async function createPoseDetector({ model = MODEL_URL } = {}) {
  const { PoseLandmarker, FilesetResolver } = await import(`${VISION_URL}/vision_bundle.mjs`);
  const fileset = await FilesetResolver.forVisionTasks(`${VISION_URL}/wasm`);
  const make = (delegate) =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: model, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

  let delegate = 'GPU';
  let landmarker;
  try {
    landmarker = await make('GPU');
  } catch (err) {
    console.warn('GPU delegate unavailable, falling back to CPU', err);
    delegate = 'CPU';
    landmarker = await make('CPU');
  }

  let lastTs = -1;
  return {
    delegate,
    /** 3D world landmarks (metres, hip-centred) from the latest detect() call. */
    world: null,
    /** Returns the 33 normalized landmarks of the first person, or null. */
    detect(video, nowMs) {
      const ts = Math.max(Math.round(nowMs), lastTs + 1); // timestamps must strictly increase
      lastTs = ts;
      const result = landmarker.detectForVideo(video, ts);
      this.world = result.worldLandmarks?.[0] ?? null;
      return result.landmarks?.[0] ?? null;
    },
    close() {
      landmarker.close();
    },
  };
}
