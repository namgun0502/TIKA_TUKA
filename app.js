// app.js - 티카투카 미니게임 핵심 로직
// 남건이 쉽게 이해할 수 있도록 모든 기능에 한글 주석을 달았습니다.

// ══════════════════════════════════════════
// 1. 주사위 눈 패턴 유틸리티
// ══════════════════════════════════════════
// 1~6 숫자를 받아 주사위 눈 패턴(3×3 9칸 배열)을 반환합니다.
// true인 위치에 점(눈)이 그려집니다.
const DICE_PATTERNS = {
    1: [0,0,0,  0,1,0,  0,0,0],
    2: [1,0,0,  0,0,0,  0,0,1],
    3: [1,0,0,  0,1,0,  0,0,1],
    4: [1,0,1,  0,0,0,  1,0,1],
    5: [1,0,1,  0,1,0,  1,0,1],
    6: [1,0,1,  1,0,1,  1,0,1],
};

// 주사위 눈 HTML을 생성하는 함수 (isPlayer가 true면 파란색, false면 빨간색)
function createDiceDots(value, isPlayer) {
    const pattern = DICE_PATTERNS[value] || Array(9).fill(0);
    const colorClass = isPlayer ? 'player-dot' : 'opponent-dot';
    return `<div class="cell-dice-dots">${
        pattern.map(d => `<span class="${d ? `dot ${colorClass}` : ''}"></span>`).join('')
    }</div>`;
}

// ══════════════════════════════════════════
// 2. 전역 상태 관리 (Game State)
// ══════════════════════════════════════════
const state = {
    gameMode: 'ai',          // 'ai' 또는 'local'
    aiDifficulty: 'normal',  // 'easy' / 'normal' / 'hard'
    currentPlayer: 1,        // 1: 남건(플레이어 1) / 2: AI 또는 플레이어 2

    // 3행 × 3칸 보드 (행 기준)
    playerBoard:   [[], [], []],  // 남건의 보드 [1행, 2행, 3행]
    opponentBoard: [[], [], []],  // 상대방 보드

    currentDiceValue: 0,     // 이번 턴에 굴려진 주사위 값 (0 = 아직 안 굴림)
    isRolling: false,        // 애니메이션 중복 방지 플래그
    soundEnabled: true,

    supabaseClient: null,
    localStats: { currentStreak: 0, maxStreak: 0, wins: 0, losses: 0 }
};

// ══════════════════════════════════════════
// 3. 효과음 합성 (Web Audio API)
// ══════════════════════════════════════════
const AudioSynth = {
    ctx: null,
    init() {
        if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (this.ctx.state === 'suspended') this.ctx.resume();
    },
    _play(freq, type, duration, gainStart = 0.15) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        gain.gain.setValueAtTime(gainStart, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);
        osc.connect(gain); gain.connect(this.ctx.destination);
        osc.start(); osc.stop(this.ctx.currentTime + duration);
    },
    playRollSound() {
        if (!state.soundEnabled) return; this.init();
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(150, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, this.ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.12);
        osc.connect(gain); gain.connect(this.ctx.destination);
        osc.start(); osc.stop(this.ctx.currentTime + 0.12);
    },
    playPlaceSound() {
        if (!state.soundEnabled) return; this.init();
        this._play(500, 'sine', 0.12, 0.18);
    },
    playExplodeSound() {
        if (!state.soundEnabled) return; this.init();
        this._play(100, 'sawtooth', 0.28, 0.28);
        const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.22, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'lowpass'; filt.frequency.value = 900;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.12, this.ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.22);
        src.connect(filt); filt.connect(g); g.connect(this.ctx.destination);
        src.start(); src.stop(this.ctx.currentTime + 0.22);
    },
    playVictorySound() {
        if (!state.soundEnabled) return; this.init();
        [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'triangle'; osc.frequency.value = f;
            const s = this.ctx.currentTime + i * 0.1;
            g.gain.setValueAtTime(0.14, s);
            g.gain.exponentialRampToValueAtTime(0.01, s + 0.12);
            osc.connect(g); g.connect(this.ctx.destination);
            osc.start(s); osc.stop(s + 0.12);
        });
    },
    playDefeatSound() {
        if (!state.soundEnabled) return; this.init();
        [392, 349.23, 311.13, 261.63].forEach((f, i) => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sawtooth'; osc.frequency.value = f;
            const s = this.ctx.currentTime + i * 0.2;
            g.gain.setValueAtTime(0.11, s);
            g.gain.exponentialRampToValueAtTime(0.01, s + 0.25);
            osc.connect(g); g.connect(this.ctx.destination);
            osc.start(s); osc.stop(s + 0.25);
        });
    }
};

// ══════════════════════════════════════════
// 4. DOM 요소 참조
// ══════════════════════════════════════════
const DOM = {
    playerBoard:   document.getElementById('player-board'),
    opponentBoard: document.getElementById('opponent-board'),
    playerTotal:   document.getElementById('player-total'),
    opponentTotal: document.getElementById('opponent-total'),
    statusMessage: document.getElementById('status-message'),
    rollingDice:   document.getElementById('rolling-dice'),
    diceDots:      document.getElementById('dice-dots-display'),
    diceValueLabel:document.getElementById('dice-value-label'),
    rollBtn:       document.getElementById('roll-btn'),
    restartBtn:    document.getElementById('restart-btn'),
    helpBtn:       document.getElementById('help-btn'),
    helpModal:     document.getElementById('help-modal'),
    closeModalBtn: document.getElementById('close-modal-btn'),
    modalConfirmBtn:document.getElementById('modal-confirm-btn'),
    modeAiBtn:     document.getElementById('mode-ai-btn'),
    modeLocalBtn:  document.getElementById('mode-local-btn'),
    aiDifficultySelect: document.getElementById('ai-difficulty'),
    aiDifficultyWrapper: document.getElementById('ai-difficulty-wrapper'),
    opponentNameDisplay: document.getElementById('opponent-name-display'),
    opponentAvatar:document.getElementById('opponent-avatar'),
    playerNameDisplay:   document.getElementById('player-name-display'),
    playerVictoryDots:   document.getElementById('player-victory-dots').children,
    opponentVictoryDots: document.getElementById('opponent-victory-dots').children,
    currentStreakVal: document.getElementById('current-streak-val'),
    maxStreakVal:     document.getElementById('max-streak-val'),
    totalWinsVal:     document.getElementById('total-wins-val'),
    totalLossesVal:   document.getElementById('total-losses-val'),
    soundToggleBtn:   document.getElementById('sound-toggle-btn'),
    sectionPlayer:    document.getElementById('section-player'),
    sectionOpponent:  document.getElementById('section-opponent'),
};

// ══════════════════════════════════════════
// 5. Supabase 연동 모듈 (상시 자동)
// ══════════════════════════════════════════
const DB = {
    loadConfig() {
        if (typeof SUPABASE_CONFIG !== 'undefined' && SUPABASE_CONFIG.url && SUPABASE_CONFIG.key) {
            const isPlaceholder =
                SUPABASE_CONFIG.url.includes('your-project-url') ||
                SUPABASE_CONFIG.key.includes('your-anon-key-here');
            if (!isPlaceholder) this.connect(SUPABASE_CONFIG.url, SUPABASE_CONFIG.key);
        }
        const saved = localStorage.getItem('tikatuka_local_stats');
        if (saved) { try { state.localStats = JSON.parse(saved); } catch(e){} }
        this.updateStatsUI();
    },
    connect(url, key) {
        if (!window.supabase) return;
        try {
            state.supabaseClient = window.supabase.createClient(url, key);
            this.syncStatsFromDB();
        } catch(e) { state.supabaseClient = null; }
    },
    async syncStatsFromDB() {
        if (!state.supabaseClient) return;
        const name = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';
        try {
            const { data, error } = await state.supabaseClient
                .from('tikatuka_leaderboard').select('*').eq('player_name', name).maybeSingle();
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
        } catch(e) { console.error('DB 조회 오류:', e); }
    },
    async recordResult(isWon) {
        if (isWon) {
            state.localStats.wins++;
            state.localStats.currentStreak++;
            if (state.localStats.currentStreak > state.localStats.maxStreak)
                state.localStats.maxStreak = state.localStats.currentStreak;
        } else {
            state.localStats.losses++;
            state.localStats.currentStreak = 0;
        }
        localStorage.setItem('tikatuka_local_stats', JSON.stringify(state.localStats));
        this.updateStatsUI();
        if (!state.supabaseClient) return;
        const name = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';
        try {
            const { data } = await state.supabaseClient
                .from('tikatuka_leaderboard').select('*').eq('player_name', name).maybeSingle();
            if (data) {
                const streak = isWon ? data.current_win_streak + 1 : 0;
                await state.supabaseClient.from('tikatuka_leaderboard').update({
                    current_win_streak: streak,
                    max_win_streak: Math.max(streak, data.max_win_streak),
                    total_wins: isWon ? data.total_wins + 1 : data.total_wins,
                    total_losses: isWon ? data.total_losses : data.total_losses + 1,
                    updated_at: new Date().toISOString()
                }).eq('id', data.id);
            } else {
                await state.supabaseClient.from('tikatuka_leaderboard').insert({
                    player_name: name,
                    current_win_streak: isWon ? 1 : 0,
                    max_win_streak: isWon ? 1 : 0,
                    total_wins: isWon ? 1 : 0,
                    total_losses: isWon ? 0 : 1
                });
            }
            this.syncStatsFromDB();
        } catch(e) { console.error('DB 저장 오류:', e); }
    },
    updateStatsUI() {
        DOM.currentStreakVal.textContent = state.localStats.currentStreak;
        DOM.maxStreakVal.textContent     = state.localStats.maxStreak;
        DOM.totalWinsVal.textContent     = state.localStats.wins;
        DOM.totalLossesVal.textContent   = state.localStats.losses;
    }
};

// ══════════════════════════════════════════
// 6. 게임 엔진 (점수 계산 & 격파 로직)
// ══════════════════════════════════════════
const GameEngine = {
    // 한 행의 점수 계산 (로스트아크 티카투카 오리지널 가산 공식)
    calculateRowScore(rowArray) {
        if (!rowArray.length) return 0;
        const counts = {};
        rowArray.forEach(v => counts[v] = (counts[v] || 0) + 1);
        let total = 0;
        for (const [v, c] of Object.entries(counts)) {
            const n = parseInt(v, 10);
            if      (c === 1) total += n;          // 1개: 그냥 n
            else if (c === 2) total += n * 3;      // 2개: n×3 (5+5+5 = 15)
            else if (c === 3) total += n * 5;      // 3개: n×5 (5×5 = 25)
        }
        return total;
    },

    // 전체 점수 계산 및 라인 우세 비교
    calculateAllScores() {
        const pS = state.playerBoard.map(r => this.calculateRowScore(r));
        const oS = state.opponentBoard.map(r => this.calculateRowScore(r));

        for (let i = 0; i < 3; i++) {
            document.getElementById(`play-score-${i}`).textContent = pS[i];
            document.getElementById(`opp-score-${i}`).textContent  = oS[i];
        }

        DOM.playerTotal.textContent   = pS.reduce((a, b) => a + b, 0);
        DOM.opponentTotal.textContent = oS.reduce((a, b) => a + b, 0);

        let pWon = 0, oWon = 0;
        for (let i = 0; i < 3; i++) {
            DOM.playerVictoryDots[i].classList.remove('won');
            DOM.opponentVictoryDots[i].classList.remove('won');
            if      (pS[i] > oS[i]) { DOM.playerVictoryDots[i].classList.add('won'); pWon++; }
            else if (oS[i] > pS[i]) { DOM.opponentVictoryDots[i].classList.add('won'); oWon++; }
        }
        return {
            playerWonLines: pWon, opponentWonLines: oWon,
            pTotal: pS.reduce((a, b) => a + b, 0),
            oTotal: oS.reduce((a, b) => a + b, 0)
        };
    },

    isBoardFull(board) { return board.every(r => r.length >= 3); },

    // 알까기: 상대 동일 행의 같은 눈 주사위 제거
    eliminateOpponentDice(targetBoard, rowIndex, diceValue) {
        const before = targetBoard[rowIndex].length;
        targetBoard[rowIndex] = targetBoard[rowIndex].filter(v => v !== diceValue);
        if (targetBoard[rowIndex].length < before) {
            AudioSynth.playExplodeSound();
            return true;
        }
        return false;
    }
};

// ══════════════════════════════════════════
// 7. 지능형 AI (가로 행 방식)
// ══════════════════════════════════════════
const AIEngine = {
    decideBestRow(diceVal, difficulty) {
        const avail = [];
        for (let r = 0; r < 3; r++) if (state.opponentBoard[r].length < 3) avail.push(r);
        if (!avail.length) return 0;

        if (difficulty === 'easy') return avail[Math.floor(Math.random() * avail.length)];
        if (difficulty === 'normal' && Math.random() < 0.5) return avail[Math.floor(Math.random() * avail.length)];

        let bestRow = avail[0], maxW = -999;
        for (const r of avail) {
            let w = 0;
            const targetRow = state.playerBoard[r];
            const elimCount = targetRow.filter(v => v === diceVal).length;
            if (elimCount) w += diceVal * elimCount * 4;

            const selfRow = state.opponentBoard[r];
            const selfMatch = selfRow.filter(v => v === diceVal).length;
            if (selfMatch) w += diceVal * (selfMatch + 1) * 2;
            if (selfRow.length === 2) w -= 3;
            if (diceVal >= 5 && selfRow.length === 0) w += 5;
            if (diceVal <= 2 && selfRow.length > 0 && !selfMatch) w += 2;

            if (w > maxW) { maxW = w; bestRow = r; }
        }
        return bestRow;
    }
};

// ══════════════════════════════════════════
// 8. 게임 매니저 (화면 및 흐름 제어)
// ══════════════════════════════════════════
const GameManager = {
    init() {
        state.playerBoard   = [[], [], []];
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

        DB.loadConfig();
    },

    // 현재 턴에 맞게 보드 활성화 및 UI 동기화
    syncTurnUI() {
        DOM.sectionPlayer.classList.remove('active-turn');
        DOM.sectionOpponent.classList.remove('active-turn');

        DOM.playerBoard.querySelectorAll('.board-row').forEach(r => r.classList.remove('active-row'));
        DOM.opponentBoard.querySelectorAll('.board-row').forEach(r => r.classList.remove('active-row'));

        const pName = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';

        if (state.currentPlayer === 1) {
            DOM.sectionPlayer.classList.add('active-turn');
            DOM.statusMessage.textContent = state.currentDiceValue === 0
                ? `${pName}님의 차례입니다. 주사위를 굴리세요!`
                : `주사위 [${state.currentDiceValue}] — 배치할 가로 라인을 클릭하세요.`;

            DOM.playerBoard.querySelectorAll('.board-row').forEach((row, idx) => {
                if (state.playerBoard[idx].length < 3) row.classList.add('active-row');
            });
            DOM.rollBtn.disabled = state.currentDiceValue !== 0;

        } else {
            DOM.sectionOpponent.classList.add('active-turn');
            DOM.rollBtn.disabled = true;

            if (state.gameMode === 'ai') {
                DOM.statusMessage.textContent = '상대방이 생각하는 중입니다...';
                setTimeout(() => this.playAITurn(), 900);
            } else {
                DOM.statusMessage.textContent = state.currentDiceValue === 0
                    ? `플레이어 2의 차례입니다. 주사위를 굴리세요!`
                    : `주사위 [${state.currentDiceValue}] — 배치할 가로 라인을 클릭하세요.`;
                DOM.opponentBoard.querySelectorAll('.board-row').forEach((row, idx) => {
                    if (state.opponentBoard[idx].length < 3) row.classList.add('active-row');
                });
                DOM.rollBtn.disabled = state.currentDiceValue !== 0;
            }
        }
    },

    // 주사위 굴리기
    rollDice() {
        if (state.isRolling || state.currentDiceValue !== 0) return;
        state.isRolling = true;
        DOM.rollBtn.disabled = true;
        DOM.diceValueLabel.classList.add('hidden');

        // 주사위 흔들림 클래스 추가
        DOM.rollingDice.classList.remove('result-shown');
        DOM.rollingDice.classList.add('rolling');

        let count = 0;
        const interval = setInterval(() => {
            const mock = Math.floor(Math.random() * 6) + 1;
            this.updateDiceDotsUI(mock, false); // 굴리는 중 = 흰색 눈
            AudioSynth.playRollSound();
            count++;

            if (count > 10) {
                clearInterval(interval);
                const finalVal = Math.floor(Math.random() * 6) + 1;
                state.currentDiceValue = finalVal;

                // 흔들림 멈추고 결과 표시
                DOM.rollingDice.classList.remove('rolling');
                DOM.rollingDice.classList.add('result-shown');
                this.updateDiceDotsUI(finalVal, true); // 결과 확정 = 진한 눈

                // 숫자 라벨 표시
                DOM.diceValueLabel.textContent = finalVal;
                DOM.diceValueLabel.classList.remove('hidden');

                state.isRolling = false;
                this.syncTurnUI();
            }
        }, 80);
    },

    // 중앙 주사위 도트 패턴 업데이트
    updateDiceDotsUI(value, isResult) {
        const pattern = DICE_PATTERNS[value] || Array(9).fill(0);
        const spans = DOM.diceDots.querySelectorAll('span');
        spans.forEach((span, i) => {
            span.classList.remove('dot');
            if (pattern[i]) span.classList.add('dot');
        });
    },

    // 주사위 초기화 (빈 상태)
    resetDiceUI() {
        DOM.rollingDice.classList.remove('rolling', 'result-shown');
        DOM.diceDots.querySelectorAll('span').forEach(s => s.classList.remove('dot'));
        DOM.diceValueLabel.textContent = '?';
        DOM.diceValueLabel.classList.remove('hidden');
    },

    // 가로 행 클릭 → 주사위 배치
    placeDice(rowIndex) {
        if (state.currentDiceValue === 0 || state.isRolling) return;

        const activeBoard = state.currentPlayer === 1 ? state.playerBoard : state.opponentBoard;
        const targetBoard = state.currentPlayer === 1 ? state.opponentBoard : state.playerBoard;

        if (activeBoard[rowIndex].length >= 3) {
            DOM.statusMessage.textContent = '해당 라인은 꽉 찼습니다! 다른 라인을 골라주세요.';
            return;
        }

        activeBoard[rowIndex].push(state.currentDiceValue);
        AudioSynth.playPlaceSound();

        // 알까기 판정
        const eliminated = GameEngine.eliminateOpponentDice(targetBoard, rowIndex, state.currentDiceValue);
        if (eliminated) {
            const targetSection = state.currentPlayer === 1 ? DOM.sectionOpponent : DOM.sectionPlayer;
            targetSection.classList.add('shake-animation');
            setTimeout(() => targetSection.classList.remove('shake-animation'), 400);
        }

        this.renderBoards();
        const result = GameEngine.calculateAllScores();

        if (GameEngine.isBoardFull(state.playerBoard) || GameEngine.isBoardFull(state.opponentBoard)) {
            this.endGame(result);
            return;
        }

        // 턴 교대
        state.currentDiceValue = 0;
        this.resetDiceUI();
        state.currentPlayer = state.currentPlayer === 1 ? 2 : 1;
        this.syncTurnUI();
    },

    // AI 자동 플레이
    playAITurn() {
        state.isRolling = true;
        DOM.diceValueLabel.classList.add('hidden');
        DOM.rollingDice.classList.remove('result-shown');
        DOM.rollingDice.classList.add('rolling');

        let count = 0;
        const interval = setInterval(() => {
            const mock = Math.floor(Math.random() * 6) + 1;
            this.updateDiceDotsUI(mock, false);
            AudioSynth.playRollSound();
            count++;

            if (count > 10) {
                clearInterval(interval);
                const finalVal = Math.floor(Math.random() * 6) + 1;
                state.currentDiceValue = finalVal;

                DOM.rollingDice.classList.remove('rolling');
                DOM.rollingDice.classList.add('result-shown');
                this.updateDiceDotsUI(finalVal, true);
                DOM.diceValueLabel.textContent = finalVal;
                DOM.diceValueLabel.classList.remove('hidden');
                state.isRolling = false;

                setTimeout(() => {
                    const bestRow = AIEngine.decideBestRow(state.currentDiceValue, state.aiDifficulty);
                    this.placeDice(bestRow);
                }, 750);
            }
        }, 80);
    },

    // 게임 종료 및 승리 판정
    endGame({ playerWonLines, opponentWonLines, pTotal, oTotal }) {
        DOM.rollBtn.disabled = true;
        const pName = (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.playerName : '남건') || '남건';
        let msg = '', isP1Win = false;

        if (playerWonLines > opponentWonLines) {
            msg = `🎉 ${pName}님이 ${playerWonLines}대 ${opponentWonLines}로 최종 승리!`;
            AudioSynth.playVictorySound();
            isP1Win = true;
        } else if (opponentWonLines > playerWonLines) {
            const oName = state.gameMode === 'local' ? '플레이어 2' : '파푸니카 앵무새';
            msg = `💀 ${oName}가 ${opponentWonLines}대 ${playerWonLines}로 최종 승리!`;
            AudioSynth.playDefeatSound();
        } else if (pTotal !== oTotal) {
            if (pTotal > oTotal) {
                msg = `🎉 라인 동점! 총점(${pTotal}) 우세로 ${pName}님 승리!`;
                AudioSynth.playVictorySound(); isP1Win = true;
            } else {
                const oName = state.gameMode === 'local' ? '플레이어 2' : '파푸니카 앵무새';
                msg = `💀 라인 동점! 총점(${oTotal}) 우세로 ${oName} 승리!`;
                AudioSynth.playDefeatSound();
            }
        } else {
            msg = '🤝 완벽한 동점 — 무승부입니다!';
        }

        DOM.statusMessage.textContent = msg;
        if (state.gameMode === 'ai') DB.recordResult(isP1Win);
    },

    // 보드 전체 렌더링 (주사위 눈 패턴 + 색상 구분)
    renderBoards() {
        const render = (boardData, boardEl, isPlayer) => {
            const rows = boardEl.querySelectorAll('.board-row');
            for (let r = 0; r < 3; r++) {
                const cells = rows[r].querySelectorAll('.cell');
                const rowData = boardData[r];
                for (let c = 0; c < 3; c++) {
                    const cell = cells[c];
                    cell.textContent = '';
                    cell.className = 'cell'; // 초기화

                    const val = rowData[c];
                    if (val !== undefined) {
                        // 주사위 눈 패턴 HTML 삽입
                        cell.innerHTML = createDiceDots(val, isPlayer);
                        cell.classList.add('has-value');
                        cell.classList.add(isPlayer ? 'player-die' : 'opponent-die');

                        // 시너지 배수 강조
                        const freq = rowData.filter(v => v === val).length;
                        if (freq === 2) cell.classList.add('multiplier-2');
                        if (freq === 3) cell.classList.add('multiplier-3');
                    }
                }
            }
        };

        render(state.playerBoard,   DOM.playerBoard,   true);  // 파란색
        render(state.opponentBoard, DOM.opponentBoard, false); // 빨간색
    }
};

// ══════════════════════════════════════════
// 9. 이벤트 바인딩
// ══════════════════════════════════════════
function bindEvents() {
    // 주사위 굴리기 버튼
    DOM.rollBtn.addEventListener('click', () => {
        AudioSynth.init();
        GameManager.rollDice();
    });

    // 재시작 버튼
    DOM.restartBtn.addEventListener('click', () => {
        if (confirm('게임을 새로 시작하시겠습니까?')) GameManager.init();
    });

    // 가로 행 클릭 이벤트 연결
    const bindRows = (boardEl, isPlayer) => {
        boardEl.querySelectorAll('.board-row').forEach(row => {
            row.addEventListener('click', () => {
                const rowIdx = parseInt(row.getAttribute('data-row'), 10);
                if (state.currentPlayer === 1 && isPlayer)                             GameManager.placeDice(rowIdx);
                if (state.currentPlayer === 2 && !isPlayer && state.gameMode === 'local') GameManager.placeDice(rowIdx);
            });
        });
    };
    bindRows(DOM.playerBoard, true);
    bindRows(DOM.opponentBoard, false);

    // 모드 탭
    DOM.modeAiBtn.addEventListener('click', () => {
        if (state.gameMode === 'ai') return;
        state.gameMode = 'ai';
        DOM.modeAiBtn.classList.add('active');
        DOM.modeLocalBtn.classList.remove('active');
        DOM.aiDifficultyWrapper.style.display = 'flex';
        DOM.opponentNameDisplay.textContent = '파푸니카 앵무새 (AI)';
        DOM.opponentAvatar.textContent = '🦜';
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
        GameManager.init();
    });

    // AI 난이도
    DOM.aiDifficultySelect.addEventListener('change', e => {
        state.aiDifficulty = e.target.value;
        GameManager.init();
    });

    // 효과음 토글
    DOM.soundToggleBtn.addEventListener('click', () => {
        state.soundEnabled = !state.soundEnabled;
        DOM.soundToggleBtn.querySelector('i').className =
            state.soundEnabled ? 'fas fa-volume-up' : 'fas fa-volume-mute';
    });

    // 도움말 모달
    DOM.helpBtn.addEventListener('click',        () => DOM.helpModal.classList.add('show'));
    DOM.closeModalBtn.addEventListener('click',  () => DOM.helpModal.classList.remove('show'));
    DOM.modalConfirmBtn.addEventListener('click',() => DOM.helpModal.classList.remove('show'));
    DOM.helpModal.addEventListener('click', e => {
        if (e.target === DOM.helpModal) DOM.helpModal.classList.remove('show');
    });
}

// ══════════════════════════════════════════
// 10. 앱 시작
// ══════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    GameManager.init();
    DOM.helpModal.classList.add('show'); // 첫 실행 시 도움말 자동 표시
});
