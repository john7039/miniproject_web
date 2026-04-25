# 🐢 Posture Guard - 자세 교정 도우미

**[한국어](#한국어) | [English](#english)**

---

## 한국어

컴퓨터 앞에 오래 앉아 일하다 보면 어느새 목이 앞으로 쏠리고, 허리가 굽어지기 쉽죠.  
**Posture Guard**는 웹캠 하나로 실시간으로 여러분의 자세를 분석해 경고를 보내주고, 장기적인 자세 개선 추이를 한눈에 보여주는 **개인화 자세 교정 웹 애플리케이션**입니다.

> 📌 모든 카메라 데이터는 여러분의 **기기 내에서만 처리**됩니다. 어떠한 영상도 서버로 전송되지 않습니다.

### ✨ 주요 기능

| 기능 | 설명 |
|---|---|
| 🎥 **실시간 자세 분석** | MediaPipe AI로 거북목, 모니터 밀착, 어깨 비대칭을 실시간 감지 |
| 📏 **영점 교정** | 시작 전 5초간 나만의 기준 자세를 학습해 개인 맞춤 판단 |
| 🐢 **캐릭터 피드백** | 귀여운 거북이 캐릭터가 자세 상태를 직관적으로 표현 |
| 📊 **즉각 리포트 모달** | 교정 종료 시 세션 결과와 맞춤형 피드백을 즉시 팝업으로 확인 |
| 🤖 **AI PT 피드백** | Gemini API 키 입력 시 AI 트레이너의 심층 자세 분석 가이드 제공 |
| 🌱 **자세 잔디 (Heatmap)** | 최근 30일간 자세 기록을 깃허브 스타일 캘린더로 시각화 |
| 📈 **추이 차트** | 주간 불량 자세 점유율 변화를 꺾은선 그래프로 확인 |
| 💾 **데이터 백업/복원** | 모든 기록을 JSON 파일로 내보내거나 불러오기 가능 |
| 📸 **리포트 스크린샷** | 리포트 화면을 PNG 이미지로 바로 저장 |
| 🗑️ **기록 삭제** | 개별 세션 데이터를 선택 삭제 가능 |

### 🚀 실행 방법

**사전 준비물**
- [Node.js](https://nodejs.org/) (v18 이상 권장)
- 웹캠이 연결된 PC
- 인터넷 연결 (MediaPipe AI 모델 로딩에 필요)

```bash
# 1. 저장소 클론
git clone https://github.com/john7039/miniproject_web.git
cd miniproject_web

# 2. 패키지 설치
npm install

# 3. 개발 서버 시작
npm run dev
```

브라우저에서 `http://localhost:5173` 에 접속하면 바로 실행됩니다.

### 📖 사용 방법

1. **카메라 권한 허용** — 처음 실행 시 브라우저의 카메라 접근 요청을 허용하세요.
2. **자세 잡기** — 바른 자세로 정면을 바라보고 `자세 교정 시작` 버튼을 클릭하세요.
3. **영점 조절** — 5초 카운트다운 동안 기준 자세를 잡아주세요.
4. **실시간 교정** — 화면 속 거북이가 자세 상태를 알려줍니다.
5. **리포트 확인** — `교정 중지 및 리포트` 버튼을 누르면 결과 팝업이 바로 뜹니다.
6. **누적 기록 확인** — 좌측 탭의 `누적 기록 조회` 에서 잔디 캘린더와 추이 차트를 확인하세요.

---

## English

Sitting at a computer for long hours can easily lead to forward head posture and a hunched back.  
**Posture Guard** is a **personalized posture correction web app** that uses your webcam to analyze your posture in real time, alert you when it breaks down, and track your long-term improvement trends.

> 📌 All camera data is processed **entirely on your device**. No video is ever sent to any server.

### ✨ Features

| Feature | Description |
|---|---|
| 🎥 **Real-time Posture Analysis** | Detects forward head, monitor proximity, and shoulder asymmetry via MediaPipe AI |
| 📏 **Personal Calibration** | Learns your ideal posture over a 5-second baseline before each session |
| 🐢 **Character Feedback** | A cute turtle character visually expresses your current posture status |
| 📊 **Instant Report Modal** | Session results and personalized tips pop up immediately after stopping |
| 🤖 **AI PT Feedback** | Enter a Gemini API key for in-depth analysis from an AI personal trainer |
| 🌱 **Posture Heatmap** | 30-day posture history visualized as a GitHub-style contribution calendar |
| 📈 **Trend Chart** | Line graph showing your weekly bad posture rate over time |
| 💾 **Data Backup / Restore** | Export all records as a JSON file and reimport them anytime |
| 📸 **Report Screenshot** | Save the current report view as a PNG image with one click |
| 🗑️ **Delete Sessions** | Select and permanently delete individual session records |

### 🚀 Getting Started

**Prerequisites**
- [Node.js](https://nodejs.org/) (v18+ recommended)
- A PC with a webcam
- Internet connection (required for loading the MediaPipe AI model)

```bash
# 1. Clone the repository
git clone https://github.com/john7039/miniproject_web.git
cd miniproject_web

# 2. Install dependencies
npm install

# 3. Start the development server
npm run dev
```

Open `http://localhost:5173` in your browser and you're good to go.

### 📖 How to Use

1. **Allow camera access** — Grant webcam permission when prompted by your browser.
2. **Sit up straight** — Maintain good posture and click `Start Posture Correction`.
3. **Calibrate** — Hold your ideal posture for the 5-second countdown.
4. **Get corrected in real time** — The turtle character will warn you when your posture breaks.
5. **View your report** — Click `Stop & Report` to instantly see your session summary.
6. **Track long-term progress** — Switch to the `History` tab to see your heatmap and trend chart.

### 🛠️ Tech Stack

- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **AI / Pose Tracking**: [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) (Google)
- **Charts**: [Chart.js](https://www.chartjs.org/)
- **Report Capture**: [html2canvas](https://html2canvas.hertzen.com/)
- **Build Tool**: [Vite](https://vitejs.dev/)
- **AI Feedback (optional)**: Google Gemini API
