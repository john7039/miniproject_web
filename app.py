import streamlit as st
import cv2
import time
import pandas as pd
import altair as alt
import os
import ast
import glob
import google.generativeai as genai
from tracker import PostureTracker
from datetime import datetime

st.set_page_config(page_title="Posture Guard", page_icon="🧘", layout="wide")

st.markdown("""
    <style>
    .good-status { color: #28a745; font-size: 24px; font-weight: bold; }
    .bad-status { color: #dc3545; font-size: 24px; font-weight: bold; }
    .warning-item { background-color: #f8d7da; padding: 10px; border-radius: 5px; margin-bottom: 5px; color: #721c24; font-weight: bold; }
    </style>
""", unsafe_allow_html=True)

if "is_running" not in st.session_state:
    st.session_state.is_running = False
if "calibration_done" not in st.session_state:
    st.session_state.calibration_done = False
if "session_data" not in st.session_state:
    st.session_state.session_data = []
if "session_id" not in st.session_state:
    st.session_state.session_id = None
if "is_saved_current_session" not in st.session_state:
    st.session_state.is_saved_current_session = False

st.title("🧘 개인화 자세 모니터링 (Posture Guard)")

# Navigation
page = st.sidebar.radio("📚 메뉴 선택", ["👀 실시간 감시 & 리포트", "📅 과거 누적 기록 조회"])
st.sidebar.divider()

api_key = st.sidebar.text_input("🔑 Gemini API Key", type="password", help="AI PT 선생님의 맞춤형 교정 피드백을 받기 위해 필요합니다.")
if not api_key:
    st.sidebar.caption("👉 API Key가 없으면 기본 정적인 텍스트 피드백만 제공됩니다.")
st.sidebar.divider()

DATA_DIR = "data"
os.makedirs(DATA_DIR, exist_ok=True)

if page == "👀 실시간 감시 & 리포트":
    st.sidebar.header("🛠️ 기기 설정")
    mode = st.sidebar.radio("작업 모드 선택", ["📚 공부 (엄격)", "💻 웹서핑 (보통)", "🎮 게임 (관대)"])

    mode_tolerance = {
        "📚 공부 (엄격)": 0.05,
        "💻 웹서핑 (보통)": 0.1,
        "🎮 게임 (관대)": 0.2
    }
    tolerance = mode_tolerance[mode]

    st.sidebar.divider()

    # 사이드바 버튼
    if st.sidebar.button("▶️ 감시 시작", use_container_width=True):
        st.session_state.is_running = True
        st.session_state.calibration_done = False
        st.session_state.session_data = []
        st.session_state.session_id = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        st.session_state.is_saved_current_session = False
        st.rerun()

    if st.sidebar.button("⏹️ 감시 종료 & 리포트 보기", use_container_width=True):
        st.session_state.is_running = False
        st.session_state.calibration_done = False
        st.rerun()

    # 메인 화면
    if st.session_state.is_running:
        col1, col2 = st.columns([3, 1])
        
        with col1:
            st.subheader("📷 실시간 모니터링 카메라")
            st_frame = st.empty()
            
        with col2:
            st.subheader("💡 AI 분석 및 피드백")
            status_ui = st.empty()
            warning_ui = st.empty()
        
        cap = cv2.VideoCapture(0)
        tracker = PostureTracker()
        start_time = time.time()
        
        # 마지막 데이터 기록 시간을 저장하여 데이터 과부하 방지
        last_record_time = time.time()
        
        while cap.isOpened() and st.session_state.is_running:
            ret, frame = cap.read()
            if not ret:
                st.error("웹캠 영상을 읽을 수 없습니다.")
                break
                
            frame = cv2.flip(frame, 1) # 미러 모드
            image, metrics = tracker.process_frame(frame)
            
            elapsed = time.time() - start_time
            
            # 1. 영점 조절 (Calibration) - 5초
            if not st.session_state.calibration_done:
                if elapsed < 5.0:
                    left_sec = 5 - int(elapsed)
                    status_ui.info(f"🔄 영점 조절 중입니다...\n\n가장 바른 기준 자세를 유지하세요!\n\n({left_sec}초 남음)")
                    tracker.add_calibration_data(metrics)
                else:
                    if tracker.finalize_calibration():
                        st.session_state.calibration_done = True
                        status_ui.success("✅ 영점 조절 완료!\n\n실시간 감시를 시작합니다.")
                    else:
                        status_ui.error("영점 조절 실패. 카메라에서 올바른 자세가 인식되지 않았습니다.")
                        break
            
            # 2. 실시간 모니터링
            else:
                status_text, warnings = tracker.analyze_posture(metrics, tolerance=tolerance)
                is_bad = len(warnings) > 0
                
                # Record Data (1초당 2번 정도만 기록하여 부하 방지)
                current_t = time.time()
                if metrics and (current_t - last_record_time > 0.5):
                    current_time_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    st.session_state.session_data.append({
                        "session_id": st.session_state.session_id,
                        "mode": mode,
                        "time": current_time_str,
                        "timestamp": current_t,
                        "status": "Bad" if is_bad else "Good",
                        "warnings": str(warnings)
                    })
                    last_record_time = current_t
                
                # UI Update
                if is_bad:
                    status_html = f"<div class='bad-status'>⚠️ {status_text}</div>"
                    warn_html = "".join([f"<div class='warning-item'>• {w}</div>" for w in warnings])
                else:
                    status_html = f"<div class='good-status'>🟢 {status_text}</div>"
                    warn_html = ""
                    
                status_ui.markdown(status_html, unsafe_allow_html=True)
                warning_ui.markdown(warn_html, unsafe_allow_html=True)

            # Render Frame (RGB Convert)
            st_frame.image(image, channels="RGB")
            
        cap.release()

    # 4단계: 감시 종료 후 리포트 화면
    elif not st.session_state.is_running:
        if len(st.session_state.session_data) > 0:
            st.header("📊 세션 종합 리포트")
            st.markdown("수집된 데이터를 기반으로 귀하의 이번 세션 모니터링 결과를 제공합니다.")
            
            df = pd.DataFrame(st.session_state.session_data)
            
            # CSV 영구 저장 로직
            if not st.session_state.is_saved_current_session:
                safe_session_id = st.session_state.session_id.replace(':', '').replace(' ', '_').replace('-', '')
                file_path = os.path.join(DATA_DIR, f"session_{safe_session_id}.csv")
                df.to_csv(file_path, index=False)
                st.session_state.is_saved_current_session = True
            
            # 시간 순 정렬
            df = df.sort_values(by="timestamp").reset_index(drop=True)
            
            status_counts = df['status'].value_counts().reset_index()
            status_counts.columns = ['Status', 'Count']
            
            col_chart1, col_chart2 = st.columns(2)
            
            with col_chart1:
                st.subheader("바른 자세 유지 비율")
                pie_chart = alt.Chart(status_counts).mark_arc(innerRadius=50).encode(
                    theta=alt.Theta(field="Count", type="quantitative"),
                    color=alt.Color(field="Status", type="nominal", scale=alt.Scale(domain=['Good', 'Bad'], range=['#28a745', '#dc3545'])),
                    tooltip=['Status', 'Count']
                ).properties(width=300, height=300)
                st.altair_chart(pie_chart, use_container_width=True)
                
            with col_chart2:
                st.subheader("시간 경과에 따른 자세 변화 추이")
                
                # 10초 단위로 그룹핑하여 Bad 비율 계산
                df['datetime'] = pd.to_datetime(df['time'])
                df['interval'] = df['datetime'].dt.floor('10S')
                df['is_bad'] = df['status'] == 'Bad'
                time_trend = df.groupby('interval')['is_bad'].mean().reset_index()
                time_trend['Bad_Ratio'] = time_trend['is_bad'] * 100
                
                line_chart = alt.Chart(time_trend).mark_line(point=True, color='#dc3545').encode(
                    x=alt.X("interval:T", title="시간"),
                    y=alt.Y("Bad_Ratio:Q", title="자세 무너짐 비율 (%)", scale=alt.Scale(domain=[0, 100])),
                    tooltip=['interval:T', 'Bad_Ratio:Q']
                ).properties(width=400, height=300)
                st.altair_chart(line_chart, use_container_width=True)
                
            # 맞춤형 피드백 제공
            st.divider()
            st.subheader("💡 맞춤형 자세 교정 피드백")
            
            all_warnings = []
            for w_str in df['warnings']:
                try:
                    w_list = ast.literal_eval(w_str)
                    all_warnings.extend(w_list)
                except:
                    pass
                    
            if api_key and all_warnings:
                from collections import Counter
                # AI 연동
                genai.configure(api_key=api_key)
                model = genai.GenerativeModel("gemini-1.5-flash")
                
                bad_count = len(df[df['status'] == 'Bad'])
                total_count = len(df)
                most_common = Counter(all_warnings).most_common(3)
                
                prompt = f"""
                너는 사용자의 체형을 교정해주는 열정 넘치고 유쾌한 퍼스널 트레이너 '체형 지킴이'야!
                다음은 회원님이 데스크탑 앞에서 방금 측정한 자세 모니터링 로그 요약이야:
                - 작업 모드: {mode}
                - 총 측정 횟수: {total_count}번
                - 나쁜 자세 감지 횟수: {bad_count}번
                - 주로 발생한 불량 자세와 횟수: {most_common}
                
                이 데이터를 분석해서:
                1. 회원님의 현재 자세 상태에 대해 활기차게 피드백해 줘. 
                2. 제일 자주 나타난 문제점(거북목, 밀착 등)을 당장 해결하기 위해 의자에서 지금 1분 만에 따라 할 수 있는 구체적인 교정 스트레칭이나 환경 세팅(예: 모니터 배율, 높이) 가이드를 2~3문단으로 요약해서 알려줘.
                
                마크다운 형식을 사용해 가독성 있게 작성해 줘.
                """
                with st.spinner("트레이너 AI가 회원님의 자세 데이터를 열혈 분석하고 있습니다... 💪"):
                    try:
                        response = model.generate_content(prompt)
                        st.success("🤖 **AI PT 선생님의 분석 결과 도착!**")
                        st.markdown(response.text)
                    except Exception as e:
                        st.error(f"오류가 발생했습니다 (API Key를 확인해주세요): {e}")
                        
            elif all_warnings:
                from collections import Counter
                most_common_warning = Counter(all_warnings).most_common(1)[0][0]
                
                if "거북목" in most_common_warning:
                    st.warning("👉 **목이 쑤욱! (거북목 유형)**\n\n모니터를 눈높이로 올리고, 턱을 가슴 쪽으로 가볍게 당겨주세요. 의자 등받이에 등을 기대는 습관이 필요합니다.")
                elif "모니터 밀착" in most_common_warning:
                    st.warning("👉 **화면에 너무 가까워요! (모니터 밀착 유형)**\n\n글씨가 안 보여서 화면에 다가가셨을 수 있습니다. 화면 배율을 키우고(Ctrl+휠), 눈과 모니터 사이를 최소 50cm 떨어뜨려 유지하세요.")
                elif "자세 틀어짐" in most_common_warning:
                    st.warning("👉 **어깨가 삐딱해요! (비대칭 체형 유형)**\n\n한쪽 팔걸이에만 체중을 싣거나 다리를 꼬고 계신지 확인하세요. 양발을 꼬지 말고 바닥에 나란히 두세요.")
                else:
                    st.warning("👉 잦은 자세 무너짐이 감지되었습니다. 허리를 펴주세요.")
            elif len(df[df['status'] == 'Bad']) == 0:
                st.success("✨ **완벽합니다!**\n\n이번 세션 내내 단 한번도 자세가 흐트러지지 않은 퍼펙트한 훌륭한 자세를 유지하셨습니다. 앞으로도 이 자세를 유지해 주세요!")
            else:
                st.info("💡 전체적으로 무난한 자세였습니다. 다음 세션에서도 바른 자세를 위해 노력해주세요!")

            st.info("🔗 사이드바의 '▶️ 감시 시작' 버튼을 눌러 새로운 세션을 모니터링 하세요.")
            
            safe_session_id = st.session_state.session_id.replace(':', '').replace(' ', '_').replace('-', '')
            file_path = os.path.join(DATA_DIR, f"session_{safe_session_id}.csv")
            st.success(f"💾 이 세션의 데이터는 `{file_path}` 등 개별 파일로 영구 분리 저장되었습니다.")
        else:
            st.info("⚠️ 기록된 세션 데이터가 없습니다. 사이드바에서 '감시 시작'을 눌러주세요.")

elif page == "📅 과거 누적 기록 조회":
    st.header("📅 세션별 개별 히스토리 조회")
    
    csv_files = glob.glob(os.path.join(DATA_DIR, "*.csv"))
    
    if csv_files:
        csv_files.sort(reverse=True) # 최신순 정렬
        
        # 파일명을 가독성 좋게 포매팅
        def format_filename(fpath):
            basename = os.path.basename(fpath)
            return basename
            
        selected_file = st.selectbox("📂 조회할 세션 파일을 선택하세요", csv_files, format_func=format_filename)
        
        if selected_file:
            history_df = pd.read_csv(selected_file)
            st.divider()
            
            # 기초 파싱
            history_df['is_bad'] = history_df['status'] == 'Bad'
            if 'status' in history_df.columns:
                status_counts = history_df['status'].value_counts().reset_index()
                status_counts.columns = ['Status', 'Count']
                
                col_chart1, col_chart2 = st.columns(2)
                
                with col_chart1:
                    st.subheader("바른 자세 유지 비율")
                    pie_chart = alt.Chart(status_counts).mark_arc(innerRadius=50).encode(
                        theta=alt.Theta(field="Count", type="quantitative"),
                        color=alt.Color(field="Status", type="nominal", scale=alt.Scale(domain=['Good', 'Bad'], range=['#28a745', '#dc3545'])),
                        tooltip=['Status', 'Count']
                    ).properties(width=300, height=300)
                    st.altair_chart(pie_chart, use_container_width=True)
                    
                with col_chart2:
                    st.subheader("시간 경과에 따른 자세 변화 추이")
                    # 10초 단위로 그룹핑하여 Bad 비율 계산
                    history_df['datetime'] = pd.to_datetime(history_df['time'])
                    history_df['interval'] = history_df['datetime'].dt.floor('10S')
                    time_trend = history_df.groupby('interval')['is_bad'].mean().reset_index()
                    time_trend['Bad_Ratio'] = time_trend['is_bad'] * 100
                    
                    line_chart = alt.Chart(time_trend).mark_line(point=True, color='#dc3545').encode(
                        x=alt.X("interval:T", title="시간"),
                        y=alt.Y("Bad_Ratio:Q", title="자세 무너짐 비율 (%)", scale=alt.Scale(domain=[0, 100])),
                        tooltip=[alt.Tooltip('interval:T', title="시간"), alt.Tooltip('Bad_Ratio:Q', title="무너짐 비율(%)", format='.1f')]
                    ).properties(width=400, height=300)
                    st.altair_chart(line_chart, use_container_width=True)
            
            st.divider()
            st.subheader("💡 상세 데이터 (Raw Data)")
            st.dataframe(history_df, use_container_width=True)
            
    else:
        st.warning("저장된 누적 데이터 창고(`data` 폴더)가 비어있습니다. 먼저 [실시간 감시 & 리포트] 페이지에서 모니터링을 최소 1회 진행해 주세요.")
