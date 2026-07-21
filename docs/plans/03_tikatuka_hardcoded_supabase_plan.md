# Supabase 상시 자동 연동 구현 계획서 (설정창 제거 및 config.js 분리)

남건의 요청에 따라 앱 내부의 DB 설정 입력 모달창을 완전히 제거하고, 별도의 설정 파일 `config.js`를 통해 **항상 자동으로 Supabase와 연동되는 구조**로 변경합니다.

---

## 1. 개선안 및 변경 사항

### 1.1 `config.js` 분리 방식 도입
- 사용자가 앱 내에서 매번 API 키를 입력할 필요가 없도록 설정용 스크립트 [config.js](file:///c:/Users/user/Desktop/티카투카/config.js) 파일을 새로 생성합니다.
- 이 파일 내에 Supabase URL과 Key를 작성해 두면, 앱이 켜질 때 즉시 자동으로 연동을 시작합니다.
- 초보자 남건이 나중에 키가 바뀌더라도 `config.js` 파일 내의 진짜 텍스트만 덮어쓰면 손쉽게 관리할 수 있습니다.

### 1.2 UI 간소화
- 우측 상단의 데이터베이스 설정 버튼(⚙️ 아이콘)과 설정 모달창을 완전히 제거합니다.
- 이에 따라 군더더기 없는 완벽하고 깔끔한 게임 화면을 제공합니다.

---

## 2. 파일 변경 사항

### 2.1 [NEW] [config.js](file:///c:/Users/user/Desktop/티카투카/config.js)
- Supabase Project URL 및 Anon API Key를 저장할 상수 정의 파일.
- 예시:
  ```javascript
  const SUPABASE_CONFIG = {
      url: "https://your-project-url.supabase.co",
      key: "your-anon-key-here",
      playerName: "남건"
  };
  ```

### 2.2 [MODIFY] [index.html](file:///c:/Users/user/Desktop/티카투카/index.html)
- 데이터베이스 설정 버튼 제거.
- Supabase 설정 모달 영역 제거.
- 스크립트 로드 순서에 [config.js](file:///c:/Users/user/Desktop/티카투카/config.js)를 추가하여 `app.js`가 시작할 때 환경변수 정보를 바로 활용할 수 있도록 수정.

### 2.3 [MODIFY] [app.js](file:///c:/Users/user/Desktop/티카투카/app.js)
- 앱 내의 수동 로컬스토리지 입력/저장/연동 해제 함수들을 모두 제거.
- `config.js`에 설정된 `SUPABASE_CONFIG` 값을 읽어서 앱이 실행되자마자 즉시 Supabase를 연동하도록 단순화.

---

## 3. 검증 계획

- **상시 자동 연동 확인**: `config.js`에 입력한 API 키가 앱이 시작되자마자 자동 로드되어 전광판 및 연승 기록이 정상적으로 조회되는지 확인.
- **설정 UI 제거 확인**: 헤더의 설정 버튼과 설정 팝업창이 성공적으로 제거되었는지 확인.
