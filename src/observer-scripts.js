'use strict';

/*
 * Skrip injeksi halaman muse.ai untuk sinkronisasi kuota token (Weekly & Additional),
 * pemantauan pesan masuk latar belakang (unread badge), status VM/sesi, serta
 * jembatan interaksi DOM untuk Obrolan Grup Multi-Akun (Muse Space).
 *
 * Seluruh fungsi ditulis sebagai fungsi JS asli lalu diserialisasi via Function.prototype.toString()
 * agar lolos pemeriksaan sintaks `node --check` tanpa risiko salah escape regex.
 */

function installMuseObserver() {
  if (!location.hostname || location.hostname.indexOf('muse.ai') === -1) return false;

  if (!window.__museVisibilityPatched) {
    window.__museVisibilityPatched = true;
    try {
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: function () {
          return false;
        },
      });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: function () {
          return 'visible';
        },
      });
    } catch (_) {}
  }

  if (!window.__museUrlTrackerInstalled) {
    window.__museUrlTrackerInstalled = true;
    var notifyUrl = function () {
      try {
        if (window.MuseContainerBridge && window.MuseContainerBridge.onUrlChanged) {
          window.MuseContainerBridge.onUrlChanged(String(location.href || ''));
        }
      } catch (_) {}
    };
    var origPush = history.pushState;
    var origReplace = history.replaceState;
    if (origPush) {
      history.pushState = function () {
        var r = origPush.apply(this, arguments);
        notifyUrl();
        return r;
      };
    }
    if (origReplace) {
      history.replaceState = function () {
        var r = origReplace.apply(this, arguments);
        notifyUrl();
        return r;
      };
    }
    window.addEventListener('popstate', notifyUrl);
    notifyUrl();
  }

  var FALLBACK_SUB_ACTION_ID = '406cd44441421b58cea8309747129141947de9f499';

  function parseSubscriptionObject(sub) {
    if (!sub || typeof sub !== 'object') return null;
    var usage = sub.usage || {};
    var weeklyPct = typeof usage.percentUsed === 'number' ? Math.round(usage.percentUsed) : null;
    if (weeklyPct === null && typeof sub.usageRowValueLabel === 'string') {
      var wm = sub.usageRowValueLabel.match(/(\d{1,3})\s*%/);
      if (wm) weeklyPct = parseInt(wm[1], 10);
    }

    var resetText = '';
    if (typeof sub.statusSubtitle === 'string' && sub.statusSubtitle.trim()) {
      resetText = sub.statusSubtitle
        .replace(/^weekly\s+limit\s+resets?(?:\s+on)?\s+/i, '')
        .replace(/^resets?(?:\s+on)?\s+/i, '')
        .trim();
    } else if (typeof usage.resetsAt === 'number' && usage.resetsAt > 0) {
      try {
        var d = new Date(usage.resetsAt * 1000);
        resetText = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      } catch (_) {}
    }

    var planName = '';
    if (typeof sub.usageRowLabel === 'string' && sub.usageRowLabel.trim()) {
      planName = sub.usageRowLabel.trim();
    } else if (sub.tier && typeof sub.tier.name === 'string') {
      planName = sub.tier.name.trim();
    }

    var addPct = null;
    var addLeft = '';
    if (typeof sub.topupRowValueLabel === 'string' && sub.topupRowValueLabel.trim()) {
      var am = sub.topupRowValueLabel.match(/(\d{1,3})\s*%\s*used(?:\s*\(([^)]+)\))?/i);
      if (am) {
        addPct = parseInt(am[1], 10);
        if (am[2]) addLeft = am[2].trim();
      } else {
        addLeft = sub.topupRowValueLabel.trim();
      }
    }
    if (
      addPct === null &&
      typeof sub.topupTotal === 'number' &&
      sub.topupTotal > 0 &&
      typeof sub.topupBalance === 'number'
    ) {
      addPct = Math.max(0, Math.min(100, Math.round((1 - sub.topupBalance / sub.topupTotal) * 100)));
    }
    var addPermanent = Boolean(
      (typeof sub.topupTotal === 'number' && sub.topupTotal > 0) ||
        (typeof sub.topupBalance === 'number' && sub.topupBalance > 0) ||
        (typeof sub.topupRowLabel === 'string' && sub.topupRowLabel.trim())
    );

    if (weeklyPct === null && addPct === null && !addLeft) return null;
    return {
      planName: planName,
      weeklyUsedPercent: weeklyPct,
      weeklyResetText: resetText,
      additionalUsedPercent: addPct,
      additionalLeftText: addLeft,
      additionalPermanent: addPermanent,
    };
  }

  function parseRscText(text) {
    if (!text || text.indexOf('"subscription"') === -1) return null;
    var lines = text.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      var colonIdx = line.indexOf(':');
      var jsonPart = colonIdx > 0 && colonIdx <= 4 ? line.slice(colonIdx + 1) : line;
      if (jsonPart.charAt(0) !== '{') continue;
      try {
        var parsed = JSON.parse(jsonPart);
        if (parsed && parsed.subscription) {
          return parseSubscriptionObject(parsed.subscription);
        }
      } catch (_) {}
    }
    return null;
  }

  function extractDomUsage() {
    var body = document.body;
    if (!body) return null;
    var rawText = body.innerText || '';
    if (!rawText || (rawText.indexOf('% used') === -1 && rawText.indexOf('Weekly limit') === -1)) {
      return null;
    }

    var lines = rawText
      .split(/\r?\n/)
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
    var usageIdx = -1;
    for (var i = 0; i < lines.length; i++) {
      if (/^usage$/i.test(lines[i])) {
        usageIdx = i;
        break;
      }
    }

    var slice = usageIdx >= 0 ? lines.slice(usageIdx + 1, usageIdx + 24) : lines;
    var endIdx = slice.length;
    for (var j = 0; j < slice.length; j++) {
      if (/^(language|appearance|meta account|redeem invite code)$/i.test(slice[j])) {
        endIdx = j;
        break;
      }
    }
    var block = slice.slice(0, endIdx);
    var addIdx = -1;
    for (var k = 0; k < block.length; k++) {
      if (/additional\s+tokens/i.test(block[k])) {
        addIdx = k;
        break;
      }
    }

    var weeklyLines = addIdx >= 0 ? block.slice(0, addIdx) : block;
    var addLines = addIdx >= 0 ? block.slice(addIdx) : [];
    var weeklyText = weeklyLines.join('\n');
    var addText = addLines.join('\n');

    var weeklyPctMatch = weeklyText.match(/(\d{1,3})\s*%\s*used/i);
    var weeklyResetMatch = weeklyText.match(/weekly\s+limit\s+resets?(?:\s+on)?\s+([^\n]+)/i);
    var planName = '';
    for (var p = 0; p < weeklyLines.length; p++) {
      var line = weeklyLines[p];
      if (/%|\bweekly\b|\bupgrade\b|\bnever expires\b/i.test(line)) continue;
      if (line.length >= 2 && line.length <= 36) {
        planName = line;
        break;
      }
    }

    var addPctMatch = addText.match(/(\d{1,3})\s*%\s*used(?:\s*\(([^)]+)\))?/i);
    var addLeftMatch = addText.match(/\(([^)]*(?:left|tokens)[^)]*)\)/i);
    var addPermanent = /never\s+expires/i.test(addText);

    var weeklyPct = weeklyPctMatch ? parseInt(weeklyPctMatch[1], 10) : null;
    var addPct = addPctMatch ? parseInt(addPctMatch[1], 10) : null;
    if (weeklyPct === null && addPct === null) return null;

    return {
      planName: planName,
      weeklyUsedPercent: weeklyPct,
      weeklyResetText: weeklyResetMatch ? weeklyResetMatch[1].trim() : '',
      additionalUsedPercent: addPct,
      additionalLeftText:
        addPctMatch && addPctMatch[2]
          ? addPctMatch[2].trim()
          : addLeftMatch
          ? addLeftMatch[1].trim()
          : '',
      additionalPermanent: addPermanent,
    };
  }

  function emitQuota(parsed, isManual) {
    if (!parsed) return false;
    var key = JSON.stringify(parsed);
    if (isManual || window.__museLastUsagePayload !== key) {
      window.__museLastUsagePayload = key;
      if (window.MuseContainerBridge && window.MuseContainerBridge.onUsageParsed) {
        window.MuseContainerBridge.onUsageParsed(key, Boolean(isManual));
      }
    }
    return true;
  }

  async function resolveSubscriptionActionId() {
    if (window.__museSubActionId) return window.__museSubActionId;
    try {
      var scripts = document.querySelectorAll('script[src*="/_next/static/"]');
      for (var i = 0; i < scripts.length; i++) {
        var src = scripts[i].src;
        if (!src) continue;
        try {
          var res = await window.__museRawFetch(src, { cache: 'force-cache' });
          var txt = await res.text();
          var m = txt.match(/["']([0-9a-f]{40,42})["'][^;\n]{0,120}"fetchSubscriptionAction"/);
          if (m && m[1]) {
            window.__museSubActionId = m[1];
            return m[1];
          }
        } catch (_) {}
      }
    } catch (_) {}
    return FALLBACK_SUB_ACTION_ID;
  }

  async function fetchQuotaDirect(isManual) {
    if (window.__museQuotaFetching) return false;
    window.__museQuotaFetching = true;
    try {
      var actionId = await resolveSubscriptionActionId();
      var endpoints = [location.pathname || '/', '/'];
      for (var ei = 0; ei < endpoints.length; ei++) {
        var res = await window.__museRawFetch(endpoints[ei], {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'text/x-component',
            'Content-Type': 'text/plain;charset=UTF-8',
            'Next-Action': actionId,
          },
          body: JSON.stringify([{ includeAgreement: false }]),
        });
        if (res && res.ok) {
          var txt = await res.text();
          var parsed = parseRscText(txt);
          if (parsed) {
            return emitQuota(parsed, isManual);
          }
        }
      }
    } catch (_) {
    } finally {
      window.__museQuotaFetching = false;
    }
    return false;
  }

  window.__museSyncUsageNow = async function (isManual) {
    var ok = await fetchQuotaDirect(isManual);
    if (!ok) {
      var domParsed = extractDomUsage();
      ok = emitQuota(domParsed, isManual);
    }
    if (!ok && isManual && window.MuseContainerBridge && window.MuseContainerBridge.onSyncFailed) {
      window.MuseContainerBridge.onSyncFailed();
    }
    return ok;
  };

  if (!window.__museRawFetch) {
    window.__museRawFetch = window.fetch.bind(window);
    window.fetch = async function () {
      var args = arguments;
      var url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
      var res = await window.__museRawFetch.apply(window, args);
      try {
        if (url && url.indexOf('/api/session') !== -1) {
          var sClone = res.clone();
          sClone
            .json()
            .then(function (sData) {
              if (window.MuseContainerBridge && window.MuseContainerBridge.onSessionStatus) {
                window.MuseContainerBridge.onSessionStatus(
                  sData && (sData.vm_state || sData.status) ? String(sData.vm_state || sData.status) : '',
                  sData && sData.vm_name ? String(sData.vm_name) : '',
                  res.status === 401
                );
              }
            })
            .catch(function () {
              if (res.status === 401 && window.MuseContainerBridge && window.MuseContainerBridge.onSessionStatus) {
                window.MuseContainerBridge.onSessionStatus('', '', true);
              }
            });
        } else if (res.status === 401 && url && url.indexOf('muse.ai') !== -1) {
          if (window.MuseContainerBridge && window.MuseContainerBridge.onSessionStatus) {
            window.MuseContainerBridge.onSessionStatus('', '', true);
          }
        }
        if (url && (url === '/' || url.indexOf('muse.ai/') !== -1) && url.indexOf('/api/falco') === -1) {
          var clone = res.clone();
          clone
            .text()
            .then(function (txt) {
              var subParsed = parseRscText(txt);
              if (subParsed) {
                emitQuota(subParsed, false);
              } else if (/\/api\/hatch\/.*(chat|message|run|agent|stream)/i.test(url)) {
                if (window.__musePostChatTimer) clearTimeout(window.__musePostChatTimer);
                window.__musePostChatTimer = setTimeout(function () {
                  window.__museSyncUsageNow(false);
                }, 2200);
              }
            })
            .catch(function () {});
        }
      } catch (_) {}
      return res;
    };
  }

  if (!window.__museUsageObserverInstalled) {
    window.__museUsageObserverInstalled = true;
    var uTimer = null;
    var uObserver = new MutationObserver(function () {
      if (uTimer) clearTimeout(uTimer);
      uTimer = setTimeout(function () {
        var domParsed = extractDomUsage();
        if (domParsed) emitQuota(domParsed, false);
      }, 500);
    });
    if (document.body) {
      uObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  if (!window.__museExtendedObserversInstalled) {
    window.__museExtendedObserversInstalled = true;
    window.__musePageSettled = false;
    window.__museInBackground = false;
    window.__museBgBaselineText = '';
    window.__museBgLastEmittedText = '';
    window.__museBgPollTimer = null;
    window.__museLastAssistantCount = 0;
    window.__museLastAssistantText = '';
    window.__musePendingPreview = '';
    window.__museReplyDebounce = null;
    window.__museLastIdentity = '';
    window.__museLastApprovals = -1;
    window.__museLastTasksJson = '';

    function queryAssistantNodes() {
      var primary = document.querySelectorAll(
        '[data-message-item][data-message-role="assistant"], ' +
          '[data-message-author-role="assistant"], ' +
          '[data-testid*="assistant-message" i], ' +
          '[aria-label*="Assistant message" i], ' +
          '[data-role="assistant"]'
      );
      if (primary && primary.length > 0) return primary;
      return document.querySelectorAll('main [class*="prose"], main article');
    }

    function extractCleanText(el) {
      if (!el) return '';
      return String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function getReadableBodyText() {
      try {
        var root = document.querySelector('main') || document.body;
        if (!root) return '';
        return String(root.innerText || '')
          .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '')
          .replace(/\s+/g, ' ')
          .trim();
      } catch (_) {
        return '';
      }
    }

    function checkBackgroundBodyDelta() {
      try {
        if (!window.__museInBackground || !window.__museBgReady || !window.__musePageSettled) return;
        var structuredNodes = queryAssistantNodes();
        if (structuredNodes && structuredNodes.length > 0) return;
        var nowText = getReadableBodyText();
        if (!nowText) return;
        if (!window.__museBgBaselineText || window.__museBgBaselineText.length < 20) {
          window.__museBgBaselineText = nowText;
          window.__museBgLastEmittedText = nowText.slice(-140);
          return;
        }
        var grew = nowText.length - window.__museBgBaselineText.length >= 20;
        var tailNow = nowText.slice(-140);
        if (grew && tailNow !== window.__museBgLastEmittedText) {
          window.__museBgBaselineText = nowText;
          window.__museBgLastEmittedText = tailNow;
          if (window.MuseContainerBridge && window.MuseContainerBridge.onIncomingMessage) {
            window.MuseContainerBridge.onIncomingMessage(tailNow);
          }
        }
      } catch (_) {}
    }

    window.__museResetUnreadBaseline = function () {
      try {
        if (window.__museReplyDebounce) {
          clearTimeout(window.__museReplyDebounce);
          window.__museReplyDebounce = null;
        }
        var msgs = queryAssistantNodes();
        window.__museLastAssistantCount = msgs.length;
        window.__museLastAssistantText = msgs.length > 0 ? extractCleanText(msgs[msgs.length - 1]) : '';
        window.__museBgBaselineText = getReadableBodyText();
        window.__museBgLastEmittedText = window.__museBgBaselineText.slice(-140);
      } catch (_) {}
    };

    window.__museSetBackground = function (inBg) {
      window.__museInBackground = Boolean(inBg);
      window.__museBgReady = false;
      if (window.__museBgPollTimer) {
        clearInterval(window.__museBgPollTimer);
        window.__museBgPollTimer = null;
      }
      if (window.__museBgArmTimer) {
        clearTimeout(window.__museBgArmTimer);
        window.__museBgArmTimer = null;
      }
      if (window.__museReplyDebounce) {
        clearTimeout(window.__museReplyDebounce);
        window.__museReplyDebounce = null;
      }
      if (window.__museInBackground) {
        window.__museResetUnreadBaseline();
        window.__museBgArmTimer = setTimeout(function () {
          if (!window.__museInBackground) return;
          window.__museResetUnreadBaseline();
          window.__museBgReady = true;
          window.__museBgPollTimer = setInterval(checkBackgroundBodyDelta, 1500);
        }, 1200);
      } else {
        window.__museBgBaselineText = '';
        window.__museBgLastEmittedText = '';
        var msgs = queryAssistantNodes();
        window.__museLastAssistantCount = msgs.length;
        window.__museLastAssistantText = msgs.length > 0 ? extractCleanText(msgs[msgs.length - 1]) : '';
      }
    };

    function probeSessionOnce() {
      try {
        if (window.__museSessionProbed) return;
        window.__museSessionProbed = true;
        window
          .__museRawFetch('/api/session', { credentials: 'include' })
          .then(function (r) {
            if (!r.ok) {
              if (r.status === 401 && window.MuseContainerBridge && window.MuseContainerBridge.onSessionStatus) {
                window.MuseContainerBridge.onSessionStatus('', '', true);
              }
              return null;
            }
            return r.json();
          })
          .then(function (sData) {
            if (sData && window.MuseContainerBridge && window.MuseContainerBridge.onSessionStatus) {
              var st = sData.vm_state || sData.status || (sData.vm && sData.vm.state) || '';
              var nm = sData.vm_name || (sData.vm && sData.vm.name) || '';
              if (st || nm) {
                window.MuseContainerBridge.onSessionStatus(String(st), String(nm), false);
              }
            }
          })
          .catch(function () {});
      } catch (_) {}
    }

    function detectIdentity() {
      try {
        var t = document.title || '';
        var m = t.match(/Chat\s*[—\-]\s*(.+)$/i);
        var name = m && m[1] ? m[1].trim() : '';
        if (!name) {
          var idEl = document.querySelector(
            '[data-testid="hatch-status-panel-sliding-surface"] [data-testid*="identity"], header [data-testid*="user"]'
          );
          if (idEl && idEl.textContent) name = idEl.textContent.trim().split('\n')[0].trim();
        }
        if (
          name &&
          name !== window.__museLastIdentity &&
          window.MuseContainerBridge &&
          window.MuseContainerBridge.onIdentityDetected
        ) {
          window.__museLastIdentity = name;
          window.MuseContainerBridge.onIdentityDetected(name);
        }
      } catch (_) {}
    }

    function detectPanelState() {
      try {
        var panel = document.querySelector('[data-testid="hatch-status-panel-sliding-surface"]');
        if (!panel) return;
        var text = panel.innerText || '';
        var apprMatch = text.match(/Approvals?\s*\(?(\d+)\)?/i);
        var apprCount = apprMatch ? parseInt(apprMatch[1], 10) : 0;
        if (
          apprCount !== window.__museLastApprovals &&
          window.MuseContainerBridge &&
          window.MuseContainerBridge.onApprovalsUpdated
        ) {
          window.__museLastApprovals = apprCount;
          window.MuseContainerBridge.onApprovalsUpdated(apprCount);
        }
        var tasks = [];
        var headings = panel.querySelectorAll('h3');
        for (var i = 0; i < headings.length; i++) {
          var ht = (headings[i].textContent || '').trim();
          if (/scheduled tasks?/i.test(ht)) {
            tasks.push(ht);
            var nextEl = headings[i].nextElementSibling;
            if (nextEl) {
              var items = nextEl.querySelectorAll('li, [role="listitem"], p');
              for (var j = 0; j < items.length && tasks.length < 6; j++) {
                var it = (items[j].textContent || '').trim();
                if (it) tasks.push(it);
              }
            }
          }
        }
        var tJson = JSON.stringify(tasks);
        if (
          tJson !== window.__museLastTasksJson &&
          window.MuseContainerBridge &&
          window.MuseContainerBridge.onScheduledTasksUpdated
        ) {
          window.__museLastTasksJson = tJson;
          window.MuseContainerBridge.onScheduledTasksUpdated(tJson);
        }
      } catch (_) {}
    }

    function detectIncomingAssistant() {
      try {
        if (!window.__museInBackground) return;
        var msgs = queryAssistantNodes();
        var count = msgs.length;
        var last = count > 0 ? msgs[count - 1] : null;
        var lastText = extractCleanText(last);

        if (!window.__musePageSettled) {
          window.__museLastAssistantCount = count;
          window.__museLastAssistantText = lastText;
          return;
        }

        var countIncreased = count > window.__museLastAssistantCount;
        var textChangedSignificantly =
          count > 0 &&
          lastText.length >= 6 &&
          lastText !== window.__museLastAssistantText &&
          (lastText.length - window.__museLastAssistantText.length >= 6 || countIncreased);

        if (countIncreased || textChangedSignificantly) {
          window.__museLastAssistantCount = count;
          window.__musePendingPreview = lastText.slice(0, 140) || 'Pesan baru dari Muse';
          if (window.__museReplyDebounce) clearTimeout(window.__museReplyDebounce);
          window.__museReplyDebounce = setTimeout(function () {
            var latestMsgs = queryAssistantNodes();
            var latestEl = latestMsgs.length > 0 ? latestMsgs[latestMsgs.length - 1] : null;
            var finalText = extractCleanText(latestEl) || window.__musePendingPreview;
            if (finalText && finalText !== window.__museLastAssistantText) {
              window.__museLastAssistantText = finalText;
              if (window.MuseContainerBridge && window.MuseContainerBridge.onIncomingMessage) {
                window.MuseContainerBridge.onIncomingMessage(finalText.slice(0, 140));
              }
            }
          }, 1400);
        }
      } catch (_) {}
    }

    if (window.Notification && !window.__museNotifHooked) {
      window.__museNotifHooked = true;
      var OrigNotif = window.Notification;
      window.Notification = function (title, opts) {
        try {
          var body = opts && opts.body ? String(opts.body) : String(title || '');
          if (window.MuseContainerBridge && window.MuseContainerBridge.onIncomingMessage) {
            window.MuseContainerBridge.onIncomingMessage(body.slice(0, 140));
          }
        } catch (_) {}
        return new OrigNotif(title, opts);
      };
      window.Notification.permission = OrigNotif.permission;
      window.Notification.requestPermission = OrigNotif.requestPermission
        ? OrigNotif.requestPermission.bind(OrigNotif)
        : undefined;
    }

    setTimeout(function () {
      window.__musePageSettled = true;
      detectIdentity();
      detectPanelState();
      probeSessionOnce();
      window.__museResetUnreadBaseline();
    }, 3200);

    var extTimer = null;
    var extObserver = new MutationObserver(function () {
      if (extTimer) clearTimeout(extTimer);
      extTimer = setTimeout(function () {
        detectIdentity();
        detectPanelState();
        detectIncomingAssistant();
        checkBackgroundBodyDelta();
      }, 600);
    });
    if (document.body) {
      extObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  if (!window.__museInitialSyncScheduled) {
    window.__museInitialSyncScheduled = true;
    setTimeout(function () {
      window.__museSyncUsageNow(false);
    }, 1400);
  }
  return true;
}

// ---------------------------------------------------------------------------
// Space Bridge Helpers (dievaluasi via webContents.executeJavaScript)
// ---------------------------------------------------------------------------

function spaceWakeMuse() {
  try {
    try {
      Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return false; } });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'visible'; } });
    } catch (_) {}
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    var btns = document.querySelectorAll('button');
    var wakeRe = /^(wake|resume|reconnect|start vm|start session|try again|retry connection)$/i;
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (b.disabled) continue;
      var t = String(b.innerText || b.getAttribute('aria-label') || '').trim();
      if (wakeRe.test(t)) {
        var r = b.getBoundingClientRect();
        if (r.width > 20 && r.height > 16) {
          b.click();
          return { woke: true, clicked: t };
        }
      }
    }
  } catch (_) {}
  return { woke: true };
}

function spaceKeepaliveFrame() {
  try {
    window.dispatchEvent(new Event('focus'));
    if (window.__museInBackground) {
      var main = document.querySelector('main');
      if (main && main.scrollHeight > main.clientHeight) {
        main.scrollTop = main.scrollHeight;
      }
    }
    requestAnimationFrame(function () {});
  } catch (_) {}
  return true;
}

function spaceProbeComposer() {
  function findComposer() {
    var candidates = [];
    var textareas = document.querySelectorAll('textarea');
    for (var i = 0; i < textareas.length; i++) {
      var ta = textareas[i];
      if (ta.disabled || ta.readOnly) continue;
      var r = ta.getBoundingClientRect();
      if (r.width >= 40 && r.height >= 16) candidates.push(ta);
    }
    var editables = document.querySelectorAll('[contenteditable="true"]');
    for (var j = 0; j < editables.length; j++) {
      var ed = editables[j];
      var er = ed.getBoundingClientRect();
      if (er.width >= 40 && er.height >= 16) candidates.push(ed);
    }
    if (candidates.length === 0) return null;
    candidates.sort(function (a, b) {
      return b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom;
    });
    return candidates[0];
  }
  var host = (location.hostname || '').toLowerCase();
  var p = (location.pathname || '').toLowerCase();
  var onMuse = host.indexOf('muse.ai') !== -1;
  var composer = findComposer();
  var bodyTxt = ((document.body && document.body.innerText) || '').slice(0, 1200).toLowerCase();
  var looksLogin =
    !composer &&
    (p.indexOf('login') !== -1 ||
      p.indexOf('signin') !== -1 ||
      p.indexOf('auth') !== -1 ||
      bodyTxt.indexOf('continue with meta') !== -1 ||
      bodyTxt.indexOf('sign in') !== -1 ||
      bodyTxt.indexOf('log in') !== -1);
  var rect = composer ? composer.getBoundingClientRect() : null;
  return {
    onMuse: onMuse,
    hasComposer: Boolean(composer),
    looksLogin: looksLogin,
    path: p,
    cx: rect ? Math.round(rect.left + rect.width * 0.5) : 0,
    cy: rect ? Math.round(rect.top + rect.height * 0.5) : 0,
  };
}

function spaceCaptureBaseline() {
  var primary = document.querySelectorAll(
    '[data-message-item][data-message-role="assistant"], ' +
      '[data-message-author-role="assistant"], ' +
      '[data-testid*="assistant-message" i], ' +
      '[aria-label*="Assistant message" i], ' +
      '[data-role="assistant"]'
  );
  var assistants =
    primary && primary.length > 0
      ? Array.prototype.slice.call(primary)
      : Array.prototype.slice.call(document.querySelectorAll('main [class*="prose"], main article') || []);
  var users = document.querySelectorAll(
    '[data-message-item][data-message-role="user"], ' +
      '[data-message-author-role="user"], ' +
      '[data-testid*="user-message" i], ' +
      '[data-role="user"]'
  );
  var lastEl = assistants.length > 0 ? assistants[assistants.length - 1] : null;
  var lastText = lastEl ? String(lastEl.innerText || lastEl.textContent || '').trim() : '';
  return {
    userCount: users.length,
    assistantCount: assistants.length,
    lastAssistantText: lastText,
  };
}

function spaceAttachFiles(files) {
  function findComposer() {
    var candidates = [];
    var textareas = document.querySelectorAll('textarea');
    for (var i = 0; i < textareas.length; i++) {
      var ta = textareas[i];
      if (!ta.disabled && !ta.readOnly && ta.getBoundingClientRect().width >= 40) candidates.push(ta);
    }
    var editables = document.querySelectorAll('[contenteditable="true"]');
    for (var j = 0; j < editables.length; j++) {
      var ed = editables[j];
      if (ed.getBoundingClientRect().width >= 40) candidates.push(ed);
    }
    candidates.sort(function (a, b) {
      return b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom;
    });
    return candidates[0] || null;
  }
  try {
    if (!Array.isArray(files) || !files.length || typeof DataTransfer === 'undefined') {
      return { attached: false, reason: 'empty_or_unsupported' };
    }
    var dt = new DataTransfer();
    for (var i = 0; i < files.length; i++) {
      var it = files[i];
      var bin = atob(it.base64Data || '');
      var bytes = new Uint8Array(bin.length);
      for (var b = 0; b < bin.length; b++) bytes[b] = bin.charCodeAt(b);
      var fileObj = new File([bytes], it.fileName || 'lampiran', {
        type: it.mimeType || 'application/octet-stream',
      });
      dt.items.add(fileObj);
    }
    var composer = findComposer();
    var targetInput = null;
    if (composer) {
      var formScope = composer.closest('form') || (composer.parentElement && composer.parentElement.parentElement);
      if (formScope) targetInput = formScope.querySelector('input[type="file"]');
    }
    if (!targetInput) {
      var allInputs = document.querySelectorAll('input[type="file"]');
      if (allInputs && allInputs.length > 0) targetInput = allInputs[allInputs.length - 1];
    }
    if (targetInput) {
      try {
        targetInput.files = dt.files;
      } catch (_) {
        Object.defineProperty(targetInput, 'files', { value: dt.files, configurable: true });
      }
      targetInput.dispatchEvent(new Event('input', { bubbles: true }));
      targetInput.dispatchEvent(new Event('change', { bubbles: true }));
      return { attached: true, method: 'file_input', count: dt.files.length };
    }
    if (composer) {
      composer.focus();
      try {
        composer.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
      } catch (_) {}
      try {
        composer.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      } catch (_) {}
      return { attached: true, method: 'paste_drop', count: dt.files.length };
    }
    return { attached: false, reason: 'no_target' };
  } catch (err) {
    return { attached: false, error: String((err && err.message) || err) };
  }
}

function spaceInjectPrompt(text) {
  function findComposer() {
    var candidates = [];
    var textareas = document.querySelectorAll('textarea');
    for (var i = 0; i < textareas.length; i++) {
      var ta = textareas[i];
      if (!ta.disabled && !ta.readOnly) {
        var r = ta.getBoundingClientRect();
        if (r.width >= 40 && r.height >= 16) candidates.push(ta);
      }
    }
    var editables = document.querySelectorAll('[contenteditable="true"]');
    for (var j = 0; j < editables.length; j++) {
      var ed = editables[j];
      var er = ed.getBoundingClientRect();
      if (er.width >= 40 && er.height >= 16) candidates.push(ed);
    }
    candidates.sort(function (a, b) {
      return b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom;
    });
    return candidates[0] || null;
  }
  var el = findComposer();
  if (!el) return { injected: false, reason: 'no_composer' };
  el.focus();
  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    var proto =
      el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, 'value');
    if (setter && setter.set) {
      setter.set.call(el, text);
    } else {
      el.value = text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    try {
      var sel = window.getSelection();
      var range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      if (!document.execCommand('insertText', false, text)) {
        el.textContent = text;
      }
    } catch (_) {
      el.textContent = text;
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  }
  return { injected: true, tag: el.tagName };
}

function spaceFindOrClickSend(doClick) {
  function findComposer() {
    var candidates = [];
    var textareas = document.querySelectorAll('textarea');
    for (var i = 0; i < textareas.length; i++) {
      var ta = textareas[i];
      if (!ta.disabled && !ta.readOnly && ta.getBoundingClientRect().width >= 40) candidates.push(ta);
    }
    var editables = document.querySelectorAll('[contenteditable="true"]');
    for (var j = 0; j < editables.length; j++) {
      var ed = editables[j];
      if (ed.getBoundingClientRect().width >= 40) candidates.push(ed);
    }
    candidates.sort(function (a, b) {
      return b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom;
    });
    return candidates[0] || null;
  }
  function isVisibleEnabled(btn) {
    if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return false;
    var r = btn.getBoundingClientRect();
    return r.width > 12 && r.height > 12;
  }
  function handleBtn(btn) {
    var r = btn.getBoundingClientRect();
    if (doClick) btn.click();
    return {
      found: true,
      clicked: Boolean(doClick),
      cx: Math.round(r.left + r.width * 0.5),
      cy: Math.round(r.top + r.height * 0.5),
    };
  }
  var directSelectors = [
    'button[data-testid*="send" i]',
    'button[aria-label*="send" i]',
    'button[aria-label*="submit" i]',
    'button[aria-label*="kirim" i]',
    'button[type="submit"]',
  ];
  for (var i = 0; i < directSelectors.length; i++) {
    var found = document.querySelectorAll(directSelectors[i]);
    for (var j = found.length - 1; j >= 0; j--) {
      if (isVisibleEnabled(found[j])) return handleBtn(found[j]);
    }
  }
  var el = findComposer();
  if (el) {
    var scope = el.closest('form') || (el.parentElement && el.parentElement.parentElement);
    if (scope) {
      var btns = scope.querySelectorAll('button');
      var ignoreRe = /attach|upload|file|image|photo|mic|voice|audio|plus|add|menu|close|stop|cancel|tool|model|search/i;
      for (var k = btns.length - 1; k >= 0; k--) {
        var b = btns[k];
        if (!isVisibleEnabled(b)) continue;
        var meta =
          (b.getAttribute('aria-label') || '') +
          ' ' +
          (b.getAttribute('data-testid') || '') +
          ' ' +
          (b.title || '') +
          ' ' +
          (b.innerText || '');
        if (ignoreRe.test(meta)) continue;
        return handleBtn(b);
      }
    }
  }
  return { found: false, clicked: false };
}

function spaceCheckComposerEmpty() {
  var candidates = [];
  var textareas = document.querySelectorAll('textarea');
  for (var i = 0; i < textareas.length; i++) {
    var ta = textareas[i];
    if (!ta.disabled && !ta.readOnly && ta.getBoundingClientRect().width >= 40) candidates.push(ta);
  }
  var editables = document.querySelectorAll('[contenteditable="true"]');
  for (var j = 0; j < editables.length; j++) {
    var ed = editables[j];
    if (ed.getBoundingClientRect().width >= 40) candidates.push(ed);
  }
  candidates.sort(function (a, b) {
    return b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom;
  });
  var el = candidates[0];
  if (!el) return { isEmpty: true };
  var txt =
    el.tagName === 'TEXTAREA' || el.tagName === 'INPUT'
      ? el.value || ''
      : el.innerText || el.textContent || '';
  return { isEmpty: txt.trim().length === 0 };
}

function spacePollReply(params) {
  function queryAssistantNodes() {
    var primary = document.querySelectorAll(
      '[data-message-item][data-message-role="assistant"], ' +
        '[data-message-author-role="assistant"], ' +
        '[data-testid*="assistant-message" i], ' +
        '[aria-label*="Assistant message" i], ' +
        '[data-role="assistant"]'
    );
    if (primary && primary.length > 0) return Array.prototype.slice.call(primary);
    var fallback = document.querySelectorAll('main [class*="prose"], main article');
    return Array.prototype.slice.call(fallback || []);
  }
  function cleanText(el) {
    if (!el) return '';
    return String(el.innerText || el.textContent || '').trim();
  }
  function normalizeText(val) {
    return String(val || '').replace(/\s+/g, ' ').trim();
  }
  function isGeneratingNow() {
    var stopBtn = document.querySelector(
      'button[aria-label*="stop" i], button[data-testid*="stop" i], ' +
        '[data-streaming="true"], [aria-busy="true"], [data-status="running"], ' +
        '[data-state="running"], main [role="progressbar"], main [class*="animate-spin"]'
    );
    if (!stopBtn) return false;
    var r = stopBtn.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  var users = Array.prototype.slice.call(
    document.querySelectorAll(
      '[data-message-item][data-message-role="user"], ' +
        '[data-message-author-role="user"], ' +
        '[data-testid*="user-message" i], ' +
        '[data-role="user"]'
    )
  );
  var marker = params.userMessageMarker || '';
  var sentUser = users.slice(params.baselineUserCount || 0).find(function (node) {
    return marker && normalizeText(cleanText(node)).indexOf(normalizeText(marker)) !== -1;
  });
  var nextUser = sentUser ? users[users.indexOf(sentUser) + 1] : null;
  function followsSentUser(node) {
    if (!sentUser || node === sentUser) return false;
    var position = sentUser.compareDocumentPosition(node);
    if (!(position & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
    return !nextUser || Boolean(node.compareDocumentPosition(nextUser) & Node.DOCUMENT_POSITION_FOLLOWING);
  }
  var nodes = queryAssistantNodes();
  var nodeCandidate = '';
  if (sentUser) {
    var replies = Array.prototype.filter.call(nodes, followsSentUser);
    nodeCandidate = replies.map(cleanText).filter(Boolean).join('\n\n');
  } else if (nodes.length > (params.baselineAssistantCount || 0)) {
    nodeCandidate = nodes
      .slice(params.baselineAssistantCount || 0)
      .map(cleanText)
      .filter(Boolean)
      .join('\n\n');
  } else if (nodes.length > 0) {
    var lastText = cleanText(nodes[nodes.length - 1]);
    if (lastText && lastText !== (params.baselineLastAssistantText || '')) {
      nodeCandidate = lastText;
    }
  }
  return {
    isGenerating: isGeneratingNow(),
    nodeCandidate: nodeCandidate,
  };
}

function buildCallScript(fn, ...args) {
  const serializedArgs = args.map((a) => JSON.stringify(a)).join(', ');
  return `(${fn.toString()})(${serializedArgs});`;
}

module.exports = {
  USAGE_OBSERVER_SCRIPT: buildCallScript(installMuseObserver),
  WAKE_MUSE_SCRIPT: buildCallScript(spaceWakeMuse),
  KEEPALIVE_FRAME_SCRIPT: buildCallScript(spaceKeepaliveFrame),
  PROBE_COMPOSER_SCRIPT: buildCallScript(spaceProbeComposer),
  CAPTURE_BASELINE_SCRIPT: buildCallScript(spaceCaptureBaseline),
  CHECK_COMPOSER_EMPTY_SCRIPT: buildCallScript(spaceCheckComposerEmpty),
  buildAttachFilesScript: (files) => buildCallScript(spaceAttachFiles, files),
  buildInjectPromptScript: (promptText) => buildCallScript(spaceInjectPrompt, promptText),
  buildFindOrClickSendScript: (doClick) => buildCallScript(spaceFindOrClickSend, Boolean(doClick)),
  buildPollReplyScript: (params) => buildCallScript(spacePollReply, params),
};
