// ============================================
// 网页版 tt.* 适配层
// 让同一份 game.js 既能在抖音小程序里跑，也能在浏览器里跑
// 原 game.js 一行不改，所有 tt.* 调用在这里被翻译成浏览器 API
// ============================================

(function () {
  if (typeof window === 'undefined') return;

  // ===== 1. 屏幕尺寸：固定 393 x 852（和抖音小游戏竖屏一致）=====
  var DESIGN_W = 393;
  var DESIGN_H = 852;

  // ===== 2. 创建主画布（挂到 DOM 里）=====
  var mainCanvas = document.createElement('canvas');
  mainCanvas.width = DESIGN_W;
  mainCanvas.height = DESIGN_H;
  // 样式：自适应屏幕宽度，保持竖屏比例居中
  mainCanvas.style.width = '100vw';
  mainCanvas.style.height = 'auto';
  mainCanvas.style.display = 'block';
  mainCanvas.style.touchAction = 'none';   // 关键：禁止浏览器默认滚动手势，交给游戏处理
  mainCanvas.style.background = '#1a2332';
  document.body.appendChild(mainCanvas);

  // 让页面本身不滚动、不缩放
  document.body.style.margin = '0';
  document.body.style.padding = '0';
  document.body.style.background = '#000';
  document.body.style.overflow = 'hidden';

  // ===== 工具：把浏览器触摸事件的 clientX/Y 换算成游戏画布逻辑坐标 =====
  function toGamePoint(clientX, clientY) {
    var rect = mainCanvas.getBoundingClientRect();
    // 画布显示宽度 = rect.width，逻辑宽度 = DESIGN_W
    var scaleX = DESIGN_W / rect.width;
    // 高度按同样比例（因为 width:100vw;height:auto 保持比例）
    var scaleY = DESIGN_H / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  // ===== 3. 组装 tt 对象 =====
  var tt = {};

  // --- 3.1 createCanvas：返回主画布 ---
  tt.createCanvas = function () {
    return mainCanvas;
  };

  // --- 3.2 createImage：返回 HTMLImageElement，行为和 tt 一致（设 src 自动加载）---
  tt.createImage = function () {
    var img = new Image();
    img.onload = null;
    img.onerror = null;
    return img;
  };

  // --- 3.3 createInnerAudioContext：用 HTMLAudioElement 模拟 ---
  // 注意：需要浏览器允许自动播放，首次用户手势后才能出声
  tt.createInnerAudioContext = function () {
    var audio = new Audio();
    audio.autoplay = false;
    return {
      _audio: audio,
      set src(v) { audio.src = v; },
      get src() { return audio.src; },
      set volume(v) { audio.volume = v; },
      get volume() { return audio.volume; },
      set autoplay(v) { /* 浏览器不允许自动播放，忽略 */ },
      play: function () {
        // 包裹一层 catch，防止被浏览器自动播放策略拒绝时抛错
        var p = audio.play();
        if (p && p.catch) p.catch(function (e) {
          console.log('[音效] 播放被浏览器拦截（需要用户先点一下页面）:', e);
        });
      },
      stop: function () {
        audio.pause();
      },
      seek: function (t) {
        try { audio.currentTime = t; } catch (e) {}
      },
      destroy: function () {
        audio.pause();
        audio.src = '';
      },
    };
  };

  // --- 3.4 触摸事件：浏览器 touchstart / touchmove / touchend ---
  var touchStartCb = null;
  var touchMoveCb = null;
  var touchEndCb = null;

  function buildTouchEvent(type) {
    var ev = {
      type: type,
      touches: [],
      changedTouches: [],
    };
    return ev;
  }

  // 统一把浏览器事件转成 game.js 期待的格式 { touches: [{clientX, clientY}] }
  function makeTouches(touchList) {
    var arr = [];
    for (var i = 0; i < touchList.length; i++) {
      var pt = toGamePoint(touchList[i].clientX, touchList[i].clientY);
      arr.push({ clientX: pt.x, clientY: pt.y });
    }
    return arr;
  }

  // 同时支持鼠标（方便电脑上调试）
  function makeMouseEvent(clientX, clientY) {
    var pt = toGamePoint(clientX, clientY);
    return [{ clientX: pt.x, clientY: pt.y }];
  }

  mainCanvas.addEventListener('touchstart', function (e) {
    e.preventDefault();
    if (touchStartCb) touchStartCb({ touches: makeTouches(e.touches) });
  }, { passive: false });

  mainCanvas.addEventListener('touchmove', function (e) {
    e.preventDefault();
    if (touchMoveCb) touchMoveCb({ touches: makeTouches(e.touches) });
  }, { passive: false });

  mainCanvas.addEventListener('touchend', function (e) {
    e.preventDefault();
    if (touchEndCb) touchEndCb({ touches: makeTouches(e.changedTouches) });
  }, { passive: false });

  // 鼠标支持（PC 调试用）
  mainCanvas.addEventListener('mousedown', function (e) {
    if (touchStartCb) touchStartCb({ touches: makeMouseEvent(e.clientX, e.clientY) });
  });
  mainCanvas.addEventListener('mousemove', function (e) {
    if (touchMoveCb && e.buttons === 1) {
      touchMoveCb({ touches: makeMouseEvent(e.clientX, e.clientY) });
    }
  });
  mainCanvas.addEventListener('mouseup', function (e) {
    if (touchEndCb) touchEndCb({ touches: makeMouseEvent(e.clientX, e.clientY) });
  });

  tt.onTouchStart = function (cb) { touchStartCb = cb; };
  tt.onTouchMove = function (cb) { touchMoveCb = cb; };
  tt.onTouchEnd = function (cb) { touchEndCb = cb; };

  // --- 3.5 本地存储：用 localStorage 替换 ---
  tt.getStorageSync = function (key) {
    try {
      var v = localStorage.getItem('tzf_' + key);
      return v === null ? '' : v;
    } catch (e) {
      return '';
    }
  };
  tt.setStorageSync = function (key, value) {
    try {
      localStorage.setItem('tzf_' + key, String(value));
    } catch (e) {}
  };

  // --- 3.6 exitMiniProgram：浏览器没有"退出小程序"概念，就关闭当前标签页 ---
  tt.exitMiniProgram = function (opts) {
    console.log('[退出] 浏览器环境，尝试关闭当前页面');
    try {
      window.close();
    } catch (e) {}
    // 有些浏览器禁止 window.close，就给个提示
    if (opts && opts.fail) opts.fail({ errMsg: '浏览器环境，请手动关闭标签页' });
  };

  // --- 3.7 navigateToScene：浏览器没有抖音侧边栏，提示一下 ---
  tt.navigateToScene = function (opts) {
    console.log('[侧边栏] 网页版无抖音侧边栏能力，忽略');
    if (opts && opts.fail) {
      opts.fail({ errMsg: '网页版不支持跳转抖音侧边栏' });
    }
  };

  // ===== 4. 挂到全局 =====
  window.tt = tt;

  console.log('[适配层] 网页版 tt.* 已注入，画布尺寸', DESIGN_W, 'x', DESIGN_H);
})();
