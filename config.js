// config.js
// 이 파일은 남건의 Supabase 데이터베이스와 게임을 연동하기 위한 설정 파일입니다.
// 아래의 두 값(URL과 Key)을 남건의 Supabase 프로젝트 정보로 변경해주시면 자동으로 연동됩니다.

const SUPABASE_CONFIG = {
    // 1. Supabase 프로젝트의 API 주소(URL)를 입력해주세요.
    // 예: "https://abcdefghijk.supabase.co"
    url: "https://your-project-url.supabase.co",

    // 2. Supabase 프로젝트의 Anon Key (공개용 API Key)를 입력해주세요.
    // 예: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
    key: "your-anon-key-here",

    // 3. 랭킹 보드에 등록될 기본 플레이어 이름입니다.
    playerName: "남건"
};
