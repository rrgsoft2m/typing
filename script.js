/**
 * Falling Letters Typing Game
 * Core Logic
 */

// --- Constants & Config ---
const ALPHABETS = {
    en: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    ru: "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ",
    uz: "ABCDEFGHJKLMNOPRSTUVXYZO'G'ShChNg" // Simplified for falling blocks, see notes
};

// For composite characters in Uzbek (Sh, Ch, O', G', Ng), 
// we'll treat them as single units in the array for generation,
// but for typing simplicity in this version, we might stick to single key presses 
// or require the full sequence. 
// DECISION: To keep the game flow fast, we will decompose UZ to basic letters for now
// OR strictly check input.
// Let's settle on: Single Character Mode for visual simplicity for now,
// but for UZ, we will include the full alphabet.
// However, standard typing practice usually expects 1 keypress = 1 action.
// Multi-char letters (Sh, Ch) are complex for a "falling block" mechanic where speed is key.
// We will use standard keyboard characters.
const KEYS = {
    en: "abcdefghijklmnopqrstuvwxyz",
    ru: "абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
    uz: "abcdefghijklmnopqrstuvwxyz'" // Basic latin set + apostrophe
};

const DIFFICULTY_SETTINGS = {
    easy: { spawnRate: 1500, fallSpeed: 2 }, // Spawn every 1.5s, 2px/frame(norm)
    medium: { spawnRate: 1000, fallSpeed: 3.5 },
    hard: { spawnRate: 700, fallSpeed: 5 }
};

// --- State ---
let state = {
    isPlaying: false,
    score: 0,
    startTime: 0,
    timeLeft: 60,
    totalTime: 60,
    language: 'uz',
    difficulty: 'medium',
    blocks: [], // Array of block objects { id, letter, x, y, el }
    stats: {
        correct: 0,
        incorrect: 0,
        missed: 0,
        totalSpawned: 0
    },
    lastSpawnTime: 0,
    animationFrameId: null,
    isPaused: false,
    username: ''
};

// --- Audio ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSound(type) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    const now = audioCtx.currentTime;

    if (type === 'hit') {
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.exponentialRampToValueAtTime(1200, now + 0.1);
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
    } else if (type === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.linearRampToValueAtTime(100, now + 0.2);
        gainNode.gain.setValueAtTime(0.5, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
    } else if (type === 'miss') {
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.linearRampToValueAtTime(200, now + 0.3);
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
    }
}

// --- DOM Elements ---
const dom = {
    startOverlay: document.getElementById('start-overlay'),
    gameArea: document.getElementById('game-area'),
    gameContainer: document.getElementById('game-container'),
    resultsModal: document.getElementById('results-modal'),
    restartBtn: document.getElementById('restart-btn'),
    themeToggle: document.getElementById('theme-toggle'),
    timeDisplay: document.getElementById('time-display'),
    scoreDisplay: document.getElementById('score-display'),
    wpmDisplay: document.getElementById('wpm-display'),
    difficultyBtns: document.querySelectorAll('#difficulty-select .toggle-btn'),
    timeBtns: document.querySelectorAll('#time-select .toggle-btn'),
    langBtns: document.querySelectorAll('.lang-btn'),
    settingsPanel: document.getElementById('game-settings'),

    // Name features
    nameModal: document.getElementById('name-modal'),
    usernameInput: document.getElementById('username-input'),
    saveNameBtn: document.getElementById('save-name-btn'),
    userGreeting: document.getElementById('user-greeting'),
    playerNameDisplay: document.getElementById('player-name'),
    resultTitle: document.getElementById('result-title')
};

// --- Initialization ---
function init() {
    setupEventListeners();
    updateThemeIcon();
    checkUser();
}

function checkUser() {
    // Check localStorage (optional, but requested "ishga tushganda so'rasin")
    // If we want it EVERY time, clear storage or just don't use it.
    // Usually "remember me" is better. Let's try to load from storage.
    const storedName = localStorage.getItem('typingGameUser');

    if (storedName) {
        setUserName(storedName);
        dom.nameModal.classList.remove('visible');
    } else {
        dom.nameModal.classList.add('visible');
        dom.usernameInput.focus();
    }
}

function setUserName(name) {
    state.username = name;
    localStorage.setItem('typingGameUser', name);

    dom.playerNameDisplay.innerText = name;
    dom.userGreeting.style.display = 'block';
}

function setupEventListeners() {
    // Name Save
    dom.saveNameBtn.addEventListener('click', () => {
        const name = dom.usernameInput.value.trim() || 'Foydalanuvchi';
        setUserName(name);
        dom.nameModal.classList.remove('visible');
    });

    dom.usernameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            dom.saveNameBtn.click();
        }
    });

    // Theme Toggle
    dom.themeToggle.addEventListener('click', () => {
        const isDark = document.body.dataset.theme === 'dark';
        document.body.dataset.theme = isDark ? 'light' : 'dark';
        updateThemeIcon();
    });

    // Language Selection
    dom.langBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            if (state.isPlaying) return;
            dom.langBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.language = btn.dataset.lang;
        });
    });

    // Setting Toggles
    dom.difficultyBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            if (state.isPlaying) return;
            dom.difficultyBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.difficulty = btn.dataset.value;
        });
    });

    dom.timeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            if (state.isPlaying) return;
            dom.timeBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const val = parseInt(btn.dataset.value);
            state.totalTime = val;
            state.timeLeft = val;
            updateHUD();
        });
    });

    // Game Inputs
    document.addEventListener('keydown', (e) => {
        if (state.isPlaying) {
            handleTyping(e);
        } else if (state.isPaused) {
            if (e.key === 'Escape') {
                togglePause();
            }
        } else {
            if (e.code === 'Space' && !dom.resultsModal.classList.contains('visible')) {
                startGame();
            }
        }
    });

    dom.restartBtn.addEventListener('click', () => {
        dom.resultsModal.classList.remove('visible');
        resetGame();
        startGame();
    });
}

function updateThemeIcon() {
    const isDark = document.body.dataset.theme === 'dark';
    dom.themeToggle.innerText = isDark ? '☀️' : '🌙';
}

// --- Game Logic ---

function startGame() {
    if (state.isPlaying) return;

    // Resume from pause
    if (state.isPaused) {
        togglePause();
        return;
    }

    state.isPlaying = true;
    state.isPaused = false;

    // Reset Stats
    state.score = 0;
    state.stats = { correct: 0, incorrect: 0, missed: 0, totalSpawned: 0 };
    state.blocks = [];
    state.startTime = Date.now();
    state.lastSpawnTime = 0; // Reset relative to ensure immediate flow or relative? 
    // Simplified: just start fresh loop logic.
    // Correction: if we want to pause, we need to account for elapsed time paused.
    // But for a simple game, "Pause" usually freezes `timeLeft`. 
    // We'll implementation `totalPausedTime` to subtract from `now` calculations.
    state.pauseStartTime = 0;
    state.totalPausedTime = 0;

    // UI Updates
    dom.startOverlay.classList.remove('visible');
    dom.settingsPanel.classList.add('hidden');
    dom.gameArea.innerHTML = ''; // Clear board
    updateHUD();

    state.animationFrameId = requestAnimationFrame(gameLoop);
}

function togglePause() {
    if (!state.isPlaying && !state.isPaused) return;

    if (state.isPaused) {
        // Resume
        state.isPaused = false;
        state.isPlaying = true;

        // Adjust start time to account for the pause duration
        const pauseDuration = Date.now() - state.pauseStartTime;
        state.startTime += pauseDuration;

        // Also adjust lastSpawnTime so we don't spawn instantly if huge gap
        state.lastSpawnTime += pauseDuration;

        dom.startOverlay.classList.remove('visible');
        dom.startOverlay.innerHTML = `
            <div class="overlay-content">
                <h2>Yozishga tayyormisiz?</h2>
                <p>Boshlash uchun <kbd>Space</kbd> ni bosing</p>
            </div>
        `;

        state.animationFrameId = requestAnimationFrame(gameLoop);
    } else {
        // Pause
        state.isPlaying = false;
        state.isPaused = true;
        state.pauseStartTime = Date.now();
        cancelAnimationFrame(state.animationFrameId);

        dom.startOverlay.innerHTML = `
            <div class="overlay-content">
                <h2>O'yin Pauzada</h2>
                <p>Davom etish uchun <kbd>Esc</kbd> ni bosing</p>
            </div>
        `;
        dom.startOverlay.classList.add('visible');
    }
}

function stopGame() {
    state.isPlaying = false;
    state.isPaused = false;
    cancelAnimationFrame(state.animationFrameId);
    showResults();
    dom.settingsPanel.classList.remove('hidden');
    // dom.startOverlay.classList.add('visible'); // Optional: show start overlay behind results
}

function resetGame() {
    dom.gameArea.innerHTML = '';
    state.timeLeft = state.totalTime;
    state.isPaused = false;
    updateHUD();
}

function gameLoop(timestamp) {
    if (!state.isPlaying) return;

    const now = Date.now();

    // Timer Logic
    const elapsed = (now - state.startTime) / 1000;
    state.timeLeft = Math.max(0, Math.ceil(state.totalTime - elapsed));

    if (state.timeLeft <= 0) {
        stopGame();
        return;
    }

    // Spawning Logic
    const diffConfig = DIFFICULTY_SETTINGS[state.difficulty];
    if (now - state.lastSpawnTime > diffConfig.spawnRate) {
        spawnBlock();
        state.lastSpawnTime = now;
    }

    // Move Blocks
    updateBlocks(diffConfig.fallSpeed);

    updateHUD();
    state.animationFrameId = requestAnimationFrame(gameLoop);
}

function spawnBlock() {
    const chars = KEYS[state.language];
    const char = chars[Math.floor(Math.random() * chars.length)];
    const displayChar = state.language === 'en' || state.language === 'ru' ? char.toUpperCase() : char; // Russian and English uppercase

    const id = 'block-' + Date.now() + Math.random();

    // Random X position (keeping within bounds 10% - 90%)
    const x = 10 + Math.random() * 80;

    const el = document.createElement('div');
    el.classList.add('block');
    el.innerText = displayChar;
    el.style.left = x + '%';
    el.style.top = '-60px'; // Start above view

    dom.gameArea.appendChild(el);

    state.blocks.push({
        id: id,
        char: char.toLowerCase(),
        y: -60,
        el: el,
        active: true
    });

    state.stats.totalSpawned++;
}

function updateBlocks(speed) {
    const gameHeight = dom.gameArea.offsetHeight;

    state.blocks.forEach(block => {
        if (!block.active) return;

        block.y += speed;
        block.el.style.top = block.y + 'px';

        // Check miss
        if (block.y > gameHeight) {
            handleMiss(block);
        }
    });

    // Cleanup inactive blocks
    state.blocks = state.blocks.filter(b => b.active);
}

function handleTyping(e) {
    const key = e.key.toLowerCase();

    // Highlight Virtual Keyboard
    const virtualKey = document.querySelector(`.kb-key[data-key="${e.key}"]`) ||
        document.querySelector(`.kb-key[data-key="${key}"]`);

    let rocketOriginX = null;
    let rocketOriginY = null;

    if (virtualKey) {
        virtualKey.classList.add('active');
        setTimeout(() => virtualKey.classList.remove('active'), 150);

        // Get coordinates for rocket (Viewport relative)
        const rect = virtualKey.getBoundingClientRect();

        rocketOriginX = rect.left + rect.width / 2;
        rocketOriginY = rect.top;
    }

    if (e.key === 'Escape') {
        togglePause();
        return;
    }

    // 1. Find the LOWEST active block that matches the key
    // Filter blocks matching key
    const targets = state.blocks.filter(b => b.active && b.char === key);

    if (targets.length > 0) {
        // Sort by Y descending (closest to bottom first)
        targets.sort((a, b) => b.y - a.y);
        const target = targets[0];
        hitBlock(target, rocketOriginX, rocketOriginY); // Pass origin
    } else {
        // Only penalties for valid letter keys to avoid punishment for stray modifiers
        if (key.length === 1) handleError();
    }
}

function hitBlock(block, originX, originY) {
    // Prevent double hits
    if (!block.active) return;
    block.active = false; // Mark inactive immediately for scoring logic

    playSound('hit');

    // Spawn Rocket
    const rocket = document.createElement('div');
    rocket.classList.add('rocket');
    rocket.innerText = '🚀';

    // Append to BODY to avoid clipping inside game-container
    document.body.appendChild(rocket);

    // Position rocket
    if (originX !== null && originY !== null) {
        rocket.style.left = originX + 'px';
        rocket.style.top = originY + 'px';
    } else {
        // Fallback: use block position but projected to bottom of screen?
        // Or just center of screen?
        // Let's use block's current X projected to bottom of gameArea
        const gameRect = dom.gameArea.getBoundingClientRect();
        // Block is inside gameArea, left is %.
        // Let's get block rect
        const blockRect = block.el.getBoundingClientRect();
        rocket.style.left = (blockRect.left + blockRect.width / 2) + 'px';
        rocket.style.top = (gameRect.bottom - 20) + 'px';
    }

    // Force reflow
    rocket.getBoundingClientRect();

    // Target position: Block's current Viewport coordinates
    // We need fresh rect in case it moved (?) - frame updates are fast, active check should suffice.
    const targetRect = block.el.getBoundingClientRect();
    const targetX = targetRect.left + targetRect.width / 2;
    const targetY = targetRect.top + targetRect.height / 2;

    // Animate
    const startX = parseFloat(rocket.style.left);
    const startY = parseFloat(rocket.style.top);

    const dx = targetX - startX;
    const dy = targetY - startY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const duration = Math.min(0.5, Math.max(0.2, distance / 1500));

    rocket.style.transition = `top ${duration}s linear, left ${duration}s linear`;
    rocket.style.top = targetY + 'px';
    rocket.style.left = targetX + 'px';

    const angle = Math.atan2(dy, dx) * 180 / Math.PI + 90;
    rocket.style.transform = `translateX(-50%) rotate(${angle}deg)`;
    rocket.style.zIndex = '1000'; // Ensure on top

    // When rocket hits (animation ends)
    rocket.addEventListener('transitionend', () => {
        // Remove rocket
        if (rocket.parentNode) rocket.parentNode.removeChild(rocket);

        // Explode Block
        if (block.el) {
            block.el.classList.add('hit');
            // Remove block after explosion animation
            setTimeout(() => {
                if (block.el && block.el.parentNode) {
                    block.el.parentNode.removeChild(block.el);
                }
            }, 200);
        }
    });

    state.score += 10;
    state.stats.correct++;
}

function handleError() {
    playSound('error');
    state.score = Math.max(0, state.score - 5);
    state.stats.incorrect++;

    // Visual feedback on container
    dom.gameContainer.style.borderColor = 'var(--danger-color)';
    setTimeout(() => {
        dom.gameContainer.style.borderColor = 'var(--item-bg)';
    }, 200);
}

function handleMiss(block) {
    if (!block.active) return; // Already hit handled
    playSound('miss');
    block.active = false;

    // Visual fade out at bottom?
    // Just remove for now
    if (block.el && block.el.parentNode) {
        block.el.parentNode.removeChild(block.el);
    }

    state.score = Math.max(0, state.score - 5);
    state.stats.missed++;
}

function updateHUD() {
    dom.timeDisplay.innerText = state.timeLeft;
    dom.scoreDisplay.innerText = state.score;

    // WPM Calculation: (Correct / 5) / (TimeElapsed / 60)
    // Common approx: just characters / 5? Or just characters per minute.
    // Let's do CPM (Chars Per Minute) or pure Count for now, 
    // standard WPM is usually (chars/5).
    const elapsedMinutes = (state.totalTime - state.timeLeft) / 60;
    let wpm = 0;
    if (elapsedMinutes > 0) {
        wpm = Math.round((state.stats.correct / 5) / elapsedMinutes);
    }
    dom.wpmDisplay.innerText = wpm || 0;
}

function showResults() {
    const totalInput = state.stats.correct + state.stats.incorrect;
    let accuracy = 0;
    if (totalInput > 0) {
        accuracy = Math.round((state.stats.correct / totalInput) * 100);
    }

    const elapsedMinutes = (state.totalTime - state.timeLeft) / 60 || 1; // avoid /0

    // Check if we finished normally or aborted
    // If aborted, use actual elapsed. If time ran out, use totalTime.
    const realElapsed = state.totalTime - state.timeLeft;
    const realMinutes = realElapsed > 0 ? realElapsed / 60 : 1 / 60;

    const wpm = Math.round((state.stats.correct / 5) / realMinutes);

    dom.resultTitle.innerText = `O'yin Tugadi, ${state.username}!`;
    document.getElementById('final-wpm').innerText = wpm;
    document.getElementById('final-accuracy').innerText = accuracy + '%';
    document.getElementById('final-correct').innerText = state.stats.correct;
    document.getElementById('final-incorrect').innerText = state.stats.incorrect;
    document.getElementById('final-missed').innerText = state.stats.missed;
    document.getElementById('final-total').innerText = state.stats.totalSpawned;

    dom.resultsModal.classList.add('visible');
}

// Start
init();
