import { PostureTracker } from './tracker.js';
import { DrawingUtils, PoseLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/+esm';
import Chart from 'https://esm.sh/chart.js/auto';
import html2canvas from 'https://esm.sh/html2canvas';

function generateDummyData() {
  const hasDummy = localStorage.getItem('posture_dummy_injected');
  if (hasDummy) return;

  const now = Date.now();
  for (let i = 29; i >= 0; i--) {
    const targetDate = new Date(now - i * 24 * 60 * 60 * 1000);
    const sessions = Math.floor(Math.random() * 3) + 1;
    for(let j=0; j<sessions; j++) {
      const sessionId = new Date(targetDate.getTime() + j * 3600000).toISOString();
      const sessionData = [];
      const totalPoints = 60;
      const badProbability = 0.5 - ((30 - i) * 0.012); 
      
      for(let p=0; p<totalPoints; p++) {
        const isBad = Math.random() < badProbability;
        sessionData.push({
          timestamp: targetDate.getTime() + p * 1000,
          status: isBad ? "Bad" : "Good",
          warnings: isBad ? ["거북목 감지 (목이 앞으로 나옴)"] : []
        });
      }

      const record = {
        id: sessionId,
        dateStr: new Date(sessionId).toLocaleString(),
        data: sessionData
      };
      localStorage.setItem(`posture_${sessionId}`, JSON.stringify(record));
    }
  }
  localStorage.setItem('posture_dummy_injected', 'true');
}

generateDummyData();

// State
let state = {
  isRunning: false,
  isCalibrated: false,
  currentMode: 'default', // Backward compatibility for old UI logic
  currentSessionId: null,
  sessionData: [],
  lastRecordTime: 0
};

let tracker = null;
let cameraStream = null;
let animationFrameId = null;

// UI Elements
const videoEl = document.getElementById('webcam');
const canvasEl = document.getElementById('output_canvas');
const ctx = canvasEl.getContext('2d');
const btnStart = document.getElementById('btn-start');
const btnStop = document.getElementById('btn-stop');
const privacyBanner = document.getElementById('privacy-banner');
const btnClosePrivacy = document.getElementById('close-privacy-btn');
const tutorialOverlay = document.getElementById('tutorial-overlay');
const tutorialCountdown = document.getElementById('tutorial-countdown');
const statusChip = document.getElementById('status-chip');
const character = document.getElementById('character');
const characterMsg = document.getElementById('character-msg');
const warningsContainer = document.getElementById('warnings-container');
const resultOverlay = document.getElementById('result-overlay');
const closeResultBtn = document.getElementById('close-result-btn');

// Tabs & Views
const tabBtns = document.querySelectorAll('.tab-btn');
const views = document.querySelectorAll('.view');
// 모드 설정 제거됨

// History Elements
const historySelect = document.getElementById('history-select');
const reportContent = document.getElementById('report-content');
const historyEmpty = document.getElementById('history-empty');
const btnDeleteSession = document.getElementById('btn-delete-session');

// Initialization
async function init() {
  tracker = new PostureTracker();
  await tracker.initialize();
  console.log("MediaPipe initialized");
  loadHistorySelect();
}

// Event Listeners
btnClosePrivacy.addEventListener('click', () => privacyBanner.remove());

tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    tabBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    
    views.forEach(v => v.classList.add('hidden'));
    document.getElementById(btn.dataset.target).classList.remove('hidden');
    
    if(btn.dataset.target === 'view-history') {
      loadHistorySelect();
      renderDashboard();
    }
  });
});

closeResultBtn.addEventListener('click', () => {
  resultOverlay.classList.add('hidden');
});

// Event Listeners

btnStart.addEventListener('click', startMonitoring);
btnStop.addEventListener('click', stopMonitoring);

// Load camera
async function startCamera() {
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: true });
    videoEl.srcObject = cameraStream;
    return new Promise((resolve) => {
      videoEl.onloadedmetadata = () => {
        canvasEl.width = videoEl.videoWidth;
        canvasEl.height = videoEl.videoHeight;
        resolve();
      };
    });
  } catch (err) {
    alert("카메라 권한을 허용해주세요!");
    return Promise.reject(err);
  }
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    videoEl.srcObject = null;
  }
}

// Drawing Utilities
const drawingUtils = new DrawingUtils(ctx);

async function predictWebcam() {
  if (!state.isRunning) return;

  const startTimeMs = performance.now();
  const results = await tracker.processVideoFrame(videoEl, startTimeMs);

  ctx.save();
  ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

  if (results && results.landmarks && results.landmarks.length > 0) {
    for (const landmark of results.landmarks) {
      drawingUtils.drawConnectors(landmark, PoseLandmarker.POSE_CONNECTIONS, { color: '#f57542', lineWidth: 3 });
      drawingUtils.drawLandmarks(landmark, { color: '#f542e6', lineWidth: 2, radius: 3 });
    }

    const landmarksDict = tracker.getLandmarksDict(results.landmarks[0]);
    const metrics = tracker.calculateMetrics(landmarksDict);

    if (metrics) {
      if (!state.isCalibrated) {
        tracker.addCalibrationData(metrics);
      } else {
        const analysis = tracker.analyzePosture(metrics);
        updateUIFeedback(analysis);
        recordDataPoint(analysis);
      }
    }
  }

  ctx.restore();
  if (state.isRunning) {
    animationFrameId = window.requestAnimationFrame(predictWebcam);
  }
}

// Flow Check
async function startMonitoring() {
  if (!tracker.poseLandmarker) {
    alert("엔진 로딩 중입니다. 잠시 후 다시 시도해주세요.");
    return;
  }

  btnStart.classList.add('hidden');
  btnStop.classList.remove('hidden');
  statusChip.textContent = "영점 조절 대기";
  statusChip.className = "status-chip warning";
  
  await startCamera();
  state.isRunning = true;
  state.isCalibrated = false;
  state.currentSessionId = new Date().toISOString();
  state.sessionData = [];
  state.lastRecordTime = Date.now();
  
  tutorialOverlay.classList.remove('hidden');
  
  // 5 sec calibration
  let count = 5;
  tutorialCountdown.textContent = count;
  tracker.calibrationBuffer = { fhp_z: [], neck_len_y: [], shoulder_asym: [], eye_distance: [] };

  const countdownTimer = setInterval(() => {
    count--;
    tutorialCountdown.textContent = count;
    if (count <= 0) {
      clearInterval(countdownTimer);
      tutorialOverlay.classList.add('hidden');
      
      if (tracker.finalizeCalibration()) {
        state.isCalibrated = true;
        statusChip.textContent = "교정 중";
        statusChip.className = "status-chip good";
      } else {
        alert("얼굴/어깨 랜드마크가 인식되지 않아 영점 조절 실패. 다시 시작해주세요.");
        stopMonitoring();
      }
    }
  }, 1000);

  predictWebcam();
}

function stopMonitoring() {
  state.isRunning = false;
  btnStart.classList.remove('hidden');
  btnStop.classList.add('hidden');
  stopCamera();
  if (animationFrameId) window.cancelAnimationFrame(animationFrameId);
  
  statusChip.textContent = "오프라인";
  statusChip.className = "status-chip offline";
  
  character.className = "character happy";
  characterMsg.textContent = "교정이 종료되었습니다.";
  warningsContainer.innerHTML = "";
  ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

  saveSessionData();
  
  // Show immediate result modal instead of switching tabs
  if (state.sessionData.length > 0) {
    showResultModal();
  }
}

function updateUIFeedback(analysis) {
  warningsContainer.innerHTML = "";

  if (analysis.isBad) {
    character.className = "character warn";
    characterMsg.textContent = "앗! 자세가 흐트러졌어요!";
    statusChip.textContent = "경고";
    statusChip.className = "status-chip bad";

    analysis.warnings.forEach(w => {
      const div = document.createElement('div');
      div.className = "warning-item";
      div.textContent = w;
      warningsContainer.appendChild(div);
    });
  } else {
    character.className = "character happy";
    characterMsg.textContent = "완벽한 자세입니다!";
    statusChip.textContent = "안정";
    statusChip.className = "status-chip good";
  }
}

function recordDataPoint(analysis) {
  const now = Date.now();
  if (now - state.lastRecordTime > 500) { // Limit to 2 per sec
    state.sessionData.push({
      timestamp: now,
      timeString: new Date().toLocaleTimeString(),
      status: analysis.isBad ? "Bad" : "Good",
      warnings: [...analysis.warnings]
    });
    state.lastRecordTime = now;
  }
}

function saveSessionData() {
  if (state.sessionData.length === 0) return;

  const storageKey = `posture_${state.currentSessionId}`;
  const record = {
    id: state.currentSessionId,
    dateStr: new Date().toLocaleString(),
    data: state.sessionData
  };
  
  localStorage.setItem(storageKey, JSON.stringify(record));
}

function showResultModal() {
  const record = { data: state.sessionData };
  let badCount = 0;
  const allWarnings = {};

  record.data.forEach(d => {
    if (d.status === "Bad") badCount++;
    d.warnings.forEach(w => {
      allWarnings[w] = (allWarnings[w] || 0) + 1;
    });
  });

  document.getElementById('modal-bad-count').textContent = `${badCount}회`;
  const sortedWarnings = Object.entries(allWarnings).sort((a,b) => b[1] - a[1]);
  let mainWarning = "없음";
  let staticFeedbackContent = "훌륭합니다! 세션 내내 좋은 자세를 유지하셨습니다.";

  if (sortedWarnings.length > 0) {
    mainWarning = sortedWarnings[0][0];
    if (mainWarning.includes("거북목")) {
      staticFeedbackContent = "👉 <strong>목이 쑤욱! (거북목 유형)</strong><br><br>모니터를 눈높이로 올리고, 턱을 가슴 쪽으로 가볍게 당겨주세요. 의자 등받이에 등을 기대는 습관이 필요합니다.";
    } else if (mainWarning.includes("모니터 밀착")) {
      staticFeedbackContent = "👉 <strong>화면에 너무 가까워요! (모니터 밀착 유형)</strong><br><br>글씨가 안 보여서 화면에 다가가셨을 수 있습니다. 화면 배율을 키우고(Ctrl+휠), 눈과 모니터 사이를 최소 50cm 떨어뜨려 유지하세요.";
    } else if (mainWarning.includes("틀어짐")) {
      staticFeedbackContent = "👉 <strong>어깨가 삐딱해요! (비대칭 체형 유형)</strong><br><br>한쪽 팔걸이에만 체중을 싣거나 다리를 꼬고 계신지 확인하세요. 양발을 꼬지 말고 바닥에 나란히 두세요.";
    } else {
      staticFeedbackContent = "잦은 자세 무너짐이 감지되었습니다. 허리를 펴주세요.";
    }
  }

  document.getElementById('modal-main-warning').textContent = mainWarning;
  document.getElementById('modal-static-feedback').innerHTML = staticFeedbackContent;

  const aiBtn = document.getElementById('modal-btn-ai-feedback');
  const aiResultContainer = document.getElementById('modal-ai-result');
  const aiLoadingContainer = document.getElementById('modal-ai-loading');
  const geminiKeyInput = document.getElementById('gemini-key');

  aiResultContainer.classList.add('hidden');
  aiResultContainer.innerHTML = "";

  if (geminiKeyInput.value.trim().length > 0) {
    aiBtn.classList.remove('hidden');
    aiBtn.onclick = async () => {
      aiBtn.classList.add('hidden');
      aiLoadingContainer.classList.remove('hidden');

      try {
        await generateAIFeedbackForModal(geminiKeyInput.value.trim(), record, badCount, sortedWarnings);
      } catch (e) {
        aiResultContainer.innerHTML = `<span style="color:red">API 오류가 발생했습니다: ${e.message}</span>`;
        aiResultContainer.classList.remove('hidden');
        aiBtn.classList.remove('hidden');
      }
      aiLoadingContainer.classList.add('hidden');
    };
  } else {
    aiBtn.classList.add('hidden');
  }

  resultOverlay.classList.remove('hidden');
}

async function generateAIFeedbackForModal(apiKey, record, badCount, sortedWarnings) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
  let warningSummary = sortedWarnings.map(w => `${w[0]}: ${w[1]}번`).join(", ");
  
  const prompt = `
    너는 사용자의 체형을 교정해주는 열정 넘치고 유쾌한 퍼스널 트레이너 '체형 지킴이'야!
    다음은 회원님이 방금 완료한 자세 측정 로그 요약이야:
    - 총 측정 횟수: ${record.data.length}번
    - 나쁜 자세 감지 횟수: ${badCount}번
    - 주로 발생한 불량 자세와 횟수: ${warningSummary || "없음"}
    
    이 데이터를 분석해서:
    1. 회원님의 방금 전 자세 상태에 대해 활기차게 피드백해 줘. 
    2. 제일 자주 나타난 문제점을 당장 고치기 위한 구체적인 교정 스트레칭이나 환경 세팅 가이드를 2~3문단으로 요약해서 다정한 말투로 알려줘. HTML 태그(<br>, <strong> 등)를 사용해서 포매팅해줘.
  `;

  const payload = { contents: [{ parts: [{ text: prompt }] }] };
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const raw = await response.json();
  if (!response.ok) throw new Error(raw.error.message || "Unknown error");

  const resultHTML = raw.candidates[0].content.parts[0].text;
  document.getElementById('modal-ai-result').innerHTML = `<h4>🤖 AI PT 분석 결과</h4><div class="mt-4">${resultHTML}</div>`;
  document.getElementById('modal-ai-result').classList.remove('hidden');
}

// ==== History Tab ====
function loadHistorySelect() {
  const keys = Object.keys(localStorage).filter(k => k.startsWith('posture_')).sort().reverse();
  historySelect.innerHTML = '<option value="">조회할 세션을 선택하세요</option>';
  historyEmpty.classList.remove('hidden');
  reportContent.classList.add('hidden');

  if (keys.length === 0) {
    return;
  }

  keys.forEach(k => {
    const recordStr = localStorage.getItem(k);
    try {
      const record = JSON.parse(recordStr);
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = `${record.dateStr}`;
      historySelect.appendChild(opt);
    } catch(e) {}
  });
}

historySelect.addEventListener('change', (e) => {
  const k = e.target.value;
  if (!k) {
    historyEmpty.classList.remove('hidden');
    reportContent.classList.add('hidden');
    if(btnDeleteSession) btnDeleteSession.classList.add('hidden');
    return;
  }

  if(btnDeleteSession) btnDeleteSession.classList.remove('hidden');

  historyEmpty.classList.add('hidden');
  reportContent.classList.remove('hidden');

  const record = JSON.parse(localStorage.getItem(k));
  renderReport(record);
});

if(btnDeleteSession) {
  btnDeleteSession.addEventListener('click', () => {
    const k = historySelect.value;
    if(!k) return;
    if(confirm("정말로 이 세션 기록을 삭제하시겠습니까?")) {
      localStorage.removeItem(k);
      historySelect.value = "";
      historySelect.dispatchEvent(new Event('change'));
      loadHistorySelect();
      renderDashboard();
      alert("기록이 성공적으로 삭제되었습니다.");
    }
  });
}

function renderReport(record) {
  // 모드 표시 제거됨
  
  let badCount = 0;
  const allWarnings = {};

  record.data.forEach(d => {
    if (d.status === "Bad") badCount++;
    d.warnings.forEach(w => {
      allWarnings[w] = (allWarnings[w] || 0) + 1;
    });
  });

  document.getElementById('rep-bad-count').textContent = `${badCount}회`;

  const sortedWarnings = Object.entries(allWarnings).sort((a,b) => b[1] - a[1]);
  let mainWarning = "없음";
  let staticFeedbackContent = "훌륭합니다! 세션 내내 좋은 자세를 유지하셨습니다.";

  if (sortedWarnings.length > 0) {
    mainWarning = sortedWarnings[0][0];
    
    if (mainWarning.includes("거북목")) {
      staticFeedbackContent = "👉 <strong>목이 쑤욱! (거북목 유형)</strong><br><br>모니터를 눈높이로 올리고, 턱을 가슴 쪽으로 가볍게 당겨주세요. 의자 등받이에 등을 기대는 습관이 필요합니다.";
    } else if (mainWarning.includes("모니터 밀착")) {
      staticFeedbackContent = "👉 <strong>화면에 너무 가까워요! (모니터 밀착 유형)</strong><br><br>글씨가 안 보여서 화면에 다가가셨을 수 있습니다. 화면 배율을 키우고(Ctrl+휠), 눈과 모니터 사이를 최소 50cm 떨어뜨려 유지하세요.";
    } else if (mainWarning.includes("틀어짐")) {
      staticFeedbackContent = "👉 <strong>어깨가 삐딱해요! (비대칭 체형 유형)</strong><br><br>한쪽 팔걸이에만 체중을 싣거나 다리를 꼬고 계신지 확인하세요. 양발을 꼬지 말고 바닥에 나란히 두세요.";
    } else {
      staticFeedbackContent = "잦은 자세 무너짐이 감지되었습니다. 허리를 펴주세요.";
    }
  }

  document.getElementById('rep-main-warning').textContent = mainWarning;
  document.getElementById('static-feedback').innerHTML = staticFeedbackContent;

  const aiBtn = document.getElementById('btn-ai-feedback');
  const aiResultContainer = document.getElementById('ai-result');
  const aiLoadingContainer = document.getElementById('ai-loading');
  const geminiKeyInput = document.getElementById('gemini-key');

  aiResultContainer.classList.add('hidden');
  aiResultContainer.innerHTML = "";

  if (geminiKeyInput.value.trim().length > 0) {
    aiBtn.classList.remove('hidden');
    aiBtn.onclick = async () => {
      aiBtn.classList.add('hidden');
      aiLoadingContainer.classList.remove('hidden');

      try {
        await generateAIFeedback(geminiKeyInput.value.trim(), record, badCount, sortedWarnings);
      } catch (e) {
        aiResultContainer.innerHTML = `<span style="color:red">API 오류가 발생했습니다: ${e.message}</span>`;
        aiResultContainer.classList.remove('hidden');
        aiBtn.classList.remove('hidden');
      }
      aiLoadingContainer.classList.add('hidden');
    };
  } else {
    aiBtn.classList.add('hidden');
  }
}

async function generateAIFeedback(apiKey, record, badCount, sortedWarnings) {
  // Using Gemini REST API directly
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
  
  let warningSummary = sortedWarnings.map(w => `${w[0]}: ${w[1]}번`).join(", ");
  
  const prompt = `
    너는 사용자의 체형을 교정해주는 열정 넘치고 유쾌한 퍼스널 트레이너 '체형 지킴이'야!
    다음은 회원님의 과거 데스크톱 컴퓨터 앞에서의 자세 측정 로그 요약이야:
    - 총 측정 횟수: ${record.data.length}번
    - 나쁜 자세 감지 횟수: ${badCount}번
    - 주로 발생한 불량 자세와 횟수: ${warningSummary || "없음"}
    
    이 데이터를 분석해서:
    1. 회원님의 당시 자세 상태에 대해 활기차게 피드백해 줘. 
    2. 제일 자주 나타난 문제점을 해결하기 위한 구체적인 교정 스트레칭이나 환경 세팅 가이드를 2~3문단으로 요약해서 다정한 말투로 알려줘. HTML 태그(<br>, <strong> 등)를 사용해서 포매팅해줘.
  `;

  const payload = {
    contents: [{ parts: [{ text: prompt }] }]
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const raw = await response.json();
  if (!response.ok) throw new Error(raw.error.message || "Unknown error");

  const resultHTML = raw.candidates[0].content.parts[0].text;
  
  document.getElementById('ai-result').innerHTML = `<h4>🤖 AI PT 분석 결과</h4><div class="mt-4">${resultHTML}</div>`;
  document.getElementById('ai-result').classList.remove('hidden');
}

let trendChartInstance = null;

function renderDashboard() {
  const keys = Object.keys(localStorage).filter(k => k.startsWith('posture_')).sort();
  const dailyStats = {};
  
  keys.forEach(k => {
    try {
      const record = JSON.parse(localStorage.getItem(k));
      const realDateKey = new Date(record.id).toISOString().split('T')[0];
      if(!dailyStats[realDateKey]) {
        dailyStats[realDateKey] = { total: 0, bad: 0 };
      }
      record.data.forEach(d => {
        dailyStats[realDateKey].total++;
        if(d.status === "Bad") dailyStats[realDateKey].bad++;
      });
    } catch(e){}
  });

  const heatmapContainer = document.getElementById('heatmap-container');
  if(!heatmapContainer) return;
  heatmapContainer.innerHTML = '';
  
  const now = new Date();
  const dates = [];
  for(let i=29; i>=0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    dates.push(d.toISOString().split('T')[0]);
  }

  const chartLabels = [];
  const chartData = [];

  dates.forEach(d => {
    const stat = dailyStats[d];
    let badRatio = 0;
    let level = 0;
    if(stat && stat.total > 0) {
      badRatio = stat.bad / stat.total;
      if(badRatio === 0) level = 0;
      else if(badRatio < 0.2) level = 1;
      else if(badRatio < 0.5) level = 2;
      else level = 3;
    }
    
    const cell = document.createElement('div');
    cell.className = `heatmap-cell level-${level}`;
    cell.style.width = '24px';
    cell.style.height = '24px';
    cell.style.borderRadius = '4px';
    cell.title = `${d}: 불량 비율 ${(badRatio*100).toFixed(1)}%`;
    
    if(!stat || stat.total === 0) {
      cell.style.background = 'rgba(255,255,255,0.1)';
    } else if(level === 0) {
      cell.style.background = 'rgba(16, 185, 129, 1)';
    } else if(level === 1) {
      cell.style.background = 'rgba(16, 185, 129, 0.4)';
    } else if(level === 2) {
      cell.style.background = 'rgba(245, 158, 11, 0.6)';
    } else {
      cell.style.background = 'rgba(239, 68, 68, 0.8)';
    }
    heatmapContainer.appendChild(cell);

    chartLabels.push(d.substring(5)); // MM-DD
    chartData.push(badRatio * 100);
  });

  const ctxChart = document.getElementById('trend-chart');
  if(ctxChart) {
    if(trendChartInstance) trendChartInstance.destroy();
    trendChartInstance = new Chart(ctxChart.getContext('2d'), {
      type: 'line',
      data: {
        labels: chartLabels.slice(-14),
        datasets: [{
          label: '불량 자세 비율 (%)',
          data: chartData.slice(-14),
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.2)',
          tension: 0.4,
          fill: true,
          pointBackgroundColor: '#fff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, max: 100, ticks: { color: '#94a3b8' } },
          x: { ticks: { color: '#94a3b8' } }
        }
      }
    });
  }
}

// Data I/O
const btnExport = document.getElementById('btn-export');
const btnImport = document.getElementById('btn-import');
const fileInput = document.getElementById('import-file');

if(btnExport) {
  btnExport.addEventListener('click', () => {
    const keys = Object.keys(localStorage).filter(k => k.startsWith('posture_'));
    const backup = {};
    keys.forEach(k => { backup[k] = JSON.parse(localStorage.getItem(k)); });
    
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `posture_guard_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    alert("데이터 백업 파일(JSON)이 다운로드 되었습니다.");
  });
}

if(btnImport) {
  btnImport.addEventListener('click', () => fileInput.click());
}

if(fileInput) {
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        let count = 0;
        Object.keys(data).forEach(k => {
          if(k.startsWith('posture_')) {
            localStorage.setItem(k, JSON.stringify(data[k]));
            count++;
          }
        });
        alert(`총 ${count}개의 세션 데이터를 복원했습니다.`);
        renderDashboard();
        loadHistorySelect();
      } catch(err) {
        alert("올바르지 않은 백업 파일입니다.");
      }
    };
    reader.readAsText(file);
    fileInput.value = ''; // Reset
  });
}

// Screenshot Capture
const btnCapture = document.getElementById('btn-capture-report');
if(btnCapture) {
  btnCapture.addEventListener('click', async () => {
    const reportElement = document.getElementById('report-content');
    btnCapture.classList.add('hidden'); // Hide button temporarily
    try {
      const canvas = await html2canvas(reportElement, { backgroundColor: '#0f172a' });
      const imgData = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = imgData;
      a.download = `posture_report_${new Date().getTime()}.png`;
      a.click();
    } catch(e) {
      alert("스크린샷 저장 중 오류가 발생했습니다.");
    } finally {
      btnCapture.classList.remove('hidden');
    }
  });
}

// Make globally available to view change hook
window.renderDashboard = renderDashboard;

// Bootstrap
init();
