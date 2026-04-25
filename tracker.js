import { PoseLandmarker, FilesetResolver, DrawingUtils } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/+esm';

export class PostureTracker {
  constructor() {
    this.poseLandmarker = null;
    this.zeroPoint = null;
    this.calibrationBuffer = {
      fhp_z: [],
      neck_len_y: [],
      shoulder_asym: [],
      eye_distance: []
    };
    this.isCalibrating = false;
  }

  async initialize() {
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
    );
    this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
        delegate: "GPU"
      },
      runningMode: "VIDEO",
      numPoses: 1
    });
    return true;
  }

  getLandmarksDict(landmarks) {
    if (!landmarks || landmarks.length === 0) return null;
    // Map mediapipe index to names based on Pose API
    return {
      left_eye: landmarks[2],
      right_eye: landmarks[5],
      left_ear: landmarks[7],
      right_ear: landmarks[8],
      nose: landmarks[0],
      left_shoulder: landmarks[11],
      right_shoulder: landmarks[12]
    };
  }

  calculateMetrics(points) {
    if (!points) return null;

    const face_z = (points.left_ear.z + points.right_ear.z + points.nose.z) / 3;
    const shoulder_z = (points.left_shoulder.z + points.right_shoulder.z) / 2;
    const fhp_index = face_z - shoulder_z;

    const ear_y = (points.left_ear.y + points.right_ear.y) / 2;
    const shoulder_y = (points.left_shoulder.y + points.right_shoulder.y) / 2;
    const neck_len_y = shoulder_y - ear_y;

    const shoulder_asym = Math.abs(points.left_shoulder.y - points.right_shoulder.y);

    const eye_distance = Math.hypot(
      points.left_eye.x - points.right_eye.x,
      points.left_eye.y - points.right_eye.y
    );

    return {
      fhp_z: fhp_index,
      neck_len_y: neck_len_y,
      shoulder_asym: shoulder_asym,
      eye_distance: eye_distance
    };
  }

  addCalibrationData(metrics) {
    if (!metrics) return false;
    this.calibrationBuffer.fhp_z.push(metrics.fhp_z);
    this.calibrationBuffer.neck_len_y.push(metrics.neck_len_y);
    this.calibrationBuffer.shoulder_asym.push(metrics.shoulder_asym);
    this.calibrationBuffer.eye_distance.push(metrics.eye_distance);
    return true;
  }

  finalizeCalibration() {
    if (this.calibrationBuffer.fhp_z.length === 0) return false;
    
    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
    
    this.zeroPoint = {
      fhp_z: avg(this.calibrationBuffer.fhp_z),
      neck_len_y: avg(this.calibrationBuffer.neck_len_y),
      shoulder_asym: avg(this.calibrationBuffer.shoulder_asym),
      eye_distance: avg(this.calibrationBuffer.eye_distance)
    };

    // Reset buffer
    this.calibrationBuffer = { fhp_z: [], neck_len_y: [], shoulder_asym: [], eye_distance: [] };
    return true;
  }

  analyzePosture(metrics) {
    if (!metrics || !this.zeroPoint) return { statusText: "Not Calibrated", warnings: [], isBad: false };

    // 단일 교정 기준치 적용
    let tolerance = 0.1;

    const warnings = [];
    let isBad = false;

    const zeroNeckLen = this.zeroPoint.neck_len_y;
    if(zeroNeckLen > 0) {
      const neckLenRatio = metrics.neck_len_y / zeroNeckLen;
      if (neckLenRatio < (1.0 - tolerance * 1.5)) {
        warnings.push("거북목 주의: 목이 앞으로 나오고 있습니다!");
        isBad = true;
      }
    }

    const zeroEyeDist = this.zeroPoint.eye_distance;
    if(zeroEyeDist > 0) {
      const eyeDistRatio = metrics.eye_distance / zeroEyeDist;
      // In JS, distance might get smaller or bigger depending on camera mapping, but generally closer = larger relative eye dist
      if (eyeDistRatio > (1.0 + tolerance * 1.5)) {
        warnings.push("모니터 밀착: 화면에서 떨어지세요!");
        isBad = true;
      }
    }

    const zeroAsym = this.zeroPoint.shoulder_asym;
    if (Math.abs(metrics.shoulder_asym - zeroAsym) > (0.05 + tolerance*0.2)) {
      warnings.push("자세 틀어짐: 어깨 균형을 맞춰주세요!");
      isBad = true;
    }

    const statusText = isBad ? "자세가 무너지고 있습니다" : "Good";
    return { statusText, warnings, isBad };
  }

  async processVideoFrame(video, timestamp) {
    if (!this.poseLandmarker) return null;
    let results = this.poseLandmarker.detectForVideo(video, timestamp);
    return results;
  }
}
