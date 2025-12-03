// ============================================
// 1. 全局变量与配置
// ============================================
let pinyinDB = {}; // 词库容器
let currentPinyin = ""; // 当前输入的拼音
let isModelLoaded = false;
let lastGesture = "";
let gestureStartTime = 0;
const CONFIRM_TIME_MS = 800; // 手势确认时间 (毫秒)

// UI 元素引用
const statusText = document.getElementById('status-text');
const pinyinBuffer = document.getElementById('pinyin-buffer');
const candidateBar = document.getElementById('candidate-bar');
const outputBox = document.getElementById('output-box');
const progressCircle = document.getElementById('progress-circle');

// ============================================
// 2. 词库加载逻辑
// ============================================
async function loadDictionary() {
    try {
        console.log("正在加载词库...");
        const response = await fetch('assets/dict.json'); // 读取 assets 文件夹下的 json
        if (!response.ok) throw new Error("Network response was not ok");
        pinyinDB = await response.json();
        console.log("词库加载成功!", pinyinDB);
        statusText.innerText = "系统就绪 (词库已载入)";
        statusText.style.color = "#00d2ff";
    } catch (e) {
        console.error("词库加载失败:", e);
        statusText.innerText = "词库加载失败，使用离线备份";
        // 离线备份防止程序白屏
        pinyinDB = { "ni": ["你(离线)"], "hao": ["好(离线)"] };
    }
}
loadDictionary();

// ============================================
// 3. 拼音与候选词逻辑
// ============================================
function inputLetter(letter) {
    currentPinyin += letter.toLowerCase();
    updateUI();
}

function updateUI() {
    // 1. 更新拼音缓冲区
    pinyinBuffer.innerText = currentPinyin || "_";

    // 2. 更新候选词
    candidateBar.innerHTML = "";
    if (!currentPinyin) {
        candidateBar.innerHTML = '<span class="placeholder-text">等待手势拼音...</span>';
        return;
    }

    // 查找词库
    const candidates = pinyinDB[currentPinyin] || [];

    if (candidates.length > 0) {
        candidates.forEach((char, idx) => {
            const btn = document.createElement('div');
            btn.className = 'candidate-item';
            btn.innerText = `${idx + 1}. ${char}`;
            btn.onclick = () => selectCandidate(char); // 点击上屏
            candidateBar.appendChild(btn);
        });
    } else {
        candidateBar.innerHTML = '<span class="placeholder-text">无匹配字</span>';
    }
}

function selectCandidate(text) {
    outputBox.value += text;
    currentPinyin = ""; // 清空拼音
    updateUI();
}

function deleteChar() {
    if (currentPinyin.length > 0) {
        currentPinyin = currentPinyin.slice(0, -1);
        updateUI();
    } else {
        outputBox.value = outputBox.value.slice(0, -1);
    }
}

// 供HTML按钮调用
window.addToText = function (text) { outputBox.value += text + "，"; }
window.deleteChar = deleteChar;
window.speakText = function () {
    if (!outputBox.value) return;
    const u = new SpeechSynthesisUtterance(outputBox.value);
    u.lang = 'zh-CN';
    window.speechSynthesis.speak(u);
}
window.handleReply = function (e) {
    if (e.key === 'Enter') {
        document.getElementById('listener-text').innerText = e.target.value;
        e.target.value = "";
    }
}

// 键盘监听 (方便调试)
window.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;
    if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) inputLetter(e.key);
    if (e.key === 'Backspace') deleteChar();
    if (e.key === ' ') selectCandidate(pinyinDB[currentPinyin]?.[0] || '');
});

// ============================================
// 4. 手势定义 (Fingerpose)
// ============================================
const { GestureDescription, Finger, FingerCurl, FingerDirection } = window.fp;
const gestures = [];

// 辅助函数：快速创建手势
// curls: [拇指, 食指, 中指, 无名指, 小指] (0:伸直, 1:弯曲)
function createG(name, curls) {
    const g = new GestureDescription(name);
    [Finger.Thumb, Finger.Index, Finger.Middle, Finger.Ring, Finger.Pinky].forEach((finger, index) => {
        if (curls[index] === 1) {
            g.addCurl(finger, FingerCurl.FullCurl, 1.0);
            g.addCurl(finger, FingerCurl.HalfCurl, 0.9);
        } else {
            g.addCurl(finger, FingerCurl.NoCurl, 1.0);
        }
    });
    gestures.push(g);
}

// 定义常用拼音字母的手势 (简化版 ASL)
createG('A', [1, 1, 1, 1, 1]); // 握拳，拇指在侧面 (A)
createG('B', [1, 0, 0, 0, 0]); // 四指伸直 (B)
createG('C', [0, 0, 0, 0, 0]); // 五指弯曲 (C, 实际上是 C 形，这里简化为宽松的全开作为演示)
createG('H', [1, 0, 0, 1, 1]); // 食指中指伸直 (H / U)
createG('I', [1, 1, 1, 1, 0]); // 小指伸直 (I)
createG('L', [0, 0, 1, 1, 1]); // 拇指食指伸直 (L)
createG('N', [1, 0, 0, 1, 1]); // 这里作为演示，用 V 字手势代替 N，方便你测试 'ni'
createG('O', [1, 1, 1, 1, 1]); // O 实际上是圆圈，这里为了防止和A混淆，需要精准定义。
// 为了让你能立刻跑通，我加入一个特殊的 OK 手势作为 'O'
const oSign = new GestureDescription('O');
oSign.addCurl(Finger.Thumb, FingerCurl.HalfCurl, 1.0);
oSign.addCurl(Finger.Index, FingerCurl.HalfCurl, 1.0);
[Finger.Middle, Finger.Ring, Finger.Pinky].forEach(f => oSign.addCurl(f, FingerCurl.NoCurl, 1.0));
gestures.push(oSign);


// ============================================
// 5. 摄像头与 AI 循环
// ============================================
async function main() {
    const video = document.getElementById('video');
    const canvas = document.getElementById('canvas');
    const ctx = canvas.getContext('2d');

    // 1. 启动摄像头
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: 640, height: 480 }
        });
        video.srcObject = stream;
        await new Promise(r => video.onloadedmetadata = r);
        video.play();

        // 调整画布尺寸匹配视频
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
    } catch (e) {
        alert("摄像头启动失败，请确保允许权限，并使用 HTTPS 或 localhost 访问。");
        return;
    }

    // 2. 加载 Handpose
    statusText.innerText = "正在加载 AI 模型...";
    const model = await handpose.load();
    isModelLoaded = true;
    statusText.innerText = "系统正常运行中";
    statusText.style.color = "#00ff00";

    const estimator = new fp.GestureEstimator(gestures);

    // 3. 循环检测
    async function detect() {
        if (video.readyState === 4) {
            const predictions = await model.estimateHands(video);

            ctx.clearRect(0, 0, canvas.width, canvas.height);

            if (predictions.length > 0) {
                // 绘制骨骼
                drawHand(ctx, predictions[0].landmarks);

                // 识别手势
                const est = estimator.estimate(predictions[0].landmarks, 7.5); // 7.5 是置信度阈值
                if (est.gestures.length > 0) {
                    const best = est.gestures.reduce((p, c) => (p.confidence > c.confidence ? p : c));
                    handleGestureLogic(best.name);
                } else {
                    handleGestureLogic(null);
                }
            } else {
                handleGestureLogic(null);
            }
        }
        requestAnimationFrame(detect);
    }
    detect();
}

// 简单的绘制函数
function drawHand(ctx, landmarks) {
    ctx.fillStyle = "#00d2ff";
    for (let i = 0; i < landmarks.length; i++) {
        const [x, y] = landmarks[i];
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, 2 * Math.PI);
        ctx.fill();
    }
}

// 手势确认逻辑 (进度条)
function handleGestureLogic(name) {
    if (name && name === lastGesture) {
        const duration = Date.now() - gestureStartTime;
        const percent = Math.min(duration / CONFIRM_TIME_MS, 1);

        // 更新圆环
        const offset = 100 - (percent * 100);
        progressCircle.style.strokeDashoffset = offset;

        if (duration > CONFIRM_TIME_MS) {
            // 触发输入
            inputLetter(name);
            gestureStartTime = Date.now() + 1000; // 冷却时间 1秒
            // 视觉反馈
            progressCircle.style.stroke = "#00ff00";
        }
    } else {
        lastGesture = name;
        gestureStartTime = Date.now();
        progressCircle.style.strokeDashoffset = 100;
        progressCircle.style.stroke = "#00d2ff";
    }
}

// 启动
main();