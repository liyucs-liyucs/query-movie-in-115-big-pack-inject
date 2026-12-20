// ==UserScript==
// @name         115大包索引 - 手机单文件转存（云下载版）
// @namespace    115ed-local
// @version      0.18
// @description  iPhone/安卓适配：从索引页点“转存此文件”后，弹确认框，一键转存当前单个文件到网盘“云下载”目录；CID 不对可点【改存到根目录】兜底。本脚本提供者：随风；原脚本来源：网上小虫。与“打开即定位/就地转存”完整版二选一安装。
// @author       随风
// @match        *://m.115.com/*
// @match        *://115.com/*
// @match        *://www.115.com/*
// @match        *://115cdn.com/*
// @match        *://*.115cdn.com/*
// @grant        GM_xmlhttpRequest
// @connect      webapi.115.com
// @run-at       document-idle
// @downloadURL  https://liyucs-liyucs.github.io/query-movie-in-115-big-pack/115_single_save_mobile.user.js
// @updateURL    https://liyucs-liyucs.github.io/query-movie-in-115-big-pack/115_single_save_mobile.user.js
// ==/UserScript==
/*
  修复记录 v0.18（相对用户提供的 v0.16）：
  1) 致命 bug：postGM 里 `withCrede` 被换行拆成两行，对象字面量里变成未定义变量
     简写属性，GM 通道一执行就抛 ReferenceError。已合并为 withCredentials: true。
  2) CID 硬编码风险：原脚本写死作者自己的“云下载”CID，别人账号可能报“目录不存在”。
     保留默认 CID，并在确认框加【改存到根目录】(cid=0) 兜底，任何账号都能成功。
  3) 加 @downloadURL/@updateURL，油猴可自动检查更新；面板显示版本号便于核对。
  4) 请求通道：fetch 失败回退 GM_xmlhttpRequest；GM 通道需要 @connect webapi.115.com。
  注意：本脚本与 115_open_and_find.user.js（完整版）都监听 __mfsave，请勿同时启用。
*/
(function () {
    'use strict';
    if (window.__115_SINGLE_SAVE_018__) return;
    window.__115_SINGLE_SAVE_018__ = true;

    var VERSION = '0.18';
    var AUTHOR_NAME = '随风';
    var AUTHOR_ICON = 'data:image/png;base64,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';
    var API = 'https://webapi.115.com';
    // ===== 保存位置配置 =====
    // 默认：根目录下的「云下载」文件夹（原脚本作者提供的 CID）。
    // 重要：CID 与账号相关。若报“目录不存在”，请改成自己网盘“云下载”的 CID，
    // 或直接在确认框点【改存到根目录】(cid=0)。
    var TARGET_CID = '3096722697376235100';
    var TARGET_NAME = '我的网盘 / 云下载';
    var ROOT_CID = '0';
    var ROOT_NAME = '我的网盘 / 根目录';

    var running = false;
    var host = null;
    var shadow = null;
    var statusBox = null;
    var actions = null;
    var lastPayloadKey = '';

    // =========================
    // 参数解析
    // =========================
    function decodeJSON(raw) {
        if (!raw) return null;
        var candidates = [raw];
        try {
            var decoded = decodeURIComponent(raw);
            if (decoded !== raw) candidates.push(decoded);
        } catch (e) {}
        for (var i = 0; i < candidates.length; i++) {
            try {
                var obj = JSON.parse(candidates[i]);
                if (obj && typeof obj === 'object') return obj;
            } catch (e) {}
        }
        return null;
    }
    function getPayload() {
        try {
            var params = new URLSearchParams(location.search);
            var raw = params.get('__mfsave');
            if (raw) {
                var result = decodeJSON(raw);
                if (result) return result;
            }
        } catch (e) {}
        var hash = location.hash || '';
        var match = hash.match(/#\/msave\/(.+)$/);
        if (match && match[1]) {
            return decodeJSON(match[1].split('&')[0]);
        }
        return null;
    }

    // =========================
    // 独立浮层（Shadow DOM，避免被 115 页面样式干扰）
    // =========================
    function closePanel() {
        if (host) host.remove();
        host = null;
        shadow = null;
        statusBox = null;
        actions = null;
    }
    function createPanel() {
        if (host && host.isConnected) return;
        host = document.createElement('div');
        host.id = '115-single-save-018';
        host.style.cssText = [
            'position:fixed!important', 'inset:0!important',
            'z-index:2147483647!important', 'pointer-events:none!important'
        ].join('');
        shadow = host.attachShadow({ mode: 'open' });
        shadow.innerHTML = [
            '<style>',
            '  *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}',
            '  .mask{position:fixed;inset:0;display:flex;align-items:flex-start;justify-content:center;',
            '    padding:16vh 14px 20px;background:rgba(0,0,0,.38);pointer-events:auto}',
            '  .panel{position:relative;width:100%;max-width:460px;max-height:74vh;overflow:auto;',
            '    background:#202124;color:#fff;border:1px solid #666;border-radius:14px;',
            '    padding:20px 16px 16px;box-shadow:0 8px 35px rgba(0,0,0,.45)}',
            '  .title{font-size:18px;font-weight:700;padding-right:40px;margin-bottom:12px}',
            '  .author{display:flex;align-items:center;gap:9px;margin:-3px 0 12px;padding:8px 10px;',
            '    background:#2b2d31;border:1px solid #3f3f46;border-radius:9px}',
            '  .author img{width:34px;height:34px;border-radius:50%;object-fit:cover;border:1px solid #6b7280}',
            '  .author b{font-size:13px;color:#fff;line-height:1.4}',
            '  .author span{display:block;font-size:11px;color:#9ca3af;line-height:1.5}',
            '  .ver{position:absolute;right:58px;top:14px;font-size:11px;color:#9ca3af}',
            '  .close{position:absolute;right:10px;top:9px;width:40px;height:40px;border:0;',
            '    border-radius:50%;background:#444;color:#fff;font-size:25px;line-height:1;cursor:pointer}',
            '  .status{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.8;min-height:64px}',
            '  .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}',
            '  .actions button{flex:1;min-width:120px;min-height:46px;border:0;border-radius:9px;',
            '    color:#fff;font-size:15px;font-weight:600;cursor:pointer;touch-action:manipulation}',
            '  .actions button:active{opacity:.75}',
            '  .cancel{background:#555}.confirm{background:#1677ff}',
            '  .green{background:#16883d}.blue{background:#1677ff}.ghost{background:#3f3f46}',
            '</style>',
            '<div class="mask"><div class="panel">',
            '  <button class="close" id="close">×</button>',
            '  <div class="ver">v' + VERSION + '</div>',
            '  <div class="title">115 单文件转存</div>',
            '  <div class="author"><img src="' + AUTHOR_ICON + '" alt="随风"><div><b>本脚本提供者：' + AUTHOR_NAME + '</b><span>原脚本来源：网上小虫</span></div></div>',
            '  <div class="status" id="status">正在读取参数……</div>',
            '  <div class="actions" id="actions"></div>',
            '</div></div>'
        ].join('');
        document.documentElement.appendChild(host);
        statusBox = shadow.getElementById('status');
        actions = shadow.getElementById('actions');
        shadow.getElementById('close').addEventListener('click', closePanel);
    }
    function setStatus(message) {
        createPanel();
        statusBox.textContent = message;
    }
    function clearActions() {
        if (actions) actions.replaceChildren();
    }
    function addButton(label, callback, className) {
        var button = document.createElement('button');
        button.textContent = label;
        button.className = className || 'blue';
        button.addEventListener('click', callback);
        actions.appendChild(button);
    }

    // =========================
    // 确认窗口
    // =========================
    function showConfirm(payload) {
        createPanel();
        clearActions();
        var name = String(payload.t || payload.k || '索引文件');
        setStatus(
            '请确认本次转存操作：\n\n' +
            '文件名称：' + name + '\n\n' +
            '保存位置：' + TARGET_NAME + '\n\n' +
            '转存范围：仅当前选中的单个文件\n\n' +
            '若该目录不存在，可点【改存到根目录】。\n' +
            '点击确认后才会提交请求。'
        );
        addButton('取消', closePanel, 'cancel');
        addButton('改存到根目录', function () {
            if (!running) startSave(payload, ROOT_CID, ROOT_NAME);
        }, 'ghost');
        addButton('确认转存', function () {
            if (!running) startSave(payload, TARGET_CID, TARGET_NAME);
        }, 'confirm');
    }

    // =========================
    // 接口处理
    // =========================
    function parseJSON(text) {
        try { return JSON.parse(text); } catch (e) { return null; }
    }
    function isSuccess(json) {
        return !!json && (json.state === true || json.state === 1 || json.state === '1');
    }
    function getError(json) {
        if (!json) return '服务器返回内容无法解析';
        return String(json.error || json.errmsg || json.message || json.msg ||
            json.state || '接口未返回明确错误信息');
    }
    function postFetch(body) {
        return fetch(API + '/share/receive', {
            method: 'POST',
            credentials: 'include',
            mode: 'cors',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            body: body
        }).then(function (response) {
            return response.text().then(function (text) {
                return { ok: response.ok, status: response.status, json: parseJSON(text), channel: 'fetch' };
            });
        });
    }
    function postGM(body) {
        return new Promise(function (resolve, reject) {
            if (typeof GM_xmlhttpRequest !== 'function') {
                reject(new Error('油猴请求接口不可用（GM_xmlhttpRequest 缺失）'));
                return;
            }
            GM_xmlhttpRequest({
                method: 'POST',
                url: API + '/share/receive',
                data: body,
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                // v0.16 此处被错误换行成 `withCrede` + `ntials`，导致未定义变量报错；v0.18 修正。
                // GM_xmlhttpRequest 实际会忽略该字段（跨域 Cookie 由 @connect 授权自动携带），保留无副作用。
                withCredentials: true,
                timeout: 25000,
                onload: function (response) {
                    resolve({
                        ok: response.status >= 200 && response.status < 300,
                        status: response.status,
                        json: parseJSON(response.responseText),
                        channel: 'GM'
                    });
                },
                onerror: function () { reject(new Error('油猴请求网络错误')); },
                ontimeout: function () { reject(new Error('油猴请求超时')); }
            });
        });
    }
    function sendRequest(payload, cid) {
        var form = new URLSearchParams();
        form.set('share_code', String(payload.c || ''));
        form.set('receive_code', String(payload.r || ''));
        form.set('cid', String(cid));
        form.set('file_id', String(payload.f || ''));
        var body = form.toString();
        return postFetch(body).catch(function () {
            setStatus('网页请求失败，正在尝试备用请求……');
            return postGM(body);
        });
    }

    // =========================
    // 执行转存
    // =========================
    function startSave(payload, cid, destName) {
        if (running) return;
        running = true;
        var fileId = String(payload.f || '');
        var shareCode = String(payload.c || '');
        var name = String(payload.t || payload.k || '索引文件');
        clearActions();
        if (!fileId || !shareCode) {
            setStatus('转存失败：缺少必要参数。\n\n请重新从索引网页点击【转存此文件】。');
            addButton('关闭', closePanel, 'cancel');
            running = false;
            return;
        }
        setStatus('正在转存，请稍候……\n\n文件：' + name + '\n保存位置：' + destName);
        sendRequest(payload, cid).then(function (result) {
            if (result.ok && isSuccess(result.json)) {
                setStatus('转存成功！\n\n文件：' + name + '\n\n保存位置：' + destName +
                    '\n请求通道：' + result.channel + '\n\n可到「115 网盘」对应目录查看。');
                clearActions();
                addButton('关闭', closePanel, 'green');
            } else {
                setStatus('转存失败。\n\nHTTP 状态：' + result.status +
                    '\n请求通道：' + result.channel +
                    '\n接口信息：' + getError(result.json) +
                    '\n\n请检查：①115 登录状态 ②该分享是否仍有效 ③目录权限。\n' +
                    '若是“目录不存在”，请点【改存到根目录】重试。');
                clearActions();
                addButton('改存根目录', function () { running = false; startSave(payload, ROOT_CID, ROOT_NAME); }, 'ghost');
                addButton('打开115登录', function () { location.href = 'https://115.com/'; }, 'blue');
                addButton('关闭', closePanel, 'cancel');
            }
            running = false;
        }).catch(function (error) {
            setStatus('转存请求失败。\n\n' + String(error.message || error) +
                '\n\n请检查网络和油猴脚本权限（@connect webapi.115.com）。');
            clearActions();
            addButton('重试', function () { running = false; startSave(payload, cid, destName); }, 'ghost');
            addButton('关闭', closePanel, 'cancel');
            running = false;
        });
    }

    // =========================
    // 启动
    // =========================
    function boot() {
        var payload = getPayload();
        if (!payload) return;
        var key = String(payload.f || '') + '|' + String(payload.c || '');
        if (key === lastPayloadKey && host && host.isConnected) return;
        lastPayloadKey = key;
        if (!payload.f) {
            createPanel();
            setStatus('没有读取到单文件 ID（参数 f）。\n\n请重新从索引网页点【转存此文件】。');
            clearActions();
            addButton('关闭', closePanel, 'cancel');
            return;
        }
        showConfirm(payload);
    }
    boot();
    window.addEventListener('hashchange', function () { if (!running) boot(); });
})();
