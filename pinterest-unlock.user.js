// ==UserScript==
// @name         No Accounts Plox - Pinterest unlock
// @namespace    https://github.com/Alplox/No-Accounts-Plox
// @version      1.2.0
// @description  Restores click-through to expanded pin pages on Pinterest's gated feed (companion to the filter list)
// @author       Alplox
// @match        *://*.pinterest.com/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  const MAP = new Map();

  function savePin(id, sources) {
    if (id == null) return;
    const sid = String(id).trim();
    if (!sid) return;
    for (const v of sources) {
      const url = v && typeof v === 'object' ? (v.url || v.src || v.image_url || v.imageURL) : v;
      const m = typeof url === 'string' ? url.match(/\/([0-9a-f]{32})\./) : null;
      if (m) MAP.set(m[1], sid);
    }
  }

  function collectIds(node, depth) {
    if (!node || typeof node !== 'object' || depth > 30) return;
    const imgs = node.images || node.image || node.media || node.image_list;
    const vids = node.video_list || node.videos || node.video;
    if (node.id != null && (imgs || vids)) {
      const srcs = [];
      if (imgs) srcs.push(...(typeof imgs === 'object' ? Object.values(imgs) : [imgs]));
      if (vids) srcs.push(...(typeof vids === 'object' ? Object.values(vids) : [vids]));
      savePin(node.id, srcs);
    }
    const altId = node.pin_id || node.pinId || node.pinID;
    if (altId != null && (imgs || vids)) {
      const srcs = [];
      if (imgs) srcs.push(...(typeof imgs === 'object' ? Object.values(imgs) : [imgs]));
      if (vids) srcs.push(...(typeof vids === 'object' ? Object.values(vids) : [vids]));
      savePin(altId, srcs);
    }
    const trackId = node.pinIdStr || node.pin_id || node.pinId;
    const trackUrl = node.imageURL || node.image_url || node.url || node.src;
    if (trackId && trackUrl) savePin(trackId, [trackUrl]);
    if (node.image_signature && node.id != null) {
      MAP.set(String(node.image_signature), String(node.id));
    }
    if (node.entityId && /^[0-9a-f]{32}$/.test(String(node.imageSignature))) {
      const m = String(node.entityId).match(/\d+/);
      if (m) MAP.set(String(node.imageSignature), m[0]);
    }
    if (node.id != null) {
      for (const k of Object.keys(node)) {
        const v = node[k];
        if (typeof v === 'string' && /pinimg\.com/.test(v)) {
          const m = v.match(/\/([0-9a-f]{32})\./);
          if (m) MAP.set(m[1], String(node.id));
        }
      }
    }
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object') collectIds(v, depth + 1);
    }
  }

  function scan(text) {
    if (MAP.size > 5000) return;
    if (!/pinimg\.com/.test(text)) return;
    try {
      collectIds(JSON.parse(text), 0);
    } catch (e) { /* non-JSON response */ }
  }

  function scanInlineJson() {
    for (const s of document.querySelectorAll('script[type="application/json"]')) scan(s.textContent);
  }

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (...args) {
    this.addEventListener('load', () => {
      try {
        scan(this.responseText);
      } catch (e) {
        try { collectIds(this.response, 0); } catch (e2) { /* noop */ }
      }
    });
    return origOpen.apply(this, args);
  };

  const origFetch = window.fetch;
  window.fetch = async (...args) => {
    const res = await origFetch(...args);
    try {
      res.clone().text().then(scan).catch(() => {});
    } catch (e) { /* noop */ }
    return res;
  };

  document.addEventListener('click', (e) => {
    const card = e.target.closest('[data-test-id="gated-pin-rep"]');
    if (!card) return;
    const img = card.querySelector('img[src*="pinimg.com"]');
    const m = img && img.src.match(/\/([0-9a-f]{32})\./);
    if (!m) return;
    const hash = m[1];
    e.preventDefault();
    e.stopPropagation();
    const openImage = () => {
      // Prefer the original-resolution URL already present in srcset.
      const srcset = img.getAttribute('srcset') || '';
      const parts = srcset.split(',').map(s => s.trim().split(' ')[0]).filter(Boolean);
      const original = parts.length ? parts[parts.length - 1] : null;
      const url = original || ('https://i.pinimg.com/originals/' + hash.slice(0,2) + '/' + hash.slice(2,4) + '/' + hash.slice(4,6) + '/' + hash + '.jpg');
      window.open(url, '_blank');
    };
    const tryGo = () => {
      const id = MAP.get(hash);
      if (id) {
        // Pin pages now redirect for unauthenticated users; open the full image instead.
        openImage();
        return true;
      }
      return false;
    };
    if (tryGo()) return;
    setTimeout(() => { if (!tryGo()) openImage(); }, 500);
  }, true);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scanInlineJson);
  } else {
    scanInlineJson();
  }

  // MutationObserver removed: scanning on every DOM mutation froze the UI.
  // XHR/fetch interception plus the initial scan cover new results.

  const style = document.createElement('style');
  style.textContent = '[data-test-id="gated-pin-rep"] { cursor: pointer; }';
  document.documentElement.appendChild(style);
})();