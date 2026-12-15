'use strict';

const fs = require('fs');
const path = require('path');
const {
  WAKE_MUSE_SCRIPT,
  KEEPALIVE_FRAME_SCRIPT,
  PROBE_COMPOSER_SCRIPT,
  CAPTURE_BASELINE_SCRIPT,
  CHECK_COMPOSER_EMPTY_SCRIPT,
  buildAttachFilesScript,
  buildInjectPromptScript,
  buildFindOrClickSendScript,
  buildPollReplyScript,
} = require('./observer-scripts');

const MAX_AGENT_RELAY_DEPTH = 4;
const MAX_GROUP_ATTACHMENTS = 3;
const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024; // 6 MB

function sleep(ms, signal = null) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      const err = new Error('Dispatch dibatalkan');
      err.name = 'AbortError';
      reject(err);
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      const err = new Error('Dispatch dibatalkan');
      err.name = 'AbortError';
      reject(err);
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

function compactMentionKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function normalizeRoomName(raw) {
  return (
    String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'main'
  );
}

function formatAttachmentSize(bytes) {
  if (!bytes || bytes <= 0) return '';
  const kb = bytes / 1024;
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(kb))} KB`;
}

function buildRoomMembers(profiles, cookieIdsSet) {
  const used = new Set();
  return profiles.map((profile) => {
    const base =
      profile.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'muse';
    let mention = base;
    let suffix = 2;
    while (used.has(mention)) {
      mention = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(mention);
    return {
      profile,
      mention,
      hasSavedCookie: cookieIdsSet.has(profile.id),
    };
  });
}

function extractMentionedMembers(text, roster, excludeProfileId = null) {
  const raw = String(text || '');
  if (!raw.trim() || !roster.length) return [];

  if (/(?:^|\s)@(?:semua|all)(?=\s|$|[.,!?])/i.test(raw)) {
    return roster.filter((m) => m.profile.id !== excludeProfileId);
  }

  const mentionMatches = [...raw.matchAll(/(?<![\p{L}\p{N}_@])@([a-zA-Z0-9_-]+)/gu)];
  const handleKeys = new Set(
    mentionMatches.map((m) => compactMentionKey(m[1])).filter(Boolean)
  );

  return roster.filter((candidate) => {
    if (excludeProfileId && candidate.profile.id === excludeProfileId) return false;
    const mentionKey = compactMentionKey(candidate.mention);
    const labelKey = compactMentionKey(candidate.profile.name);
    if (handleKeys.has(mentionKey) || (labelKey && handleKeys.has(labelKey))) {
      return true;
    }
    const escapedLabel = candidate.profile.name
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!escapedLabel) return false;
    const spacedRe = new RegExp(`(?<![\\p{L}\\p{N}_@])@${escapedLabel}(?![\\p{L}\\p{N}_])`, 'iu');
    return spacedRe.test(raw);
  });
}

function isNoiseStatus(text, isGenerating) {
  const lower = String(text || '').trim().toLowerCase();
  const exactNoise =
    lower === 'thinking...' ||
    lower === 'thinking' ||
    lower === 'loading...' ||
    lower === 'generating...' ||
    lower === 'mengetik...' ||
    lower === 'searching the web...' ||
    lower === 'working...' ||
    lower === 'running...' ||
    lower === 'checking...' ||
    lower.startsWith('connecting');
  if (exactNoise) return true;
  if (
    isGenerating &&
    lower.length < 48 &&
    (lower.startsWith('checking') ||
      lower.startsWith('running') ||
      lower.startsWith('searching') ||
      lower.startsWith('memeriksa') ||
      lower.startsWith('sebentar'))
  ) {
    return true;
  }
  return false;
}

function cleanReplyText(raw) {
  const junkLines = new Set([
    'copy',
    'copied',
    'copied!',
    'regenerate',
    'retry',
    'good response',
    'bad response',
    'like',
    'dislike',
    'share',
    'edit',
  ]);
  const lines = String(raw || '').split(/\r?\n/);
  while (lines.length > 0) {
    const tail = lines[lines.length - 1].trim().toLowerCase();
    if (!tail || junkLines.has(tail)) lines.pop();
    else break;
  }
  return lines.join('\n').trim().slice(0, 8000);
}

function guessMimeType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.csv': 'text/csv',
    '.json': 'application/json',
    '.zip': 'application/zip',
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.py': 'text/x-python',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  return map[ext] || 'application/octet-stream';
}

class GroupSpaceManager {
  constructor({ store, viewPool, onBroadcast }) {
    this.store = store;
    this.viewPool = viewPool;
    this.onBroadcast = onBroadcast || (() => {});

    this.state = this.store.loadGroupSpaceData();
    this.cloudMessages = [];
    this.cloudConnected = false;
    this.cloudStatus = '';
    this.errorMessage = null;

    this.activeTurnCounts = new Map(); // profileId -> count
    this.statusByAccount = new Map(); // profileId -> status text
    this.accountChains = new Map(); // profileId -> Promise mutex chain
    this.suppressUnreadUntil = new Map(); // profileId -> timestamp ms
    this.abortController = null;
    this.pollTimer = null;
  }

  shouldSuppressUnread(profileId) {
    if ((this.activeTurnCounts.get(profileId) || 0) > 0) return true;
    const until = this.suppressUnreadUntil.get(profileId);
    if (!until) return false;
    if (Date.now() <= until) return true;
    this.suppressUnreadUntil.delete(profileId);
    return false;
  }

  _markSuppressed(profileId, durationMs = 5500) {
    const target = Date.now() + durationMs;
    const prev = this.suppressUnreadUntil.get(profileId) || 0;
    this.suppressUnreadUntil.set(profileId, Math.max(prev, target));
  }

  async getRoster() {
    const profiles = this.store.loadProfiles();
    const cookieIds = new Set(await this.viewPool.getCookieAccountIds(profiles));
    return buildRoomMembers(profiles, cookieIds);
  }

  getMessages() {
    if (this.state.config.mode === 'cloud') {
      return [...this.cloudMessages];
    }
    const room = this.state.config.roomName || 'main';
    return [...(this.state.localRooms[room] || [])];
  }

  getDispatchSummary(roster) {
    const activeIds = [];
    for (const [id, count] of this.activeTurnCounts.entries()) {
      if (count > 0) activeIds.push(id);
    }
    if (activeIds.length === 0) {
      return { activeAccountIds: [], dispatchStatus: null };
    }
    const activeMembers = roster.filter((m) => activeIds.includes(m.profile.id));
    let dispatchStatus = null;
    if (activeMembers.length === 1) {
      const only = activeMembers[0];
      dispatchStatus =
        this.statusByAccount.get(only.profile.id) || `${only.profile.name} sedang menjawab...`;
    } else if (activeMembers.length > 1) {
      dispatchStatus = `Berjalan paralel (${activeMembers.length} akun): ${activeMembers
        .map((m) => m.profile.name)
        .join(', ')}`;
    } else {
      dispatchStatus = `Memproses (${activeIds.length} akun)...`;
    }
    return { activeAccountIds: activeIds, dispatchStatus };
  }

  async getSnapshot() {
    const roster = await this.getRoster();
    const { activeAccountIds, dispatchStatus } = this.getDispatchSummary(roster);
    return {
      config: { ...this.state.config },
      localRoomNames: Object.keys(this.state.localRooms),
      members: roster.map((m) => ({
        id: m.profile.id,
        name: m.profile.name,
        theme: m.profile.theme,
        avatarIcon: m.profile.avatarIcon,
        avatarDataUrl: m.profile.avatarDataUrl,
        mention: m.mention,
        hasSavedCookie: m.hasSavedCookie,
      })),
      messages: this.getMessages(),
      activeAccountIds,
      dispatchStatus,
      cloudConnected: this.cloudConnected,
      cloudStatus: this.cloudStatus,
      errorMessage: this.errorMessage,
    };
  }

  async _emitSnapshot() {
    try {
      const snap = await this.getSnapshot();
      this.onBroadcast(snap);
    } catch (_) {}
  }

  // ---------- Config & Room Management ----------

  async updateConfig(newConfig) {
    this.cancelDispatch();
    const mode = newConfig && newConfig.mode === 'cloud' ? 'cloud' : 'local';
    const roomName = normalizeRoomName(newConfig && newConfig.roomName);
    const baseUrl = String((newConfig && newConfig.baseUrl) || '')
      .trim()
      .replace(/\/+$/, '');
    const token = String((newConfig && newConfig.token) || '').trim();
    const displayName =
      String((newConfig && newConfig.displayName) || 'Anda')
        .trim()
        .slice(0, 40) || 'Anda';

    this.state.config = { mode, baseUrl, roomName, token, displayName };
    if (!Array.isArray(this.state.localRooms[roomName])) {
      this.state.localRooms[roomName] = [];
    }
    this.store.saveGroupSpaceData(this.state);
    this.errorMessage = null;

    if (mode === 'cloud') {
      this.cloudMessages = [];
      const health = await this.testCloudHealth();
      if (health.ok) {
        await this.refreshCloudMessages(true);
        this.startCloudPolling();
      } else {
        this.stopCloudPolling();
      }
      await this._emitSnapshot();
      return health;
    }

    this.stopCloudPolling();
    this.cloudConnected = false;
    this.cloudStatus = 'Mode ruang lokal aktif';
    await this._emitSnapshot();
    return { ok: true, message: `Ruang lokal #${roomName} aktif` };
  }

  async switchLocalRoom(roomName) {
    const clean = normalizeRoomName(roomName);
    if (!Array.isArray(this.state.localRooms[clean])) {
      this.state.localRooms[clean] = [];
    }
    this.state.config.mode = 'local';
    this.state.config.roomName = clean;
    this.store.saveGroupSpaceData(this.state);
    this.stopCloudPolling();
    this.errorMessage = null;
    await this._emitSnapshot();
    return { ok: true, roomName: clean };
  }

  async deleteLocalRoom(roomName) {
    const clean = normalizeRoomName(roomName);
    const keys = Object.keys(this.state.localRooms);
    if (clean === 'main' && keys.length <= 1) {
      this.state.localRooms.main = [];
    } else {
      delete this.state.localRooms[clean];
      if (!Object.keys(this.state.localRooms).length) {
        this.state.localRooms.main = [];
      }
    }
    if (!this.state.localRooms[this.state.config.roomName]) {
      this.state.config.roomName = Object.keys(this.state.localRooms)[0];
    }
    this.store.saveGroupSpaceData(this.state);
    await this._emitSnapshot();
    return { ok: true };
  }

  // ---------- Cloud Space REST Client ----------

  _cloudHeaders() {
    const headers = {
      Accept: 'application/json',
      'User-Agent': 'MuseMulti-Linux/1.0.0',
    };
    if (this.state.config.token) {
      headers.Authorization = `Bearer ${this.state.config.token}`;
    }
    return headers;
  }

  async testCloudHealth() {
    const { baseUrl, roomName } = this.state.config;
    if (!baseUrl || !baseUrl.startsWith('https://')) {
      this.cloudConnected = false;
      this.cloudStatus = 'URL Cloudflare Space harus diawali https://';
      return { ok: false, message: this.cloudStatus };
    }
    try {
      const endpoint = `${baseUrl}/api/health?room=${encodeURIComponent(roomName)}`;
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: this._cloudHeaders(),
        signal: AbortSignal.timeout(9000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Server merespons HTTP ${res.status}`);
      }
      this.cloudConnected = true;
      this.cloudStatus = `Terhubung ke Space (room #${roomName})`;
      return { ok: true, message: this.cloudStatus };
    } catch (err) {
      this.cloudConnected = false;
      this.cloudStatus = err.message || 'Gagal terhubung ke Cloudflare Space';
      return { ok: false, message: this.cloudStatus };
    }
  }

  async refreshCloudMessages(initial = false) {
    if (this.state.config.mode !== 'cloud') return;
    const { baseUrl, roomName } = this.state.config;
    if (!baseUrl.startsWith('https://')) return;
    const afterId =
      !initial && this.cloudMessages.length
        ? Math.max(...this.cloudMessages.map((m) => Number(m.id) || 0))
        : 0;
    try {
      const endpoint = `${baseUrl}/api/messages?room=${encodeURIComponent(roomName)}&after=${afterId}&limit=100`;
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: this._cloudHeaders(),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const incoming = Array.isArray(json.messages) ? json.messages : [];
      this.cloudConnected = true;
      if (initial) {
        this.cloudMessages = incoming.slice(-200);
        await this._emitSnapshot();
      } else if (incoming.length > 0) {
        const seen = new Set(this.cloudMessages.map((m) => m.id));
        const added = incoming.filter((m) => !seen.has(m.id));
        if (added.length > 0) {
          this.cloudMessages = [...this.cloudMessages, ...added].slice(-200);
          await this._emitSnapshot();
        }
      }
    } catch (err) {
      if (initial) {
        this.cloudConnected = false;
        this.errorMessage = err.message || 'Gagal memuat pesan Space';
        await this._emitSnapshot();
      }
    }
  }

  startCloudPolling() {
    this.stopCloudPolling();
    if (this.state.config.mode !== 'cloud' || !this.state.config.baseUrl.startsWith('https://')) {
      return;
    }
    this.pollTimer = setInterval(() => {
      this.refreshCloudMessages(false).catch(() => {});
    }, 3000);
  }

  stopCloudPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async _persistMessage({ sender, role, text, mentions }) {
    const cleanRole = role === 'agent' ? 'agent' : 'user';
    const cleanSender = String(sender || 'Anda').trim() || 'Anda';
    const cleanMentions = Array.isArray(mentions) ? mentions : [];

    if (this.state.config.mode === 'cloud') {
      const { baseUrl, roomName } = this.state.config;
      if (!baseUrl.startsWith('https://')) {
        throw new Error('URL Cloudflare Space belum diatur.');
      }
      const res = await fetch(`${baseUrl}/api/messages`, {
        method: 'POST',
        headers: {
          ...this._cloudHeaders(),
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify({
          room: roomName,
          sender: cleanSender,
          role: cleanRole,
          text,
          mentions: cleanMentions,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.message) {
        throw new Error(data.error || `Gagal menyimpan pesan ke Space (HTTP ${res.status})`);
      }
      const created = data.message;
      if (!this.cloudMessages.some((m) => m.id === created.id)) {
        this.cloudMessages = [...this.cloudMessages, created].slice(-200);
      }
      return created;
    }

    const room = this.state.config.roomName || 'main';
    if (!Array.isArray(this.state.localRooms[room])) {
      this.state.localRooms[room] = [];
    }
    const msg = {
      id: this.state.nextLocalId++,
      sender: cleanSender,
      role: cleanRole,
      text,
      mentions: cleanMentions,
      createdAt: Date.now(),
    };
    this.state.localRooms[room] = [...this.state.localRooms[room], msg].slice(-200);
    this.store.saveGroupSpaceData(this.state);
    return msg;
  }

  async deleteMessage(messageId) {
    if (this.state.config.mode === 'cloud') {
      const { baseUrl, roomName } = this.state.config;
      const res = await fetch(
        `${baseUrl}/api/messages?room=${encodeURIComponent(roomName)}&id=${encodeURIComponent(messageId)}`,
        {
          method: 'DELETE',
          headers: this._cloudHeaders(),
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!res.ok) throw new Error(`Gagal menghapus pesan (HTTP ${res.status})`);
      this.cloudMessages = this.cloudMessages.filter((m) => m.id !== messageId);
    } else {
      const room = this.state.config.roomName || 'main';
      this.state.localRooms[room] = (this.state.localRooms[room] || []).filter(
        (m) => m.id !== messageId
      );
      this.store.saveGroupSpaceData(this.state);
    }
    await this._emitSnapshot();
    return { ok: true };
  }

  async clearRoomHistory() {
    this.cancelDispatch();
    if (this.state.config.mode === 'cloud') {
      const { baseUrl, roomName } = this.state.config;
      const res = await fetch(`${baseUrl}/api/messages?room=${encodeURIComponent(roomName)}`, {
        method: 'DELETE',
        headers: this._cloudHeaders(),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`Gagal membersihkan room (HTTP ${res.status})`);
      this.cloudMessages = [];
    } else {
      const room = this.state.config.roomName || 'main';
      this.state.localRooms[room] = [];
      this.store.saveGroupSpaceData(this.state);
    }
    this.errorMessage = null;
    await this._emitSnapshot();
    return { ok: true };
  }

  async buildAgentCurlPrompt(profileId) {
    const roster = await this.getRoster();
    const member = roster.find((m) => m.profile.id === profileId) || roster[0];
    if (!member) throw new Error('Belum ada profil akun.');
    const { baseUrl, roomName, token } = this.state.config;
    const url = baseUrl || 'https://your-space-worker.example.workers.dev';
    const authFlag = token ? ` -H "Authorization: Bearer ${token}"` : '';
    return [
      'Kamu terhubung ke grup diskusi bersama bernama Muse Space.',
      `- Namamu di grup: ${member.profile.name}`,
      `- Handle mention kamu: @${member.mention}`,
      `- Room: ${roomName}`,
      '',
      '1. Cara membaca pesan terbaru di grup:',
      `curl -s${authFlag} "${url}/api/messages?room=${roomName}&after=0"`,
      '',
      '2. Cara mengirim balasan ke grup:',
      `curl -s -X POST${authFlag} -H "Content-Type: application/json" \\`,
      `  -d '{"room":"${roomName}","sender":"${member.profile.name}","role":"agent","text":"<isi balasanmu>"}' \\`,
      `  "${url}/api/messages"`,
      '',
      `Cek pesan terbaru di grup tersebut. Jika ada pesan untuk @${member.mention} atau semua anggota, segera balas dengan ringkas dan jelas.`,
    ].join('\n');
  }

  // ---------- Send & Parallel WebView Turn Dispatch ----------

  cancelDispatch() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    for (const id of this.activeTurnCounts.keys()) {
      this.viewPool.setProtected(id, false);
    }
    this.activeTurnCounts.clear();
    this.statusByAccount.clear();
    this._emitSnapshot();
    return { cancelled: true };
  }

  _readAttachmentsFromPaths(filePaths) {
    if (!Array.isArray(filePaths) || !filePaths.length) return [];
    const payloads = [];
    for (const fp of filePaths.slice(0, MAX_GROUP_ATTACHMENTS)) {
      if (typeof fp !== 'string' || !fp.trim()) continue;
      const stat = fs.statSync(fp);
      if (!stat.isFile()) continue;
      if (stat.size > MAX_ATTACHMENT_BYTES) {
        throw new Error(`Ukuran file maksimal 6 MB per lampiran (${path.basename(fp)} terlalu besar).`);
      }
      const bytes = fs.readFileSync(fp);
      payloads.push({
        fileName: path.basename(fp),
        mimeType: guessMimeType(fp),
        sizeBytes: stat.size,
        base64Data: bytes.toString('base64'),
      });
    }
    return payloads;
  }

  async sendUserMessage({ text, selectedIds = [], replyToId = null, attachmentPaths = [] }) {
    const rawText = String(text || '').trim();
    const attachments = this._readAttachmentsFromPaths(attachmentPaths);
    if (!rawText && attachments.length === 0) {
      throw new Error('Tulis pesan atau lampirkan file terlebih dahulu.');
    }

    const roster = await this.getRoster();
    if (!roster.length) {
      throw new Error('Tambahkan dan login minimal satu akun Muse terlebih dahulu.');
    }

    const mentionedMembers = extractMentionedMembers(rawText, roster, null);
    const selectedSet = new Set([
      ...(Array.isArray(selectedIds) ? selectedIds : []),
      ...mentionedMembers.map((m) => m.profile.id),
    ]);
    const explicitRecipients = roster.filter((m) => selectedSet.has(m.profile.id));
    const dispatchTargets =
      explicitRecipients.length > 0
        ? explicitRecipients
        : roster.filter((m) => m.hasSavedCookie).slice(0, 6);
    const finalTargets = dispatchTargets.length > 0 ? dispatchTargets : roster.slice(0, 1);

    const allMessages = this.getMessages();
    const replyTarget =
      replyToId != null ? allMessages.find((m) => m.id === replyToId) || null : null;

    const effectiveInput =
      rawText ||
      (attachments.length === 1
        ? 'Tolong periksa file lampiran ini.'
        : `Tolong periksa ${attachments.length} file lampiran ini.`);

    const missingPrefix = explicitRecipients
      .filter((m) => !new RegExp(`@${m.mention}\\b`, 'i').test(effectiveInput))
      .map((m) => `@${m.mention}`)
      .join(' ');
    const bodyText = missingPrefix ? `${missingPrefix} ${effectiveInput}` : effectiveInput;

    const attachmentBadges = attachments
      .map((item) => {
        const sz = formatAttachmentSize(item.sizeBytes);
        return sz ? `📎 ${item.fileName} (${sz})` : `📎 ${item.fileName}`;
      })
      .join('\n');
    const displayBody = attachmentBadges ? `${bodyText}\n${attachmentBadges}` : bodyText;
    const formattedText = replyTarget
      ? `↩ ${replyTarget.sender}: "${String(replyTarget.text || '')
          .replace(/\n+/g, ' ')
          .trim()
          .slice(0, 90)}"\n${displayBody}`
      : displayBody;

    this.errorMessage = null;
    const created = await this._persistMessage({
      sender: this.state.config.displayName || 'Anda',
      role: 'user',
      text: formattedText,
      mentions: explicitRecipients.map((m) => m.mention),
    });
    await this._emitSnapshot();

    if (!this.abortController || this.abortController.signal.aborted) {
      this.abortController = new AbortController();
    }

    // Jalankan relay paralel di latar belakang agar UI langsung responsif
    this._launchParallelRelay({
      targets: finalTargets,
      roster,
      latestUserText: bodyText,
      replyTo: replyTarget,
      fromSender: null,
      relayDepth: 0,
      attachments,
      signal: this.abortController.signal,
    }).catch(() => {});

    return { message: created };
  }

  async resendMessage(messageId) {
    const allMessages = this.getMessages();
    const msg = allMessages.find((m) => m.id === messageId);
    if (!msg) throw new Error('Pesan tidak ditemukan.');
    const roster = await this.getRoster();
    const mentioned = extractMentionedMembers(msg.text, roster, null);
    const targets =
      mentioned.length > 0
        ? mentioned
        : roster.filter((m) => m.hasSavedCookie).slice(0, 6);
    if (!targets.length) throw new Error('Tidak ada akun target yang siap.');

    this.errorMessage = null;
    if (!this.abortController || this.abortController.signal.aborted) {
      this.abortController = new AbortController();
    }
    this._launchParallelRelay({
      targets,
      roster,
      latestUserText: msg.text,
      replyTo: null,
      fromSender: null,
      relayDepth: 0,
      attachments: [],
      signal: this.abortController.signal,
    }).catch(() => {});
    return { ok: true };
  }

  _enqueueAccountTurn(profileId, taskFn) {
    const prev = this.accountChains.get(profileId) || Promise.resolve();
    const next = prev.catch(() => {}).then(taskFn);
    this.accountChains.set(profileId, next);
    return next;
  }

  async _launchParallelRelay({
    targets,
    roster,
    latestUserText,
    replyTo,
    fromSender,
    relayDepth,
    attachments,
    signal,
  }) {
    const failures = [];
    const readyTargets = [];

    for (const member of targets) {
      if (!member.hasSavedCookie) {
        failures.push(
          `${member.profile.name} belum login di muse.ai. Buka akun di tab Akun untuk login dulu.`
        );
      } else {
        readyTargets.push(member);
      }
    }

    if (!readyTargets.length) {
      if (failures.length) {
        this.errorMessage = [...new Set(failures)].join(' | ');
        await this._emitSnapshot();
      }
      return;
    }

    const recentMessages = this.getMessages().slice(-8);
    const roomName = this.state.config.roomName || 'main';

    for (const member of readyTargets) {
      const id = member.profile.id;
      this.activeTurnCounts.set(id, (this.activeTurnCounts.get(id) || 0) + 1);
      this.viewPool.setProtected(id, true);
      this.statusByAccount.set(
        id,
        fromSender ? `Estafet ${fromSender} → ${member.profile.name}...` : `Membangunkan ${member.profile.name}...`
      );
    }
    await this._emitSnapshot();

    await Promise.all(
      readyTargets.map((member) =>
        this._enqueueAccountTurn(member.profile.id, async () => {
          const id = member.profile.id;
          try {
            const replyText = await this._dispatchSingleTurn({
              member,
              roomName,
              allMembers: roster,
              recentMessages,
              latestUserText,
              replyTo,
              fromSender,
              relayDepth,
              attachments,
              signal,
              onProgress: (status) => {
                this.statusByAccount.set(id, fromSender ? `Estafet: ${status}` : status);
                this._emitSnapshot();
              },
            });

            const estafetTargets = extractMentionedMembers(replyText, roster, id);
            const savedMsg = await this._persistMessage({
              sender: member.profile.name,
              role: 'agent',
              text: replyText,
              mentions: estafetTargets.map((t) => t.mention),
            });
            await this._emitSnapshot();

            if (
              savedMsg &&
              estafetTargets.length > 0 &&
              relayDepth < MAX_AGENT_RELAY_DEPTH &&
              !signal.aborted
            ) {
              this._launchParallelRelay({
                targets: estafetTargets,
                roster,
                latestUserText: replyText,
                replyTo: savedMsg,
                fromSender: member.profile.name,
                relayDepth: relayDepth + 1,
                attachments: [],
                signal,
              }).catch(() => {});
            }
          } catch (err) {
            if (err && err.name !== 'AbortError') {
              failures.push(err.message || `${member.profile.name} gagal menjawab.`);
            }
          } finally {
            this._markSuppressed(id, 5500);
            const entry = this.viewPool.entries.get(id);
            if (entry && entry.view && !entry.view.webContents.isDestroyed()) {
              entry.view.webContents
                .executeJavaScript(
                  'window.__museResetUnreadBaseline && window.__museResetUnreadBaseline(); window.__museSyncUsageNow && window.__museSyncUsageNow(false);',
                  true
                )
                .catch(() => {});
            }
            const rem = (this.activeTurnCounts.get(id) || 1) - 1;
            if (rem <= 0) {
              this.activeTurnCounts.delete(id);
              this.statusByAccount.delete(id);
              this.viewPool.setProtected(id, false);
            } else {
              this.activeTurnCounts.set(id, rem);
            }
            await this._emitSnapshot();
          }
        })
      )
    );

    if (failures.length && !signal.aborted) {
      this.errorMessage = [...new Set(failures)].join(' | ');
      await this._emitSnapshot();
    }
  }

  _buildTurnPrompt({
    member,
    roomName,
    allMembers,
    recentMessages,
    latestUserText,
    replyTo,
    fromSender,
    relayDepth,
    attachments,
  }) {
    const others =
      allMembers
        .filter((m) => m.profile.id !== member.profile.id)
        .map((m) => `${m.profile.name} (@${m.mention})`)
        .join(', ') || 'tidak ada';

    const lines = [
      `[Muse Space #${roomName}] Kamu adalah ${member.profile.name} (@${member.mention}). Anggota lain: ${others}.`,
    ];
    if (Array.isArray(member.profile.scheduledTasks) && member.profile.scheduledTasks.length) {
      lines.push(`Daftar tugas terdeteksi di akunmu: ${member.profile.scheduledTasks.slice(0, 6).join('; ')}`);
    }
    if (recentMessages.length) {
      lines.push('Riwayat obrolan grup:');
      for (const msg of recentMessages) {
        const compact = String(msg.text || '').replace(/\n+/g, ' ').trim().slice(0, 360);
        lines.push(`- ${msg.sender}: ${compact}`);
      }
    }
    if (replyTo && !fromSender) {
      const snippet = String(replyTo.text || '').replace(/\n+/g, ' ').trim().slice(0, 240);
      lines.push(`Membalas pesan dari ${replyTo.sender}: "${snippet}"`);
    }
    if (attachments.length) {
      lines.push(
        `Lampiran file yang disertakan langsung di chat ini: ${attachments.map((a) => a.fileName).join(', ')}.`
      );
    }
    if (fromSender) {
      lines.push(`Pesan estafet dari ${fromSender} untuk kamu: ${latestUserText}`);
      lines.push(
        `Pesan terbaru adalah tugas estafet dari ${fromSender} yang men-tag kamu di Muse Multi. Kerjakan tugas itu sampai tuntas menggunakan kemampuan dan tools Muse yang tersedia pada akun ini.`
      );
    } else {
      lines.push(`Pesan untuk kamu: ${latestUserText}`);
      lines.push(
        'Pesan terbaru adalah tugas spesifik dari pengguna yang men-tag kamu di Muse Multi. Kerjakan tugas itu sampai tuntas menggunakan kemampuan dan tools Muse yang tersedia pada akun ini.'
      );
    }
    lines.push(
      'Lakukan tindakan yang diminta sebelum membalas. Jangan berhenti pada rencana, konfirmasi, atau ringkasan cara mengerjakannya.'
    );
    lines.push(
      'Sesudah selesai, jelaskan dengan ringkas dan jelas apa yang dikerjakan dan hasil konkretnya.'
    );
    if (relayDepth < MAX_AGENT_RELAY_DEPTH) {
      lines.push(
        'Jika perlu mengoper/estafet ke anggota lain di grup, sebut @handle mereka (dari daftar anggota lain) agar sistem otomatis memanggil mereka.'
      );
    } else {
      lines.push(
        'Ini giliran estafet terakhir, berikan jawaban penutup yang tuntas tanpa men-tag anggota lain.'
      );
    }
    lines.push(`Balas di Group Room sebagai ${member.profile.name} dengan penjelasan hasil yang substantif.`);
    return lines.join('\n');
  }

  _sendTrustedClick(wc, x, y) {
    if (!wc || wc.isDestroyed() || x <= 0 || y <= 0) return;
    try {
      wc.focus();
      wc.sendInputEvent({ type: 'mouseMove', x, y });
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    } catch (_) {}
  }

  async _dispatchSingleTurn({
    member,
    roomName,
    allMembers,
    recentMessages,
    latestUserText,
    replyTo,
    fromSender,
    relayDepth,
    attachments,
    signal,
    onProgress,
  }) {
    const label = member.profile.name;
    const isForeground = this.viewPool.activeProfileId === member.profile.id;
    const entry = this.viewPool.ensureAccountView(member.profile.id, {
      forBackground: !isForeground,
    });
    const wc = entry.view.webContents;

    await wc.executeJavaScript(KEEPALIVE_FRAME_SCRIPT, true).catch(() => {});
    await wc.executeJavaScript(WAKE_MUSE_SCRIPT, true).catch(() => {});

    // 1. Tunggu kotak chat composer siap di muse.ai
    let loginHits = 0;
    let composerProbe = null;
    for (let attempt = 0; attempt < 56; attempt += 1) {
      if (signal && signal.aborted) {
        const err = new Error('Dispatch dibatalkan');
        err.name = 'AbortError';
        throw err;
      }
      const probe = await wc.executeJavaScript(PROBE_COMPOSER_SCRIPT, true).catch(() => null);
      if (probe && probe.onMuse && probe.hasComposer) {
        composerProbe = probe;
        break;
      }
      if (probe && probe.looksLogin) {
        loginHits += 1;
        if (loginHits >= 10) {
          throw new Error(`${label} belum login di muse.ai. Buka tab Akun untuk login dulu.`);
        }
      } else {
        loginHits = 0;
      }
      if (attempt === 6 || attempt === 18 || attempt === 34) {
        await wc.executeJavaScript(WAKE_MUSE_SCRIPT, true).catch(() => {});
      }
      if (attempt === 10) {
        onProgress(`Memuat halaman chat ${label}...`);
      }
      await sleep(250, signal);
    }

    if (!composerProbe) {
      throw new Error(`Kotak chat ${label} belum siap di muse.ai. Coba buka akun sekali lalu ulangi.`);
    }

    // 2. Tangkap baseline pesan sebelum kirim
    const baseline = (await wc.executeJavaScript(CAPTURE_BASELINE_SCRIPT, true).catch(() => null)) || {
      userCount: 0,
      assistantCount: 0,
      lastAssistantText: '',
    };

    // 3. Lampirkan file bila ada, lalu injeksikan prompt
    if (attachments.length > 0) {
      onProgress(`Melampirkan ${attachments.length} file ke ${label}...`);
      await wc
        .executeJavaScript(
          buildAttachFilesScript(
            attachments.map((a) => ({
              fileName: a.fileName,
              mimeType: a.mimeType,
              base64Data: a.base64Data,
            }))
          ),
          true
        )
        .catch(() => {});
      await sleep(950, signal);
    }

    onProgress(`Mengirim ke ${label}...`);
    if (composerProbe.cx > 0 && composerProbe.cy > 0) {
      this._sendTrustedClick(wc, composerProbe.cx, composerProbe.cy);
      await sleep(60, signal);
    }

    const prompt = this._buildTurnPrompt({
      member,
      roomName,
      allMembers,
      recentMessages,
      latestUserText,
      replyTo,
      fromSender,
      relayDepth,
      attachments,
    });

    const injected = await wc
      .executeJavaScript(buildInjectPromptScript(prompt), true)
      .catch(() => null);
    if (!injected || !injected.injected) {
      throw new Error(`Gagal memasukkan teks ke kotak chat ${label}.`);
    }

    await sleep(160, signal);

    // Klik tombol kirim (trusted click -> JS click -> Enter)
    let sentOk = false;
    const sendBtnInfo = await wc
      .executeJavaScript(buildFindOrClickSendScript(false), true)
      .catch(() => null);
    if (sendBtnInfo && sendBtnInfo.found && sendBtnInfo.cx > 0 && sendBtnInfo.cy > 0) {
      this._sendTrustedClick(wc, sendBtnInfo.cx, sendBtnInfo.cy);
      await sleep(240, signal);
      const emptyCheck = await wc
        .executeJavaScript(CHECK_COMPOSER_EMPTY_SCRIPT, true)
        .catch(() => null);
      if (emptyCheck && emptyCheck.isEmpty) sentOk = true;
    }

    if (!sentOk) {
      const jsClick = await wc
        .executeJavaScript(buildFindOrClickSendScript(true), true)
        .catch(() => null);
      await sleep(280, signal);
      const emptyCheck = await wc
        .executeJavaScript(CHECK_COMPOSER_EMPTY_SCRIPT, true)
        .catch(() => null);
      if ((emptyCheck && emptyCheck.isEmpty) || (jsClick && jsClick.clicked)) {
        sentOk = true;
      }
    }

    if (!sentOk) {
      try {
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
        wc.sendInputEvent({ type: 'char', keyCode: '\r' });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
      } catch (_) {}
      await sleep(320, signal);
    }

    // 4. Pantau streaming jawaban sampai stabil & selesai
    onProgress(`${label} sedang menjawab...`);
    const cleanMarker =
      latestUserText
        .split(/\r?\n/)
        .map((line) => line.replace(/[*_`#>]+/g, '').trim())
        .find((line) => line.length >= 6) || latestUserText.trim();

    const pollScript = buildPollReplyScript({
      baselineUserCount: baseline.userCount || 0,
      baselineAssistantCount: baseline.assistantCount || 0,
      baselineLastAssistantText: baseline.lastAssistantText || '',
      userMessageMarker: cleanMarker.slice(0, 72),
    });

    let lastCandidate = '';
    let lastChangedMs = 0;
    let lastNudgeMs = 0;
    let sawGenerating = false;
    let lastObservedGenerating = false;
    const startMs = Date.now();
    const maxWaitMs = 600000; // 10 menit untuk tugas agen kompleks

    while (Date.now() - startMs < maxWaitMs) {
      await sleep(350, signal);
      const elapsedMs = Date.now() - startMs;
      const sec = Math.floor(elapsedMs / 1000);
      if (sec >= 8 && sec % 2 === 0) {
        onProgress(`${label} memproses (${sec}d)...`);
      }
      if (elapsedMs - lastNudgeMs >= 1600) {
        lastNudgeMs = elapsedMs;
        wc.executeJavaScript(KEEPALIVE_FRAME_SCRIPT, true).catch(() => {});
      }

      const pollState = await wc.executeJavaScript(pollScript, true).catch(() => null);
      if (!pollState) continue;

      const isGenerating = Boolean(pollState.isGenerating);
      if (isGenerating) sawGenerating = true;
      lastObservedGenerating = isGenerating;

      const rawCand = String(pollState.nodeCandidate || '').trim();
      const candidate =
        rawCand.length >= 2 && !isNoiseStatus(rawCand, isGenerating) ? rawCand : '';

      if (candidate) {
        if (candidate !== lastCandidate) {
          lastCandidate = candidate;
          lastChangedMs = elapsedMs;
        } else if (!isGenerating) {
          const stableForMs = elapsedMs - lastChangedMs;
          const thresholdMs = sawGenerating ? 4500 : 7500;
          if (stableForMs >= thresholdMs) {
            return cleanReplyText(lastCandidate);
          }
        }
      }
    }

    if (lastCandidate && !lastObservedGenerating) {
      return cleanReplyText(lastCandidate);
    }
    throw new Error(`${label}: balasan belum terbaca sebelum batas waktu.`);
  }
}

module.exports = {
  GroupSpaceManager,
  MAX_GROUP_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
};
