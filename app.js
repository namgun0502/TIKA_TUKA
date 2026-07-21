// app.js - 티카투카 미니게임의 모든 로직을 처리하는 핵심 파일입니다.
// 남건이 자바스크립트 코드를 쉽게 분석하고 공부할 수 있도록 각 기능별로 친절하고 상세한 주석을 달았습니다.

// ==========================================
// 1. 전역 상태 관리 (Game State)
// ==========================================
const state = {
    gameMode: 'ai',          // 'ai' (AI 대전) 또는 'local' (1대1 로컬 대전)
    aiDifficulty: 'normal',   // AI 난이도: 'easy', 'normal', 'hard'
    currentPlayer: 1,        // 현재 턴인 플레이어 (1: 플레이어 1(남건) / 2: AI 또는 플레이어 2)
    
    // 3x3 보드를 2차원 배열로 관리합니다. 각 행(Row)은 최대 3개의 주사위 숫자를 가질 수 있는 배열입니다.
    playerBoard: [[], [], []],   // 플레이어 1의 보드 [1행, 2행, 3행]
    opponentBoard: [[], [], []], // 상대방(AI 또는 P2)의 보드 [1행, 2행, 3행]
    
    currentDiceValue: 0,     // 현재 턴에 굴려서 나온 주사위 값 (0: 아직 안 굴림)
    isRolling: false,        // 주사위 롤러가 애니메이션 중인지 여부 (중복 클릭 방지)
    soundEnabled: true,      // 효과음 활성화 여부
    
    // Supabase 연동 정보
    supabaseClient: null,
    
    // 로컬 백업용 전적 (DB 미연동 시 로컬스토리지를 기반으로 작동)
    localStats: {
        currentStreak: 0,
        maxStreak: 0,
        wins: 0,
        losses: 0
    }
};

// ==========================================
// 2. 효과음 합성 시스템 (Web Audio API)
// ==========================================
// 외부 오디오 파일 다운로드 없이 브라우저 자체 음원 합성 기능으로 맑고 세련된 소리를 만들어냅니다.
const AudioSynth = {
    ctx: null,

    init() {
        if (!this.ctx) {
            // 브라우저의 오디오 콘텍스트를 초기화합니다.
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        // 브라우저 보안 정책상 오디오는 사용자 제스처 후 활성화됩니다.
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    },

    // 주사위 구르는 투박하고 통통 튀는 소리
    playRollSound() {
        if (!state.soundEnabled) return;
        this.init();
        
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(150, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, this.ctx.currentTime + 0.15);
        
        gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.15);
        
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        
        osc.start();
        osc.stop(this.ctx.currentTime + 0.15);
    },

    // 주사위가 보드에 탁 안착했을 때의 경쾌한 소리
    playPlaceSound() {
        if (!state.soundEnabled) return;
        this.init();
        
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(300, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(600, this.ctx.currentTime + 0.12);
        
        gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.12);
        
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        
        osc.start();
        osc.stop(this.ctx.currentTime + 0.12);
    },

    // 상대방 주사위를 파괴해서 제거할 때 나는 팡! 터지는 쾌감 사운드
    playExplodeSound() {
        if (!state.soundEnabled) return;
        this.init();
        
        // 1. 타격음용 로우 피치
        const osc1 = this.ctx.createOscillator();
        const gain1 = this.ctx.createGain();
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(120, this.ctx.currentTime);
        osc1.frequency.linearRampToValueAtTime(30, this.ctx.currentTime + 0.3);
        gain1.gain.setValueAtTime(0.3, this.ctx.currentTime);
        gain1.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.3);
        
        osc1.connect(gain1);
        gain1.connect(this.ctx.destination);
        osc1.start();
        osc1.stop(this.ctx.currentTime + 0.3);

        // 2. 파편 터지는 노이즈 효과 (화이트 노이즈 시뮬레이션)
        const bufferSize = this.ctx.sampleRate * 0.25; // 0.25초 길이
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        
        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1000;
        
        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.15, this.ctx.currentTime);
        noiseGain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.25);
        
        noise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(this.ctx.destination);
        
        noise.start();
        noise.stop(this.ctx.currentTime + 0.25);
    },

    // 게임 승리 시 울리는 축배 팡파르 멜로디
    playVictorySound() {
        if (!state.soundEnabled) return;
        this.init();
        
        const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50]; // 도 미 솔 도 미 솔 도
        const duration = 0.12;
        
        notes.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.type = 'triangle';
            osc.frequency.value = freq;
            
            const start = this.ctx.currentTime + (idx * 0.1);
            gain.gain.setValueAtTime(0.15, start);
            gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
            
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            
            osc.start(start);
            osc.stop(start + duration);
        });
    },

    // 게임 패배 시 울리는 쓸쓸한 하행 멜로디
    playDefeatSound() {
        if (!state.soundEnabled) return;
        this.init();
        
        const notes = [392.00, 349.23, 311.13, 261.63]; // 솔 파 미b 도
        const duration = 0.25;
        
        notes.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.type = 'sawtooth';
            osc.frequency.value = freq;
            
            const start = this.ctx.currentTime + (idx * 0.2);
            gain.gain.setValueAtTime(0.12, start);
            gain.gain.exponentialRampToValueAtTime(0.01, start + duration);
            
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            
            osc.start(start);
            osc.stop(start + duration);
        });
    }
};

// ==========================================
// 3. HTML 엘리먼트 가져오기
// ==========================================
const DOM = {
    // 플레이어 & 상대 보드 요소
    playerBoard: document.getElementById('player-board'),
    opponentBoard: document.getElementById('opponent-board'),
    
    // 점수 및 텍스트 디스플레이
    playerTotal: document.getElementById('player-total'),
    opponentTotal: document.getElementById('opponent-total'),
    statusMessage: document.getElementById('status-message'),
    
    // 주사위 롤러 및 버튼
    rollingDice: document.getElementById('rolling-dice'),
    rollBtn: document.getElementById('roll-btn'),
    restartBtn: document.getElementById('restart-btn'),
    
    // 도움말 모달창 및 버튼
    helpBtn: document.getElementById('help-btn'),
    helpModal: document.getElementById('help-modal'),
    closeModalBtn: document.getElementById('close-modal-btn'),
    modalConfirmBtn: document.getElementById('modal-confirm-btn'),
    
    // 모드 탭 & 난이도 셀렉트
    modeAiBtn: document.getElementById('mode-ai-btn'),
    modeLocalBtn: document.getElementById('mode-local-btn'),
    aiDifficultySelect: document.getElementById('ai-difficulty'),
    aiDifficultyWrapper: document.getElementById('ai-difficulty-wrapper'),
    
    // 텍스트 디스플레이 변경용
    opponentNameDisplay: document.getElementById('opponent-name-display'),
    opponentAvatar: document.getElementById('opponent-avatar'),
    playerNameDisplay: document.getElementById('player-name-display'),
    
    // 우세 라인 별 시각적 뱃지
    playerVictoryDots: document.getElementById('player-victory-dots').children,
    opponentVictoryDots: document.getElementById('opponent-victory-dots').children,
    
    // 실시간 연승 통계 전광판
    currentStreakVal: document.getElementById('current-streak-val'),
    maxStreakVal: document.getElementById('max-streak-val'),
    totalWinsVal: document.getElementById('total-wins-val'),
    totalLossesVal: document.getElementById('total-losses-val'),
    
    // 소리 토글 버튼
    soundToggleBtn: document.getElementById('sound-toggle-btn'),
    
    // 컨테이너
    sectionPlayer: document.getElementById('section-player'),
    sectionOpponent: document.getElementById('section-opponent')
};

// ==========================================
// 4. Supabase 실시간 연동 모듈 (상시 자동)
// ==========================================
const DB = {
    // config.js에 입력된 설정 자동 로드 및 연동
    loadConfig() {
        if (typeof SUPABASE_CONFIG !== 'undefined' && SUPABASE_CONFIG.url && SUPABASE_CONFIG.key) {
            const isPlaceholder = SUPABASE_CONFIG.url.includes("your-project-url") || SUPABASE_CONFIG.key.includes("your-anon-key-here");
            
            if (!isPlaceholder) {
                this.connect(SUPABASE_CONFIG.url, SUPABASE_CONFIG.key);
            } else {
                console.log('Supabase 설정 정보가 플레이스홀더 상태입니다. 로컬 모드로 동작합니다.');
            }
        }
        
        // 로컬 오프라인 백업 통계 가져오기
        const savedStats = localStorage.getItem('tikatuka_local_stats');
        if (savedStats) {
            try {
                state.localStats = JSON.parse(savedStats);
            } catch (e) {
                console.error(e);
            }
        }
        this.updateStatsUI();
    },

    // Supabase 클라이언트 연결 실행
    connect(url, key) {
        if (window.supabase) {
            try {
                state.supabaseClient = window.supabase.createClient(url, key);
                console.log('Supabase 상시 연동 성공!');
                this.syncStatsFromDB();
            } catch (e) {
                console.error('Supabase 연결 초기화 실패:', e);
                state.supabaseClient = null;
            }
        }
    },

    // DB에서 데이터 실시간 동기화
    async syncStatsFromDB() {
        if (!state.supabaseClient) return;
        const name = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';
        
        try {
            const { data, error } = await state.supabaseClient
                .from('tikatuka_leaderboard')
                .select('*')
                .eq('player_name', name)
                .maybeSingle();

            if (error) throw error;

            if (data) {
                state.localStats = {
                    currentStreak: data.current_win_streak,
                    maxStreak: data.max_win_streak,
                    wins: data.total_wins,
                    losses: data.total_losses
                };
                localStorage.setItem('tikatuka_local_stats', JSON.stringify(state.localStats));
                this.updateStatsUI();
            }
        } catch (e) {
            console.error('DB 연동 데이터 조회 중 오류:', e);
        }
    },

    // 승패 전적 기록 자동 저장
    async recordResult(isWon) {
        if (isWon) {
            state.localStats.wins += 1;
            state.localStats.currentStreak += 1;
            if (state.localStats.currentStreak > state.localStats.maxStreak) {
                state.localStats.maxStreak = state.localStats.currentStreak;
            }
        } else {
            state.localStats.losses += 1;
            state.localStats.currentStreak = 0;
        }
        localStorage.setItem('tikatuka_local_stats', JSON.stringify(state.localStats));
        this.updateStatsUI();

        if (!state.supabaseClient) return;
        const name = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';

        try {
            const { data, error } = await state.supabaseClient
                .from('tikatuka_leaderboard')
                .select('*')
                .eq('player_name', name)
                .maybeSingle();

            if (error) throw error;

            if (data) {
                const updatedStreak = isWon ? data.current_win_streak + 1 : 0;
                const updatedMaxStreak = Math.max(updatedStreak, data.max_win_streak);
                const updatedWins = isWon ? data.total_wins + 1 : data.total_wins;
                const updatedLosses = isWon ? data.total_losses : data.total_losses + 1;

                await state.supabaseClient
                    .from('tikatuka_leaderboard')
                    .update({
                        current_win_streak: updatedStreak,
                        max_win_streak: updatedMaxStreak,
                        total_wins: updatedWins,
                        total_losses: updatedLosses,
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', data.id);
            } else {
                await state.supabaseClient
                    .from('tikatuka_leaderboard')
                    .insert({
                        player_name: name,
                        current_win_streak: isWon ? 1 : 0,
                        max_win_streak: isWon ? 1 : 0,
                        total_wins: isWon ? 1 : 0,
                        total_losses: isWon ? 0 : 1
                    });
            }
            this.syncStatsFromDB();
        } catch (e) {
            console.error('DB 전적 저장 오류:', e);
        }
    },

    updateStatsUI() {
        DOM.currentStreakVal.textContent = state.localStats.currentStreak;
        DOM.maxStreakVal.textContent = state.localStats.maxStreak;
        DOM.totalWinsVal.textContent = state.localStats.wins;
        DOM.totalLossesVal.textContent = state.localStats.losses;
    }
};

// ==========================================
// 5. 핵심 보드 게임 엔진 및 룰 로직
// ==========================================
const GameEngine = {
    // 1행(가로 라인)의 점수를 오리지널 공식에 맞춰 계산합니다.
    calculateRowScore(rowArray) {
        if (rowArray.length === 0) return 0;
        
        const counts = {};
        rowArray.forEach(val => {
            counts[val] = (counts[val] || 0) + 1;
        });

        let total = 0;
        for (const [val, count] of Object.entries(counts)) {
            const numVal = parseInt(val, 10);
            if (count === 1) {
                total += numVal;
            } else if (count === 2) {
                total += numVal * 3; // 5가 2개면 기존 합 10점에 5점이 추가되어 N * 3 = 15점
            } else if (count === 3) {
                total += numVal * 5; // 5가 3개면 기존 합 15점에 10점이 추가되어 N * 5 = 25점
            }
        }
        return total;
    },

    // 보드의 전체 총점을 계산하여 실시간 스코어 업데이트
    calculateAllScores() {
        // 이제 열(col)이 아니라 행(row) 기반으로 계산합니다.
        const pScores = state.playerBoard.map(row => this.calculateRowScore(row));
        const oScores = state.opponentBoard.map(row => this.calculateRowScore(row));

        // 각 가로 행의 점수 화면 표시 업데이트
        for (let row = 0; row < 3; row++) {
            document.getElementById(`play-score-${row}`).textContent = pScores[row];
            document.getElementById(`opp-score-${row}`).textContent = oScores[row];
        }

        // 전체 점수 합산
        const pTotal = pScores.reduce((a, b) => a + b, 0);
        const oTotal = oScores.reduce((a, b) => a + b, 0);

        DOM.playerTotal.textContent = pTotal;
        DOM.opponentTotal.textContent = oTotal;

        // 라인(행)별 3판 2선승 우세 비교 및 승리 점(Dot) 실시간 활성화
        let playerWonLines = 0;
        let opponentWonLines = 0;

        for (let row = 0; row < 3; row++) {
            const pDot = DOM.playerVictoryDots[row];
            const oDot = DOM.opponentVictoryDots[row];

            pDot.classList.remove('won');
            oDot.classList.remove('won');

            if (pScores[row] > oScores[row]) {
                pDot.classList.add('won');
                playerWonLines += 1;
            } else if (oScores[row] > pScores[row]) {
                oDot.classList.add('won');
                opponentWonLines += 1;
            }
        }

        return { playerWonLines, opponentWonLines, pTotal, oTotal };
    },

    // 플레이어가 9칸 가득 찼는지 체크
    isBoardFull(board) {
        return board.every(row => row.length >= 3);
    },

    // 상대방 보드에서 특정 숫자가 있는 주사위를 전부 제거하는 알까기 기능! (동일 행 비교)
    eliminateOpponentDice(targetBoard, rowIndex, diceValue) {
        const originalLength = targetBoard[rowIndex].length;
        targetBoard[rowIndex] = targetBoard[rowIndex].filter(val => val !== diceValue);
        
        const eliminatedCount = originalLength - targetBoard[rowIndex].length;
        if (eliminatedCount > 0) {
            AudioSynth.playExplodeSound();
            return true;
        }
        return false;
    }
};

// ==========================================
// 6. 지능형 AI 배치 알고리즘 (가로 행 방식)
// ==========================================
const AIEngine = {
    decideBestRow(diceVal, difficulty) {
        const availableRows = [];
        for (let r = 0; r < 3; r++) {
            if (state.opponentBoard[r].length < 3) {
                availableRows.push(r);
            }
        }

        if (availableRows.length === 0) return 0;

        if (difficulty === 'easy') {
            const idx = Math.floor(Math.random() * availableRows.length);
            return availableRows[idx];
        }

        if (difficulty === 'normal' && Math.random() < 0.5) {
            const idx = Math.floor(Math.random() * availableRows.length);
            return availableRows[idx];
        }

        // 최선의 의사결정 시뮬레이션
        let bestRow = availableRows[0];
        let maxWeight = -999;

        for (const row of availableRows) {
            let weight = 0;

            // 가중치 법칙 A: 알까기(상대 동일 행의 주사위 제거) 찬스
            const targetRow = state.playerBoard[row];
            const matchingCount = targetRow.filter(v => v === diceVal).length;
            if (matchingCount > 0) {
                weight += (diceVal * matchingCount) * 4; 
            }

            // 가중치 법칙 B: 내 보드 가로행에 시너지 콤보
            const selfRow = state.opponentBoard[row];
            const selfMatchingCount = selfRow.filter(v => v === diceVal).length;
            if (selfMatchingCount > 0) {
                weight += (diceVal * (selfMatchingCount + 1)) * 2;
            }

            if (selfRow.length === 2) {
                weight -= 3;
            }

            if (diceVal >= 5 && selfRow.length === 0) {
                weight += 5;
            }

            if (diceVal <= 2 && selfRow.length > 0 && selfMatchingCount === 0) {
                weight += 2;
            }

            if (weight > maxWeight) {
                maxWeight = weight;
                bestRow = row;
            }
        }

        return bestRow;
    }
};

// ==========================================
// 7. 게임 상태 흐름 및 UI 렌더러
// ==========================================
const GameManager = {
    init() {
        state.playerBoard = [[], [], []];
        state.opponentBoard = [[], [], []];
        state.currentDiceValue = 0;
        state.currentPlayer = 1;
        state.isRolling = false;
        
        DOM.rollBtn.disabled = false;
        DOM.statusMessage.textContent = '주사위를 굴려주세요!';
        
        this.resetDiceUI();
        this.renderBoards();
        GameEngine.calculateAllScores();
        this.syncTurnUI();

        const pName = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';
        DOM.playerNameDisplay.textContent = `${pName} (Player 1)`;
        DOM.playerTotal.parentElement.childNodes[0].textContent = `P1(${pName}) 총점: `;
        
        DB.loadConfig();
    },

    syncTurnUI() {
        DOM.sectionPlayer.classList.remove('active-turn');
        DOM.sectionOpponent.classList.remove('active-turn');

        const playRows = DOM.playerBoard.querySelectorAll('.board-row');
        const oppRows = DOM.opponentBoard.querySelectorAll('.board-row');
        
        playRows.forEach(r => r.classList.remove('active-row'));
        oppRows.forEach(r => r.classList.remove('active-row'));

        const pName = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';

        if (state.currentPlayer === 1) {
            DOM.sectionPlayer.classList.add('active-turn');
            DOM.statusMessage.textContent = `${pName}님의 차례입니다. 주사위를 굴리세요!`;
            
            playRows.forEach((row, idx) => {
                if (state.playerBoard[idx].length < 3) {
                    row.classList.add('active-row');
                }
            });
            DOM.rollBtn.disabled = state.currentDiceValue !== 0;
        } else {
            DOM.sectionOpponent.classList.add('active-turn');
            DOM.rollBtn.disabled = true;

            if (state.gameMode === 'ai') {
                DOM.statusMessage.textContent = `상대방이 생각하는 중입니다...`;
                setTimeout(() => this.playAITurn(), 1000);
            } else {
                DOM.statusMessage.textContent = `플레이어 2의 차례입니다. 주사위를 굴리세요!`;
                oppRows.forEach((row, idx) => {
                    if (state.opponentBoard[idx].length < 3) {
                        row.classList.add('active-row');
                    }
                });
                DOM.rollBtn.disabled = state.currentDiceValue !== 0;
            }
        }
    },

    async rollDice() {
        if (state.isRolling || state.currentDiceValue !== 0) return;
        
        state.isRolling = true;
        DOM.rollBtn.disabled = true;

        let count = 0;
        const interval = setInterval(() => {
            const mockVal = Math.floor(Math.random() * 6) + 1;
            this.setDiceFaceUI(mockVal, false);
            AudioSynth.playRollSound();
            count++;
            
            if (count > 8) {
                clearInterval(interval);
                
                const finalVal = Math.floor(Math.random() * 6) + 1;
                state.currentDiceValue = finalVal;
                this.setDiceFaceUI(finalVal, true);
                state.isRolling = false;

                if (state.currentPlayer === 1) {
                    DOM.statusMessage.textContent = `주사위 [${finalVal}] 나왔습니다! 배치할 가로 라인을 골라주세요.`;
                } else if (state.gameMode === 'local') {
                    DOM.statusMessage.textContent = `플레이어 2: 주사위 [${finalVal}] 나왔습니다! 배치할 가로 라인을 골라주세요.`;
                }
                
                this.syncTurnUI();
            }
        }, 80);
    },

    setDiceFaceUI(value, isActive) {
        const faces = DOM.rollingDice.querySelectorAll('.dice-face');
        faces.forEach((face, idx) => {
            face.classList.remove('face-active');
            if (idx === value - 1) {
                if (isActive) {
                    face.classList.add('face-active');
                }
            }
        });
        
        const rotations = [
            'rotateX(0deg) rotateY(0deg)',        // 1
            'rotateX(-90deg) rotateY(0deg)',      // 2
            'rotateX(0deg) rotateY(90deg)',       // 3
            'rotateX(0deg) rotateY(-90deg)',      // 4
            'rotateX(90deg) rotateY(0deg)',       // 5
            'rotateX(0deg) rotateY(180deg)'       // 6
        ];
        DOM.rollingDice.style.transform = rotations[value - 1];
    },

    resetDiceUI() {
        const faces = DOM.rollingDice.querySelectorAll('.dice-face');
        faces.forEach(face => face.classList.remove('face-active'));
        DOM.rollingDice.style.transform = 'rotateX(20deg) rotateY(20deg)';
    },

    placeDice(rowIndex) {
        if (state.currentDiceValue === 0 || state.isRolling) return;
        
        const activeBoard = state.currentPlayer === 1 ? state.playerBoard : state.opponentBoard;
        const targetBoard = state.currentPlayer === 1 ? state.opponentBoard : state.playerBoard;
        
        if (activeBoard[rowIndex].length >= 3) {
            DOM.statusMessage.textContent = '해당 가로 라인은 이미 꽉 찼습니다! 다른 라인을 골라주세요.';
            return;
        }

        activeBoard[rowIndex].push(state.currentDiceValue);
        AudioSynth.playPlaceSound();

        const isEliminated = GameEngine.eliminateOpponentDice(targetBoard, rowIndex, state.currentDiceValue);
        
        if (isEliminated) {
            const targetSection = state.currentPlayer === 1 ? DOM.sectionOpponent : DOM.sectionPlayer;
            targetSection.classList.add('shake-animation');
            setTimeout(() => {
                targetSection.classList.remove('shake-animation');
            }, 400);
        }

        this.renderBoards();
        const scoreResults = GameEngine.calculateAllScores();

        if (GameEngine.isBoardFull(state.playerBoard) || GameEngine.isBoardFull(state.opponentBoard)) {
            this.endGame(scoreResults);
            return;
        }

        state.currentDiceValue = 0;
        this.resetDiceUI();
        state.currentPlayer = state.currentPlayer === 1 ? 2 : 1;
        this.syncTurnUI();
    },

    playAITurn() {
        state.isRolling = true;
        let count = 0;
        const interval = setInterval(() => {
            const mockVal = Math.floor(Math.random() * 6) + 1;
            this.setDiceFaceUI(mockVal, false);
            AudioSynth.playRollSound();
            count++;
            
            if (count > 8) {
                clearInterval(interval);
                
                const finalVal = Math.floor(Math.random() * 6) + 1;
                state.currentDiceValue = finalVal;
                this.setDiceFaceUI(finalVal, true);
                state.isRolling = false;
                
                setTimeout(() => {
                    const aiDecisionRow = AIEngine.decideBestRow(state.currentDiceValue, state.aiDifficulty);
                    this.placeDice(aiDecisionRow);
                }, 850);
            }
        }, 80);
    },

    endGame(scoreResults) {
        DOM.rollBtn.disabled = true;
        const { playerWonLines, opponentWonLines, pTotal, oTotal } = scoreResults;
        
        let winStatusMsg = '';
        let isPlayer1Win = false;

        const pName = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';

        if (playerWonLines > opponentWonLines) {
            winStatusMsg = `🎉 축하합니다! ${pName}님이 ${playerWonLines}대 ${opponentWonLines}로 최종 승리하셨습니다!`;
            AudioSynth.playVictorySound();
            isPlayer1Win = true;
        } else if (opponentWonLines > playerWonLines) {
            const oppName = state.gameMode === 'local' ? '플레이어 2' : '파푸니카 앵무새';
            winStatusMsg = `💀 아쉽습니다! ${oppName}가 ${opponentWonLines}대 ${playerWonLines}로 최종 승리했습니다.`;
            AudioSynth.playDefeatSound();
        } else {
            if (pTotal > oTotal) {
                winStatusMsg = `🎉 라인 동점! 총점 비교 결과 ${pName}님이 승리하셨습니다! (${pTotal} vs ${oTotal})`;
                AudioSynth.playVictorySound();
                isPlayer1Win = true;
            } else if (oTotal > pTotal) {
                const oppName = state.gameMode === 'local' ? '플레이어 2' : '파푸니카 앵무새';
                winStatusMsg = `💀 라인 동점! 총점 비교 결과 ${oppName}가 승리했습니다. (${oTotal} vs ${pTotal})`;
                AudioSynth.playDefeatSound();
            } else {
                winStatusMsg = `🤝 와우! 라인과 총점 모두 완벽한 동점(무승부)입니다!`;
            }
        }

        DOM.statusMessage.textContent = winStatusMsg;

        if (state.gameMode === 'ai') {
            DB.recordResult(isPlayer1Win);
        }
    },

    renderBoards() {
        const renderSingleBoard = (boardData, boardElement) => {
            const rows = boardElement.querySelectorAll('.board-row');
            
            for (let r = 0; r < 3; r++) {
                const cells = rows[r].querySelectorAll('.cell');
                const rowData = boardData[r];

                // 가로 행 내부의 셀을 왼쪽부터 차례대로 렌더링
                for (let c = 0; c < 3; c++) {
                    const cell = cells[c];
                    cell.textContent = '';
                    cell.className = 'cell';

                    const value = rowData[c];
                    if (value !== undefined) {
                        cell.textContent = value;
                        cell.classList.add('has-value');

                        const frequency = rowData.filter(v => v === value).length;
                        if (frequency === 2) {
                            cell.classList.add('multiplier-2');
                        } else if (frequency === 3) {
                            cell.classList.add('multiplier-3');
                        }
                    }
                }
            }
        };

        renderSingleBoard(state.playerBoard, DOM.playerBoard);
        renderSingleBoard(state.opponentBoard, DOM.opponentBoard);
    }
};

// ==========================================
// 8. 이벤트 바인딩 (Event Listeners)
// ==========================================
function bindEvents() {
    DOM.rollBtn.addEventListener('click', () => {
        AudioSynth.init();
        GameManager.rollDice();
    });

    DOM.restartBtn.addEventListener('click', () => {
        if (confirm('게임을 새로 시작하시겠습니까? 현재 판은 무효 처리됩니다.')) {
            GameManager.init();
        }
    });

    // 가로 행(row) 클릭 이벤트를 연결합니다.
    const bindRowClicks = (boardElement, isPlayer) => {
        const rows = boardElement.querySelectorAll('.board-row');
        rows.forEach(row => {
            row.addEventListener('click', () => {
                const rowIdx = parseInt(row.getAttribute('data-row'), 10);
                
                if (state.currentPlayer === 1 && isPlayer) {
                    GameManager.placeDice(rowIdx);
                } 
                else if (state.currentPlayer === 2 && !isPlayer && state.gameMode === 'local') {
                    GameManager.placeDice(rowIdx);
                }
            });
        });
    };

    bindRowClicks(DOM.playerBoard, true);
    bindRowClicks(DOM.opponentBoard, false);

    DOM.modeAiBtn.addEventListener('click', () => {
        if (state.gameMode === 'ai') return;
        state.gameMode = 'ai';
        DOM.modeAiBtn.classList.add('active');
        DOM.modeLocalBtn.classList.remove('active');
        DOM.aiDifficultyWrapper.style.display = 'flex';
        
        DOM.opponentNameDisplay.textContent = '파푸니카 앵무새 (AI)';
        DOM.opponentAvatar.textContent = '🦜';
        
        const pName = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';
        DOM.playerNameDisplay.textContent = `${pName} (Player 1)`;

        GameManager.init();
    });

    DOM.modeLocalBtn.addEventListener('click', () => {
        if (state.gameMode === 'local') return;
        state.gameMode = 'local';
        DOM.modeLocalBtn.classList.add('active');
        DOM.modeAiBtn.classList.remove('active');
        DOM.aiDifficultyWrapper.style.display = 'none';
        
        DOM.opponentNameDisplay.textContent = '상대방 (Player 2)';
        DOM.opponentAvatar.textContent = '👦';

        const pName = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';
        DOM.playerNameDisplay.textContent = `${pName} (Player 1)`;

        GameManager.init();
    });

    DOM.aiDifficultySelect.addEventListener('change', (e) => {
        state.aiDifficulty = e.target.value;
        GameManager.init();
    });

    DOM.soundToggleBtn.addEventListener('click', () => {
        state.soundEnabled = !state.soundEnabled;
        const icon = DOM.soundToggleBtn.querySelector('i');
        if (state.soundEnabled) {
            icon.className = 'fas fa-volume-up';
            DOM.soundToggleBtn.title = '효과음 켜기';
        } else {
            icon.className = 'fas fa-volume-mute';
            DOM.soundToggleBtn.title = '효과음 끄기';
        }
    });

    DOM.helpBtn.addEventListener('click', () => DOM.helpModal.classList.add('show'));
    DOM.closeModalBtn.addEventListener('click', () => DOM.helpModal.classList.remove('show'));
    DOM.modalConfirmBtn.addEventListener('click', () => DOM.helpModal.classList.remove('show'));
    DOM.helpModal.addEventListener('click', (e) => {
        if (e.target === DOM.helpModal) DOM.helpModal.classList.remove('show');
    });
}

// ==========================================
// 9. 프로그램 진입점 (DOM Loaded)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    GameManager.init();
    DOM.helpModal.classList.add('show');
});
