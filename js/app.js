import * as THREE from 'three';

const M = window.MEMORIES;
const photos = M.photos;
const $ = id => document.getElementById(id);
const small = Math.min(innerWidth, innerHeight) < 700;

// ─── 日期文字 ────────────────────────────────────────────────
(function texts() {
    const [y, m, d] = M.since.split('-').map(Number);
    const start = new Date(y, m - 1, d);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = Math.round((today - start) / 864e5) + 1;
    let years = today.getFullYear() - y;
    if (new Date(today.getFullYear(), m - 1, d) > today) years--;
    const isToday = today.getMonth() === m - 1 && today.getDate() === d && years > 0;
    const cn = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];
    const yn = n => cn[n] || String(n);

    document.title = '给' + M.name;
    $('intro-name').textContent = M.name;
    $('intro-date').textContent = `${y} · ${String(m).padStart(2, '0')} · ${String(d).padStart(2, '0')}`;
    $('intro-line').innerHTML = isToday
        ? `${yn(years)}周年快乐`
        : `我们在一起的第<b>${day}</b>天`;
})();

// ─── Three 基础 ──────────────────────────────────────────────
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x000000, 0);
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 400);
const world = new THREE.Group();          // 跟着拖拽旋转
scene.add(world);


// ─── 爱心粒子 ────────────────────────────────────────────────
// 隐式曲面 (x²+9/4y²+z²−1)³ − x²z³ − 9/80·y²z³ = 0，z 朝上
const heartF = (x, y, z) => {
    const a = x * x + 2.25 * y * y + z * z - 1;
    return a * a * a - x * x * z * z * z - 0.1125 * y * y * z * z * z;
};
function surfaceRadius(dx, dy, dz) {
    let lo = 0, hi = 0;
    for (let r = 0.02; r < 2; r += 0.02) { if (heartF(dx * r, dy * r, dz * r) > 0) { hi = r; break; } lo = r; }
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; heartF(dx * mid, dy * mid, dz * mid) > 0 ? hi = mid : lo = mid; }
    return lo;
}

const HEART_SCALE = photos.length > (small ? 12 : 16) ? 10.5 : 9;
const COUNT = small ? 10000 : 18000;
const palette = ['#ff8fab', '#ffb3c6', '#ffd6e0', '#ffe5c2', '#fff4ef', '#e8577a'].map(c => new THREE.Color(c));
const weights = [0.26, 0.24, 0.16, 0.14, 0.12, 0.08];

function pickColor() {
    let r = Math.random();
    for (let i = 0; i < weights.length; i++) { if ((r -= weights[i]) < 0) return palette[i]; }
    return palette[0];
}

function buildHeart() {
    const pos = new Float32Array(COUNT * 3), start = new Float32Array(COUNT * 3);
    const col = new Float32Array(COUNT * 3), size = new Float32Array(COUNT), rnd = new Float32Array(COUNT);
    const v = new THREE.Vector3();
    for (let i = 0; i < COUNT; i++) {
        v.randomDirection();
        const r = surfaceRadius(v.x, v.y, v.z);
        // 大部分贴着表面，让轮廓清楚；少量在内部，让心有厚度
        const k = Math.random() < 0.85 ? 0.96 + Math.random() * 0.05 : Math.pow(Math.random(), 0.35);
        const hx = v.x * r * k, hy = v.y * r * k, hz = v.z * r * k;
        pos.set([hx * HEART_SCALE, (hz - 0.08) * HEART_SCALE, hy * HEART_SCALE], i * 3);

        v.randomDirection().multiplyScalar(40 + Math.random() * 70);
        start.set([v.x, v.y, v.z], i * 3);

        const c = pickColor();
        col.set([c.r, c.g, c.b], i * 3);
        size[i] = Math.random() < 0.06 ? 2.2 + Math.random() * 1.6 : 0.7 + Math.random() * 0.9;
        rnd[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));

    const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 }, uProgress: { value: 0 }, uBeat: { value: 0 },
            uPixel: { value: renderer.getPixelRatio() },
        },
        vertexShader: /* glsl */`
            attribute vec3 aStart; attribute vec3 aColor; attribute float aSize; attribute float aRand;
            uniform float uTime, uProgress, uBeat, uPixel;
            varying vec3 vColor; varying float vAlpha;
            void main() {
                float t = clamp((uProgress - aRand * 0.45) / 0.55, 0.0, 1.0);
                t = t * t * (3.0 - 2.0 * t);
                vec3 p = mix(aStart, position, t);
                p *= 1.0 + uBeat * 0.035 * t;
                p += 0.12 * vec3(sin(uTime * 0.7 + aRand * 31.0), cos(uTime * 0.6 + aRand * 17.0), sin(uTime * 0.5 + aRand * 9.0));
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_PointSize = aSize * uPixel * (95.0 / -mv.z);
                gl_Position = projectionMatrix * mv;
                vColor = aColor;
                float twinkle = 0.82 + 0.18 * sin(uTime * (1.2 + aRand * 2.0) + aRand * 60.0);
                vAlpha = mix(0.3, 1.0, t) * twinkle;
            }`,
        fragmentShader: /* glsl */`
            varying vec3 vColor; varying float vAlpha;
            void main() {
                float d = length(gl_PointCoord - 0.5);
                float core = exp(-d * d * 90.0);
                float glow = exp(-d * d * 12.0) * 0.5;
                vec3 c = mix(vColor, vec3(1.0), core * 0.6);
                gl_FragColor = vec4(c, (core + glow) * vAlpha);
            }`,
    });
    return new THREE.Points(g, mat);
}
const heart = buildHeart();
world.add(heart);

// 远处的星空
function buildStars() {
    const n = small ? 700 : 1400, p = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { v.randomDirection().multiplyScalar(110 + Math.random() * 120); p.set([v.x, v.y, v.z], i * 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({
        size: 0.9, color: 0xd9c7d6, transparent: true, opacity: 0.55, depthWrite: false,
    }));
}
const stars = buildStars();
scene.add(stars);

// ─── 照片卡片（拍立得） ─────────────────────────────────────
const cards = new THREE.Group();
world.add(cards);
const cardList = [];
const CARD_W = 512, CARD_H = 610;

function polaroid(img) {
    const sharp = drawCard(img);
    const soft = document.createElement('canvas');
    soft.width = CARD_W; soft.height = CARD_H;
    const s = soft.getContext('2d');
    s.filter = 'blur(7px)';
    s.drawImage(sharp, 0, 0);
    return { sharp: toTex(sharp), soft: toTex(soft) };
}
function toTex(c) {
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}
function drawCard(img) {
    const c = document.createElement('canvas');
    c.width = CARD_W; c.height = CARD_H;
    const x = c.getContext('2d');
    x.fillStyle = '#f4ede6';
    x.fillRect(0, 0, CARD_W, CARD_H);
    const pad = 26, side = CARD_W - pad * 2;
    const s = Math.min(img.width, img.height);
    x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, pad, pad, side, side);
    return c;
}

let RINGS = 1;
function layoutCards() {
    const n = cardList.length;
    const maxPer = 16;
    const rings = RINGS = Math.max(1, Math.ceil(n / maxPer));
    const per = Math.ceil(n / rings);
    const radius = small ? 13 : 18;
    const w = THREE.MathUtils.clamp((Math.PI * 2 * radius / per) * 0.4, small ? 3.2 : 2.6, small ? 3.8 : 3.6);
    cardList.forEach((card, i) => {
        const ring = Math.floor(i / per);
        const inRing = Math.min(per, n - ring * per);
        // 每圈错开半格，内外圈的照片不会正好叠在一起
        const a = ((i % per) + ring * 0.5) / inRing * Math.PI * 2;
        const y = (ring - (rings - 1) / 2) * (w * 0.95) + Math.sin(a * 2 + ring) * 0.9;
        const r = radius + ring * 3.5;
        card.userData.home = new THREE.Vector3(Math.cos(a) * r, y + 0.5, Math.sin(a) * r);
        card.userData.phase = Math.random() * Math.PI * 2;
        card.userData.size = w;
    });
}

const loader = new THREE.ImageLoader();
const cardGeo = new THREE.PlaneGeometry(1, CARD_H / CARD_W);
photos.forEach((item, index) => {
    const mesh = new THREE.Mesh(cardGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false }));
    mesh.visible = false;
    mesh.userData.index = index;
    mesh.userData.scale = 0;
    cards.add(mesh);
    cardList.push(mesh);
    loader.load(item.thumb || item.src, img => {
        mesh.userData.tex = polaroid(img);
        mesh.material.map = mesh.userData.tex.soft;
        mesh.material.needsUpdate = true;
        mesh.visible = true;
    }, undefined, () => console.warn('照片加载失败：', item.src));
});
layoutCards();

// ─── 相机自适应 ──────────────────────────────────────────────
function fitCamera() {
    const aspect = innerWidth / innerHeight;
    const extra = RINGS - 1;
    // 竖屏（手机）按爱心取景，两侧照片转出屏幕也没关系；横屏要装下整圈照片
    const portrait = aspect < 1;
    const needW = portrait ? (small ? 27 : 36) : 48 + extra * 7;
    const needH = portrait ? 30 + extra * 4 : 34 + extra * 7;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2;
    const dist = Math.max(needH / t, needW / (t * aspect));
    camera.aspect = aspect;
    camera.position.set(0, dist * (portrait ? 0.42 : 0.28), dist);
    camera.lookAt(0, 3.5 - extra * 1.2, 0);
    camera.updateProjectionMatrix();
}
fitCamera();
addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight);
    fitCamera();
});

// ─── 拖拽、悬停、点击 ────────────────────────────────────────
const rot = { y: 0, x: 0, vy: 0.12, vx: 0 };
const drag = { on: false, x: 0, y: 0, sx: 0, sy: 0 };
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let hovered = null, opened = false;

function pick(e) {
    ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(cardList.filter(c => c.visible && c.userData.scale > 0.5))[0];
    return hit ? hit.object : null;
}

stage.addEventListener('pointerdown', e => {
    drag.on = true; drag.x = drag.sx = e.clientX; drag.y = drag.sy = e.clientY;
});
addEventListener('pointermove', e => {
    if (drag.on) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        rot.vy = dx * 0.25; rot.vx = dy * 0.12;
        rot.y += dx * 0.005; rot.x = THREE.MathUtils.clamp(rot.x + dy * 0.003, -0.45, 0.45);
        drag.x = e.clientX; drag.y = e.clientY;
    } else if (opened && e.pointerType === 'mouse') {
        hovered = pick(e);
        stage.classList.toggle('hovering', !!hovered);
    }
});
addEventListener('pointerup', e => {
    if (!drag.on) return;
    drag.on = false;
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 8 && opened) {
        const card = pick(e);
        if (card) openViewer(card.userData.index);
    }
});

// ─── 留言弹层 ────────────────────────────────────────────────
const viewer = $('viewer'), sheet = viewer.querySelector('.sheet');
let current = 0;

function show(i, swap) {
    current = (i + photos.length) % photos.length;
    const p = photos[current];
    $('v-img').src = p.src;
    $('v-img').alt = p.title || '';
    $('v-index').textContent = `${String(current + 1).padStart(2, '0')} / ${String(photos.length).padStart(2, '0')}`;
    $('v-date').textContent = p.date || '';
    $('v-title').textContent = p.title || '';
    $('v-text').textContent = p.text || '';
    $('v-sign').textContent = M.signature || '';
    sheet.querySelector('.sheet-letter').scrollTop = 0;
    if (swap) { sheet.classList.remove('swap'); void sheet.offsetWidth; sheet.classList.add('swap'); }
}
function openViewer(i) { show(i); viewer.hidden = false; hovered = null; stage.classList.remove('hovering'); }
function closeViewer() { viewer.hidden = true; }

viewer.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeViewer(); });
$('v-prev').onclick = () => show(current - 1, true);
$('v-next').onclick = () => show(current + 1, true);
addEventListener('keydown', e => {
    if (viewer.hidden) return;
    if (e.key === 'Escape') closeViewer();
    if (e.key === 'ArrowLeft') show(current - 1, true);
    if (e.key === 'ArrowRight') show(current + 1, true);
});
let sx = 0;
sheet.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
sheet.addEventListener('touchend', e => {
    const d = e.changedTouches[0].clientX - sx;
    if (Math.abs(d) > 60) show(current + (d < 0 ? 1 : -1), true);
}, { passive: true });

// ─── 音乐 ────────────────────────────────────────────────────
const song = $('song'), musicBtn = $('music-btn');
song.src = M.song;
song.addEventListener('error', () => {
    if (M.fallbackSong && !song.src.endsWith(M.fallbackSong)) { song.src = M.fallbackSong; if (opened) song.play().catch(() => {}); }
}, { once: true });
function syncMusic() { musicBtn.classList.toggle('paused', song.paused); musicBtn.setAttribute('aria-label', song.paused ? '播放音乐' : '暂停音乐'); }
song.addEventListener('play', syncMusic);
song.addEventListener('pause', syncMusic);
musicBtn.onclick = () => song.paused ? song.play() : song.pause();

// ─── 开场 ────────────────────────────────────────────────────
let progress = 0, openAt = 0;
$('open-btn').onclick = () => {
    opened = true; openAt = performance.now();
    $('intro').classList.add('gone');
    document.body.classList.add('opened');
    song.volume = 0;
    song.play().then(() => {
        const fade = setInterval(() => { song.volume = Math.min(1, song.volume + 0.05); if (song.volume >= 1) clearInterval(fade); }, 120);
    }).catch(syncMusic);
};

// ─── 动画循环 ────────────────────────────────────────────────
const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
function beat(t) {
    const ph = (t % 1.25) / 1.25;
    return Math.exp(-Math.pow((ph - 0.08) * 16, 2)) + 0.55 * Math.exp(-Math.pow((ph - 0.26) * 16, 2));
}

function tick() {
    const dt = Math.min(clock.getDelta(), 0.2), t = clock.elapsedTime;
    progress = openAt ? Math.min(1, (performance.now() - openAt) / 6000) : 0;

    const u = heart.material.uniforms;
    u.uTime.value = t;
    u.uProgress.value = progress;
    u.uBeat.value = beat(t);

    // 自转 + 拖拽惯性；悬停在照片上时放慢
    if (!drag.on) {
        const base = hovered || !viewer.hidden ? 0.02 : 0.12;
        rot.vy += (base - rot.vy) * dt * 1.5;
        rot.vx += (0 - rot.vx) * dt * 2;
        rot.y += rot.vy * dt;
        rot.x += (0 - rot.x) * dt * 0.8;
    }
    world.rotation.y = rot.y;
    world.rotation.x = rot.x;
    stars.rotation.y = t * 0.005;

    // 卡片：心形成后依次出现，始终面向镜头，后面的变暗
    const appear = THREE.MathUtils.clamp((progress - 0.75) / 0.25, 0, 1);
    cardList.forEach((card, i) => {
        const d = card.userData;
        const delay = i / Math.max(cardList.length, 1) * 0.6;
        const goal = appear > delay ? (card === hovered ? 1.18 : 1) : 0;
        d.scale += (goal - d.scale) * dt * 4;
        card.position.copy(d.home);
        card.position.y += Math.sin(t * 0.8 + d.phase) * 0.35;
        card.scale.setScalar(d.size * d.scale + 0.0001);
        card.lookAt(camera.position);
        card.getWorldPosition(tmp);
        const depth = THREE.MathUtils.clamp((tmp.z + 18) / 36, 0, 1);
        const focus = card === hovered;
        const want = focus ? card.userData.tex?.sharp : card.userData.tex?.soft;
        if (want && card.material.map !== want) { card.material.map = want; card.material.needsUpdate = true; }
        card.material.opacity += ((focus ? 1 : 0.32 + 0.3 * depth) - card.material.opacity) * Math.min(1, dt * 6);
        card.material.color.setScalar(focus ? 1 : 0.55 + 0.4 * depth);
        card.renderOrder = focus ? 10 : depth;
    });

    renderer.render(scene, camera);
    requestAnimationFrame(tick);
}
tick();
