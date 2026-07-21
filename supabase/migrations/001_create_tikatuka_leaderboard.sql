-- 001_create_tikatuka_leaderboard.sql
-- 이 SQL 스크립트는 Supabase 데이터베이스에 티카투카 게임의 전적 및 연승 정보를 저장할 테이블을 생성합니다.
-- 남건이 데이터베이스 구조를 쉽게 이해할 수 있도록 상세한 주석을 달아두었습니다.

-- 1. 티카투카 전적을 기록할 테이블 생성
CREATE TABLE IF NOT EXISTS public.tikatuka_leaderboard (
    -- 각 기록의 고유 식별자(기본키)입니다.
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    
    -- 플레이어의 이름입니다. (기본값 '남건')
    player_name TEXT NOT NULL DEFAULT '남건',
    
    -- 현재 연승 횟수입니다. (패배 시 0으로 초기화됩니다)
    current_win_streak INTEGER NOT NULL DEFAULT 0,
    
    -- 역대 최고로 많이 연승한 횟수입니다.
    max_win_streak INTEGER NOT NULL DEFAULT 0,
    
    -- 누적 승리 횟수입니다.
    total_wins INTEGER NOT NULL DEFAULT 0,
    
    -- 누적 패배 횟수입니다.
    total_losses INTEGER NOT NULL DEFAULT 0,
    
    -- 데이터가 생성되거나 수정된 시각입니다.
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. 테이블에 간단한 인덱스를 추가하여 이름 검색 성능을 높입니다.
CREATE INDEX IF NOT EXISTS idx_tikatuka_leaderboard_player_name ON public.tikatuka_leaderboard(player_name);

-- 3. 보안(Row Level Security - RLS)을 설정합니다.
-- 개발 및 실습 목적으로 익명 사용자가 읽고 쓰는 것을 허용하는 정책을 세웁니다.
ALTER TABLE public.tikatuka_leaderboard ENABLE ROW LEVEL SECURITY;

-- 4. 누구나 전적을 조회할 수 있도록 읽기 권한을 허용합니다.
CREATE POLICY "Allow public read access" 
ON public.tikatuka_leaderboard 
FOR SELECT 
USING (true);

-- 5. 누구나 전적을 생성(Insert)할 수 있도록 허용합니다.
CREATE POLICY "Allow public insert access" 
ON public.tikatuka_leaderboard 
FOR INSERT 
WITH CHECK (true);

-- 6. 누구나 자신의 전적을 업데이트(Update)할 수 있도록 허용합니다.
CREATE POLICY "Allow public update access" 
ON public.tikatuka_leaderboard 
FOR UPDATE 
USING (true);
