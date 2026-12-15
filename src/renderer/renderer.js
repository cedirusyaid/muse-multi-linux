'use strict';

const THEMES = ['ungu', 'biru', 'hijau', 'oranye', 'merah-muda', 'toska'];

const els = {
  toolbar: document.getElementById('toolbar'),
  home: document.getElementById('home'),
  deck: document.getElementById('deck'),
  grid: document.getElementById('grid'),
  gridTitle: document.getElementById('grid-title'),
  empty: document.getElementById('empty'),
  btnAdd: document.getElementById('btn-add'),
  btnAddEmpty: document.getElementById('btn-add-empty'),
  btnHome: document.getElementById('btn-home'),
  btnBack: document.getElementById('btn-back'),
  btnForward: document.getElementById('btn-forward'),
  btnReload: document.getElementById('btn-reload'),
  toolbarAccount: document.getElementById('toolbar-account'),
  toolbarLoading: document.getElementById('toolbar-loading'),
  switcher: document.getElementById('account-switcher'),
  modalBackdrop: document.getElementById('modal-backdrop'),
  form: document.getElementById('profile-form'),
  modalTitle: document.getElementById('modal-title'),
  nameInput: document.getElementById('profile-name'),
  swatches: document.getElementById('theme-swatches'),
  formError: document.getElementById('form-error'),
  btnCancel: document.getElementById('btn-cancel'),
};

let profiles = [];
let frontId = null; // profil pada kartu terdepan
let activeId = null; // profil yang sedang terbuka
let editingId = null; // null = tambah baru
let selectedTheme = THEMES[0];

function initials(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Urutan tumpukan: kartu terdepan di urutan terakhir (paling bawah/atas z).
function stackOrder() {
  const front = profiles.find((p) => p.id === frontId) || profiles[0];
  const rest = profiles.filter((p) => !front || p.id !== front.id);
  return front ? [...rest, front] : rest;
}

function render() {
  els.deck.replaceChildren();
  els.grid.replaceChildren();
  els.empty.hidden = profiles.length > 0;
  els.gridTitle.hidden = profiles.length === 0;

  const ordered = stackOrder();
  els.deck.style.minHeight = ordered.length
    ? `${250 + (ordered.length - 1) * 30 + 12}px`
    : '0px';

  ordered.forEach((profile, index) => {
    const isFront = index === ordered.length - 1;
    const card = el('article', `card theme-${profile.theme}`);
    card.style.top = `${index * 30}px`;
    card.style.zIndex = String(index + 1);
    card.title = isFront ? profile.name : `Bawa "${profile.name}" ke depan`;

    const top = el('div', 'card-top');
    top.append(el('div', 'avatar', initials(profile.name)));
    const names = el('div');
    names.append(el('div', 'card-name', profile.name));
    names.append(el('div', 'card-sub', 'muse.ai · sesi terisolasi'));
    top.append(names);
    card.append(top);

    if (isFront) {
      const actions = el('div', 'card-actions');
      const editBtn = el('button', 'small-btn', 'Edit');
      editBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        openModal(profile);
      });
      const deleteBtn = el('button', 'small-btn danger', 'Hapus');
      deleteBtn.addEventListener('click', async (event) => {
        event.stopPropagation();
        await deleteProfile(profile);
      });
      const openBtn = el('button', 'open-btn', '↗');
      openBtn.title = `Masuk ke akun "${profile.name}"`;
      openBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        openAccount(profile.id);
      });
      actions.append(editBtn, deleteBtn, openBtn);
      card.append(actions);
    }

    card.addEventListener('click', () => {
      if (isFront) openAccount(profile.id);
      else {
        frontId = profile.id;
        render();
      }
    });
    els.deck.append(card);
  });

  for (const profile of profiles) {
    const item = el('button', `grid-item theme-${profile.theme}`);
    item.append(el('span', 'avatar', initials(profile.name)));
    item.append(el('span', null, profile.name));
    item.title = `Masuk ke akun "${profile.name}"`;
    item.addEventListener('click', () => openAccount(profile.id));
    els.grid.append(item);
  }

  // Pengalih akun di toolbar.
  els.switcher.replaceChildren();
  for (const profile of profiles) {
    const option = el('option', null, profile.name);
    option.value = profile.id;
    els.switcher.append(option);
  }
  if (activeId) els.switcher.value = activeId;
}

async function refresh() {
  profiles = await window.museMulti.listProfiles();
  if (!profiles.some((p) => p.id === frontId)) {
    frontId = profiles.length ? profiles[0].id : null;
  }
  render();
}

async function openAccount(profileId) {
  try {
    await window.museMulti.openAccount(profileId);
    activeId = profileId;
    frontId = profileId;
    els.home.hidden = true;
    els.toolbar.hidden = false;
    render();
  } catch (err) {
    window.alert(`Gagal membuka akun: ${err.message || err}`);
  }
}

async function goHome() {
  await window.museMulti.closeAccount();
  activeId = null;
  els.toolbar.hidden = true;
  els.home.hidden = false;
  await refresh();
}

async function deleteProfile(profile) {
  const ok = window.confirm(
    `Hapus profil "${profile.name}"?\n\nSesi login profil ini juga akan dihapus dari komputer ini.`
  );
  if (!ok) return;
  await window.museMulti.deleteProfile(profile.id);
  if (frontId === profile.id) frontId = null;
  await refresh();
}

// ---------- Modal tambah/edit ----------

function renderSwatches() {
  els.swatches.replaceChildren();
  for (const theme of THEMES) {
    const swatch = el('button', `swatch theme-${theme}`);
    swatch.type = 'button';
    swatch.title = theme;
    if (theme === selectedTheme) swatch.classList.add('selected');
    swatch.addEventListener('click', () => {
      selectedTheme = theme;
      renderSwatches();
    });
    els.swatches.append(swatch);
  }
}

function openModal(profile) {
  editingId = profile ? profile.id : null;
  els.modalTitle.textContent = profile ? 'Edit akun' : 'Tambah akun';
  els.nameInput.value = profile ? profile.name : '';
  selectedTheme = profile ? profile.theme : THEMES[profiles.length % THEMES.length];
  els.formError.hidden = true;
  renderSwatches();
  els.modalBackdrop.hidden = false;
  els.nameInput.focus();
}

function closeModal() {
  els.modalBackdrop.hidden = true;
  editingId = null;
}

els.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = { name: els.nameInput.value, theme: selectedTheme };
  try {
    if (editingId) await window.museMulti.updateProfile(editingId, input);
    else {
      const created = await window.museMulti.createProfile(input);
      frontId = created.id;
    }
    closeModal();
    await refresh();
  } catch (err) {
    els.formError.textContent = String(err.message || err);
    els.formError.hidden = false;
  }
});

els.btnCancel.addEventListener('click', closeModal);
els.modalBackdrop.addEventListener('click', (event) => {
  if (event.target === els.modalBackdrop) closeModal();
});
els.btnAdd.addEventListener('click', () => openModal(null));
els.btnAddEmpty.addEventListener('click', () => openModal(null));

// ---------- Toolbar ----------

els.btnHome.addEventListener('click', goHome);
els.btnBack.addEventListener('click', () => window.museMulti.navigate('back'));
els.btnForward.addEventListener('click', () => window.museMulti.navigate('forward'));
els.btnReload.addEventListener('click', () => window.museMulti.navigate('reload'));
els.switcher.addEventListener('change', () => {
  if (els.switcher.value && els.switcher.value !== activeId) {
    openAccount(els.switcher.value);
  }
});

window.museMulti.onNavState((state) => {
  els.btnBack.disabled = !state.canGoBack;
  els.btnForward.disabled = !state.canGoForward;
  els.toolbarLoading.hidden = !state.loading;
  const profile = profiles.find((p) => p.id === state.profileId);
  els.toolbarAccount.textContent = profile ? profile.name : '';
});

refresh();
