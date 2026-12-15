// ============================================
// 《让子弹飞》M4 版本：关卡系统
// 炮台 + 拖拽瞄准 + 抛物线子弹 + 靶子 + 命中判定 + 四周墙壁反弹 + 内部墙 + 顺序过关
// ============================================

// 1. 拿到画布
const canvas = tt.createCanvas();
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;

// ===== 音效系统（每个音效独立 InnerAudioContext，避免切换 src 导致截断） =====
const SFX_FILES = {
  shoot: 'assets/mixkit-game-gun-shot-1662.mp3',
  spin: 'assets/mixkit-revolver-chamber-spin-1674.wav',
  hit: 'assets/hit.wav',
  enemy_die: 'assets/enemy_die_short.wav',
  win: 'assets/win.wav',
  bounce: 'assets/bounce.wav',
};
// 为每个音效创建独立的 audio context
const audioPool = {};
// 音量配置：转轮声调小，其他正常
const VOLUME = {
  shoot: 1.0,
  spin: 0.25,      // 转轮声小声，能听见就行
  hit: 1.0,
  enemy_die: 1.0,
  win: 1.0,
  bounce: 0.6,     // 撞墙声也稍小
};
for (const key of Object.keys(SFX_FILES)) {
  const ctx = tt.createInnerAudioContext();
  ctx.src = SFX_FILES[key];
  ctx.volume = VOLUME[key] || 1.0;
  ctx.autoplay = false;
  audioPool[key] = ctx;
}
function playSfx(type) {
  try {
    const ctx = audioPool[type];
    if (!ctx) {
      console.log('[音效] 未找到:', type);
      return;
    }
    ctx.stop();       // 先停止上次的播放
    ctx.seek(0);      // 回到开头
    ctx.play();
    console.log('[音效] 播放:', type);
  } catch (e) {
    console.log('[音效] 播放失败:', type, e);
  }
}

// ============================================
// 2. 关卡数据（核心：所有墙和靶子位置都是配置）
// ============================================
// 坐标用 0~1 比例值，适配任意屏幕
// walls: 每面墙 = { x, y, w, h }（中心点 + 宽高，w/h 用像素）
const levels = [
  // 第 1 关
  {
    targets: [
      { x: 0.729, y: 0.294 },
    ],
    walls: [
      { x: 0.662, y: 0.365, w: 140, h: 20 },
    ],
  },
  // 第 2 关
  {
    targets: [
      { x: 0.535, y: 0.427 },
      { x: 0.878, y: 0.651 },
    ],
    walls: [
      { x: 0.204, y: 0.437, w: 20, h: 60 },
      { x: 0.534, y: 0.482, w: 280, h: 20 },
      { x: 0.903, y: 0.705, w: 70, h: 20 },
      { x: 0.662, y: 0.660, w: 20, h: 60 },
      { x: 0.725, y: 0.705, w: 70, h: 20 },
    ],
  },
  // 第 3 关
  {
    targets: [
      { x: 0.559, y: 0.378 },
      { x: 0.611, y: 0.660 },
    ],
    walls: [
      { x: 0.483, y: 0.448, w: 140, h: 20 },
      { x: 0.458, y: 0.660, w: 20, h: 120 },
      { x: 0.636, y: 0.718, w: 140, h: 20 },
      { x: 0.547, y: 0.295, w: 70, h: 20 },
      { x: 0.674, y: 0.448, w: 70, h: 20 },
    ],
  },
  // 第 4 关
  {
    targets: [
      { x: 0.847, y: 0.330 },
      { x: 0.840, y: 0.601 },
      { x: 0.631, y: 0.913 },
      { x: 0.127, y: 0.331 },
    ],
    walls: [
      { x: 0.816, y: 0.398, w: 140, h: 20 },
      { x: 0.822, y: 0.657, w: 140, h: 20 },
      { x: 0.115, y: 0.400, w: 70, h: 20 },
      { x: 0.482, y: 0.870, w: 20, h: 210 },
      { x: 0.662, y: 0.472, w: 20, h: 120 },
      { x: 0.636, y: 0.657, w: 140, h: 20 },
    ],
  },
  // 第 5 关
  {
    targets: [
      { x: 0.153, y: 0.225 },
      { x: 0.153, y: 0.519 },
      { x: 0.860, y: 0.922 },
      { x: 0.865, y: 0.577, isOfficer: true },
    ],
    walls: [
      { x: 0.500, y: 0.409, w: 20, h: 165 },
      { x: 0.133, y: 0.580, w: 140, h: 20 },
      { x: 0.674, y: 0.912, w: 20, h: 120 },
      { x: 0.878, y: 0.636, w: 70, h: 20 },
      { x: 0.763, y: 0.613, w: 20, h: 60 },
      { x: 0.191, y: 0.270, w: 70, h: 20 },
      { x: 0.089, y: 0.270, w: 70, h: 20 },
    ],
  },
];

// ============================================
// 3. 游戏状态
// ============================================
const state = {
  cannon: { x: W * 0.15, y: H * 0.85, r: 30 },
  aiming: false,
  touch: { x: 0, y: 0 },
  gunAngle: -Math.PI / 4,  // 左轮枪口角度（默认朝右上 45°）
  bullets: [],
  gravity: 0.35,
  bounce: 0.95,
  maxBounces: 5,
  wallThickness: 12,
  // 顶部 UI 区高度（游戏区域从这里开始往下）
  topUIHeight: H / 6,
  // 当前关卡索引
  currentLevel: 0,
  // 当前关的靶子（从关卡数据加载）
  target: { x: 0, y: 0, w: 60, h: 60, hit: false, hitTime: 0 },
  // 当前关的内部墙（从关卡数据加载）
  walls: [],
  score: 0,
  // 每关子弹限制
  maxBullets: 6,
  bulletsFired: 0,    // 本关已发射数量
  totalBulletsFired: 0, // 全程总发射数（用于结算剩余子弹算星级）
  // 全程总子弹池（24发，跨关共享）
  totalBulletPool: 24,
  // 失败类型：'out_of_pool' = 总池用完（看广告），'level_failed' = 本关6发用完
  failReason: null,
  gameOver: false,    // 是否失败
  gameClear: false,   // 是否全部通关（第5关打完）
  // 粒子特效（枪口火焰、撞墙火星）
  particles: [],
  // 隐私协议弹窗状态
  privacyAgreed: false,
  showPrivacyModal: true,
  // 开始界面状态（false = 显示开始界面，true = 进入游戏）
  gameStarted: false,
  // 侧边栏复访
  showSidebarGuide: false,    // 礼包引导弹窗
  sidebarRewardClaimed: false, // 今日奖励已领
};

// ===== 开始界面图片加载 =====
const startScreenImg = tt.createImage();
startScreenImg.src = 'assets/start_screen.png';
startScreenImg.onload = () => console.log('[素材] 开始界面图片加载完成');
startScreenImg.onerror = (e) => console.log('[素材] 开始界面图片加载失败', e);

// ============================================
// 4. 加载关卡（M4 新增）
// ============================================
function loadLevel(idx) {
  state.currentLevel = idx;
  const lv = levels[idx];
  // 多靶子：比例值转像素
  state.targets = lv.targets.map(t => ({
    x: t.x * W,
    y: t.y * H,
    w: 60,
    h: 60,
    hit: false,
    hitTime: 0,
    isOfficer: !!t.isOfficer,
  }));
  // 内部墙：用关卡定义的 w/h（细长矩形）
  state.walls = lv.walls.map(w => ({
    x: w.x * W,
    y: w.y * H,
    w: w.w,
    h: w.h,
  }));
  state.bullets = [];
  state.bulletsFired = 0;
  state.gameOver = false;
  state.gameClear = false;
  console.log('[关卡] 进入第', idx + 1, '关，靶子数量:', state.targets.length, '墙数量:', state.walls.length);
}

// ============================================
// 5. 触摸事件
// ============================================
tt.onTouchStart((e) => {
  // 隐私弹窗拦截：未同意前所有触摸事件交给隐私处理
  if (state.showPrivacyModal) {
    const t = e.touches[0];
    handlePrivacyTap(t.clientX, t.clientY);
    return;
  }

  // 开始界面拦截：未点击开始按钮前不响应游戏触摸
  if (!state.gameStarted) {
    const t = e.touches[0];

    // 侧边栏引导弹窗：先判断弹窗内点击
    if (state.showSidebarGuide) {
      // 去侧边栏按钮
      const btnW = 200, btnH = 44;
      const btnX = W / 2 - btnW / 2, btnY = H / 2 - 140 + 190;
      if (t.clientX >= btnX && t.clientX <= btnX + btnW &&
          t.clientY >= btnY && t.clientY <= btnY + btnH) {
        state.showSidebarGuide = false;
        goSidebar();
        return;
      }
      // 关闭（点弹窗底部"关闭"或弹窗外）
      state.showSidebarGuide = false;
      return;
    }

    // 礼包入口图标（右上角）
    const giftX = W - 55, giftY = 80, giftR = 22;
    const dx = t.clientX - giftX, dy = t.clientY - giftY;
    if (dx * dx + dy * dy <= giftR * giftR) {
      console.log('[侧边栏] 点击福利入口');
      state.showSidebarGuide = true;
      return;
    }

    // 开始按钮区域：底部中央
    const btnW = 160, btnH = 50;
    const btnX = W / 2 - btnW / 2;
    const btnY = H - 150;
    if (t.clientX >= btnX && t.clientX <= btnX + btnW &&
        t.clientY >= btnY && t.clientY <= btnY + btnH) {
      console.log('[开始] 点击开始游戏');
      state.gameStarted = true;
      loadLevel(0);
    }
    return;
  }

  // 通关状态：点击屏幕任意位置 → 回到第1关重新开始
  if (state.gameClear) {
    console.log('[重玩] 从第 1 关重新开始');
    state.score = 0;
    state.totalBulletsFired = 0;
    state.totalBulletPool = 24;  // 重置总池
    loadLevel(0);
    return;
  }

  // 失败状态
  if (state.gameOver) {
    const t = e.touches[0];
    if (state.failReason === 'out_of_pool') {
      // 总池用完：两个按钮
      // 按钮1：看广告 +6 发
      const adBtn = { x: W / 2 - 90, y: H / 2 + 50, w: 180, h: 40 };
      // 按钮2：退到第1关重来
      const retryBtn = { x: W / 2 - 90, y: H / 2 + 110, w: 180, h: 40 };
      if (t.clientX >= adBtn.x && t.clientX <= adBtn.x + adBtn.w &&
          t.clientY >= adBtn.y && t.clientY <= adBtn.y + adBtn.h) {
        console.log('[广告] 点击看广告 +6 发子弹');
        state.totalBulletPool += 6;  // 临时增加总池
        state.gameOver = false;
        state.failReason = null;
        loadLevel(state.currentLevel);  // 重开本关
        return;
      }
      if (t.clientX >= retryBtn.x && t.clientX <= retryBtn.x + retryBtn.w &&
          t.clientY >= retryBtn.y && t.clientY <= retryBtn.y + retryBtn.h) {
        console.log('[重来] 退到第1关，子弹池重置为24');
        state.score = 0;
        state.totalBulletsFired = 0;
        state.totalBulletPool = 24;
        state.gameOver = false;
        state.failReason = null;
        loadLevel(0);
        return;
      }
    } else {
      // level_failed：点击任意位置重开本关
      console.log('[重开] 重新加载第', state.currentLevel + 1, '关');
      loadLevel(state.currentLevel);
    }
    return;
  }

  const t = e.touches[0];
  state.touch.x = t.clientX;
  state.touch.y = t.clientY;
  state.aiming = true;
});

tt.onTouchMove((e) => {
  if (!state.aiming) return;
  const t = e.touches[0];
  state.touch.x = t.clientX;
  state.touch.y = t.clientY;
});

tt.onTouchEnd(() => {
  if (!state.aiming) return;
  state.aiming = false;

  // 通关状态：不能再发射
  if (state.gameClear) {
    console.log('[通关] 全部通关，请点击屏幕重新开始');
    return;
  }

  // 失败状态：不能再发射
  if (state.gameOver) {
    console.log('[失败] 子弹已用完，游戏失败，请重开本关');
    return;
  }

  // 子弹数量检查：本关 6 发限制
  if (state.bulletsFired >= state.maxBullets) {
    console.log('[限制] 本关 6 发子弹已用完，不能再发射');
    return;
  }
  // 全程总池检查
  if (state.totalBulletsFired >= state.totalBulletPool) {
    console.log('[限制] 全程子弹池已用完（24发），不能再发射');
    return;
  }

  const dx = state.touch.x - state.cannon.x;
  const dy = state.cannon.y - state.touch.y;
  const len = Math.hypot(dx, dy) || 1;
  // 固定初速度：不随拖拽距离变化，方向由瞄准线决定
  const FIXED_SPEED = 10;
  const vx = (dx / len) * FIXED_SPEED;
  const vy = (dy / len) * FIXED_SPEED;

  // 子弹从枪口位置出生（枪管长 40px，沿瞄准方向偏移）
  const muzzleX = state.cannon.x + (dx / len) * 40;
  const muzzleY = state.cannon.y - (dy / len) * 40;  // Canvas y 轴向下，所以减

  state.bullets.push({
    x: muzzleX,
    y: muzzleY,
    vx: vx,
    vy: vy,
    r: 8,
    born: Date.now(),
    bounceCount: 0,
  });
  state.bulletsFired++;
  state.totalBulletsFired++;
  playSfx('shoot');
  // 开枪后 300ms 播放转轮声（模拟左轮换弹巢）
  setTimeout(() => playSfx('spin'), 300);

  // 枪口火焰粒子（8 个火花，慢衰减大尺寸）
  for (let i = 0; i < 8; i++) {
    const spread = (Math.random() - 0.5) * 0.6;
    const speed = 1.5 + Math.random() * 2.5;
    state.particles.push({
      x: muzzleX,
      y: muzzleY,
      vx: (dx / len + spread) * speed,
      vy: -(dy / len + spread) * speed,
      life: 1,
      decay: 0.04 + Math.random() * 0.03,  // 15~25 帧才消失
      size: 5 + Math.random() * 4,         // 5~9px
      color: Math.random() > 0.5 ? '#f6e05e' : '#fc8181',  // 黄/橙红
    });
  }
  console.log('[发射] 第', state.bulletsFired, '发，剩余', state.maxBullets - state.bulletsFired, '｜全程累计', state.totalBulletsFired);
});

// ============================================
// 6. 碰撞检测函数
// ============================================
// 6.1 子弹 vs 靶子（圆形近似矩形）
function checkHit(bullet, target) {
  const bx1 = bullet.x - bullet.r;
  const bx2 = bullet.x + bullet.r;
  const by1 = bullet.y - bullet.r;
  const by2 = bullet.y + bullet.r;
  const tx1 = target.x - target.w / 2;
  const tx2 = target.x + target.w / 2;
  const ty1 = target.y - target.h / 2;
  const ty2 = target.y + target.h / 2;
  return bx1 < tx2 && bx2 > tx1 && by1 < ty2 && by2 > ty1;
}

// 6.2 子弹 vs 任意矩形（通用碰撞，用于内部墙）
function checkRectCollision(bullet, rect) {
  const bx1 = bullet.x - bullet.r;
  const bx2 = bullet.x + bullet.r;
  const by1 = bullet.y - bullet.r;
  const by2 = bullet.y + bullet.r;
  const rx1 = rect.x - rect.w / 2;
  const rx2 = rect.x + rect.w / 2;
  const ry1 = rect.y - rect.h / 2;
  const ry2 = rect.y + rect.h / 2;
  return bx1 < rx2 && bx2 > rx1 && by1 < ry2 && by2 > ry1;
}

// ============================================
// 7. 反弹处理（外框墙 + 内部墙，都算反弹次数）
// ============================================
function handleWallCollision(b) {
  const wall = state.wallThickness;
  const topBoundary = state.topUIHeight;
  let hitWall = false;

  // 检测是否撞墙（不区分内外墙，只要碰到就算）
  if (b.x - b.r < wall) hitWall = true;
  if (b.x + b.r > W - wall) hitWall = true;
  if (b.y - b.r < topBoundary) hitWall = true;
  if (b.y + b.r > H - wall) hitWall = true;
  if (!hitWall) {
    for (const w of state.walls) {
      if (checkRectCollision(b, w)) {
        hitWall = true;
        break;
      }
    }
  }

  // 不在这里判断反弹次数，直接反弹
  if (!hitWall) return;

  let bounced = false;

  // --- 外框墙（标准镜像反弹）---
  if (b.x - b.r < wall) {
    b.x = wall + b.r;
    b.vx = Math.abs(b.vx) * state.bounce;   // 撞左墙：vx 变正，向右弹
    bounced = true;
  }
  if (b.x + b.r > W - wall) {
    b.x = W - wall - b.r;
    b.vx = -Math.abs(b.vx) * state.bounce;  // 撞右墙：vx 变负，向左弹
    bounced = true;
  }
  // 上墙（位于顶部 UI 区下方）
  if (b.y - b.r < topBoundary) {
    b.y = topBoundary + b.r;
    b.vy = -Math.abs(b.vy) * state.bounce;  // 撞上墙：vy 变负，向下弹
    bounced = true;
  }
  if (b.y + b.r > H - wall) {
    b.y = H - wall - b.r;
    b.vy = Math.abs(b.vy) * state.bounce;    // 撞下墙：vy 变正，向上弹
    bounced = true;
  }

  // --- 内部墙（标准镜像反弹：判断碰撞面，只反转对应方向速度）---
  if (!bounced) {
    for (const w of state.walls) {
      if (checkRectCollision(b, w)) {
        const wallLeft = w.x - w.w / 2;
        const wallRight = w.x + w.w / 2;
        const wallTop = w.y - w.h / 2;
        const wallBottom = w.y + w.h / 2;
        // 穿透深度：子弹从四个方向进入墙内的距离，最小的就是碰撞面
        const penLeft = b.x - wallLeft + b.r;      // 从左边进入
        const penRight = wallRight - b.x + b.r;    // 从右边进入
        const penTop = b.y - wallTop + b.r;        // 从上边进入
        const penBottom = wallBottom - b.y + b.r;  // 从下边进入
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);

        if (minPen === penLeft) {
          // 撞到左侧面：x 推到墙外，只反转 vx（镜像反弹）
          b.x = wallLeft - b.r;
          b.vx = -Math.abs(b.vx) * state.bounce;
        } else if (minPen === penRight) {
          // 撞到右侧面：x 推到墙外，只反转 vx
          b.x = wallRight + b.r;
          b.vx = Math.abs(b.vx) * state.bounce;
        } else if (minPen === penTop) {
          // 撞到砖块上面：y 推到墙外，vy 变正（向上弹）
          b.y = wallTop - b.r;
          b.vy = Math.abs(b.vy) * state.bounce;
        } else {
          // 撞到砖块下面：y 推到墙外，vy 变负（向下弹）
          b.y = wallBottom + b.r;
          b.vy = -Math.abs(b.vy) * state.bounce;
        }
        bounced = true;
        break;
      }
    }
  }

  if (bounced) {
    b.bounceCount++;
    b.justBounced = true;  // 标记刚反弹，跳出子步循环
    console.log('[反弹] 第', b.bounceCount, '次，剩余', state.maxBounces - b.bounceCount);

    // 撞墙火星粒子（8 个火花，慢衰减大尺寸）
    playSfx('bounce');
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 2;
      state.particles.push({
        x: b.x,
        y: b.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: 0.05 + Math.random() * 0.04,  // 12~20 帧消失
        size: 4 + Math.random() * 3,         // 4~7px
        color: '#f6e05e',
      });
    }

    // 反弹次数用完，标记死亡
    if (b.bounceCount >= state.maxBounces) {
      b.dead = true;
      console.log('[耗尽] 反弹次数用完，子弹消失');
    }
    if (Math.abs(b.vx) < 0.5 && Math.abs(b.vy) < 0.5) {
      b.vx = 0;
      b.vy = 0;
    }
  }
}

// ============================================
// 8. 每帧更新
// ============================================
function update() {
  // 实时更新枪口角度：瞄准状态下跟随手指，否则默认朝右上
  if (state.aiming && !state.gameOver && !state.gameClear) {
    const dx = state.touch.x - state.cannon.x;
    const dy = state.cannon.y - state.touch.y;  // y 轴向上为正
    state.gunAngle = Math.atan2(dy, dx);
  }

  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];

    // 寿命管理
    if (Date.now() - b.born > 6000) {
      state.bullets.splice(i, 1);
      continue;
    }

    // 匀速直线运动（指哪打哪，无重力）
    // 子步移动：把每帧位移拆成 4 小步，每步都做碰撞检测，防止高速穿透
    const steps = 4;
    const sx = b.vx / steps;
    const sy = b.vy / steps;
    for (let s = 0; s < steps; s++) {
      // 记录移动前位置（用于撞墙回退）
      b.prevX = b.x;
      b.prevY = b.y;

      b.x += sx;
      b.y -= sy;

      // 每一小步都做碰撞检测
      handleWallCollision(b);

      // 反弹后立即跳出本帧，下一帧用新速度继续（关键！）
      if (b.justBounced) {
        b.justBounced = false;
        break;
      }

      // 被标记死亡则立即退出
      if (b.dead) break;

      // 命中任意未被打中的靶子
      let hitOne = null;
      for (const t of state.targets) {
        if (!t.hit && checkHit(b, t)) {
          hitOne = t;
          break;
        }
      }
      if (hitOne) {
        hitOne.hit = true;
        hitOne.hitTime = Date.now();
        state.score++;
        playSfx('hit');
        // 延迟 100ms 播放鬼子人声'额'
        setTimeout(() => playSfx('enemy_die'), 100);
        const remaining = state.targets.filter(t => !t.hit).length;
        console.log('[命中!] 得分:', state.score, '，剩余靶子:', remaining);
        b.hitTarget = true;
        // 全部靶子打完才进下一关
        if (remaining === 0) {
          setTimeout(() => {
            // 已经是最后一关（第5关）→ 触发全部通关
            if (state.currentLevel >= levels.length - 1) {
              state.gameClear = true;
              playSfx('win');
              console.log('[通关] 全部关卡完成，游戏通关');
            } else {
              state.currentLevel++;
              loadLevel(state.currentLevel);
            }
          }, 1500);
        }
        break;
      }
    }

    // 处理本帧的删除逻辑
    if (b.dead || b.hitTarget) {
      state.bullets.splice(i, 1);
      continue;
    }
  }

  // 失败判定：场上没有飞行中的子弹 + 还有未命中的靶子
  if (!state.gameOver && state.bullets.length === 0) {
    const remaining = state.targets.filter(t => !t.hit).length;
    if (remaining > 0) {
      // 判断失败类型
      if (state.totalBulletsFired >= state.totalBulletPool) {
        // 全程总池用完 → 看广告 +6 发
        state.failReason = 'out_of_pool';
        state.gameOver = true;
        console.log('[失败] 全程子弹池用完（24发），还剩', remaining, '个靶子');
      } else if (state.bulletsFired >= state.maxBullets) {
        // 本关 6 发用完 → 重开本关（子弹继续消耗）
        state.failReason = 'level_failed';
        state.gameOver = true;
        console.log('[失败] 本关 6 发用完，还剩', remaining, '个靶子');
      }
    }
  }

  // 粒子更新（火焰、火星）
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
    }
  }
}

// ============================================
// 9. 每帧绘制
// ============================================
// ===== 开始界面绘制 =====
function drawStartScreen() {
  // 背景图片（全屏覆盖，已处理好比例）
  if (startScreenImg.width > 0) {
    ctx.drawImage(startScreenImg, 0, 0, W, H);
  }

  // 开始按钮（底部中央）
  const btnW = 160, btnH = 50;
  const btnX = W / 2 - btnW / 2;
  const btnY = H - 150;

  // 按钮底色（黄色渐变）
  const btnGrad = ctx.createLinearGradient(btnX, btnY, btnX, btnY + btnH);
  btnGrad.addColorStop(0, '#f6e05e');
  btnGrad.addColorStop(1, '#d69e2e');
  ctx.fillStyle = btnGrad;
  ctx.fillRect(btnX, btnY, btnW, btnH);

  // 按钮描边
  ctx.strokeStyle = '#744210';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 按钮文字
  ctx.fillStyle = '#1a202c';
  ctx.font = 'bold 22px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('开始游戏', W / 2, btnY + btnH / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // 游戏标题（顶部）
  ctx.fillStyle = '#f6e05e';
  ctx.font = 'bold 36px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('枪斗术', W / 2, 120);

  // 副标题
  ctx.fillStyle = '#ffffff';
  ctx.font = '16px Arial';
  ctx.fillText('让子弹飞一会', W / 2, 150);
  ctx.textAlign = 'left';

  // 侧边栏礼包入口（右上角动态图标）
  const giftX = W - 55, giftY = 80, giftR = 22;
  ctx.fillStyle = '#f6e05e';
  ctx.beginPath();
  ctx.arc(giftX, giftY, giftR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#744210';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#744210';
  ctx.font = 'bold 12px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('福利', giftX, giftY - 2);
  ctx.fillText('入口', giftX, giftY + 12);
  ctx.textAlign = 'left';
}

// ===== 侧边栏引导弹窗 =====
function drawSidebarGuide() {
  if (!state.showSidebarGuide) return;
  // 半透明黑罩
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(0, 0, W, H);
  // 弹窗卡片
  const cardW = 300, cardH = 280;
  const cardX = W / 2 - cardW / 2, cardY = H / 2 - cardH / 2;
  ctx.fillStyle = '#2d3748';
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.strokeStyle = '#f6e05e';
  ctx.lineWidth = 2;
  ctx.strokeRect(cardX, cardY, cardW, cardH);
  // 标题
  ctx.fillStyle = '#f6e05e';
  ctx.font = 'bold 20px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('首页侧边栏入口奖励', W / 2, cardY + 40);
  // 步骤
  ctx.fillStyle = '#ffffff';
  ctx.font = '14px Arial';
  ctx.fillText('1. 点击下方「去首页侧边栏」按钮', W / 2, cardY + 80);
  ctx.fillText('2. 在侧边栏点击「枪斗术」', W / 2, cardY + 110);
  ctx.fillText('3. 返回游戏，领取奖励', W / 2, cardY + 140);
  // 按钮
  const btnW = 200, btnH = 44;
  const btnX = W / 2 - btnW / 2, btnY = cardY + 190;
  ctx.fillStyle = '#48bb78';
  ctx.fillRect(btnX, btnY, btnW, btnH);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px Arial';
  ctx.fillText('去首页侧边栏', W / 2, btnY + 28);
  // 关闭
  ctx.fillStyle = '#a0aec0';
  ctx.font = '14px Arial';
  ctx.fillText('关闭', W / 2, cardY + cardH - 15);
  ctx.textAlign = 'left';
}

// ===== 调用 tt.navigateToScene 跳转侧边栏 =====
function goSidebar() {
  console.log('[侧边栏] 调用 tt.navigateToScene');
  tt.navigateToScene({
    success() {
      console.log('[侧边栏] 跳转成功');
    },
    fail(err) {
      console.log('[侧边栏] 跳转失败', err);
    }
  });
}
function render() {
  // 背景
  ctx.fillStyle = '#1a2332';
  ctx.fillRect(0, 0, W, H);

  // 开始界面（未点击开始时显示）
  if (!state.gameStarted) {
    drawStartScreen();
    drawSidebarGuide();
    return;  // 不绘制游戏内容
  }

  // 外框墙（暗淡黄土色）
  ctx.fillStyle = '#a0825a';
  const w = state.wallThickness;
  const topY = state.topUIHeight;
  ctx.fillRect(0, topY, W, w);           // 上墙（在 UI 区下方）
  ctx.fillRect(0, H - w, W, w);          // 下墙
  ctx.fillRect(0, topY, w, H - topY);    // 左墙（从 UI 区往下）
  ctx.fillRect(W - w, topY, w, H - topY); // 右墙

  // 靶子：卡通鬼子（先画，会被砖墙挡住）
  for (const t of state.targets) {
    drawEnemy(t.x, t.y, 60, t.hit, t.isOfficer);
  }

  // 内部墙（砖头纹理，在鬼子上层显示）
  for (const wall of state.walls) {
    drawBrickWall(wall.x - wall.w / 2, wall.y - wall.h / 2, wall.w, wall.h);
  }

  // 炮台：左轮手枪（旋转跟随瞄准）
  drawRevolver(state.cannon.x, state.cannon.y, state.gunAngle);

  // 瞄准虚线（适配手机触屏：从炮台穿过手指再延伸一段）
  if (state.aiming) {
    // 计算从炮台指向手指的方向
    const dx = state.touch.x - state.cannon.x;
    const dy = state.touch.y - state.cannon.y;
    const len = Math.hypot(dx, dy) || 1;
    // 延伸长度：手指距离的 30%，最少 60px（手指挡住的部分）
    const extendLen = Math.max(len * 0.3, 60);
    // 线的终点：手指位置再往同方向延伸 extendLen
    const endX = state.touch.x + (dx / len) * extendLen;
    const endY = state.touch.y + (dy / len) * extendLen;

    ctx.strokeStyle = '#f6e05e';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(state.cannon.x, state.cannon.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 在手指位置画一个小圆点，标记"松手点"
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(state.touch.x, state.touch.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // 子弹（三角形弹头，弹头朝运动方向）
  for (const b of state.bullets) {
    // 物理坐标系 vy>0 = 向上；Canvas y轴向下，所以屏幕角 = atan2(-vy, vx)
    const angle = Math.atan2(-b.vy, b.vx);
    drawBullet(b.x, b.y, angle, b.r);
  }

  // UI 文字
  ctx.fillStyle = '#a0aec0';
  ctx.font = '16px Arial';
  ctx.fillText('拖拽瞄准，松手发射', W / 2 - 80, 60);

  // 关卡号 + 剩余靶子数
  ctx.fillStyle = '#f6e05e';
  ctx.font = 'bold 20px Arial';
  const remaining = state.targets.filter(t => !t.hit).length;
  ctx.fillText('第 ' + (state.currentLevel + 1) + ' / ' + levels.length + ' 关', W - 130, 40);

  // 命中提示：所有靶子都打完才显示
  if (remaining === 0) {
    ctx.fillStyle = '#f6e05e';
    ctx.font = 'bold 36px Arial';
    ctx.fillText('过关! 下一关...', W / 2 - 100, H / 2);
  } else if (remaining < state.targets.length) {
    // 命中过至少 1 个，但还有剩余
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial';
    ctx.fillText('还剩 ' + remaining + ' 个敌人', W / 2 - 60, 80);
  }

  // 剩余子弹数（顶部中间：弹药 + 本关 + 总池）
  ctx.fillStyle = '#f6e05e';
  ctx.font = 'bold 20px Arial';
  const bulletsLeft = state.maxBullets - state.bulletsFired;
  const poolLeft = state.totalBulletPool - state.totalBulletsFired;
  ctx.fillText('弹药 ' + bulletsLeft + '/6 ' + poolLeft + '/' + state.totalBulletPool, W / 2 - 75, 110);

  // 失败画面
  if (state.gameOver) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(0, 0, W, H);

    if (state.failReason === 'out_of_pool') {
      // 总池用完：广告 + 重来
      ctx.fillStyle = '#fc8181';
      ctx.font = 'bold 36px Arial';
      ctx.fillText('子弹已用完', W / 2 - 80, H / 2 - 60);
      ctx.fillStyle = '#ffffff';
      ctx.font = '18px Arial';
      ctx.fillText('全部 24 发子弹都打完了', W / 2 - 100, H / 2 - 20);

      // 按钮1：看广告 +6 发
      ctx.fillStyle = '#48bb78';
      ctx.fillRect(W / 2 - 90, H / 2 + 50, 180, 40);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px Arial';
      ctx.fillText('看广告 +6 发子弹', W / 2 - 75, H / 2 + 75);

      // 按钮2：退到第1关重来
      ctx.fillStyle = '#718096';
      ctx.fillRect(W / 2 - 90, H / 2 + 110, 180, 40);
      ctx.fillStyle = '#ffffff';
      ctx.fillText('退到第1关重来', W / 2 - 60, H / 2 + 135);
    } else {
      // 本关 6 发用完
      ctx.fillStyle = '#fc8181';
      ctx.font = 'bold 42px Arial';
      ctx.fillText('游戏失败', W / 2 - 80, H / 2 - 30);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px Arial';
      ctx.fillText('本关 6 发子弹用完', W / 2 - 70, H / 2 + 20);
      ctx.fillStyle = '#f6e05e';
      ctx.font = '16px Arial';
      ctx.fillText('点击屏幕任意位置重试本关', W / 2 - 100, H / 2 + 60);
    }
  }

  // 通关画面
  if (state.gameClear) {
    // 结算：按浪费弹药数 → 星级
    const wastedBullets = state.totalBulletsFired - state.score; // 发射总数 - 命中敌人总数
    let stars;
    if (wastedBullets === 0) stars = 5;
    else if (wastedBullets <= 2) stars = 4;
    else if (wastedBullets <= 4) stars = 3;
    else if (wastedBullets <= 7) stars = 2;
    else stars = 1;

    // 黑色半透明底
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(0, 0, W, H);

    // 标题
    ctx.fillStyle = '#f6e05e';
    ctx.font = 'bold 44px Arial';
    ctx.fillText('成功拔除炮楼', W / 2 - 110, H / 2 - 140);
    ctx.fillStyle = '#48bb78';
    ctx.font = 'bold 20px Arial';
    ctx.fillText('敌人已全部被消灭', W / 2 - 90, H / 2 - 105);

    // ===== 星级面板（圆角金色框）=====
    const panelW = 320;
    const panelH = 130;
    const panelX = W / 2 - panelW / 2;
    const panelY = H / 2 - 70;
    // 面板底色（深色）
    ctx.fillStyle = 'rgba(30, 30, 40, 0.95)';
    ctx.fillRect(panelX, panelY, panelW, panelH);
    // 面板金色描边
    ctx.strokeStyle = '#d69e2e';
    ctx.lineWidth = 3;
    ctx.strokeRect(panelX, panelY, panelW, panelH);

    // 5 颗星，每颗带圆形底座框
    const starR = 22;               // 星星外接圆半径
    const baseR = 30;               // 底座圆半径
    const gap = 60;                 // 星间距
    const totalStarW = 5 * gap;     // 5 颗星总宽度
    const starStartX = W / 2 - totalStarW / 2 + gap / 2;
    const starCY = panelY + panelH / 2 + 5;

    for (let i = 0; i < 5; i++) {
      const cx = starStartX + i * gap;
      // 第 i 颗星（从0开始）：stars >= i+1 全亮；stars >= i+0.5 半亮；否则全暗
      let starState;
      if (stars >= i + 1) starState = true;
      else if (stars >= i + 0.5) starState = 'half';
      else starState = false;

      // 圆形底座框
      ctx.beginPath();
      ctx.arc(cx, starCY, baseR, 0, Math.PI * 2);
      if (starState === true) {
        // 点亮：金色底座填充
        ctx.fillStyle = 'rgba(246, 224, 94, 0.15)';
        ctx.fill();
        ctx.strokeStyle = '#f6e05e';
        ctx.lineWidth = 2;
      } else {
        // 未点亮：灰色底座
        ctx.fillStyle = 'rgba(74, 85, 104, 0.3)';
        ctx.fill();
        ctx.strokeStyle = '#4a5568';
        ctx.lineWidth = 1.5;
      }
      ctx.stroke();

      // 画五角星
      drawStar(cx, starCY, starR, starState);
    }

    // 重开提示（闪烁）
    const blink = Math.floor(Date.now() / 500) % 2 === 0;
    ctx.fillStyle = blink ? '#fc8181' : '#a0aec0';
    ctx.font = 'bold 16px Arial';
    ctx.fillText('点击屏幕任意位置重新开始', W / 2 - 110, H / 2 + 130);
  }

  // 粒子特效（画在最上层，带发光效果）
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 10;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;

  // 隐私协议弹窗（最上层，覆盖所有内容）
  renderPrivacyModal();
}

// ===== 画五角星（带描边和发光，支持半星）=====
// lit: true=全亮, false=全暗, 'half'=半亮（左半金色右半灰色）
function drawStar(cx, cy, r, lit) {
  ctx.save();
  ctx.beginPath();
  // 五角星路径（5个外顶点 + 5个内顶点）
  const outerR = r;
  const innerR = r * 0.45;
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;  // 从顶部开始
    const radius = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  if (lit === true) {
    // 全亮：金黄色填充 + 深色描边 + 外发光
    ctx.shadowColor = '#f6e05e';
    ctx.shadowBlur = 15;
    const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    grad.addColorStop(0, '#ffe082');
    grad.addColorStop(1, '#d69e2e');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#744210';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (lit === 'half') {
    // 半亮：左半金色右半灰色，用裁剪实现
    // 先画灰色底
    ctx.fillStyle = '#2d3748';
    ctx.fill();
    ctx.strokeStyle = '#4a5568';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 裁剪左半区域，再画金色
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - r, cy - r, r, r * 2);  // 左半矩形
    ctx.clip();
    const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    grad.addColorStop(0, '#ffe082');
    grad.addColorStop(1, '#d69e2e');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
    // 重新描边
    ctx.strokeStyle = '#744210';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    // 全暗：灰色填充 + 深灰描边
    ctx.fillStyle = '#2d3748';
    ctx.fill();
    ctx.strokeStyle = '#4a5568';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

// ===== 画砖墙纹理 =====
function drawBrickWall(px, py, w, h) {
  // 底色（橙红砖墙）
  ctx.fillStyle = '#c05621';
  ctx.fillRect(px, py, w, h);

  // 砖缝颜色
  ctx.strokeStyle = '#742a2a';
  ctx.lineWidth = 1.5;

  // 判断横砖还是竖砖：h 小 = 横砖（横向错缝），w 小 = 竖砖（竖向错缝）
  const isHorizontal = w >= h;

  if (isHorizontal) {
    // 横砖：画 2 行砖块，每行水平错缝
    const rowH = h / 2;
    // 横线（两行分隔）
    ctx.beginPath();
    ctx.moveTo(px, py + rowH);
    ctx.lineTo(px + w, py + rowH);
    ctx.stroke();

    // 第一行竖缝（从 x=0 开始）
    const brickW = 24;
    ctx.beginPath();
    for (let x = px + brickW; x < px + w; x += brickW) {
      ctx.moveTo(x, py);
      ctx.lineTo(x, py + rowH);
    }
    ctx.stroke();

    // 第二行竖缝（错半块）
    ctx.beginPath();
    for (let x = px + brickW / 2; x < px + w; x += brickW) {
      ctx.moveTo(x, py + rowH);
      ctx.lineTo(x, py + h);
    }
    ctx.stroke();
  } else {
    // 竖砖：画 2 列砖块，每列竖向错缝
    const colW = w / 2;
    // 竖线（两列分隔）
    ctx.beginPath();
    ctx.moveTo(px + colW, py);
    ctx.lineTo(px + colW, py + h);
    ctx.stroke();

    // 第一列横缝
    const brickH = 24;
    ctx.beginPath();
    for (let y = py + brickH; y < py + h; y += brickH) {
      ctx.moveTo(px, y);
      ctx.lineTo(px + colW, y);
    }
    ctx.stroke();

    // 第二列横缝（错半块）
    ctx.beginPath();
    for (let y = py + brickH / 2; y < py + h; y += brickH) {
      ctx.moveTo(px + colW, y);
      ctx.lineTo(px + w, y);
    }
    ctx.stroke();
  }

  // 外边框（深色）
  ctx.strokeStyle = '#5f1e1e';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, w, h);
}

// ===== 画左轮手枪（真实侧面结构，枪口朝 +x）=====
function drawRevolver(cx, cy, angle) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-angle);

  // 金属渐变（上亮下暗）
  const steel = ctx.createLinearGradient(0, -14, 0, 10);
  steel.addColorStop(0, '#8a95a3');
  steel.addColorStop(0.5, '#5a6573');
  steel.addColorStop(1, '#3a424d');
  const steelDark = '#2a3038';
  const wood = ctx.createLinearGradient(-30, 0, -10, 20);
  wood.addColorStop(0, '#a06a2e');
  wood.addColorStop(1, '#6b4218');

  // ---- 1. 枪管（右侧水平矩形）----
  ctx.fillStyle = steel;
  ctx.fillRect(6, -9, 24, 6);
  // 枪口套管（前端略粗）
  ctx.fillRect(28, -10, 3, 8);
  // 准星
  ctx.fillStyle = steelDark;
  ctx.fillRect(27, -12, 3, 3);
  ctx.strokeStyle = steelDark;
  ctx.lineWidth = 1;
  ctx.strokeRect(6, -9, 24, 6);

  // ---- 2. 退壳杆（枪管下方细杆）----
  ctx.fillStyle = '#4a525c';
  ctx.fillRect(4, -2, 24, 2.5);

  // ---- 3. 弹巢（圆柱体侧面 = 圆角矩形，不是圆！）----
  const cylX = -10, cylY = -11, cylW = 18, cylH = 17, r = 3;
  ctx.fillStyle = steel;
  ctx.beginPath();
  ctx.moveTo(cylX + r, cylY);
  ctx.lineTo(cylX + cylW - r, cylY);
  ctx.quadraticCurveTo(cylX + cylW, cylY, cylX + cylW, cylY + r);
  ctx.lineTo(cylX + cylW, cylY + cylH - r);
  ctx.quadraticCurveTo(cylX + cylW, cylY + cylH, cylX + cylW - r, cylY + cylH);
  ctx.lineTo(cylX + r, cylY + cylH);
  ctx.quadraticCurveTo(cylX, cylY + cylH, cylX, cylY + cylH - r);
  ctx.lineTo(cylX, cylY + r);
  ctx.quadraticCurveTo(cylX, cylY, cylX + r, cylY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = steelDark;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 弹巢侧面的沟槽线（竖向分隔，表现圆柱分段）
  ctx.strokeStyle = '#2a3038';
  ctx.lineWidth = 0.8;
  for (let i = 1; i < 4; i++) {
    const gx = cylX + (cylW / 4) * i;
    ctx.beginPath();
    ctx.moveTo(gx, cylY + 2);
    ctx.lineTo(gx, cylY + cylH - 2);
    ctx.stroke();
  }

  // ---- 4. 击锤（弹巢后上方，弯曲翘起）----
  ctx.fillStyle = steel;
  ctx.beginPath();
  ctx.moveTo(-10, -9);
  ctx.quadraticCurveTo(-15, -12, -16, -16);
  ctx.lineTo(-13, -16);
  ctx.quadraticCurveTo(-12, -12, -8, -10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = steelDark;
  ctx.lineWidth = 1;
  ctx.stroke();

  // ---- 5. 握把（前缘凹、后缘凸）----
  ctx.fillStyle = wood;
  ctx.beginPath();
  // 顶部前连接点
  ctx.moveTo(-8, 4);
  // 前缘（靠枪口侧 = 右侧）：向里凹 → 控制点向右（+x）
  ctx.quadraticCurveTo(-4, 12, -12, 20);
  // 握把底部
  ctx.lineTo(-20, 20);
  // 后缘（背枪口侧 = 左侧）：向外凸 → 控制点向左（-x）
  ctx.quadraticCurveTo(-28, 14, -14, 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#4a2e10';
  ctx.lineWidth = 1;
  ctx.stroke();

  // ---- 6. 扳机护圈（椭圆形环，弹巢前下方）----
  ctx.strokeStyle = steel;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-2, 6, 5, 3.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // ---- 7. 扳机（护圈内弯勾）----
  ctx.strokeStyle = steelDark;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-2, 3);
  ctx.quadraticCurveTo(-3, 6, -2, 8.5);
  ctx.stroke();

  ctx.restore();
}

// ===== 画卡通鬼子头像 =====
function drawEnemy(cx, cy, size, dead, isOfficer) {
  const half = size / 2;
  ctx.save();

  // 头部圆脸（米色）
  ctx.fillStyle = '#f6d5a5';
  ctx.beginPath();
  ctx.arc(cx, cy, half - 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (!dead) {
    if (isOfficer) {
      // ===== 军官：软帽 + 黄色五角星 + 双手拄刀 =====
      // 软帽（圆润的日本军官帽，比士兵帽更柔和）
      ctx.fillStyle = '#2f855a';
      ctx.beginPath();
      ctx.ellipse(cx, cy - 10, half - 4, half - 8, 0, Math.PI, 0);
      ctx.fill();
      // 帽檐（短而平）
      ctx.fillRect(cx - half + 4, cy - 12, size - 8, 3);
      // 帽遮（从帽子前沿垂下来盖住额头，加大）
      ctx.fillStyle = '#22543d';
      ctx.fillRect(cx - 14, cy - 12, 28, 10);  // 从帽檐向下垂到额头

      // 黄色五角星（帽子正中间）
      ctx.fillStyle = '#f6e05e';
      drawStar(cx, cy - 16, 5, true);

      // 凶狠眯眯眼（倒八字下压，中间低两边高，压在帽遮下缘）
      ctx.strokeStyle = '#1a202c';
      ctx.lineWidth = 2.5;
      // 左眼：从外上向内下压
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy + 1);
      ctx.lineTo(cx - 5, cy + 5);
      ctx.stroke();
      // 右眼：从外上向内下压
      ctx.beginPath();
      ctx.moveTo(cx + 12, cy + 1);
      ctx.lineTo(cx + 5, cy + 5);
      ctx.stroke();

      // 卫生胡
      ctx.fillStyle = '#1a202c';
      ctx.fillRect(cx - 3, cy + 8, 6, 4);

      // 坏笑呲牙
      ctx.strokeStyle = '#1a202c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 15);
      ctx.quadraticCurveTo(cx, cy + 19, cx + 8, cy + 13);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 5, cy + 16, 2, 2);
      ctx.fillRect(cx - 2, cy + 17, 2, 2);
      ctx.fillRect(cx + 1, cy + 16, 2, 2);

      // ===== 军官身体（更深的绿色军装） =====
      ctx.fillStyle = '#22543d';
      ctx.beginPath();
      ctx.moveTo(cx - 15, cy + 22);
      ctx.lineTo(cx + 15, cy + 22);
      ctx.lineTo(cx + 12, cy + 45);
      ctx.lineTo(cx - 12, cy + 45);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1a3625';
      ctx.lineWidth = 1;
      ctx.stroke();

      // ===== 日本刀拄在地上（双手握刀柄，刀尖朝地） =====
      // 刀身（银色长条，垂直）
      ctx.fillStyle = '#cbd5e0';
      ctx.fillRect(cx - 1, cy + 20, 2, 30);
      // 刀柄（深色）
      ctx.fillStyle = '#4a5568';
      ctx.fillRect(cx - 3, cy + 14, 6, 8);
      // 护手（金色）
      ctx.fillStyle = '#f6e05e';
      ctx.fillRect(cx - 4, cy + 22, 8, 2);
      // 双手（米色小圆，握在刀柄上）
      ctx.fillStyle = '#f6d5a5';
      ctx.beginPath();
      ctx.arc(cx - 5, cy + 18, 3, 0, Math.PI * 2);
      ctx.arc(cx + 5, cy + 18, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // ===== 普通士兵：军帽 + 屁帘 + 三八大盖 =====
      // 军帽（绿色半圆）
      ctx.fillStyle = '#2f855a';
      ctx.beginPath();
      ctx.arc(cx, cy - 8, half - 8, Math.PI, 0);
      ctx.fill();
      // 帽檐
      ctx.fillRect(cx - half + 2, cy - 10, size - 4, 4);

      // 屁帘（耳朵两侧的绿色布帘，日军二战风格）
      ctx.fillStyle = '#2f855a';
      ctx.fillRect(cx - half - 2, cy - 5, 6, 15);
      ctx.fillRect(cx + half - 4, cy - 5, 6, 15);

      // 眼睛（黑色小圆点）
      ctx.fillStyle = '#1a202c';
      ctx.beginPath();
      ctx.arc(cx - 8, cy, 3, 0, Math.PI * 2);
      ctx.arc(cx + 8, cy, 3, 0, Math.PI * 2);
      ctx.fill();

      // 卫生胡（窄一点的方块小胡子）
      ctx.fillStyle = '#1a202c';
      ctx.fillRect(cx - 3, cy + 8, 6, 4);

      // 坏笑呲牙（上扬弧线 + 露牙齿）
      ctx.strokeStyle = '#1a202c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 15);
      ctx.quadraticCurveTo(cx, cy + 19, cx + 8, cy + 13);
      ctx.stroke();
      // 呲牙
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 5, cy + 16, 2, 2);
      ctx.fillRect(cx - 2, cy + 17, 2, 2);
      ctx.fillRect(cx + 1, cy + 16, 2, 2);

      // ===== 绿色军装身体（梯形） =====
      ctx.fillStyle = '#2f855a';
      ctx.beginPath();
      ctx.moveTo(cx - 15, cy + 22);
      ctx.lineTo(cx + 15, cy + 22);
      ctx.lineTo(cx + 12, cy + 45);
      ctx.lineTo(cx - 12, cy + 45);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#22543d';
      ctx.lineWidth = 1;
      ctx.stroke();

      // ===== 三八大盖步枪（横在身前，枪口朝左） =====
      ctx.fillStyle = '#4a5568';
      ctx.fillRect(cx - 28, cy + 28, 36, 4);
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(cx + 8, cy + 27, 12, 6);
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(cx - 28, cy + 30);
      ctx.lineTo(cx - 36, cy + 30);
      ctx.lineTo(cx - 28, cy + 32);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // ===== 死了：xx眼 + 舌头 + 保留卫生胡 =====
    // 卫生胡（死了也保留）
    ctx.fillStyle = '#1a202c';
    ctx.fillRect(cx - 3, cy + 8, 6, 4);

    // xx 眼睛（两条交叉线）
    ctx.strokeStyle = '#1a202c';
    ctx.lineWidth = 2;
    // 左眼 x
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy - 3);
    ctx.lineTo(cx - 5, cy + 3);
    ctx.moveTo(cx - 5, cy - 3);
    ctx.lineTo(cx - 11, cy + 3);
    ctx.stroke();
    // 右眼 x
    ctx.beginPath();
    ctx.moveTo(cx + 5, cy - 3);
    ctx.lineTo(cx + 11, cy + 3);
    ctx.moveTo(cx + 11, cy - 3);
    ctx.lineTo(cx + 5, cy + 3);
    ctx.stroke();

    // 舌头（斜向右下伸出）
    ctx.save();
    ctx.translate(cx, cy + 12);
    ctx.rotate(0.4);  // 旋转 0.4 弧度（约 23°）
    ctx.fillStyle = '#e53e3e';
    ctx.fillRect(-3, 0, 6, 9);
    ctx.strokeStyle = '#c53030';
    ctx.lineWidth = 1;
    ctx.strokeRect(-3, 0, 6, 9);
    ctx.restore();

    // 军帽歪了（向右歪一点）
    ctx.fillStyle = '#2f855a';
    ctx.beginPath();
    ctx.arc(cx + 3, cy - 10, half - 8, Math.PI, 0);
    ctx.fill();

    // ===== 死了：坐地上的身体（矮胖） =====
    ctx.fillStyle = '#2f855a';
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy + 22);   // 左肩
    ctx.lineTo(cx + 12, cy + 22);   // 右肩
    ctx.lineTo(cx + 14, cy + 40);   // 右腰（外扩）
    ctx.lineTo(cx - 14, cy + 40);   // 左腰（外扩）
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#22543d';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 两条腿（伸直坐地上）
    ctx.fillStyle = '#4a5568';
    ctx.fillRect(cx - 16, cy + 40, 14, 6);   // 左腿
    ctx.fillRect(cx + 2, cy + 40, 14, 6);    // 右腿

    // ===== 掉落的三八大盖（歪在身体右侧地上） =====
    ctx.save();
    ctx.translate(cx + 20, cy + 42);
    ctx.rotate(-0.3);  // 歪斜角度
    // 枪管
    ctx.fillStyle = '#4a5568';
    ctx.fillRect(-15, -2, 25, 3);
    // 枪托
    ctx.fillStyle = '#8b5a2b';
    ctx.fillRect(8, -3, 8, 5);
    ctx.restore();
  }

  ctx.restore();
}

// ===== 画子弹（黄铜弹头，圆弧鼻形状）=====
function drawBullet(x, y, angle, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // 黄铜色渐变（从亮黄到深金）
  const grad = ctx.createLinearGradient(-r, 0, r * 2, 0);
  grad.addColorStop(0, '#b7791f');   // 后段深金
  grad.addColorStop(0.7, '#d69e2e'); // 中段黄铜
  grad.addColorStop(1, '#f6e05e');   // 尖端亮黄

  ctx.fillStyle = grad;
  ctx.beginPath();
  // 弹尾（平的后端）
  ctx.moveTo(-r, -r * 0.7);
  // 底部直线到鼻锥起点
  ctx.lineTo(r * 0.3, -r * 0.7);
  // 圆弧鼻（quadraticCurveTo 画 ogive 曲线）
  ctx.quadraticCurveTo(r * 1.2, -r * 0.6, r * 2, 0);
  // 底部对称曲线回来
  ctx.quadraticCurveTo(r * 1.2, r * 0.6, r * 0.3, r * 0.7);
  // 底部直线回弹尾
  ctx.lineTo(-r, r * 0.7);
  ctx.closePath();
  ctx.fill();

  // 深色描边
  ctx.strokeStyle = '#744210';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}

// ============================================
// 10. 主循环
// ============================================
function loop() {
  update();
  render();
  requestAnimationFrame(loop);
}

// ============================================
// 11. 隐私协议弹窗（首次启动强制展示）
// ============================================
function initPrivacy() {
  try {
    const agreed = tt.getStorageSync('privacy_agreed');
    if (agreed === 'yes') {
      state.privacyAgreed = true;
      state.showPrivacyModal = false;
    }
  } catch (e) {
    console.log('[隐私] 读取存储失败', e);
  }
}

function handlePrivacyTap(x, y) {
  if (!state.showPrivacyModal) return;
  // 「同意并开始游戏」按钮：居中偏下，宽 200 高 50
  const btnW = 220, btnH = 50;
  const btnX = (W - btnW) / 2;
  const btnY = H * 0.65;
  if (x >= btnX && x <= btnX + btnW && y >= btnY && y <= btnY + btnH) {
    state.privacyAgreed = true;
    state.showPrivacyModal = false;
    try {
      tt.setStorageSync('privacy_agreed', 'yes');
    } catch (e) {}
    console.log('[隐私] 用户已同意协议');
  }
  // 「不同意」按钮：退出游戏
  const btnY2 = btnY + btnH + 15;
  if (x >= btnX && x <= btnX + btnW && y >= btnY2 && y <= btnY2 + btnH) {
    console.log('[隐私] 用户拒绝协议，退出游戏');
    tt.exitMiniProgram({
      success: () => console.log('[隐私] 退出成功'),
      fail: (e) => console.log('[隐私] 退出失败', e),
    });
  }
}

function renderPrivacyModal() {
  if (!state.showPrivacyModal) return;
  // 全屏半透明黑罩
  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.fillRect(0, 0, W, H);
  // 居中面板
  const panelW = W - 40, panelH = H * 0.55;
  const panelX = 20, panelY = H * 0.12;
  ctx.fillStyle = '#1a202c';
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.strokeStyle = '#f6e05e';
  ctx.lineWidth = 2;
  ctx.strokeRect(panelX, panelY, panelW, panelH);

  // 标题
  ctx.fillStyle = '#f6e05e';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('隐私保护与未成年人保护提示', W / 2, panelY + 40);

  // 正文
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'left';
  const lines = [
    '1. 本游戏由开发者独立开发，所有游戏数据仅存于',
    '   您的设备本地，不会上传至任何服务器。',
    '',
    '2. 我们不会收集您的姓名、手机号、位置等个人',
    '   身份信息。游戏运行仅使用设备必要的系统能力。',
    '',
    '3. 本游戏适合全年龄段用户。未成年人请在监护人',
    '   陪同下游玩，合理安排游戏时间。',
    '',
    '4. 点击「同意并开始游戏」即表示您已阅读并同意',
    '   上述内容。',
  ];
  let ly = panelY + 80;
  for (const line of lines) {
    ctx.fillText(line, panelX + 20, ly);
    ly += 20;
  }

  // 「同意」按钮
  const btnW = 220, btnH = 50;
  const btnX = (W - btnW) / 2;
  const btnY = H * 0.65;
  ctx.fillStyle = '#f6e05e';
  ctx.fillRect(btnX, btnY, btnW, btnH);
  ctx.fillStyle = '#1a202c';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('同意并开始游戏', W / 2, btnY + 32);

  // 「不同意」按钮
  const btnY2 = btnY + btnH + 15;
  ctx.fillStyle = '#4a5568';
  ctx.fillRect(btnX, btnY2, btnW, btnH);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('不同意退出', W / 2, btnY2 + 32);
  ctx.textAlign = 'left';
}

// 启动：先检查隐私协议，再加载关卡
initPrivacy();
loadLevel(0);
console.log('[启动] M4 关卡版开始运行，画布', W, 'x', H, '，共', levels.length, '关');
loop();
