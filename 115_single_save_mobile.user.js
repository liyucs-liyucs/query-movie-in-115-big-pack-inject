// ==UserScript==
// @name         115大包索引 - 手机单文件转存（云下载版）
// @namespace    115ed-local
// @version      0.17
// @description  iPhone/安卓适配：从索引页点“转存此文件”后，弹确认框，一键转存当前单个文件到网盘“云下载”目录；CID 不对可点【改存到根目录】兜底。与“打开即定位/就地转存”完整版二选一安装。
// @author       网上小虫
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
  修复记录 v0.17（相对用户提供的 v0.16）：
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
    if (window.__115_SINGLE_SAVE_017__) return;
    window.__115_SINGLE_SAVE_017__ = true;

    var VERSION = '0.17';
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
        host.id = '115-single-save-017';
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
                // v0.16 此处被错误换行成 `withCrede` + `ntials`，导致未定义变量报错；v0.17 修正。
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
