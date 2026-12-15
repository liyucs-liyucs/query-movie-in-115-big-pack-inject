// ==UserScript==
// @name         115大包索引 - 打开即定位 / 就地转存
// @namespace    115ed-local
// @version      0.10
// @description  #/mfind 分享页自动定位；#/msave 就地转存在 115.com 主站用同源fetch执行。保存位置是目录浏览器：按目录名点选，不用手填CID。v0.10 目录级「转存整个目录」：按 dirpath 逐层 snap 定位目录 cid，把目录 cid 作为 file_id 整目录转存（保留子目录结构），不再只转最大文件；定位失败回退目录名搜索。文件级仍用索引 fid 直传。参数走 query __mfsave。探测模式：#/mfindprobe。
// @author       网上小虫
// @match        *://115cdn.com/s/*
// @match        *://115.com/s/*
// @match        *://www.115.com/s/*
// @match        *://115.com/*
// @match        *://www.115.com/*
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      webapi.115.com
// @connect      115.com
// @connect      www.115.com
// @connect      my.115.com
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  var TAG = '[115大包索引]';
  // API 基础地址必须在任何 saveMode 分支之前赋值：下方第 120 行命中 __mfsave 就立即
  // 跳转进转存流程，若把赋值写在后面，var 只提升声明不提升赋值，API_BASE 会是 undefined，
  // 拼出 /undefined/share/receive 导致 404。此处置顶 + 请求处兜底，双保险。
  var API_BASE = 'https://webapi.115.com';
  var HASH_RE = /#\/mfind\/(.*)$/;
  var SAVE_RE = /#\/msave\/(.*)$/;
  var m = location.hash.match(HASH_RE);
  var sm = location.hash.match(SAVE_RE);
  // 转存参数优先从 query __mfsave 读（115 主站 SPA 可能清理 hash）
  var SAVE_RAW = '';
  try {
    var qs = new URLSearchParams(location.search).get('__mfsave');
    if (qs) SAVE_RAW = qs;  // URLSearchParams 已解码一次
  } catch (e) {}
  if (!SAVE_RAW && sm) SAVE_RAW = sm[1];
  var probe = /#\/mfindprobe/.test(location.hash);
  var KW = '';
  if (m) { try { KW = decodeURIComponent(m[1]); } catch (e) { KW = m[1]; } }

  function log() {
    var args = Array.prototype.slice.call(arguments);
    console.log.apply(console, [TAG].concat(args));
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  // ---------- 浮层提示 ----------
  var box = null;
  function panel(html, ms) {
    if (!box) {
      box = document.createElement('div');
      box.style.cssText = 'position:fixed;z-index:2147483647;right:18px;top:18px;max-width:460px;' +
        'background:#fff;border:1px solid #fed7aa;border-left:5px solid #ea580c;border-radius:10px;' +
        'padding:12px 16px;box-shadow:0 6px 24px rgba(0,0,0,.18);font:13px/1.6 "Microsoft YaHei",sans-serif;color:#1f2937';
      document.body.appendChild(box);
    }
    box.innerHTML = html;
    if (ms) setTimeout(function () { if (box) { box.remove(); box = null; } }, ms);
  }
  function copyText(t) {
    try { GM_setClipboard(t, 'text'); }
    catch (e) {
      try {
        var ta = document.createElement('textarea'); ta.value = t;
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      } catch (e2) {}
    }
  }

  // ---------- 探测模式：导出页面元素结构 ----------
  function visible(el) {
    if (!el) return false;
    var r = el.getClientRects && el.getClientRects();
    return !!(r && r.length) || el.offsetParent !== null;
  }
  function brief(el) {
    try {
      var s = el.outerHTML || '';
      if (s.length > 320) s = s.slice(0, 320) + '…';
      return s.replace(/\s+/g, ' ');
    } catch (e) { return String(el); }
  }
  function probeMode() {
    var inputs = [], btns = [], eds = [];
    document.querySelectorAll('input,textarea,[contenteditable="true"]').forEach(function (el, i) {
      if (!visible(el)) return;
      var d = { i: i, tag: el.tagName, type: el.getAttribute('type') || '',
                id: el.id || '', cls: (el.className || '').toString().slice(0, 120),
                ph: el.getAttribute('placeholder') || '', name: el.getAttribute('name') || '',
                aria: el.getAttribute('aria-label') || '', html: brief(el) };
      if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') eds.push(d);
      else inputs.push(d);
    });
    document.querySelectorAll('button,a,[role="button"],div[class*="btn"],span[class*="btn"]').forEach(function (el, i) {
      if (!visible(el)) return;
      var t = (el.textContent || '').trim().slice(0, 60);
      if (!t && !el.getAttribute('title')) return;
      btns.push({ i: i, tag: el.tagName, text: t, id: el.id || '',
                  cls: (el.className || '').toString().slice(0, 120),
                  title: el.getAttribute('title') || '', html: brief(el) });
    });
    var out = { url: location.href, title: document.title,
                inputs: inputs, editables: eds, buttons: btns };
    var txt = JSON.stringify(out, null, 2);
    console.log(TAG + ' 探测结果：', out);
    panel('<b>探测模式：已导出页面结构</b><br>按 F12 打开控制台，复制以 ' + TAG + ' 开头的 JSON；' +
          '或点下面按钮复制全部。<br><button id="__copyprobe" style="margin-top:8px;padding:5px 12px;' +
          'background:#ea580c;color:#fff;border:0;border-radius:6px;cursor:pointer">复制探测结果</button>');
    var cb = document.getElementById('__copyprobe');
    if (cb) cb.onclick = function () { copyText(txt); this.textContent = '已复制 ✓'; };
    return true;
  }

  if (probe) { probeMode(); return; }
  if (SAVE_RAW) { saveMode(SAVE_RAW); return; }
  if (!KW) return; // 没有关键词，不做任何自动化

  log('准备定位，关键词：', KW);

  var PASSWORD = '';
  try { PASSWORD = new URLSearchParams(location.search).get('password') || ''; } catch (e) {}
  if (PASSWORD) log('已从链接读取访问码，长度', PASSWORD.length);

  // ---------- 通用工具 ----------
  function pick(sels) {
    for (var i = 0; i < sels.length; i++) {
      var list;
      try { list = document.querySelectorAll(sels[i]); } catch (e) { continue; }
      for (var j = 0; j < list.length; j++) if (visible(list[j])) return list[j];
    }
    return null;
  }
  function pickByText(sel, words) {
    var list;
    try { list = document.querySelectorAll(sel); } catch (e) { return null; }
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (!visible(el)) continue;
      var t = ((el.textContent || '') + ' ' + (el.value || '') + ' ' + (el.getAttribute('title') || '')).trim();
      for (var k = 0; k < words.length; k++) if (t.indexOf(words[k]) >= 0) return el;
    }
    return null;
  }
  function setVal(el, v) {
    try {
      var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var setter = Object.getOwnPropertyDescriptor(proto, 'value') && Object.getOwnPropertyDescriptor(proto, 'value').set;
      if (setter) setter.call(el, v); else el.value = v;
    } catch (e) { el.value = v; }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function pressEnter(el) {
    ['keydown', 'keypress', 'keyup'].forEach(function (type) {
      var ev;
      try { ev = new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }); }
      catch (e) { ev = document.createEvent('Event'); ev.initEvent(type, true, true); ev.keyCode = 13; ev.which = 13; }
      el.dispatchEvent(ev);
    });
  }
  function clearHash() {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }

  var PWD_SELS = [
    'input[type="password"]',
    'input[placeholder*="提取码"]', 'input[placeholder*="访问码"]',
    'input[placeholder*="密码"]', 'input[name*="password"]',
    'input[autocomplete="current-password"]'
  ];
  var PWD_BTN_WORDS = ['确定', '确认', '提交', '打开', '访问', '提取', '查看', '进入', '登 录'];
  var SEARCH_SELS = [
    'input[placeholder*="搜索"]', 'input[placeholder*="查找"]',
    'input[placeholder*="文件名"]', 'input[type="search"]',
    'input[class*="search" i]', 'input[id*="search" i]',
    '.search input', '.search-box input', '[class*="search"] input'
  ];
  var SEARCH_OPEN_WORDS = ['搜索', '查找'];
  var INPUT_SELS = 'input,textarea,[contenteditable="true"]';

  var ticks = 0, MAX = 200;          // 400ms * 200 = 80 秒
  var pwdDone = false, pwdTries = 0, searchOpenTries = 0, entered = false;
  var timer = setInterval(tick, 400);

  function tick() {
    ticks++;
    if (ticks > MAX) { finishFail('超时未找到搜索框，已停在分享页，请手动搜索'); return; }

    // 阶段一：填访问码并确认
    if (!pwdDone && PASSWORD) {
      var p = pick(PWD_SELS);
      if (p) {
        if (String(p.value || '') !== PASSWORD) { setVal(p, PASSWORD); log('已填入访问码'); }
        var btn = pickByText('button,input[type="button"],input[type="submit"],a,[role="button"]', PWD_BTN_WORDS);
        if (btn && pwdTries >= 1) { btn.click(); pwdDone = true; log('已点击确认按钮'); }
        else pwdTries++;
        return;
      }
    }

    // 阶段二：找到搜索框，填入关键词并回车
    var s = pick(SEARCH_SELS);
    if (!s) {
      // 兼容"点搜索图标才出现输入框"的页面
      if (searchOpenTries < 3) {
        var op = pickByText('button,a,[role="button"],span[class*="icon"],i[class*="icon"]', SEARCH_OPEN_WORDS);
        if (op && op !== s) { op.click(); searchOpenTries++; log('已点击搜索入口，等待输入框出现'); }
      }
      // 兜底：任意可见的文本输入框，且其 placeholder 空或含搜索语义
      var all = document.querySelectorAll(INPUT_SELS);
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        if (!visible(el) || el.type === 'password') continue;
        var ph = el.getAttribute('placeholder') || '';
        if (!ph || /搜索|查找|文件名|关键词|名称/.test(ph)) { s = el; break; }
      }
    }
    if (s) {
      if (!entered) {
        setVal(s, KW);
        log('已填入关键词：', KW);
        entered = true;
        setTimeout(function () { pressEnter(s); log('已模拟回车'); }, 600);
        setTimeout(function () {
          clearHash();
          panel('<b>已定位到「' + KW.replace(/</g, '&lt;') + '」</b><br>如页面未自动筛选，请手动点一下搜索框里的搜索按钮。', 5000);
          clearInterval(timer);
        }, 1600);
      }
      return;
    }
  }

  function finishFail(msg) {
    clearInterval(timer);
    log(msg);
    panel('<b>自动定位未完成</b><br>' + msg + '<br>关键词：<b>' + KW.replace(/</g, '&lt;') +
          '</b>　<button id="__copykw" style="margin-top:8px;padding:5px 12px;background:#ea580c;' +
          'color:#fff;border:0;border-radius:6px;cursor:pointer">复制关键词</button>');
    var b = document.getElementById('__copykw');
    if (b) b.onclick = function () { copyText(KW); this.textContent = '已复制 ✓'; };
  }

  // ==================== 就地转存模式（#/msave） ====================
  // 设计要点：先探测 115 登录态；未登录直接给提醒并停止；已登录才用
  // share/snap 定位目标目录/文件，确认后调用 share/receive 就地转存。
  // 全程复用浏览器已登录会话（同源 Cookie，含 HttpOnly），不落地 Cookie。

  // 解析响应文本为 JSON（兼容多个油猴版本的 response/responseText 差异）
  function parseResp(r) {
    var j = null;
    var raw = (typeof r.responseText === 'string') ? r.responseText : '';
    if (r.response && typeof r.response === 'object') j = r.response;
    else {
      var txt = raw || (typeof r.response === 'string' ? r.response : '');
      try { j = JSON.parse(txt); } catch (e) { j = null; }
    }
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: j, raw: raw };
  }

  // 请求策略：优先页面内 fetch（同站，自动带 Cookie，避免 GM_xmlhttpRequest 跨域 404）；
  // fetch 被 CORS 拦或网络失败时，回退到 GM_xmlhttpRequest。
  function gmRequest(opt) {
    var method = opt.method || 'GET', url = opt.url, body = opt.data || undefined;
    var wantCred = opt.credentials !== false;
    // 防御：URL 必须是绝对地址，否则会打到当前域的 /undefined/... 而 404
    if (!/^https?:\/\//i.test(String(url))) log('警告：请求URL非绝对地址', url);

    function viaFetch() {
      return new Promise(function (resolve) {
        if (typeof fetch !== 'function') { resolve(null); return; }
        // 不要手动设 Referer：它是 forbidden header，浏览器会忽略；页面在 115.com 时
        // 自动带的 Referer 本就符合要求。手动设置反而在部分浏览器触发异常。
        var init = { method: method, credentials: wantCred ? 'include' : 'omit',
          headers: { 'Accept': 'application/json, text/plain, */*' } };
        if (body) { init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; init.body = body; }
        var done = false;
        var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, opt.timeout || 20000);
        fetch(url, init).then(function (resp) {
          return resp.text().then(function (txt) {
            if (done) return; done = true; clearTimeout(timer);
            var j = null; try { j = JSON.parse(txt); } catch (e) {}
            // fetch 成功拿到响应（含 404 等），直接返回，不再回退
            resolve({ ok: resp.ok, status: resp.status, json: j, raw: txt, via: 'fetch' });
          });
        }).catch(function () {
          if (done) return; done = true; clearTimeout(timer);
          resolve(null); // CORS/网络失败 → 回退 GM
        });
      });
    }

    function viaGM() {
      return new Promise(function (resolve) {
        if (typeof GM_xmlhttpRequest !== 'function') {
          resolve({ ok: false, status: 0, error: 'GM_xmlhttpRequest 不可用', json: null, raw: '', via: 'none' });
          return;
        }
        try {
          GM_xmlhttpRequest({
            method: method, url: url, headers: opt.headers || {}, data: body,
            timeout: opt.timeout || 20000, withCredentials: wantCred,
            onload: function (r) { var x = parseResp(r); x.via = 'gm'; resolve(x); },
            onerror: function (r) { resolve({ ok: false, status: r && r.status, error: '网络错误', json: null, raw: '', via: 'gm' }); },
            ontimeout: function () { resolve({ ok: false, status: 0, error: '请求超时', json: null, raw: '', via: 'gm' }); }
          });
        } catch (e) { resolve({ ok: false, status: 0, error: String(e), json: null, raw: '', via: 'gm' }); }
      });
    }

    return viaFetch().then(function (r) { return r || viaGM(); });
  }

  function apiGet(path, opt) {
    opt = opt || {};
    return gmRequest({ url: (API_BASE || 'https://webapi.115.com') + path,
      headers: opt.headers || { 'Referer': 'https://115.com/', 'Accept': 'application/json' },
      credentials: opt.credentials });
  }
  function apiPost(path, params) {
    var body = Object.keys(params).map(function (k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
    }).join('&');
    return gmRequest({
      method: 'POST', url: (API_BASE || 'https://webapi.115.com') + path, data: body,
      headers: { 'Referer': 'https://115.com/',
        'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' }
    });
  }

  // 从 Cookie 读 UID（仅非 HttpOnly 时可读；页面需位于 .115.com 域才读得到）
  function cookieUid() {
    try {
      var m = document.cookie.match(/(?:^|;\s*)UID=([^;]+)/);
      if (m) {
        var v = decodeURIComponent(m[1]);
        if (v && v !== '0' && v !== 'undefined' && v !== 'null') return v;
      }
    } catch (e) {}
    return '';
  }

  // DOM 判据：已登录的 115 页面通常有头像/昵称/退出登录等元素
  function domLoggedIn() {
    var sels = ['[class*="avatar" i]', '[class*="user-info" i]', '[class*="userinfo" i]',
      '[class*="head-portrait" i]', '[class*="logout" i]', '[title*="退出登录"]',
      'a[href*="/user/"]', '[class*="vip" i]'];
    for (var i = 0; i < sels.length; i++) {
      try {
        var els = document.querySelectorAll(sels[i]);
        for (var j = 0; j < els.length; j++) {
          if (visible(els[j])) return sels[i];
        }
      } catch (e) {}
    }
    return '';
  }

  // 登录探测：三路判据，任一成立即视为已登录
  //   1) my.115.com 专用状态接口 state===true（业界 115 油猴通用做法）
  //   2) webapi/files 返回成功态或有数据
  //   3) 页面 DOM 出现已登录标志 / Cookie UID
  function probeLogin() {
    var uid = cookieUid();
    var domHit = domLoggedIn();
    var diag = { host: location.host, cookieUID: uid || '(读不到)', domHit: domHit || '(无)' };

    // 判据 A/B：DOM 或 Cookie
    if (domHit) { log('登录检测=DOM', domHit); return Promise.resolve({ logged: true, uid: uid, how: 'dom', diag: diag }); }
    if (uid) { log('登录检测=Cookie', uid); return Promise.resolve({ logged: true, uid: uid, how: 'cookie', diag: diag }); }

    // 判据 C：my.115.com 专用状态接口
    return gmRequest({ url: 'https://my.115.com/?ct=guide&ac=status' }).then(function (r) {
      var j = r.json || {};
      diag.myStatus = { ok: r.ok, status: r.status, state: j.state, raw: String(r.raw || '').slice(0, 120) };
      var okStatus = (j.state === true || j.state === 1 || j.state === '1');
      if (r.ok && okStatus) { log('登录检测=my/status', j); return { logged: true, uid: '', how: 'my-status', diag: diag }; }

      // 判据 D：webapi/files 兜底
      return gmRequest({ url: (API_BASE || 'https://webapi.115.com') + '/files?aid=1&cid=0&offset=0&limit=1&show_dir=1' }).then(function (r2) {
        var j2 = r2.json || {};
        var hasData = !!(j2.data && typeof j2.data === 'object');
        var okState = (j2.state === true || j2.state === 1 || j2.state === '1');
        diag.files = { ok: r2.ok, status: r2.status, state: j2.state, hasData: hasData,
          raw: String(r2.raw || '').slice(0, 120) };
        log('登录检测诊断', diag);
        if (r2.ok && (okState || hasData)) return { logged: true, uid: '', how: 'files', diag: diag };
        return { logged: false, error: j2.error || j2.msg || '', uid: '', diag: diag };
      });
    }).catch(function (e) {
      log('登录检测异常', e);
      return { logged: false, error: e.message || String(e), diag: diag };
    });
  }

  function snapList(code, receive, cid) {
    var q = 'share_code=' + encodeURIComponent(code) +
            '&receive_code=' + encodeURIComponent(receive || '') +
            '&cid=' + encodeURIComponent(String(cid)) +
            '&offset=0&limit=1000';
    // 转存现在从 115.com 主站发起（分享页会跳 115cdn 导致跨域 404）。
    // snap 用主站 Referer、同站请求；带不带 Cookie 都不影响游客接口。
    var headers = {
      'Accept': 'application/json, text/plain, */*',
      'Referer': 'https://115.com/'
    };
    return apiGet('/share/snap?' + q, { headers: headers, credentials: false }).then(function (r) {
      var j = r.json || {};
      var d = j.data;
      if (!r.ok || !d || !j.state) {
        log('snap 读取失败诊断', { httpOk: r.ok, status: r.status, state: j.state,
          error: j.error || j.msg, raw: String(r.raw || '').slice(0, 300) });
        throw new Error((j.error || j.msg) || r.error || ('读取分享目录失败 HTTP ' + r.status));
      }
      var share = d.shareinfo || {};
      var forbid = String(share.forbid_reason || '');
      if (/过期|失效|删除|取消|不存在|违规|封禁/.test(forbid)) throw new Error('分享已失效：' + forbid);
      return d;
    });
  }

  function normName(s) { return String(s || '').toLowerCase().replace(/[\s._\-]+/g, ''); }
  function fmtBytes(n) {
    n = Number(n || 0); var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i === 0 ? Math.round(n) : n.toFixed(2)) + u[i];
  }

  // 广度优先定位：命中即返回（浅层优先），带节流避免风控
  function locateInShare(code, receive, keyword, cb) {
    var queue = [{ cid: '0', path: [] }];
    var scanned = 0, MAX_DIRS = 300, kw = normName(keyword), best = null;
    function step() {
      if (!queue.length || scanned >= MAX_DIRS) { cb(best); return; }
      var cur = queue.shift();
      snapList(code, receive, cur.cid).then(function (d) {
        scanned++;
        var list = d.list || [];
        for (var i = 0; i < list.length; i++) {
          var it = list[i], name = it.n || '', isDir = !('fid' in it);
          var id = isDir ? String(it.cid) : String(it.fid);
          if (kw && normName(name).indexOf(kw) >= 0) {
            var score = normName(name) === kw ? 2 : 1;
            if (!best || score > best.score || (score === best.score && isDir && !best.isDir)) {
              best = { id: id, name: name, isDir: isDir, score: score,
                       size: it.s || 0, path: cur.path.concat(name) };
            }
          }
          if (isDir && it.cid != null) queue.push({ cid: String(it.cid), path: cur.path.concat(name) });
        }
        if (best) { cb(best); return; }   // 浅层命中即停，避免全包遍历
        setTimeout(step, 120);
      }).catch(function (e) { cb({ error: e.message || String(e) }); });
    }
    step();
  }

  // 按完整层级路径逐层定位目录 cid：用于「转存整个目录」
  // names = ['刮削完电影','4KREMUX 电影']，从分享根 cid=0 一层层下钻。
  // snap 里目录项有 cid、无 fid；名字用 normName 归一后精确比较（空格/点/下划线/连字符等价）。
  function locateDirCid(code, receive, names, cb) {
    var cid = '0', i = 0;
    function next() {
      if (i >= names.length) { cb({ id: cid, path: names }); return; }
      var want = normName(names[i]);
      snapList(code, receive, cid).then(function (d) {
        var list = d.list || [];
        var found = null;
        for (var k = 0; k < list.length; k++) {
          var it = list[k];
          if (!('fid' in it) && it.cid != null && normName(it.n || it.name || '') === want) {
            found = it; break;
          }
        }
        if (!found) { cb({ error: '未找到目录「' + names[i] + '」（第 ' + (i + 1) + ' 层，当前目录共 ' + list.length + ' 项）' }); return; }
        cid = String(found.cid); i++;
        setTimeout(next, 120); // 轻微节流，避免触发风控
      }).catch(function (e) { cb({ error: e.message || String(e) }); });
    }
    next();
  }

  function saveMode(raw) {
    var payload;
    try { payload = JSON.parse(decodeURIComponent(raw)); }
    catch (e) { panel('<b>转存参数解析失败</b><br>' + esc(e)); return; }
    var code = payload.c || '', receive = payload.r || '', keyword = payload.k || '';
    var title = payload.t || '', directFid = String(payload.f || '');
    var dirPath = Array.isArray(payload.dp) ? payload.dp : [];
    // 目的地：优先用记忆的目标 cid，其次 URL 传参，默认 0（根目录）
    var savedCid = '';
    try { savedCid = GM_getValue('target_cid', '') || ''; } catch (e) {}
    var targetCid = savedCid || payload.d || '0';
    if (!code) { panel('<b>缺少分享码，无法转存</b>'); return; }
    log('msave 参数', payload, '目标cid=', targetCid);

    // 登录检测只用于显示状态，不拦截——转存接口自身会校验登录态
    panel('<b>正在检测 115 登录状态…</b>');
    probeLogin().then(function (login) {
      doSaveFlow(login);
    }).catch(function (e) {
      doSaveFlow({ logged: false, uid: '', error: e.message || String(e) });
    });

    function doSaveFlow(login) {
      var uid = login.uid || '';
      var loginTag = login.logged
        ? ' <span style="color:#16a34a">（已检测到登录' + (uid ? ' UID ' + esc(uid) : '') + '）</span>'
        : ' <span style="color:#d97706">（未自动检测到登录，可继续尝试）</span>';
      log('进入转存流程，登录状态=', login.logged, 'UID=', uid || '(未取得)',
        '目录路径=', dirPath.length ? dirPath.join('/') : '(无)', '直传fid=', directFid || '(无)');

      // 目录级主路径：有完整层级路径时，逐层 snap 定位目录 cid，
      // 把目录 cid 作为 file_id 转存整个目录（保留子目录结构），而非只转最大的文件。
      if (dirPath.length) {
        panel('<b>正在定位整个目录「' + esc(dirPath.join(' / ')) + '」…</b>' + loginTag);
        locateDirCid(code, receive, dirPath, function (res) {
          if (res && res.id) {
            log('整目录定位成功，目录cid=', res.id, '路径=', dirPath.join('/'));
            showConfirm(code, receive, title || dirPath[dirPath.length - 1] || '整个目录',
              '整个目录「' + dirPath.join(' / ') + '」 · cid ' + res.id,
              [res.id], targetCid, login);
          } else {
            // 目录名对不上（改名/特殊字符）时回退：按目录名在分享里搜索定位
            log('整目录逐层定位失败，回退关键词搜索', (res && res.error) || '');
            panel('<b>目录精确匹配失败</b>（' + esc((res && res.error) || '') +
              '）<br>改用目录名搜索定位…' + loginTag);
            locateInShare(code, receive, keyword, function (r2) {
              if (!r2) { panel('<b>未在分享中找到目录</b>「' + esc(keyword) + '」<br>可改用具体文件转存。'); return; }
              if (r2.error) { panel('<b>定位失败</b><br>' + esc(r2.error)); return; }
              showConfirm(code, receive, r2.name,
                (r2.isDir ? '目录（搜索定位）' : '文件') + ' · ' + fmtBytes(r2.size),
                [r2.id], targetCid, login);
            });
          }
        });
        return;
      }

      // 文件级主路径：索引已带 fid，直接用它转存，完全跳过 snap
      if (directFid) {
        log('使用索引fid直接转存，跳过snap', directFid);
        showConfirm(code, receive, title || keyword || '选中文件',
          '索引文件 · fid ' + directFid, [directFid], targetCid, login);
        return;
      }

      panel('<b>正在定位「' + esc(keyword || title || '整个大包') + '」…</b>' + loginTag);
      if (!keyword) {
        // 整包转存：根目录所有顶层条目的 id
        snapList(code, receive, '0').then(function (d) {
          var list = d.list || [];
          var ids = list.map(function (it) { return ('fid' in it) ? String(it.fid) : String(it.cid); });
          if (!ids.length) { panel('<b>分享根目录为空</b>'); return; }
          showConfirm(code, receive, title || (d.shareinfo && d.shareinfo.title) || '整个大包',
            ids.length + ' 个顶层条目', ids, targetCid, login);
        }).catch(function (e) { panel('<b>读取分享失败</b><br>' + esc(e.message || String(e))); });
        return;
      }
      locateInShare(code, receive, keyword, function (res) {
        if (!res) { panel('<b>未在分享中找到</b>「' + esc(keyword) + '」<br>可改用整包转存或手动打开。'); return; }
        if (res.error) { panel('<b>定位失败</b><br>' + esc(res.error)); return; }
        showConfirm(code, receive, res.name,
          (res.isDir ? '文件夹' : '文件') + ' · ' + fmtBytes(res.size),
          [res.id], targetCid, login);
      });
    }
  }

  function showConfirm(code, receive, name, desc, ids, targetCid, login) {
    var uid = login.uid || '';
    var loginBanner = login.logged
      ? '<div style="background:#ecfdf5;color:#047857;border-radius:6px;padding:5px 9px;margin-bottom:8px">' +
        '✓ 已检测到登录' + (uid ? '（UID ' + esc(uid) + '）' : '') + '</div>'
      : '<div style="background:#fffbeb;color:#b45309;border-radius:6px;padding:5px 9px;margin-bottom:8px">' +
        '⚠ 未自动检测到登录状态（how: ' + esc(login.how || (login.diag && login.diag.domHit) || 'none') +
        '）。若你已登录可直接转存，接口会校验；若失败请先打开 115.com 登录。' +
        '<a href="https://115.com/" target="_blank" rel="noopener" style="margin-left:6px">打开115 ↗</a></div>';

    // 保存位置：默认根目录；目录浏览器按"目录名"选取，CID 只是底层值，用户无需知道。
    var chosenCid = String(targetCid || '0');
    var chosenPath = chosenCid === '0' ? '我的网盘（根目录）' : ('目录 ' + chosenCid);
    var crumbs = [{ cid: '0', name: '我的网盘' }];

    panel(loginBanner + '<b>准备转存</b><br>' +
      '目标：<b>' + esc(name) + '</b><br>' +
      '内容：' + esc(desc) + '<br>' +
      '<div style="border:1px solid #e5e7eb;border-radius:8px;padding:8px;margin:8px 0;background:#fafafa">' +
        '<div style="font-size:12px;color:#6b7280;margin-bottom:4px">保存位置：点文件夹名进入子目录，点「选这里」指定</div>' +
        '<div id="__dircrumb" style="font-size:12px;margin-bottom:6px"></div>' +
        '<div id="__dirlist" style="max-height:170px;overflow:auto;font-size:12px;line-height:1.95">' +
          '正在读取你的网盘目录…</div>' +
        '<div style="margin-top:6px">' +
          '<button id="__dirup" style="padding:2px 9px;font-size:12px;background:#f3f4f6;color:#374151;' +
          'border:1px solid #d1d5db;border-radius:5px;cursor:pointer">← 上级</button> ' +
          '<button id="__dirhere" style="padding:2px 9px;font-size:12px;background:#dcfce7;color:#166534;' +
          'border:1px solid #86efac;border-radius:5px;cursor:pointer">✓ 存到当前目录</button>' +
        '</div>' +
        '<details style="margin-top:6px"><summary style="cursor:pointer;color:#6b7280;font-size:12px">' +
          '手动填 CID（高级，已知目录 ID 时可直接填）</summary>' +
          '<div style="margin-top:4px"><input id="__cid" type="text" value="' + esc(chosenCid) + '" ' +
          'style="width:150px;padding:3px 6px;border:1px solid #d1d5db;border-radius:5px;font:12px monospace"> ' +
          '<button id="__cidapply" style="padding:2px 9px;font-size:12px;background:#fff;color:#374151;' +
          'border:1px solid #d1d5db;border-radius:5px;cursor:pointer">应用</button></div></details>' +
      '</div>' +
      '<div id="__chosen" style="font-size:12px;color:#047857;margin-bottom:6px"></div>' +
      '<span style="color:#6b7280;font-size:12px">转存会占用你的网盘空间，请确认后继续。</span><br>' +
      '<button id="__savego" style="margin-top:8px;padding:6px 14px;background:#ea580c;color:#fff;' +
      'border:0;border-radius:6px;cursor:pointer">确认转存</button> ' +
      '<button id="__savecancel" style="margin-top:8px;padding:6px 14px;background:#f3f4f6;color:#374151;' +
      'border:1px solid #d1d5db;border-radius:6px;cursor:pointer">取消</button>');

    function curCid() { return crumbs[crumbs.length - 1].cid; }
    function pathOfCrumbs() { return crumbs.map(function (c) { return c.name; }).join(' / '); }
    function updateChosen() {
      var el = document.getElementById('__chosen');
      if (el) el.innerHTML = '将保存到：<b>' + esc(chosenPath) + '</b>';
      var ci = document.getElementById('__cid'); if (ci) ci.value = chosenCid;
    }
    function renderCrumb() {
      var el = document.getElementById('__dircrumb');
      if (!el) return;
      el.innerHTML = crumbs.map(function (c, i) {
        return (i ? ' <span style="color:#9ca3af">/</span> ' : '') +
          '<a href="javascript:;" data-i="' + i + '" class="__crumb" style="color:#2563eb;text-decoration:none">' +
          esc(c.name) + '</a>';
      }).join('');
      Array.prototype.forEach.call(el.querySelectorAll('.__crumb'), function (a) {
        a.onclick = function () {
          var i = parseInt(a.getAttribute('data-i'), 10) || 0;
          crumbs = crumbs.slice(0, i + 1); loadDir(curCid());
        };
      });
    }
    function loadDir(cid) {
      var listEl = document.getElementById('__dirlist');
      if (listEl) listEl.innerHTML = '正在读取目录…';
      // 115 files 接口返回：顶层 data 就是条目数组（不是 data.files！）。
      // 条目字段：cid=目录ID，fid=文件ID，pid=父ID，n=名称，tp=创建时间(不是"folder")。
      // 判据：cid 有值且 fid 为空/0 → 目录；fid 有值 → 文件（文件也可能带 cid，不能只看 cid）。
      apiGet('/files?aid=1&cid=' + encodeURIComponent(cid) + '&offset=0&limit=1000&show_dir=1&o=user_ptime&asc=0&format=json')
        .then(function (r) {
          var j = r.json || {};
          var arr = Array.isArray(j.data) ? j.data
                  : ((j.data && (j.data.files || j.data.list)) || []);
          var dirs = [];
          for (var i = 0; i < arr.length; i++) {
            var it = arr[i];
            var fid = it.fid;
            var hasFid = (fid != null && String(fid) !== '' && String(fid) !== '0');
            var cidv = it.cid;
            var hasCid = (cidv != null && String(cidv) !== '' && String(cidv) !== '0');
            if (!hasFid && hasCid) {
              dirs.push({ cid: String(cidv), name: it.n || it.name || '(未命名目录)' });
            }
          }
          log('目录读取', { cid: cid, items: arr.length, dirs: dirs.length,
            state: j.state, error: j.error || j.msg || '' });
          var el = document.getElementById('__dirlist');
          if (!el) return;
          if (!r.ok || (j.state === false && !arr.length)) {
            el.innerHTML = '<span style="color:#dc2626">读取目录失败' +
              (j.error ? '：' + esc(j.error) : '（HTTP ' + r.status + '）') +
              '<br>可点上方「我的网盘」重试，或用下方手动 CID。</span>';
            renderCrumb(); return;
          }
          if (!dirs.length) {
            el.innerHTML = '<span style="color:#6b7280">（此目录没有子文件夹）</span>';
            renderCrumb(); return;
          }
          el.innerHTML = dirs.map(function (d, idx) {
            return '<div style="display:flex;align-items:center;gap:6px;padding:1px 0">' +
              '<a href="javascript:;" data-idx="' + idx + '" class="__direnter" ' +
              'style="color:#2563eb;text-decoration:none;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
              '📁 ' + esc(d.name) + '</a>' +
              '<button data-idx="' + idx + '" class="__dirpick" style="padding:1px 7px;font-size:11px;' +
              'background:#fff;border:1px solid #a7f3d0;color:#047857;border-radius:5px;cursor:pointer">选这里</button>' +
              '</div>';
          }).join('');
          Array.prototype.forEach.call(el.querySelectorAll('.__direnter'), function (a) {
            a.onclick = function () {
              var d = dirs[parseInt(a.getAttribute('data-idx'), 10) || 0];
              crumbs.push({ cid: d.cid, name: d.name }); loadDir(d.cid);
            };
          });
          Array.prototype.forEach.call(el.querySelectorAll('.__dirpick'), function (b) {
            b.onclick = function () {
              var d = dirs[parseInt(b.getAttribute('data-idx'), 10) || 0];
              chosenCid = d.cid; chosenPath = pathOfCrumbs() + ' / ' + d.name; updateChosen();
            };
          });
          renderCrumb();
        }).catch(function (e) {
          var el = document.getElementById('__dirlist');
          if (el) el.innerHTML = '<span style="color:#dc2626">读取目录异常：' +
            esc(e.message || String(e)) + '</span>';
          renderCrumb();
        });
    }

    // 若记忆的 CID 不是根目录，尝试把它作为起点（读失败可点面包屑回根目录）
    if (chosenCid !== '0') crumbs.push({ cid: chosenCid, name: '目录 ' + chosenCid });
    updateChosen();
    loadDir(curCid());

    var upBtn = document.getElementById('__dirup'), hereBtn = document.getElementById('__dirhere'),
        cidApply = document.getElementById('__cidapply'),
        go = document.getElementById('__savego'), cancel = document.getElementById('__savecancel');
    if (upBtn) upBtn.onclick = function () {
      if (crumbs.length > 1) { crumbs = crumbs.slice(0, -1); loadDir(curCid()); }
    };
    if (hereBtn) hereBtn.onclick = function () {
      chosenCid = curCid();
      chosenPath = chosenCid === '0' ? '我的网盘（根目录）' : pathOfCrumbs();
      updateChosen();
    };
    if (cidApply) cidApply.onclick = function () {
      var ci = document.getElementById('__cid');
      chosenCid = (ci && String(ci.value || '').trim()) || '0';
      chosenPath = chosenCid === '0' ? '我的网盘（根目录）' : ('目录 ' + chosenCid);
      updateChosen();
    };
    if (cancel) cancel.onclick = function () { panel('<b>已取消转存</b>', 3000); };
    if (go) go.onclick = function () {
      var cid = chosenCid;
      try { GM_setValue('target_cid', cid); } catch (e) {}
      go.disabled = true; go.textContent = '转存中…';
      apiPost('/share/receive', {
        share_code: code, receive_code: receive || '', cid: cid, file_id: ids.join(',')
      }).then(function (r) {
        var j = r.json || {}, ok = r.ok && (j.state === true || j.state === 1);
        if (ok) {
          panel('<b style="color:#16a34a">✓ 转存请求已提交</b><br>文件正在写入你的网盘，稍后刷新 115 即可看到。' +
            '<br><span style="color:#6b7280;font-size:12px">若提示频率限制，请稍后再试。</span>', 12000);
        } else {
          var detail = j.error || j.msg || r.error || '';
          panel('<b style="color:#dc2626">转存失败</b><br>' +
            'HTTP ' + r.status + (detail ? ' · ' + esc(detail) : '') +
            '<br><span style="color:#6b7280;font-size:12px">通道 ' + esc(r.via || '?') +
            '；若仍失败请把此信息和控制台返回发我。</span>', 15000);
          log('receive 返回', { via: r.via, status: r.status, json: j, raw: r.raw });
        }
      }).catch(function (e) {
        panel('<b style="color:#dc2626">转存请求异常</b><br>' + esc(e.message || String(e)), 10000);
      });
    };
  }
})();
