'use strict';

const THEMES = ['ungu', 'biru', 'hijau', 'oranye', 'merah-muda', 'toska'];
const AVATAR_PRESETS = [
  { id: 'initials', label: 'Inisial', glyph: 'Aa' },
  { id: 'person', label: 'Profil', glyph: '👤' },
  { id: 'headphones', label: 'Audio', glyph: '🎧' },
  { id: 'work', label: 'Kerja', glyph: '💼' },
  { id: 'code', label: 'Kode', glyph: '💻' },
  { id: 'face', label: 'Santai', glyph: '😊' },
  { id: 'bolt', label: 'Cepat', glyph: '⚡' },
];

const state = {
  version: '1.0.0',
  releasesPageUrl: 'https://github.com/cedirusyaid/muse-multi-linux/releases',
  userDataDir: '~/.config/muse-multi',
  profiles: [],
  warmIds: new Set(),
  cookieIds: new Set(),
  activeProfileId: null,
  frontId: null,
  inspectingId: null,
  currentTab: 'accounts',
  accountFilter: 'all',
  suggestedNextName: 'Muse 1',
  settings: {
    cardSoundEnabled: true,
    backgroundMonitorEnabled: true,
    desktopNotificationsEnabled: true,
    maxWarmViews: 6,
  },
  telemetry: null,
  updateInfo: null,
  downloadedDeb: null,

  // Modal tambah/edit profil
  editingId: null,
  selectedTheme: THEMES[0],
  selectedAvatarIcon: 'initials',
  selectedAvatarDataUrl: null,

  // Grup Muse Space
  group: {
    config: { mode: 'local', baseUrl: '', roomName: 'main', token: '', displayName: 'Anda' },
    localRoomNames: ['main'],
    members: [],
    messages: [],
    activeAccountIds: [],
    dispatchStatus: null,
    cloudConnected: false,
    cloudStatus: '',
    errorMessage: null,
  },
  groupSelectedIds: new Set(),
  groupReplyTo: null,
  groupAttachments: [], // [{ path, fileName, sizeBytes }]
};

const $ = (id) => document.getElementById(id);

const els = {
  shell: $('shell'),
  toolbar: $('toolbar'),
  btnHome: $('btn-home'),
  btnBack: $('btn-back'),
  btnForward: $('btn-forward'),
  btnReload: $('btn-reload'),
  btnSwitcherPill: $('btn-switcher-pill'),
  toolbarAvatar: $('toolbar-avatar'),
  toolbarAccount: $('toolbar-account'),
  toolbarQuotaPill: $('toolbar-quota-pill'),
  toolbarOtherUnread: $('toolbar-other-unread'),
  toolbarLoading: $('toolbar-loading'),
  btnToolbarSync: $('btn-toolbar-sync'),
  btnToolbarGroup: $('btn-toolbar-group'),
  btnToolbarShortcuts: $('btn-toolbar-shortcuts'),
  popoverBackdrop: $('toolbar-popover-backdrop'),
  switcherDropdown: $('switcher-dropdown'),
  shortcutsDropdown: $('shortcuts-dropdown'),
  btnShortcutHomeUrl: $('btn-shortcut-home-url'),

  navVersion: $('nav-version'),
  navBadgeUnread: $('nav-badge-unread'),
  navBadgeGroup: $('nav-badge-group'),
  navBadgeWarm: $('nav-badge-warm'),
  navBadgeUpdate: $('nav-badge-update'),
  btnAdd: $('btn-add'),
  btnAddEmpty: $('btn-add-empty'),
  updateBanner: $('update-banner'),
  updateBannerText: $('update-banner-text'),
  btnBannerUpdate: $('btn-banner-update'),

  tabAccounts: $('tab-accounts'),
  tabGroup: $('tab-group'),
  tabMonitor: $('tab-monitor'),
  tabSettings: $('tab-settings'),

  empty: $('empty'),
  accountsStage: $('accounts-stage'),
  deck: $('deck'),
  frontDetails: $('front-details'),
  gridHeader: $('grid-header'),
  gridCount: $('grid-count'),
  grid: $('grid'),

  // Grup
  groupModeBadge: $('group-mode-badge'),
  groupRoomSelect: $('group-room-select'),
  btnNewLocalRoom: $('btn-new-local-room'),
  btnGroupCurl: $('btn-group-curl'),
  btnGroupConfig: $('btn-group-config'),
  btnGroupClear: $('btn-group-clear'),
  groupMembersBar: $('group-members-bar'),
  groupDispatchBar: $('group-dispatch-bar'),
  groupDispatchText: $('group-dispatch-text'),
  btnGroupCancel: $('btn-group-cancel'),
  groupErrorBar: $('group-error-bar'),
  groupMessages: $('group-messages'),
  groupReplyBar: $('group-reply-bar'),
  groupReplyText: $('group-reply-text'),
  btnClearReply: $('btn-clear-reply'),
  groupAttachmentsBar: $('group-attachments-bar'),
  mentionPopup: $('mention-popup'),
  groupComposerForm: $('group-composer-form'),
  btnGroupAttach: $('btn-group-attach'),
  groupInput: $('group-input'),
  btnGroupSend: $('btn-group-send'),

  // Monitor
  btnMonitorRefresh: $('btn-monitor-refresh'),
  btnMonitorFreeRam: $('btn-monitor-free-ram'),
  monUpdatedAt: $('mon-updated-at'),
  monLatencyVal: $('mon-latency-val'),
  monLatencyUnit: $('mon-latency-unit'),
  dotsRam: $('dots-ram'),
  dotsStorage: $('dots-storage'),
  dotsApp: $('dots-app'),
  monSysRam: $('mon-sys-ram'),
  monStorage: $('mon-storage'),
  monAppRam: $('mon-app-ram'),
  monRuntimeMeta: $('mon-runtime-meta'),
  monActivityTotal: $('mon-activity-total'),
  monActivityChart: $('mon-activity-chart'),
  monStatWarm: $('mon-stat-warm'),
  monStatCookie: $('mon-stat-cookie'),
  monStatSynced: $('mon-stat-synced'),
  monAccountsList: $('mon-accounts-list'),

  // Settings
  setVersionTitle: $('set-version-title'),
  setUpdateStatus: $('set-update-status'),
  btnCheckUpdate: $('btn-check-update'),
  btnOpenReleases: $('btn-open-releases'),
  updateDetailBox: $('update-detail-box'),
  updateDetailTitle: $('update-detail-title'),
  updateDetailNotes: $('update-detail-notes'),
  btnDownloadDeb: $('btn-download-deb'),
  updateProgressWrap: $('update-progress-wrap'),
  updateProgressBar: $('update-progress-bar'),
  updateProgressLabel: $('update-progress-label'),
  updateSavedBox: $('update-saved-box'),
  updateSavedText: $('update-saved-text'),
  btnCopyInstallCmd: $('btn-copy-install-cmd'),
  btnShowDebFolder: $('btn-show-deb-folder'),
  toggleCardSound: $('toggle-card-sound'),
  toggleBgMonitor: $('toggle-bg-monitor'),
  toggleDesktopNotif: $('toggle-desktop-notif'),
  selectMaxWarm: $('select-max-warm'),
  setMemoryTitle: $('set-memory-title'),
  setStoragePath: $('set-storage-path'),
  btnOpenUserdata: $('btn-open-userdata'),
  btnSettingsFreeRam: $('btn-settings-free-ram'),

  // Modal Profil
  modalBackdrop: $('modal-backdrop'),
  profileForm: $('profile-form'),
  modalTitle: $('modal-title'),
  modalAvatarPreview: $('modal-avatar-preview'),
  btnPickPhoto: $('btn-pick-photo'),
  btnClearPhoto: $('btn-clear-photo'),
  nameInput: $('profile-name'),
  iconPresets: $('icon-presets'),
  swatches: $('theme-swatches'),
  formError: $('form-error'),
  btnCancel: $('btn-cancel'),

  // Modal Quota
  quotaBackdrop: $('quota-backdrop'),
  quotaModalAvatar: $('quota-modal-avatar'),
  quotaModalName: $('quota-modal-name'),
  quotaModalSub: $('quota-modal-sub'),
  btnQuotaClose: $('btn-quota-close'),
  quotaModalTags: $('quota-modal-tags'),
  quotaPlanBadge: $('quota-plan-badge'),
  btnQuotaSyncNow: $('btn-quota-sync-now'),
  quotaBarsContainer: $('quota-bars-container'),
  quotaTasksBox: $('quota-tasks-box'),
  quotaTasksList: $('quota-tasks-list'),
  btnQuotaEdit: $('btn-quota-edit'),
  btnQuotaWarmToggle: $('btn-quota-warm-toggle'),
  btnQuotaReset: $('btn-quota-reset'),
  btnQuotaDelete: $('btn-quota-delete'),
  btnQuotaDismiss: $('btn-quota-dismiss'),
  btnQuotaEnter: $('btn-quota-enter'),

  // Modal Space Config & Curl
  spaceConfigBackdrop: $('space-config-backdrop'),
  spaceConfigForm: $('space-config-form'),
  spaceMode: $('space-mode'),
  spaceDisplayName: $('space-display-name'),
  spaceRoomName: $('space-room-name'),
  spaceCloudFields: $('space-cloud-fields'),
  spaceBaseUrl: $('space-base-url'),
  spaceToken: $('space-token'),
  spaceConfigStatus: $('space-config-status'),
  btnSpaceCancel: $('btn-space-cancel'),

  curlPromptBackdrop: $('curl-prompt-backdrop'),
  curlProfileSelect: $('curl-profile-select'),
  curlPromptOutput: $('curl-prompt-output'),
  btnCurlClose: $('btn-curl-close'),
  btnCurlCopy: $('btn-curl-copy'),

  toastContainer: $('toast-container'),
};

// ---------------------------------------------------------------------------
// Helpers & Web Audio Card-Flick Sound (Port dari CardSoundEffects.kt)
// ---------------------------------------------------------------------------

let audioCtx = null;

function playCardFlickSound() {
  if (!state.settings.cardSoundEnabled) return;
  try {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;
    if (!audioCtx) audioCtx = new AudioContextCtor();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.055);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.058);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  } catch (_) {}
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function avatarGlyph(profile) {
  if (profile.avatarIcon && profile.avatarIcon !== 'initials') {
    const preset = AVATAR_PRESETS.find((p) => p.id === profile.avatarIcon);
    if (preset) return preset.glyph;
  }
  return initials(profile.name);
}

function fillAvatarNode(node, profile, sizeClass = 'avatar-md') {
  node.className = `avatar ${sizeClass} theme-${profile.theme || 'ungu'}`;
  node.replaceChildren();
  if (profile.avatarDataUrl) {
    const img = document.createElement('img');
    img.src = profile.avatarDataUrl;
    img.alt = profile.name;
    node.append(img);
  } else {
    node.textContent = avatarGlyph(profile);
  }
}

function createAvatarNode(profile, sizeClass = 'avatar-md') {
  const node = document.createElement('div');
  fillAvatarNode(node, profile, sizeClass);
  return node;
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

function formatDuration(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  if (s < 60) return `${s}d`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return remM > 0 ? `${h}j ${remM}m` : `${h}j`;
}

function showToast(message, level = 'info') {
  if (!message) return;
  const item = el('div', `toast ${level}`, message);
  els.toastContainer.append(item);
  setTimeout(() => {
    item.remove();
  }, 3600);
}

// ---------------------------------------------------------------------------
// Shell State Sync & Tab Navigation
// ---------------------------------------------------------------------------

function applyShellState(payload) {
  if (!payload) return;
  if (payload.version) state.version = payload.version;
  if (payload.releasesPageUrl) state.releasesPageUrl = payload.releasesPageUrl;
  if (payload.userDataDir) state.userDataDir = payload.userDataDir;
  if (Array.isArray(payload.profiles)) state.profiles = payload.profiles;
  if (Array.isArray(payload.warmAccountIds)) state.warmIds = new Set(payload.warmAccountIds);
  if (Array.isArray(payload.cookieAccountIds)) state.cookieIds = new Set(payload.cookieAccountIds);
  if (Object.prototype.hasOwnProperty.call(payload, 'activeProfileId')) {
    state.activeProfileId = payload.activeProfileId;
  }
  if (payload.settings) state.settings = { ...state.settings, ...payload.settings };
  if (payload.suggestedNextName) state.suggestedNextName = payload.suggestedNextName;

  if (!state.profiles.some((p) => p.id === state.frontId)) {
    state.frontId = state.profiles.length ? state.profiles[0].id : null;
  }

  const inWorkspace = Boolean(state.activeProfileId);
  els.toolbar.hidden = !inWorkspace;
  els.shell.hidden = inWorkspace;

  renderNavBadges();
  renderToolbar();
  renderAccountsTab();
  renderSettingsTab();
  if (state.currentTab === 'monitor') {
    renderMonitorAccounts();
  }
  if (!els.quotaBackdrop.hidden && state.inspectingId) {
    const inspected = state.profiles.find((p) => p.id === state.inspectingId);
    if (inspected) renderQuotaModal(inspected);
    else closeQuotaModal();
  }
}

function renderNavBadges() {
  els.navVersion.textContent = `v${state.version} • Ubuntu`;
  const totalUnread = state.profiles.reduce((sum, p) => sum + (Number(p.unreadCount) || 0), 0);
  els.navBadgeUnread.hidden = totalUnread <= 0;
  els.navBadgeUnread.textContent = String(totalUnread);

  const warmCount = state.warmIds.size;
  els.navBadgeWarm.hidden = warmCount <= 0;
  els.navBadgeWarm.textContent = `${warmCount} RAM`;

  els.navBadgeGroup.hidden = !state.group.dispatchStatus;
  els.navBadgeUpdate.hidden = !state.updateInfo;
}

function switchTab(tabName) {
  state.currentTab = tabName;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  els.tabAccounts.hidden = tabName !== 'accounts';
  els.tabGroup.hidden = tabName !== 'group';
  els.tabMonitor.hidden = tabName !== 'monitor';
  els.tabSettings.hidden = tabName !== 'settings';

  window.museMulti.setGroupPolling(tabName === 'group');

  if (tabName === 'monitor') {
    renderMonitorAccounts();
    refreshTelemetry(false).then(() => refreshTelemetry(true));
  } else if (tabName === 'group') {
    refreshGroupState();
  } else if (tabName === 'settings') {
    refreshTelemetry(false);
  }
}

// ---------------------------------------------------------------------------
// Workspace Toolbar & Overlay Popovers
// ---------------------------------------------------------------------------

function closeToolbarPopovers() {
  if (els.popoverBackdrop.hidden) return;
  els.popoverBackdrop.hidden = true;
  els.switcherDropdown.hidden = true;
  els.shortcutsDropdown.hidden = true;
  window.museMulti.setToolbarOverlay(false);
}

function openToolbarPopover(which) {
  const isSwitcher = which === 'switcher';
  if (!els.popoverBackdrop.hidden) {
    const alreadyOpen = isSwitcher ? !els.switcherDropdown.hidden : !els.shortcutsDropdown.hidden;
    if (alreadyOpen) {
      closeToolbarPopovers();
      return;
    }
  }
  if (isSwitcher) renderSwitcherDropdown();
  els.switcherDropdown.hidden = !isSwitcher;
  els.shortcutsDropdown.hidden = isSwitcher;
  els.popoverBackdrop.hidden = false;
  window.museMulti.setToolbarOverlay(true);
}

function renderToolbar() {
  const active = state.profiles.find((p) => p.id === state.activeProfileId);
  if (!active) return;

  fillAvatarNode(els.toolbarAvatar, active, 'avatar-xs');
  els.toolbarAccount.textContent = active.name;

  const otherUnread = state.profiles
    .filter((p) => p.id !== active.id)
    .reduce((sum, p) => sum + (Number(p.unreadCount) || 0), 0);

  if (otherUnread > 0) {
    els.toolbarOtherUnread.hidden = false;
    els.toolbarOtherUnread.textContent = `💬 ${otherUnread} baru`;
  } else {
    els.toolbarOtherUnread.hidden = true;
  }

  if (active.usageQuota && typeof active.usageQuota.weeklyUsedPercent === 'number') {
    const left = Math.max(0, 100 - active.usageQuota.weeklyUsedPercent);
    els.toolbarQuotaPill.hidden = false;
    els.toolbarQuotaPill.textContent = `Sisa ${left}%`;
  } else {
    els.toolbarQuotaPill.hidden = true;
  }
}

function renderSwitcherDropdown() {
  els.switcherDropdown.replaceChildren();

  const groupBtn = el('button', 'popover-item');
  groupBtn.type = 'button';
  groupBtn.append(el('span', 'avatar avatar-xs theme-ungu', '💬'));
  const gMeta = el('div', 'popover-item-meta');
  gMeta.append(el('div', 'popover-item-title', 'Sesi Grup (Muse Space)'));
  gMeta.append(el('div', 'popover-item-sub', 'Panggil beberapa akun secara paralel'));
  groupBtn.append(gMeta);
  groupBtn.addEventListener('click', async () => {
    closeToolbarPopovers();
    await goHome('group');
  });
  els.switcherDropdown.append(groupBtn, el('div', 'popover-divider'));

  els.switcherDropdown.append(el('div', 'popover-section-title', 'Ganti Akun Cepat'));

  for (const profile of state.profiles) {
    const isCurrent = profile.id === state.activeProfileId;
    const item = el('button', `popover-item ${isCurrent ? 'active' : ''}`);
    item.type = 'button';
    item.append(createAvatarNode(profile, 'avatar-xs'));

    const meta = el('div', 'popover-item-meta');
    meta.append(
      el('div', 'popover-item-title', isCurrent ? `${profile.name} (Aktif)` : profile.name)
    );
    const subParts = [];
    if (state.warmIds.has(profile.id)) subParts.push('RAM Aktif');
    if (profile.usageQuota && typeof profile.usageQuota.weeklyUsedPercent === 'number') {
      subParts.push(`Sisa weekly ${Math.max(0, 100 - profile.usageQuota.weeklyUsedPercent)}%`);
    } else {
      subParts.push(profile.lastOpenedText || 'Belum dibuka');
    }
    meta.append(el('div', 'popover-item-sub', subParts.join(' • ')));
    item.append(meta);

    if (profile.unreadCount > 0) {
      item.append(el('span', 'pill-tag danger', `${profile.unreadCount}`));
    }
    item.addEventListener('click', () => {
      closeToolbarPopovers();
      if (!isCurrent) openAccount(profile.id);
    });
    els.switcherDropdown.append(item);
  }
}

// ---------------------------------------------------------------------------
// Tab 1: Akun (Dompet Kartu, Panel Detail, Grid Mini, Popup Sisa Token)
// ---------------------------------------------------------------------------

function filteredProfiles() {
  return state.profiles.filter((p) => {
    if (state.accountFilter === 'active') return state.cookieIds.has(p.id) || p.openCount > 0;
    if (state.accountFilter === 'warm') return state.warmIds.has(p.id);
    if (state.accountFilter === 'unread') return (p.unreadCount || 0) > 0;
    return true;
  });
}

function stackOrder(list) {
  if (!list.length) return [];
  const front = list.find((p) => p.id === state.frontId) || list[0];
  const rest = list.filter((p) => p.id !== front.id);
  return [...rest, front];
}

function cycleDeck(direction) {
  const list = filteredProfiles();
  if (list.length <= 1) return;
  const idx = list.findIndex((p) => p.id === state.frontId);
  const currentIdx = idx >= 0 ? idx : 0;
  const nextIdx = (currentIdx + direction + list.length) % list.length;
  state.frontId = list[nextIdx].id;
  playCardFlickSound();
  renderAccountsTab();
}

function renderAccountsTab() {
  els.deck.replaceChildren();
  els.frontDetails.replaceChildren();
  els.grid.replaceChildren();

  const hasAny = state.profiles.length > 0;
  els.empty.hidden = hasAny;
  const list = filteredProfiles();
  els.accountsStage.hidden = list.length === 0;
  els.gridHeader.hidden = list.length === 0;
  els.gridCount.textContent = `${list.length} dari ${state.profiles.length} profil`;

  if (!list.length) {
    if (hasAny) {
      els.gridHeader.hidden = false;
      els.gridCount.textContent = 'Tidak ada profil pada filter ini';
    }
    return;
  }

  const ordered = stackOrder(list);
  const frontProfile = ordered[ordered.length - 1];
  state.frontId = frontProfile.id;

  const stepPx = ordered.length > 6 ? 22 : 28;
  els.deck.style.minHeight = `${238 + (ordered.length - 1) * stepPx + 10}px`;

  ordered.forEach((profile, index) => {
    const isFront = index === ordered.length - 1;
    const isWarm = state.warmIds.has(profile.id);
    const hasCookie = state.cookieIds.has(profile.id);

    const card = el('article', `card theme-${profile.theme}`);
    card.style.top = `${index * stepPx}px`;
    card.style.zIndex = String(index + 1);
    card.title = isFront
      ? 'Klik untuk memeriksa Sisa Token Weekly & Additional'
      : `Bawa "${profile.name}" ke depan`;

    const top = el('div', 'card-top');
    const av = createAvatarNode(profile, 'avatar-lg');
    av.title = 'Klik untuk mengganti avatar & tema kartu';
    av.addEventListener('click', (e) => {
      e.stopPropagation();
      openProfileModal(profile);
    });
    top.append(av);

    const titles = el('div', 'card-title-wrap');
    titles.append(el('div', 'card-name', profile.name));
    const subText = profile.detectedName
      ? `${profile.detectedName} • muse.ai`
      : `${profile.lastOpenedText} • ${profile.openCount || 0}x dibuka`;
    titles.append(el('div', 'card-sub', subText));
    top.append(titles);
    card.append(top);

    if (isFront) {
      const badges = el('div', 'card-badges');
      if (profile.unreadCount > 0) {
        badges.append(el('span', 'card-chip unread', `💬 ${profile.unreadCount} pesan baru`));
      }
      if (isWarm) badges.append(el('span', 'card-chip', '🟢 RAM Aktif'));
      else if (hasCookie) badges.append(el('span', 'card-chip', '🔑 Cookie Login'));
      else badges.append(el('span', 'card-chip', 'Standby'));

      if (profile.sessionExpired) {
        badges.append(el('span', 'card-chip unread', '⚠️ Login Ulang'));
      } else if (profile.vmState) {
        badges.append(el('span', 'card-chip', `VM: ${profile.vmState}`));
      }
      if (profile.pendingApprovalsCount > 0) {
        badges.append(el('span', 'card-chip', `${profile.pendingApprovalsCount} approval`));
      }
      card.append(badges);

      if (profile.usageQuota && typeof profile.usageQuota.weeklyUsedPercent === 'number') {
        const used = profile.usageQuota.weeklyUsedPercent;
        const left = Math.max(0, 100 - used);
        const strip = el('div', 'card-quota-strip');
        const lbls = el('div', 'card-quota-labels');
        lbls.append(
          el(
            'span',
            null,
            profile.usageQuota.weeklyResetText
              ? `Weekly • Reset ${profile.usageQuota.weeklyResetText}`
              : 'Weekly Token'
          )
        );
        lbls.append(el('strong', null, `Sisa ${left}%`));
        const track = el('div', 'mini-bar-track');
        const fill = el('div', 'mini-bar-fill');
        fill.style.width = `${Math.max(used > 0 ? 4 : 0, used)}%`;
        track.append(fill);
        strip.append(lbls, track);
        card.append(strip);
      }

      const actions = el('div', 'card-actions');
      const quotaBtn = el('button', 'small-btn', '📊 Sisa Token');
      quotaBtn.type = 'button';
      quotaBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openQuotaModal(profile.id);
      });

      const editBtn = el('button', 'small-btn', '✏️ Edit');
      editBtn.type = 'button';
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openProfileModal(profile);
      });

      const openBtn = el('button', 'open-btn', '↗');
      openBtn.type = 'button';
      openBtn.title = `Masuk ke ruang kerja "${profile.name}"`;
      openBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openAccount(profile.id);
      });

      actions.append(quotaBtn, editBtn, openBtn);
      card.append(actions);
    }

    card.addEventListener('click', () => {
      if (isFront) {
        openQuotaModal(profile.id);
      } else {
        state.frontId = profile.id;
        playCardFlickSound();
        renderAccountsTab();
      }
    });

    els.deck.append(card);
  });

  renderFrontDetailsPanel(frontProfile);

  // Grid Mini
  for (const profile of list) {
    const isFront = profile.id === frontProfile.id;
    const isWarm = state.warmIds.has(profile.id);
    const tile = el('div', `grid-tile ${isFront ? 'is-front' : ''}`);
    tile.append(createAvatarNode(profile, 'avatar-sm'));

    const meta = el('div', 'grid-tile-meta');
    meta.append(el('div', 'grid-tile-name', profile.name));
    let sub = `${profile.openCount || 0}x dibuka`;
    if (profile.unreadCount > 0) {
      sub = `💬 ${profile.unreadCount} pesan baru`;
    } else if (profile.usageQuota && typeof profile.usageQuota.weeklyUsedPercent === 'number') {
      sub = `Sisa weekly ${Math.max(0, 100 - profile.usageQuota.weeklyUsedPercent)}%`;
    } else if (isWarm) {
      sub = '🟢 Aktif di RAM';
    }
    meta.append(el('div', 'grid-tile-sub', sub));
    tile.append(meta);

    if (isWarm) {
      const dot = el('span', 'live-dot');
      dot.title = 'Sesi sedang berjalan di RAM';
      tile.append(dot);
    }

    const enterBtn = el('button', 'grid-enter-btn', '↗');
    enterBtn.type = 'button';
    enterBtn.title = `Langsung masuk ke "${profile.name}"`;
    enterBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openAccount(profile.id);
    });
    tile.append(enterBtn);

    tile.addEventListener('click', () => {
      if (state.frontId !== profile.id) {
        state.frontId = profile.id;
        playCardFlickSound();
        renderAccountsTab();
      } else {
        openQuotaModal(profile.id);
      }
    });
    els.grid.append(tile);
  }
}

function renderFrontDetailsPanel(profile) {
  const isWarm = state.warmIds.has(profile.id);
  const hasCookie = state.cookieIds.has(profile.id);
  const q = profile.usageQuota;

  const head = el('div', 'front-head');
  head.append(createAvatarNode(profile, 'avatar-md'));
  const meta = el('div', 'front-head-meta');
  meta.append(el('h3', null, profile.name));
  meta.append(el('p', 'muted-caption', profile.detectedName || profile.lastOpenedText));
  const statusLine = el(
    'div',
    `front-status-line ${profile.sessionExpired ? 'expired' : ''}`,
    profile.sessionExpired
      ? 'Sesi kedaluwarsa • perlu login ulang'
      : isWarm
      ? 'Sesi aktif di RAM latar belakang'
      : hasCookie
      ? 'Cookie login tersimpan • siap dibuka'
      : 'Standby • belum login'
  );
  meta.append(statusLine);
  head.append(meta);
  els.frontDetails.append(head);

  const cells = el('div', 'front-cells');
  const weeklyVal =
    q && typeof q.weeklyUsedPercent === 'number'
      ? `Sisa ${Math.max(0, 100 - q.weeklyUsedPercent)}%`
      : 'Belum sync';
  const addVal =
    q && q.additionalLeftText
      ? q.additionalLeftText
      : q && typeof q.additionalUsedPercent === 'number'
      ? `Sisa ${Math.max(0, 100 - q.additionalUsedPercent)}%`
      : '—';
  const actVal =
    profile.unreadCount > 0
      ? `${profile.unreadCount} pesan baru`
      : `${profile.openCount || 0}x • ${formatDuration(profile.totalSessionSeconds)}`;

  for (const [lbl, val] of [
    ['Weekly', weeklyVal],
    ['Additional', addVal],
    ['Aktivitas', actVal],
  ]) {
    const c = el('div', 'detail-cell');
    c.append(el('div', 'detail-cell-label', lbl));
    c.append(el('div', 'detail-cell-val', val));
    cells.append(c);
  }
  els.frontDetails.append(cells);

  if (profile.lastUnreadPreview) {
    els.frontDetails.append(
      el('p', 'muted-caption', `Balasan baru: "${profile.lastUnreadPreview}"`)
    );
  }

  const btns = el('div', 'front-btns');
  const enterBtn = el('button', 'primary-btn', 'Masuk Akun ↗');
  enterBtn.type = 'button';
  enterBtn.addEventListener('click', () => openAccount(profile.id));

  const syncBtn = el('button', 'ghost-btn', '⚡ Sync Kuota');
  syncBtn.type = 'button';
  syncBtn.addEventListener('click', () => triggerSyncQuota(profile.id));

  const detailBtn = el('button', 'ghost-btn', 'Detail & Menu');
  detailBtn.type = 'button';
  detailBtn.addEventListener('click', () => openQuotaModal(profile.id));

  btns.append(enterBtn, syncBtn, detailBtn);
  els.frontDetails.append(btns);
}

// ---------------------------------------------------------------------------
// Popup Sisa Token Weekly & Additional
// ---------------------------------------------------------------------------

function openQuotaModal(profileId) {
  const profile = state.profiles.find((p) => p.id === profileId);
  if (!profile) return;
  state.inspectingId = profile.id;
  renderQuotaModal(profile);
  els.quotaBackdrop.hidden = false;
}

function closeQuotaModal() {
  els.quotaBackdrop.hidden = true;
  state.inspectingId = null;
}

function buildQuotaBarBlock(label, primaryValue, subCaption, usedPercent, colorClass) {
  const wrap = el('div', 'quota-progress-row');
  const top = el('div', 'quota-progress-labels');
  top.append(el('strong', null, label));
  top.append(el('span', null, primaryValue));
  wrap.append(top);

  const track = el('div', 'progress-track');
  const fill = el('div', `progress-fill ${colorClass || ''}`);
  const pct = Math.max(0, Math.min(100, Number(usedPercent) || 0));
  fill.style.width = `${Math.max(pct > 0 ? 4 : 0, pct)}%`;
  track.append(fill);
  wrap.append(track);

  if (subCaption) {
    wrap.append(el('span', 'muted-caption', subCaption));
  }
  return wrap;
}

function renderQuotaModal(profile) {
  const isWarm = state.warmIds.has(profile.id);
  const hasCookie = state.cookieIds.has(profile.id);
  const q = profile.usageQuota;

  fillAvatarNode(els.quotaModalAvatar, profile, 'avatar-md');
  els.quotaModalName.textContent = profile.name;
  els.quotaModalSub.textContent =
    profile.detectedName ||
    `${profile.openCount || 0}x dibuka • Durasi total ${formatDuration(profile.totalSessionSeconds)}`;

  els.quotaModalTags.replaceChildren();
  if (isWarm) els.quotaModalTags.append(el('span', 'pill-tag live', '🟢 RAM Aktif'));
  if (hasCookie) els.quotaModalTags.append(el('span', 'pill-tag info', '🔑 Cookie Login'));
  if (profile.unreadCount > 0) {
    els.quotaModalTags.append(el('span', 'pill-tag danger', `💬 ${profile.unreadCount} pesan baru`));
  }
  if (profile.pendingApprovalsCount > 0) {
    els.quotaModalTags.append(
      el('span', 'pill-tag accent', `${profile.pendingApprovalsCount} approval`)
    );
  }
  if (profile.sessionExpired) {
    els.quotaModalTags.append(el('span', 'pill-tag danger', 'Sesi Kedaluwarsa'));
  } else if (profile.vmState) {
    els.quotaModalTags.append(el('span', 'pill-tag subtle', `VM ${profile.vmState}`));
  }

  if (q && q.planName) {
    els.quotaPlanBadge.hidden = false;
    els.quotaPlanBadge.textContent = q.planName;
  } else {
    els.quotaPlanBadge.hidden = true;
  }

  els.quotaBarsContainer.replaceChildren();
  if (!q) {
    els.quotaBarsContainer.append(
      el(
        'p',
        'muted-caption',
        'Kuota belum tersinkron. Pastikan akun sudah login di muse.ai, lalu tekan "Sync Sekarang" atau buka akun.'
      )
    );
  } else {
    if (typeof q.weeklyUsedPercent === 'number') {
      const used = q.weeklyUsedPercent;
      const left = Math.max(0, 100 - used);
      const color = used >= 90 ? 'danger' : used >= 70 ? 'warn' : '';
      els.quotaBarsContainer.append(
        buildQuotaBarBlock(
          'Weekly Token',
          `Sisa ${left}% (${used}% terpakai)`,
          q.weeklyResetText ? `Jadwal reset: ${q.weeklyResetText}` : '',
          used,
          color
        )
      );
    }
    if (typeof q.additionalUsedPercent === 'number' || q.additionalLeftText) {
      const used = typeof q.additionalUsedPercent === 'number' ? q.additionalUsedPercent : 0;
      const left = Math.max(0, 100 - used);
      const valText = q.additionalLeftText
        ? typeof q.additionalUsedPercent === 'number'
          ? `${q.additionalLeftText} (sisa ${left}%)`
          : q.additionalLeftText
        : `Sisa ${left}% (${used}% terpakai)`;
      els.quotaBarsContainer.append(
        buildQuotaBarBlock(
          q.additionalPermanent ? 'Additional Token • Permanen' : 'Additional Token',
          valText,
          '',
          used,
          'info'
        )
      );
    }
    if (q.syncedAtText) {
      els.quotaBarsContainer.append(
        el('span', 'muted-caption', `Terakhir sinkron: ${q.syncedAtText}`)
      );
    }
  }

  if (Array.isArray(profile.scheduledTasks) && profile.scheduledTasks.length > 0) {
    els.quotaTasksBox.hidden = false;
    els.quotaTasksList.replaceChildren();
    for (const t of profile.scheduledTasks) {
      els.quotaTasksList.append(el('li', null, t));
    }
  } else {
    els.quotaTasksBox.hidden = true;
  }

  els.btnQuotaWarmToggle.hidden = !isWarm;
}

async function triggerSyncQuota(profileId) {
  showToast('Menyinkronkan kuota token dari muse.ai...', 'info');
  const res = await window.museMulti.syncAccountUsage(profileId);
  if (!res || !res.ok) {
    showToast('Belum dapat membaca kuota. Pastikan akun sudah login di muse.ai.', 'warn');
  }
}

// ---------------------------------------------------------------------------
// Modal Tambah / Edit Profil & Custom Avatar
// ---------------------------------------------------------------------------

function updateModalAvatarPreview() {
  const previewProfile = {
    name: els.nameInput.value || 'Muse',
    theme: state.selectedTheme,
    avatarIcon: state.selectedAvatarIcon,
    avatarDataUrl: state.selectedAvatarDataUrl,
  };
  fillAvatarNode(els.modalAvatarPreview, previewProfile, 'avatar-lg');
  els.btnClearPhoto.hidden = !state.selectedAvatarDataUrl;
}

function renderIconPresets() {
  els.iconPresets.replaceChildren();
  for (const preset of AVATAR_PRESETS) {
    const btn = el(
      'button',
      `icon-preset-btn ${
        !state.selectedAvatarDataUrl && state.selectedAvatarIcon === preset.id ? 'selected' : ''
      }`,
      `${preset.glyph} ${preset.label}`
    );
    btn.type = 'button';
    btn.addEventListener('click', () => {
      state.selectedAvatarIcon = preset.id;
      state.selectedAvatarDataUrl = null;
      renderIconPresets();
      updateModalAvatarPreview();
    });
    els.iconPresets.append(btn);
  }
}

function renderSwatches() {
  els.swatches.replaceChildren();
  for (const theme of THEMES) {
    const swatch = el(
      'button',
      `swatch theme-${theme} ${theme === state.selectedTheme ? 'selected' : ''}`
    );
    swatch.type = 'button';
    swatch.title = theme;
    swatch.addEventListener('click', () => {
      state.selectedTheme = theme;
      renderSwatches();
      updateModalAvatarPreview();
    });
    els.swatches.append(swatch);
  }
}

function openProfileModal(profile) {
  state.editingId = profile ? profile.id : null;
  els.modalTitle.textContent = profile ? 'Edit Profil & Avatar' : 'Tambah Akun Baru';
  els.nameInput.value = profile ? profile.name : state.suggestedNextName;
  state.selectedTheme = profile
    ? profile.theme
    : THEMES[state.profiles.length % THEMES.length];
  state.selectedAvatarIcon = profile && profile.avatarIcon ? profile.avatarIcon : 'initials';
  state.selectedAvatarDataUrl = profile && profile.avatarDataUrl ? profile.avatarDataUrl : null;
  els.formError.hidden = true;

  renderIconPresets();
  renderSwatches();
  updateModalAvatarPreview();
  els.modalBackdrop.hidden = false;
  els.nameInput.focus();
  els.nameInput.select();
}

function closeProfileModal() {
  els.modalBackdrop.hidden = true;
  state.editingId = null;
}

// ---------------------------------------------------------------------------
// Sesi Workspace Actions
// ---------------------------------------------------------------------------

async function openAccount(profileId) {
  try {
    closeQuotaModal();
    closeToolbarPopovers();
    await window.museMulti.openAccount(profileId);
    state.activeProfileId = profileId;
    state.frontId = profileId;
    els.shell.hidden = true;
    els.toolbar.hidden = false;
    renderToolbar();
  } catch (err) {
    showToast(`Gagal membuka akun: ${err.message || err}`, 'error');
  }
}

async function goHome(targetTab = null) {
  closeToolbarPopovers();
  await window.museMulti.closeAccount();
  state.activeProfileId = null;
  els.toolbar.hidden = true;
  els.shell.hidden = false;
  if (targetTab) switchTab(targetTab);
  const fresh = await window.museMulti.listProfiles();
  applyShellState(fresh);
}

async function confirmResetProfile(profile) {
  const ok = window.confirm(
    `Reset sesi login "${profile.name}"?\n\nCookie dan sesi login muse.ai pada profil ini akan dibersihkan, tetapi kartu profil tetap tersimpan.`
  );
  if (!ok) return;
  await window.museMulti.resetProfileSession(profile.id);
  showToast(`Sesi login ${profile.name} telah direset`, 'info');
}

async function confirmDeleteProfile(profile) {
  const ok = window.confirm(
    `Hapus profil "${profile.name}" secara permanen?\n\nSeluruh cookie dan data sesi login profil ini juga akan dihapus dari komputer.`
  );
  if (!ok) return;
  closeQuotaModal();
  await window.museMulti.deleteProfile(profile.id);
  showToast(`Profil ${profile.name} dihapus`, 'info');
}

// ---------------------------------------------------------------------------
// Tab 2: Grup Multi-Akun (Muse Space)
// ---------------------------------------------------------------------------

async function refreshGroupState() {
  try {
    const snap = await window.museMulti.getGroupState();
    applyGroupSnapshot(snap);
  } catch (_) {}
}

function applyGroupSnapshot(snap) {
  if (!snap) return;
  state.group = snap;
  renderNavBadges();

  const isCloud = snap.config.mode === 'cloud';
  els.groupModeBadge.textContent = isCloud
    ? snap.cloudConnected
      ? `Cloud • #${snap.config.roomName}`
      : `Cloud (Offline) • #${snap.config.roomName}`
    : `Lokal • #${snap.config.roomName}`;
  els.groupModeBadge.className = `pill-tag ${isCloud ? (snap.cloudConnected ? 'live' : 'danger') : 'info'}`;

  els.groupRoomSelect.hidden = isCloud;
  els.btnNewLocalRoom.hidden = isCloud;
  if (!isCloud) {
    els.groupRoomSelect.replaceChildren();
    for (const rName of snap.localRoomNames || ['main']) {
      const opt = el('option', null, `#${rName}`);
      opt.value = rName;
      els.groupRoomSelect.append(opt);
    }
    els.groupRoomSelect.value = snap.config.roomName;
  }

  // Validasi selectedIds terhadap anggota aktif
  const validMemberIds = new Set((snap.members || []).map((m) => m.id));
  for (const id of [...state.groupSelectedIds]) {
    if (!validMemberIds.has(id)) state.groupSelectedIds.delete(id);
  }

  renderGroupMembers();
  renderGroupMessages();

  if (snap.dispatchStatus) {
    els.groupDispatchBar.hidden = false;
    els.groupDispatchText.textContent = snap.dispatchStatus;
  } else {
    els.groupDispatchBar.hidden = true;
  }

  if (snap.errorMessage) {
    els.groupErrorBar.hidden = false;
    els.groupErrorBar.textContent = snap.errorMessage;
  } else {
    els.groupErrorBar.hidden = true;
  }
}

function renderGroupMembers() {
  els.groupMembersBar.replaceChildren();
  const members = state.group.members || [];
  if (!members.length) {
    els.groupMembersBar.append(
      el('span', 'muted-caption', 'Belum ada profil akun. Tambahkan akun terlebih dahulu di tab Akun.')
    );
    return;
  }

  const allChip = el(
    'button',
    `member-chip ${state.groupSelectedIds.size === members.length && members.length > 1 ? 'selected' : ''}`,
    '@semua'
  );
  allChip.type = 'button';
  allChip.title = 'Pilih atau batalkan semua akun';
  allChip.addEventListener('click', () => {
    if (state.groupSelectedIds.size === members.length) {
      state.groupSelectedIds.clear();
    } else {
      members.forEach((m) => state.groupSelectedIds.add(m.id));
    }
    renderGroupMembers();
  });
  els.groupMembersBar.append(allChip);

  for (const member of members) {
    const isSelected = state.groupSelectedIds.has(member.id);
    const isBusy = (state.group.activeAccountIds || []).includes(member.id);
    const chip = el(
      'button',
      `member-chip ${isSelected ? 'selected' : ''} ${!member.hasSavedCookie ? 'unlogged' : ''}`
    );
    chip.type = 'button';
    chip.title = member.hasSavedCookie
      ? `Klik untuk memilih @${member.mention} (${member.name})`
      : `${member.name} belum login di muse.ai`;
    chip.append(createAvatarNode(member, 'avatar-xs'));
    chip.append(el('span', null, `${member.name} (@${member.mention})${isBusy ? ' ⏳' : ''}`));
    chip.addEventListener('click', () => {
      if (state.groupSelectedIds.has(member.id)) {
        state.groupSelectedIds.delete(member.id);
      } else {
        state.groupSelectedIds.add(member.id);
      }
      renderGroupMembers();
    });
    els.groupMembersBar.append(chip);
  }
}

function renderGroupMessages() {
  const prevNearBottom =
    els.groupMessages.scrollHeight - els.groupMessages.scrollTop - els.groupMessages.clientHeight < 90;
  els.groupMessages.replaceChildren();

  const messages = state.group.messages || [];
  if (!messages.length) {
    const emptyBox = el('div', 'group-empty');
    emptyBox.append(
      el('strong', null, `Ruang diskusi #${state.group.config.roomName} siap digunakan`),
      el(
        'p',
        null,
        'Pilih satu atau beberapa chip akun di atas (atau ketik @handle / @semua), lalu kirim instruksi. Setiap akun Muse yang sudah login akan menjawab secara paralel di latar belakang — dan jika satu agen menyebut @handle agen lain, tugas akan diestafetkan otomatis.'
      )
    );
    els.groupMessages.append(emptyBox);
    return;
  }

  for (const msg of messages) {
    const isUser = msg.role === 'user';
    const bubble = el('div', `msg-bubble ${isUser ? 'user' : 'agent'}`);

    const head = el('div', 'msg-head');
    head.append(el('span', 'msg-sender', isUser ? `👤 ${msg.sender}` : `🤖 ${msg.sender}`));
    const timeStr = msg.createdAt
      ? new Date(msg.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      : '';
    head.append(el('span', 'msg-time', timeStr));
    bubble.append(head);

    bubble.append(el('div', 'msg-body', msg.text));

    const actions = el('div', 'msg-actions');

    const replyBtn = el('button', 'msg-act-btn', '↩ Balas');
    replyBtn.type = 'button';
    replyBtn.title = 'Balas dengan kutipan pesan ini';
    replyBtn.addEventListener('click', () => {
      state.groupReplyTo = msg;
      const matched = (state.group.members || []).find(
        (m) =>
          m.name.toLowerCase() === String(msg.sender || '').toLowerCase() ||
          m.mention.toLowerCase() === String(msg.sender || '').toLowerCase()
      );
      if (matched) {
        state.groupSelectedIds.add(matched.id);
        renderGroupMembers();
      }
      updateGroupContextBars();
      els.groupInput.focus();
    });

    const tagBtn = el('button', 'msg-act-btn', '@ Tag');
    tagBtn.type = 'button';
    tagBtn.title = 'Sebut @handle pengirim tanpa mengutip pesan';
    tagBtn.addEventListener('click', () => {
      const matched = (state.group.members || []).find(
        (m) =>
          m.name.toLowerCase() === String(msg.sender || '').toLowerCase() ||
          m.mention.toLowerCase() === String(msg.sender || '').toLowerCase()
      );
      if (matched) {
        insertMentionToken(matched);
      }
    });

    const resendBtn = el('button', 'msg-act-btn', '⟳ Kirim Ulang');
    resendBtn.type = 'button';
    resendBtn.title = 'Kirim ulang pesan ini ke agen Muse';
    resendBtn.addEventListener('click', async () => {
      try {
        await window.museMulti.resendGroupMessage(msg.id);
      } catch (err) {
        showToast(err.message || 'Gagal mengirim ulang', 'error');
      }
    });

    const copyBtn = el('button', 'msg-act-btn', '📋 Salin');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(msg.text || '').then(() => showToast('Pesan disalin', 'info'));
    });

    const delBtn = el('button', 'msg-act-btn danger-text', '✕ Hapus');
    delBtn.type = 'button';
    delBtn.addEventListener('click', async () => {
      await window.museMulti.deleteGroupMessage(msg.id);
    });

    actions.append(replyBtn, tagBtn, resendBtn, copyBtn, delBtn);
    bubble.append(actions);
    els.groupMessages.append(bubble);
  }

  if (prevNearBottom) {
    els.groupMessages.scrollTop = els.groupMessages.scrollHeight;
  }
}

function updateGroupContextBars() {
  if (state.groupReplyTo) {
    els.groupReplyBar.hidden = false;
    const snip = String(state.groupReplyTo.text || '').replace(/\n+/g, ' ').slice(0, 90);
    els.groupReplyText.textContent = `↩ Membalas ${state.groupReplyTo.sender}: "${snip}"`;
  } else {
    els.groupReplyBar.hidden = true;
  }

  els.groupAttachmentsBar.replaceChildren();
  if (state.groupAttachments.length > 0) {
    els.groupAttachmentsBar.hidden = false;
    state.groupAttachments.forEach((att, idx) => {
      const pill = el('span', 'attach-pill');
      pill.append(el('span', null, `📎 ${att.fileName} (${formatBytes(att.sizeBytes)})`));
      const rm = el('button', 'icon-close-btn', '✕');
      rm.type = 'button';
      rm.addEventListener('click', () => {
        state.groupAttachments.splice(idx, 1);
        updateGroupContextBars();
      });
      pill.append(rm);
      els.groupAttachmentsBar.append(pill);
    });
  } else {
    els.groupAttachmentsBar.hidden = true;
  }
}

function insertMentionToken(member) {
  state.groupSelectedIds.add(member.id);
  renderGroupMembers();
  const val = els.groupInput.value;
  const activeMatch = val.match(/(^|\s)@([a-zA-Z0-9_-]*)$/);
  if (activeMatch) {
    els.groupInput.value = val.replace(/(^|\s)@([a-zA-Z0-9_-]*)$/, `$1@${member.mention} `);
  } else {
    const sep = !val || val.endsWith(' ') ? '' : ' ';
    els.groupInput.value = `${val}${sep}@${member.mention} `;
  }
  els.mentionPopup.hidden = true;
  els.groupInput.focus();
}

function updateMentionAutocomplete() {
  const val = els.groupInput.value;
  const match = val.match(/(^|\s)@([a-zA-Z0-9_-]*)$/);
  if (!match) {
    els.mentionPopup.hidden = true;
    return;
  }
  const query = (match[2] || '').toLowerCase();
  const candidates = (state.group.members || []).filter(
    (m) =>
      m.mention.toLowerCase().includes(query) || m.name.toLowerCase().includes(query)
  );
  if (!candidates.length && !'semua'.includes(query)) {
    els.mentionPopup.hidden = true;
    return;
  }

  els.mentionPopup.replaceChildren();
  if ('semua'.includes(query)) {
    const allItem = el('button', 'popover-item', '📣 @semua — Panggil semua akun');
    allItem.type = 'button';
    allItem.addEventListener('click', () => {
      els.groupInput.value = val.replace(/(^|\s)@([a-zA-Z0-9_-]*)$/, '$1@semua ');
      (state.group.members || []).forEach((m) => state.groupSelectedIds.add(m.id));
      renderGroupMembers();
      els.mentionPopup.hidden = true;
      els.groupInput.focus();
    });
    els.mentionPopup.append(allItem);
  }

  for (const m of candidates) {
    const item = el('button', 'popover-item');
    item.type = 'button';
    item.append(createAvatarNode(m, 'avatar-xs'));
    item.append(el('span', null, `${m.name} (@${m.mention})`));
    item.addEventListener('click', () => insertMentionToken(m));
    els.mentionPopup.append(item);
  }
  els.mentionPopup.hidden = false;
}

// ---------------------------------------------------------------------------
// Tab 3: Monitor & Manajemen Sesi
// ---------------------------------------------------------------------------

function renderDots(container, filledCount) {
  container.replaceChildren();
  const clamped = Math.max(1, Math.min(15, Math.round(filledCount)));
  for (let i = 0; i < 15; i += 1) {
    container.append(el('span', `dot-cell ${i < clamped ? 'filled' : ''}`));
  }
}

async function refreshTelemetry(probeNetwork = true) {
  try {
    if (probeNetwork) {
      els.monLatencyVal.textContent = '...';
      els.monLatencyUnit.textContent = 'menguji muse.ai';
    }
    const snap = await window.museMulti.getTelemetry(probeNetwork);
    state.telemetry = snap;
    if (Array.isArray(snap.warmAccountIds)) state.warmIds = new Set(snap.warmAccountIds);
    if (Array.isArray(snap.cookieAccountIds)) state.cookieIds = new Set(snap.cookieAccountIds);
    renderNavBadges();
    renderMonitorTelemetry();
    renderMonitorAccounts();
    renderSettingsTab();
  } catch (_) {}
}

function renderMonitorTelemetry() {
  const t = state.telemetry;
  if (!t) return;

  els.monUpdatedAt.textContent = `Diperbarui ${t.lastUpdatedText}`;
  if (t.museOnline === true) {
    els.monLatencyVal.textContent = String(t.museLatencyMs || 1);
    els.monLatencyVal.classList.remove('offline');
    els.monLatencyUnit.textContent = `ms muse.ai (HTTP ${t.museHttpStatus || 200})`;
  } else if (t.museOnline === false) {
    els.monLatencyVal.textContent = 'Offline';
    els.monLatencyVal.classList.add('offline');
    els.monLatencyUnit.textContent = 'muse.ai tidak terjangkau';
  }

  renderDots(els.dotsRam, (t.systemRamPercent / 100) * 15);
  els.monSysRam.textContent = `${t.systemRamPercent}% RAM (${t.systemRamUsedGb}/${t.systemRamTotalGb} GB)`;

  const storageRatio = Math.min(1, (t.profileStorageBytes || 0) / (512 * 1024 * 1024));
  renderDots(els.dotsStorage, Math.max(1, storageRatio * 15));
  els.monStorage.textContent = `${formatBytes(t.profileStorageBytes)} Profil (${t.diskFreeGb} GB lega)`;

  const appRatio = Math.min(1, (t.appRamMb || 0) / 1500);
  renderDots(els.dotsApp, Math.max(1, appRatio * 15));
  els.monAppRam.textContent = `${t.appRamMb} MB App (Heap ${t.heapUsedMb} MB)`;

  els.monRuntimeMeta.textContent = `Electron ${t.electronVersion} • Chromium ${t.chromeVersion} • Isolasi multi-partisi aktif`;

  // Grafik 7 hari
  const points = Array.isArray(t.dailyActivity) ? t.dailyActivity : [];
  const totalOpens = points.reduce((s, p) => s + (p.count || 0), 0);
  const maxCount = Math.max(1, ...points.map((p) => p.count || 0));
  els.monActivityTotal.textContent = `${totalOpens} pembukaan sesi`;
  els.monActivityChart.replaceChildren();
  for (const pt of points) {
    const col = el('div', 'act-col');
    col.append(el('span', 'act-val', pt.count > 0 ? String(pt.count) : ''));
    const bar = el('div', `act-bar ${pt.count === 0 ? 'zero' : ''}`);
    bar.style.height = pt.count > 0 ? `${Math.max(12, Math.round((pt.count / maxCount) * 62))}px` : '4px';
    bar.title = `${pt.dateKey}: ${pt.count}x dibuka`;
    col.append(bar);
    col.append(el('span', 'act-day', pt.dayLabel));
    els.monActivityChart.append(col);
  }

  const totalAcc = state.profiles.length;
  const syncedAcc = state.profiles.filter((p) => p.usageQuota != null).length;
  els.monStatWarm.textContent = `${state.warmIds.size}/${totalAcc}`;
  els.monStatCookie.textContent = `${state.cookieIds.size}/${totalAcc}`;
  els.monStatSynced.textContent = `${syncedAcc}/${totalAcc}`;
}

function renderMonitorAccounts() {
  els.monAccountsList.replaceChildren();
  els.btnMonitorFreeRam.disabled = state.warmIds.size === 0;

  if (!state.profiles.length) {
    els.monAccountsList.append(
      el('p', 'muted-caption', 'Belum ada profil akun untuk dipantau.')
    );
    return;
  }

  for (const profile of state.profiles) {
    const isWarm = state.warmIds.has(profile.id);
    const hasCookie = state.cookieIds.has(profile.id);
    const q = profile.usageQuota;

    const row = el('div', 'mon-account-row');
    const top = el('div', 'mon-account-top');

    const ident = el('div', 'mon-account-ident');
    ident.append(createAvatarNode(profile, 'avatar-sm'));
    const meta = el('div');
    const titleLine = el('div');
    titleLine.append(el('strong', null, profile.name));
    if (profile.unreadCount > 0) {
      titleLine.append(
        document.createTextNode(' '),
        el('span', 'pill-tag danger', `💬 ${profile.unreadCount}`)
      );
    }
    meta.append(titleLine);

    const statusParts = [isWarm ? '🟢 RAM Aktif' : 'Standby'];
    if (hasCookie) statusParts.push('Cookie Login');
    if (profile.vmState) statusParts.push(`VM ${profile.vmState}`);
    if (profile.sessionExpired) statusParts.push('⚠️ Kedaluwarsa');
    statusParts.push(`Durasi ${formatDuration(profile.totalSessionSeconds)}`);
    meta.append(el('div', 'muted-caption', statusParts.join(' • ')));
    ident.append(meta);
    top.append(ident);

    const btns = el('div', 'mon-account-btns');
    const openBtn = el('button', 'primary-btn sm', 'Buka ↗');
    openBtn.type = 'button';
    openBtn.addEventListener('click', () => openAccount(profile.id));

    const syncBtn = el('button', 'ghost-btn sm', '⚡ Sync');
    syncBtn.type = 'button';
    syncBtn.addEventListener('click', () => triggerSyncQuota(profile.id));

    btns.append(openBtn, syncBtn);

    if (isWarm) {
      const closeWarmBtn = el('button', 'ghost-btn sm danger-text', 'Tutup RAM');
      closeWarmBtn.type = 'button';
      closeWarmBtn.title = 'Tutup WebContentsView dari RAM tanpa logout';
      closeWarmBtn.addEventListener('click', async () => {
        await window.museMulti.closeWarmTab(profile.id);
        showToast(`RAM ${profile.name} dibebaskan (tetap login)`, 'info');
        refreshTelemetry(false);
      });
      btns.append(closeWarmBtn);
    } else if (hasCookie) {
      const resetBtn = el('button', 'ghost-btn sm', 'Reset Login');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', () => confirmResetProfile(profile));
      btns.append(resetBtn);
    }

    top.append(btns);
    row.append(top);

    if (q && typeof q.weeklyUsedPercent === 'number') {
      const used = q.weeklyUsedPercent;
      const left = Math.max(0, 100 - used);
      const color = used >= 90 ? 'danger' : used >= 70 ? 'warn' : '';
      const extraText = q.additionalLeftText
        ? ` • Additional: ${q.additionalLeftText}`
        : typeof q.additionalUsedPercent === 'number'
        ? ` • Additional sisa ${Math.max(0, 100 - q.additionalUsedPercent)}%`
        : '';
      row.append(
        buildQuotaBarBlock(
          `Weekly${q.weeklyResetText ? ` (Reset ${q.weeklyResetText})` : ''}${extraText}`,
          `Sisa ${left}%`,
          '',
          used,
          color
        )
      );
    } else {
      row.append(
        el(
          'span',
          'muted-caption',
          'Kuota belum tersinkron — tekan Sync atau Buka setelah akun login di muse.ai.'
        )
      );
    }

    els.monAccountsList.append(row);
  }
}

// ---------------------------------------------------------------------------
// Tab 4: Pengaturan & Auto-Updater GitHub Releases
// ---------------------------------------------------------------------------

function renderSettingsTab() {
  els.setVersionTitle.textContent = `Muse Multi v${state.version}`;
  els.toggleCardSound.checked = Boolean(state.settings.cardSoundEnabled);
  els.toggleBgMonitor.checked = Boolean(state.settings.backgroundMonitorEnabled);
  els.toggleDesktopNotif.checked = Boolean(state.settings.desktopNotificationsEnabled);
  els.selectMaxWarm.value = String(state.settings.maxWarmViews || 6);

  const storageBytes = state.telemetry ? state.telemetry.profileStorageBytes : 0;
  els.setMemoryTitle.textContent = `${state.warmIds.size} tab aktif di RAM${
    storageBytes ? ` • ${formatBytes(storageBytes)} data profil` : ''
  }`;
  els.setStoragePath.textContent = state.userDataDir;
  els.btnSettingsFreeRam.disabled = state.warmIds.size === 0;

  if (state.updateInfo) {
    els.updateBanner.hidden = false;
    els.updateBannerText.textContent = `Tersedia Muse Multi v${state.updateInfo.latestVersion} di GitHub Releases!`;
    els.updateDetailBox.hidden = false;
    els.updateDetailTitle.textContent = `${state.updateInfo.releaseTitle} (${formatBytes(
      state.updateInfo.debSizeBytes
    )})`;
    els.updateDetailNotes.textContent =
      state.updateInfo.releaseNotes || 'Pembaruan stabil tersedia untuk diunduh.';
    els.btnDownloadDeb.hidden = !state.updateInfo.debUrl;
  } else {
    els.updateBanner.hidden = true;
    els.updateDetailBox.hidden = true;
  }
}

async function runUpdateCheck(silent = false) {
  if (!silent) {
    els.btnCheckUpdate.disabled = true;
    els.btnCheckUpdate.textContent = 'Mengecek...';
  }
  try {
    const res = await window.museMulti.checkUpdate();
    els.setUpdateStatus.textContent = res.message || '';
    if (res.status === 'available' && res.update) {
      state.updateInfo = res.update;
      if (!silent) showToast(`Tersedia versi baru v${res.update.latestVersion}!`, 'success');
    } else {
      state.updateInfo = null;
      if (!silent && res.status === 'up-to-date') {
        showToast(res.message, 'info');
      } else if (!silent && res.status === 'error') {
        showToast(res.message, 'warn');
      }
    }
    renderNavBadges();
    renderSettingsTab();
  } finally {
    els.btnCheckUpdate.disabled = false;
    els.btnCheckUpdate.textContent = '⟳ Cek Update';
  }
}

// ---------------------------------------------------------------------------
// Event Listeners Binding
// ---------------------------------------------------------------------------

// Tab Navigation
document.querySelectorAll('.nav-tab').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Filter Akun
document.querySelectorAll('.filter-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    state.accountFilter = pill.dataset.filter;
    document.querySelectorAll('.filter-pill').forEach((p) => {
      p.classList.toggle('active', p === pill);
    });
    renderAccountsTab();
  });
});

// Mouse wheel deck cycling
let wheelCooldown = 0;
els.deck.addEventListener(
  'wheel',
  (event) => {
    if (Math.abs(event.deltaY) < 18) return;
    const now = Date.now();
    if (now - wheelCooldown < 180) return;
    wheelCooldown = now;
    event.preventDefault();
    cycleDeck(event.deltaY > 0 ? 1 : -1);
  },
  { passive: false }
);

// Toolbar Workspace
els.btnHome.addEventListener('click', () => goHome('accounts'));
els.btnBack.addEventListener('click', () => window.museMulti.navigate('back'));
els.btnForward.addEventListener('click', () => window.museMulti.navigate('forward'));
els.btnReload.addEventListener('click', () => window.museMulti.navigate('reload'));
els.btnSwitcherPill.addEventListener('click', () => openToolbarPopover('switcher'));
els.btnToolbarShortcuts.addEventListener('click', () => openToolbarPopover('shortcuts'));
els.btnToolbarSync.addEventListener('click', () => triggerSyncQuota(state.activeProfileId));
els.btnToolbarGroup.addEventListener('click', () => goHome('group'));
els.popoverBackdrop.addEventListener('click', (e) => {
  if (e.target === els.popoverBackdrop) closeToolbarPopovers();
});
document.querySelectorAll('[data-web-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const testId = btn.dataset.webAction;
    closeToolbarPopovers();
    window.museMulti.triggerWebAction(testId);
  });
});
els.btnShortcutHomeUrl.addEventListener('click', () => {
  closeToolbarPopovers();
  window.museMulti.navigate('home-page');
});

// Modal Profil & Avatar
els.btnAdd.addEventListener('click', () => openProfileModal(null));
els.btnAddEmpty.addEventListener('click', () => openProfileModal(null));
els.btnCancel.addEventListener('click', closeProfileModal);
els.modalBackdrop.addEventListener('click', (e) => {
  if (e.target === els.modalBackdrop) closeProfileModal();
});
els.nameInput.addEventListener('input', updateModalAvatarPreview);

els.btnPickPhoto.addEventListener('click', async () => {
  try {
    const res = await window.museMulti.pickAvatarImage();
    if (!res.cancelled && res.dataUrl) {
      state.selectedAvatarDataUrl = res.dataUrl;
      renderIconPresets();
      updateModalAvatarPreview();
    }
  } catch (err) {
    els.formError.textContent = String(err.message || err);
    els.formError.hidden = false;
  }
});

els.btnClearPhoto.addEventListener('click', () => {
  state.selectedAvatarDataUrl = null;
  renderIconPresets();
  updateModalAvatarPreview();
});

els.profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = {
    name: els.nameInput.value,
    theme: state.selectedTheme,
    avatarIcon: state.selectedAvatarIcon,
    avatarDataUrl: state.selectedAvatarDataUrl,
  };
  try {
    if (state.editingId) {
      await window.museMulti.updateProfile(state.editingId, input);
    } else {
      const created = await window.museMulti.createProfile(input);
      state.frontId = created.id;
    }
    closeProfileModal();
    const fresh = await window.museMulti.listProfiles();
    applyShellState(fresh);
  } catch (err) {
    els.formError.textContent = String(err.message || err);
    els.formError.hidden = false;
  }
});

// Modal Quota
els.btnQuotaClose.addEventListener('click', closeQuotaModal);
els.btnQuotaDismiss.addEventListener('click', closeQuotaModal);
els.quotaBackdrop.addEventListener('click', (e) => {
  if (e.target === els.quotaBackdrop) closeQuotaModal();
});
els.btnQuotaSyncNow.addEventListener('click', () => {
  if (state.inspectingId) triggerSyncQuota(state.inspectingId);
});
els.btnQuotaEnter.addEventListener('click', () => {
  if (state.inspectingId) openAccount(state.inspectingId);
});
els.btnQuotaEdit.addEventListener('click', () => {
  const p = state.profiles.find((x) => x.id === state.inspectingId);
  closeQuotaModal();
  if (p) openProfileModal(p);
});
els.btnQuotaWarmToggle.addEventListener('click', async () => {
  if (!state.inspectingId) return;
  await window.museMulti.closeWarmTab(state.inspectingId);
  showToast('Tab akun ditutup dari RAM (tetap login)', 'info');
});
els.btnQuotaReset.addEventListener('click', async () => {
  const p = state.profiles.find((x) => x.id === state.inspectingId);
  if (p) await confirmResetProfile(p);
});
els.btnQuotaDelete.addEventListener('click', async () => {
  const p = state.profiles.find((x) => x.id === state.inspectingId);
  if (p) await confirmDeleteProfile(p);
});

// Grup Muse Space
els.groupRoomSelect.addEventListener('change', () => {
  if (els.groupRoomSelect.value) {
    window.museMulti.switchLocalRoom(els.groupRoomSelect.value);
  }
});
els.btnNewLocalRoom.addEventListener('click', async () => {
  const name = window.prompt('Nama ruang lokal baru (contoh: riset, tim-konten):');
  if (!name || !name.trim()) return;
  await window.museMulti.switchLocalRoom(name.trim());
});
els.btnGroupClear.addEventListener('click', async () => {
  const ok = window.confirm(
    `Bersihkan seluruh riwayat pesan di room #${state.group.config.roomName}?`
  );
  if (ok) await window.museMulti.clearGroupHistory();
});
els.btnGroupCancel.addEventListener('click', () => window.museMulti.cancelGroupDispatch());
els.btnClearReply.addEventListener('click', () => {
  state.groupReplyTo = null;
  updateGroupContextBars();
});
els.btnGroupAttach.addEventListener('click', async () => {
  const res = await window.museMulti.pickGroupAttachments();
  if (res && !res.cancelled && Array.isArray(res.files)) {
    for (const f of res.files) {
      if (state.groupAttachments.length >= 3) break;
      if (!state.groupAttachments.some((x) => x.path === f.path)) {
        state.groupAttachments.push(f);
      }
    }
    if (Array.isArray(res.warnings) && res.warnings.length) {
      showToast(res.warnings.join(' '), 'warn');
    }
    updateGroupContextBars();
  }
});
els.groupInput.addEventListener('input', updateMentionAutocomplete);
els.groupInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    els.groupComposerForm.requestSubmit();
  } else if (event.key === 'Escape') {
    els.mentionPopup.hidden = true;
  }
});
els.groupComposerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = els.groupInput.value.trim();
  const attachmentPaths = state.groupAttachments.map((a) => a.path);
  if (!text && !attachmentPaths.length) return;

  const selectedIds = [...state.groupSelectedIds];
  const replyToId = state.groupReplyTo ? state.groupReplyTo.id : null;

  els.btnGroupSend.disabled = true;
  try {
    await window.museMulti.sendGroupMessage({
      text,
      selectedIds,
      replyToId,
      attachmentPaths,
    });
    els.groupInput.value = '';
    els.mentionPopup.hidden = true;
    state.groupReplyTo = null;
    state.groupAttachments = [];
    updateGroupContextBars();
    els.groupMessages.scrollTop = els.groupMessages.scrollHeight;
  } catch (err) {
    showToast(err.message || 'Gagal mengirim pesan grup', 'error');
  } finally {
    els.btnGroupSend.disabled = false;
  }
});

// Modal Konfigurasi Space
els.spaceMode.addEventListener('change', () => {
  els.spaceCloudFields.hidden = els.spaceMode.value !== 'cloud';
});
els.btnGroupConfig.addEventListener('click', () => {
  const cfg = state.group.config;
  els.spaceMode.value = cfg.mode || 'local';
  els.spaceDisplayName.value = cfg.displayName || 'Anda';
  els.spaceRoomName.value = cfg.roomName || 'main';
  els.spaceBaseUrl.value = cfg.baseUrl || '';
  els.spaceToken.value = cfg.token || '';
  els.spaceCloudFields.hidden = els.spaceMode.value !== 'cloud';
  els.spaceConfigStatus.textContent = state.group.cloudStatus || '';
  els.spaceConfigBackdrop.hidden = false;
});
els.btnSpaceCancel.addEventListener('click', () => {
  els.spaceConfigBackdrop.hidden = true;
});
els.spaceConfigBackdrop.addEventListener('click', (e) => {
  if (e.target === els.spaceConfigBackdrop) els.spaceConfigBackdrop.hidden = true;
});
els.spaceConfigForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  els.spaceConfigStatus.textContent = 'Menyimpan & menguji konfigurasi...';
  const res = await window.museMulti.updateGroupConfig({
    mode: els.spaceMode.value,
    displayName: els.spaceDisplayName.value,
    roomName: els.spaceRoomName.value,
    baseUrl: els.spaceBaseUrl.value,
    token: els.spaceToken.value,
  });
  els.spaceConfigStatus.textContent = res.message || '';
  if (res.ok) {
    els.spaceConfigBackdrop.hidden = true;
    showToast(res.message || 'Konfigurasi Muse Space disimpan', 'success');
  } else {
    showToast(res.message || 'Gagal terhubung ke Cloud Space', 'warn');
  }
});

// Modal Curl Prompt Agen
async function updateCurlPromptText() {
  try {
    const prompt = await window.museMulti.getAgentCurlPrompt(els.curlProfileSelect.value);
    els.curlPromptOutput.value = prompt;
  } catch (err) {
    els.curlPromptOutput.value = err.message || '';
  }
}
els.btnGroupCurl.addEventListener('click', async () => {
  els.curlProfileSelect.replaceChildren();
  for (const p of state.profiles) {
    const opt = el('option', null, p.name);
    opt.value = p.id;
    els.curlProfileSelect.append(opt);
  }
  await updateCurlPromptText();
  els.curlPromptBackdrop.hidden = false;
});
els.curlProfileSelect.addEventListener('change', updateCurlPromptText);
els.btnCurlClose.addEventListener('click', () => {
  els.curlPromptBackdrop.hidden = true;
});
els.curlPromptBackdrop.addEventListener('click', (e) => {
  if (e.target === els.curlPromptBackdrop) els.curlPromptBackdrop.hidden = true;
});
els.btnCurlCopy.addEventListener('click', () => {
  navigator.clipboard
    .writeText(els.curlPromptOutput.value || '')
    .then(() => showToast('Prompt instruksi agen disalin', 'success'));
});

// Monitor & Bebaskan RAM
els.btnMonitorRefresh.addEventListener('click', () => refreshTelemetry(true));
async function freeAllRamHandler() {
  const res = await window.museMulti.closeAllWarmTabs();
  showToast(`${res.closedCount || 0} tab akun dibebaskan dari RAM`, 'success');
  refreshTelemetry(false);
}
els.btnMonitorFreeRam.addEventListener('click', freeAllRamHandler);
els.btnSettingsFreeRam.addEventListener('click', freeAllRamHandler);

// Pengaturan & Auto-Updater
els.btnBannerUpdate.addEventListener('click', () => {
  switchTab('settings');
});
els.btnCheckUpdate.addEventListener('click', () => runUpdateCheck(false));
els.btnOpenReleases.addEventListener('click', () => {
  const url = (state.updateInfo && state.updateInfo.releasePageUrl) || state.releasesPageUrl;
  window.museMulti.openExternalUrl(url);
});
els.btnDownloadDeb.addEventListener('click', async () => {
  els.btnDownloadDeb.disabled = true;
  els.updateProgressWrap.hidden = false;
  els.updateProgressBar.style.width = '0%';
  els.updateProgressLabel.textContent = '0%';
  try {
    const res = await window.museMulti.downloadUpdate();
    state.downloadedDeb = res;
    els.updateSavedBox.hidden = false;
    els.updateSavedText.textContent = `Tersimpan di: ${res.savedPath}\nPerintah instalasi: ${res.installCommand}`;
    showToast('Paket .deb berhasil diunduh ke folder Downloads!', 'success');
  } catch (err) {
    showToast(err.message || 'Gagal mengunduh update', 'error');
  } finally {
    els.btnDownloadDeb.disabled = false;
  }
});
els.btnCopyInstallCmd.addEventListener('click', () => {
  if (state.downloadedDeb && state.downloadedDeb.installCommand) {
    navigator.clipboard
      .writeText(state.downloadedDeb.installCommand)
      .then(() => showToast('Perintah apt install disalin ke clipboard', 'success'));
  }
});
els.btnShowDebFolder.addEventListener('click', () => {
  if (state.downloadedDeb && state.downloadedDeb.savedPath) {
    window.museMulti.showItemInFolder(state.downloadedDeb.savedPath);
  }
});

els.toggleCardSound.addEventListener('change', () => {
  window.museMulti.updateSettings({ cardSoundEnabled: els.toggleCardSound.checked });
});
els.toggleBgMonitor.addEventListener('change', () => {
  window.museMulti.updateSettings({ backgroundMonitorEnabled: els.toggleBgMonitor.checked });
});
els.toggleDesktopNotif.addEventListener('change', () => {
  window.museMulti.updateSettings({ desktopNotificationsEnabled: els.toggleDesktopNotif.checked });
});
els.selectMaxWarm.addEventListener('change', () => {
  window.museMulti.updateSettings({ maxWarmViews: Number(els.selectMaxWarm.value) || 6 });
});
els.btnOpenUserdata.addEventListener('click', () => window.museMulti.openUserDataDir());

// Global Escape shortcut
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!els.popoverBackdrop.hidden) closeToolbarPopovers();
    else if (!els.quotaBackdrop.hidden) closeQuotaModal();
    else if (!els.modalBackdrop.hidden) closeProfileModal();
    else if (!els.spaceConfigBackdrop.hidden) els.spaceConfigBackdrop.hidden = true;
    else if (!els.curlPromptBackdrop.hidden) els.curlPromptBackdrop.hidden = true;
  }
});

// ---------------------------------------------------------------------------
// IPC Subscriptions & Bootstrap
// ---------------------------------------------------------------------------

window.museMulti.onNavState((nav) => {
  els.btnBack.disabled = !nav.canGoBack;
  els.btnForward.disabled = !nav.canGoForward;
  els.toolbarLoading.hidden = !nav.loading;
  if (nav.profileId !== state.activeProfileId) {
    state.activeProfileId = nav.profileId;
  }
  renderToolbar();
});

window.museMulti.onStateChanged((payload) => {
  applyShellState(payload);
});

window.museMulti.onGroupUpdated((snap) => {
  applyGroupSnapshot(snap);
});

window.museMulti.onToast(({ message, level }) => {
  showToast(message, level);
});

window.museMulti.onUpdateProgress(({ percent }) => {
  els.updateProgressWrap.hidden = false;
  els.updateProgressBar.style.width = `${percent}%`;
  els.updateProgressLabel.textContent = `${percent}%`;
});

window.museMulti.onAccountActivated(({ profileId }) => {
  state.activeProfileId = profileId;
  state.frontId = profileId;
  els.shell.hidden = true;
  els.toolbar.hidden = false;
  renderToolbar();
});

async function init() {
  const boot = await window.museMulti.getAppBootstrap();
  applyShellState(boot);
  await refreshGroupState();
  // Cek update GitHub secara non-intrusif di awal
  setTimeout(() => runUpdateCheck(true), 1800);
}

init();
