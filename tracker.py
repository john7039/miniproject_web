import cv2
import mediapipe as mp
import numpy as np
import math
import collections

class PostureTracker:
    def __init__(self):
        self.mp_pose = mp.solutions.pose
        self.pose = self.mp_pose.Pose(
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5
        )
        self.mp_drawing = mp.solutions.drawing_utils
        
        # 영점 조절을 위한 버퍼
        self.calibration_buffer = collections.defaultdict(list)
        self.zero_point = {}
        
    def get_landmarks_dict(self, landmarks):
        """핵심 랜드마크 추출"""
        if not landmarks:
            return None
            
        points = {
            'left_eye': landmarks[self.mp_pose.PoseLandmark.LEFT_EYE.value],
            'right_eye': landmarks[self.mp_pose.PoseLandmark.RIGHT_EYE.value],
            'left_ear': landmarks[self.mp_pose.PoseLandmark.LEFT_EAR.value],
            'right_ear': landmarks[self.mp_pose.PoseLandmark.RIGHT_EAR.value],
            'left_shoulder': landmarks[self.mp_pose.PoseLandmark.LEFT_SHOULDER.value],
            'right_shoulder': landmarks[self.mp_pose.PoseLandmark.RIGHT_SHOULDER.value],
            'nose': landmarks[self.mp_pose.PoseLandmark.NOSE.value]
        }
        return points

    def calculate_metrics(self, points):
        """현재 상태의 메트릭 계산"""
        if not points:
            return None
            
        # 1. 거북목 지표: (얼굴 중심과 어깨 중심의 Z축 차이)
        # MediaPipe에서 z는 카메라 렌즈 기준 앞뒤 거리의 상대값입니다.
        face_z = (points['left_ear'].z + points['right_ear'].z + points['nose'].z) / 3
        shoulder_z = (points['left_shoulder'].z + points['right_shoulder'].z) / 2
        fhp_index = face_z - shoulder_z # 값이 작을수록(음수일수록) 카메라 쪽으로 나옴
        
        # 참고: 프론탈 웹캠에서는 Z값이 불안정하므로 거리 기반 보완 (귀-어깨 Y축 거리)
        ear_y = (points['left_ear'].y + points['right_ear'].y) / 2
        shoulder_y = (points['left_shoulder'].y + points['right_shoulder'].y) / 2
        neck_len_y = shoulder_y - ear_y # 값이 작아지면 목이 앞으로 빠져서 짧아보임
        
        # 2. 어깨 비대칭 지표 (Y축 차이의 절대값)
        shoulder_asym = abs(points['left_shoulder'].y - points['right_shoulder'].y)
        
        # 3. 모니터 밀착 지표 (양 눈 사이의 거리 - 비율)
        eye_distance = math.dist(
            [points['left_eye'].x, points['left_eye'].y], 
            [points['right_eye'].x, points['right_eye'].y]
        )
        
        return {
            'fhp_z': fhp_index,
            'neck_len_y': neck_len_y,
            'shoulder_asym': shoulder_asym,
            'eye_distance': eye_distance
        }

    def add_calibration_data(self, metrics):
        """영점 조절을 위해 데이터를 버퍼에 누적"""
        if not metrics:
            return False
            
        for key, value in metrics.items():
            self.calibration_buffer[key].append(value)
        return True
        
    def finalize_calibration(self):
        """누적된 데이터의 평균을 통해 Zero Point 설정"""
        if not self.calibration_buffer['fhp_z']:
            return False
            
        self.zero_point = {
            key: sum(values) / len(values) 
            for key, values in self.calibration_buffer.items()
        }
        self.calibration_buffer.clear()
        return True
        
    def analyze_posture(self, metrics, tolerance=0.1):
        """현재 메트릭과 Zero-Point를 비교하여 분석 결과 반환"""
        if not metrics or not self.zero_point:
            return "Not Calibrated", []

        warnings = []
        is_bad = False
        
        # 허용 오차는 tolerance 비율에 따름
        
        # 1. 시각적 목 길이 감소율 (거북목) - 기준보다 X% 이상 짧아지면 거북목
        zero_neck_len = self.zero_point['neck_len_y']
        if zero_neck_len > 0:
            neck_len_ratio = metrics['neck_len_y'] / zero_neck_len
            if neck_len_ratio < (1.0 - tolerance * 1.5):
                warnings.append("거북목 주의: 목이 앞으로 나오고 있습니다!")
                is_bad = True
                
        # 2. 얼굴 수직 밀착 (모니터 밀착) - 눈 사이 거리가 X% 이상 증가
        zero_eye_dist = self.zero_point['eye_distance']
        if zero_eye_dist > 0:
            eye_dist_ratio = metrics['eye_distance'] / zero_eye_dist
            if eye_dist_ratio > (1.0 + tolerance * 1.5):
                warnings.append("모니터 밀착: 화면에서 떨어지세요!")
                is_bad = True
                
        # 3. 어깨 비대칭 - Y 높이 차이가 전체 화면의 일정 비율 초과 시
        # zero_point의 비대칭성은 기본 체형을 감안
        zero_asym = self.zero_point['shoulder_asym']
        if abs(metrics['shoulder_asym'] - zero_asym) > (0.05 + tolerance*0.2):
            warnings.append("자세 틀어짐: 어깨 균형을 맞춰주세요!")
            is_bad = True
            
        if not is_bad:
            status_text = "Good"
        else:
            status_text = "자세가 무너지고 있습니다"
            
        return status_text, warnings

    def process_frame(self, image):
        """OpenCV 이미지를 입력받아 분석 결과와 렌더링된 이미지 반환"""
        image.flags.writeable = False
        image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        results = self.pose.process(image_rgb)
        
        image.flags.writeable = True
        
        metrics = None
        if results.pose_landmarks:
            landmarks_dict = self.get_landmarks_dict(results.pose_landmarks.landmark)
            metrics = self.calculate_metrics(landmarks_dict)
            
            # 랜드마크 그리기
            self.mp_drawing.draw_landmarks(
                image, 
                results.pose_landmarks, 
                self.mp_pose.POSE_CONNECTIONS,
                self.mp_drawing.DrawingSpec(color=(245,117,66), thickness=2, circle_radius=2),
                self.mp_drawing.DrawingSpec(color=(245,66,230), thickness=2, circle_radius=2)
            )
            
        return image, metrics
