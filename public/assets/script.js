document.addEventListener('DOMContentLoaded', () => {
  const clearButton = document.getElementById('clearHistory');

  // -----------------------------
  // --- Toggle opponent clips ---
  // -----------------------------
  const toggle = document.getElementById('toggleOpponentClips');
  if (toggle) {
    toggle.addEventListener('click', (e) => {
      e.preventDefault();
      const value = toggle.getAttribute('data-value');
      document.cookie = `includeOpponent=${value}; path=/; max-age=31536000`;
      window.location.reload();
    });
  }

  // ---------------------------
  // --- Helpers for history ---
  // ---------------------------

  const STORAGE_KEY = 'mcsr_search_history';
  const MAX_HISTORY = 100;

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (err) {
      console.error('Error loading search history from localStorage:', err);
      return {};
    }
  }

  function saveHistory(history) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch (err) {
      console.error('Error saving search history to localStorage:', err);
    }
  }

  function clearHistory() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      console.error('Error removing search history from localStorage:', err);
    }
    renderHistory();
  }

  function normalizeKey(user) {
    return (user || '').trim().toLowerCase();
  }

  function getPlayersFromHistory(history = loadHistory()) {
    return Object.values(history)
      .map((h) => h.user)
      .filter(Boolean);
  }

  function hasErrorMessage() {
    return document.getElementById('error') !== null;
  }

  function recordSearch(user, canonicalUser) {
    if (!user || user.trim() === '') return;

    const key = normalizeKey(user);
    const history = loadHistory();
    const now = new Date().toISOString();
    const storedUser = canonicalUser?.trim() || history[key]?.user || user.trim();

    if (!history[key]) {
      history[key] = {
        count: 0,
        last: now,
        user: storedUser,
      };
    }

    history[key].count += 1;
    history[key].last = now;
    history[key].user = storedUser;

    const entries = Object.entries(history);

    if (entries.length > MAX_HISTORY) {
      entries.sort((a, b) => new Date(a[1].last) - new Date(b[1].last));
      const trimmedEntries = entries.slice(entries.length - MAX_HISTORY);
      saveHistory(Object.fromEntries(trimmedEntries));
    } else {
      saveHistory(history);
    }
  }

  function buildUrl(user) {
    const params = new URLSearchParams();
    if (user && user.trim() !== '') {
      params.set('user', user);
    }
    return window.location.pathname + (params.toString() ? '?' + params.toString() : '');
  }

  // ---------------------------------
  // --- Player / DOM render helpers -
  // ---------------------------------

  function createAvatarImg(nickname) {
    const img = document.createElement('img');
    if (nickname) {
      img.src = 'https://mineskin.eu/avatar/' + encodeURIComponent(nickname) + '/8.svg';
    }
    img.alt = 'Player Avatar';
    img.className = 'avatar';
    return img;
  }

  function createPlayerLink(nickname, options = {}) {
    const { title = 'See all highlights by player', includeText = false, paddingRight } = options;
    const anchor = document.createElement('a');
    anchor.href = buildUrl(nickname);
    anchor.title = title;
    if (paddingRight != null) {
      anchor.style.paddingRight = paddingRight;
    }
    anchor.appendChild(createAvatarImg(nickname));
    if (includeText) {
      anchor.appendChild(document.createTextNode(' ' + (nickname || '(all)')));
    }
    return anchor;
  }

  function appendDetailsMessage(container, message, summaryText) {
    const details = document.createElement('details');
    details.style.marginBottom = '0.5rem';
    details.style.color = '#666';
    details.style.fontStyle = 'italic';

    const summary = document.createElement('summary');
    summary.style.cursor = 'pointer';
    summary.style.color = '#666';
    summary.style.fontStyle = 'italic';
    summary.textContent = summaryText;
    details.appendChild(summary);

    const infoP = document.createElement('p');
    infoP.style.color = '#666';
    infoP.style.fontStyle = 'italic';
    infoP.style.marginTop = '0.5rem';
    infoP.textContent = message;
    details.appendChild(infoP);

    container.appendChild(details);
  }

  // ---------------------------
  // --- Latest from history ---
  // ---------------------------

  const WATCHED_CLIPS_KEY = 'mcsr_watched_clips';
  const UNWATCHED_ONLY_KEY = 'mcsr_unwatched_only';

  function getMatchExpirationCutoff(now = new Date()) {
    const cutoff = new Date(now);
    const dayOfMonth = cutoff.getUTCDate();
    cutoff.setUTCDate(1);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - 2);
    const lastDayOfCutoffMonth = new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0)).getUTCDate();
    cutoff.setUTCDate(Math.min(dayOfMonth, lastDayOfCutoffMonth));
    return cutoff.getTime();
  }

  function removeExpiredMatches(matches) {
    const cutoff = getMatchExpirationCutoff();
    return (Array.isArray(matches) ? matches : []).filter(
      (match) => !Number.isFinite(match?.eventUnix) || match.eventUnix * 1000 >= cutoff,
    );
  }

  function loadWatchedClips() {
    try {
      const clips = JSON.parse(localStorage.getItem(WATCHED_CLIPS_KEY) || '[]');
      return new Set(Array.isArray(clips) ? clips : []);
    } catch (err) {
      console.error('Error loading watched clips from localStorage:', err);
      return new Set();
    }
  }

  function saveWatchedClips(clips) {
    try {
      localStorage.setItem(WATCHED_CLIPS_KEY, JSON.stringify(Array.from(clips)));
    } catch (err) {
      console.error('Error saving watched clips to localStorage:', err);
    }
  }

  function exportHistoryData() {
    return {
      format: 'mcsr-history',
      version: 1,
      exportedAt: new Date().toISOString(),
      searchHistory: loadHistory(),
      watchedMatches: Array.from(loadWatchedClips()),
      unwatchedOnly: isUnwatchedOnly(),
    };
  }

  function trimHistory(history) {
    const entries = Object.entries(history);
    if (entries.length <= MAX_HISTORY) return history;

    entries.sort((a, b) => {
      const aLast = Date.parse(a[1]?.last) || 0;
      const bLast = Date.parse(b[1]?.last) || 0;
      return bLast - aLast;
    });
    return Object.fromEntries(entries.slice(0, MAX_HISTORY));
  }

  function mergeImportedHistory(current, imported) {
    if (!imported || typeof imported !== 'object' || Array.isArray(imported)) return null;
    if (imported.format !== 'mcsr-history' || imported.version !== 1) return null;
    if (
      !imported.searchHistory ||
      typeof imported.searchHistory !== 'object' ||
      Array.isArray(imported.searchHistory)
    ) {
      return null;
    }

    const merged = { ...current };
    for (const [key, value] of Object.entries(imported.searchHistory)) {
      if (!value || typeof value !== 'object' || typeof value.user !== 'string') continue;

      const normalizedKey = normalizeKey(value.user) || normalizeKey(key);
      if (!normalizedKey) continue;

      const importedCount = Number.isFinite(value.count) ? Math.max(0, Math.trunc(value.count)) : 0;
      const importedLast = typeof value.last === 'string' ? value.last : '';
      const existing = merged[normalizedKey];

      if (!existing) {
        merged[normalizedKey] = {
          count: importedCount,
          last: importedLast,
          user: value.user.trim(),
        };
        continue;
      }

      const existingCount = Number.isFinite(existing.count) ? Math.max(0, Math.trunc(existing.count)) : 0;
      const existingTime = Date.parse(existing.last) || 0;
      const importedTime = Date.parse(importedLast) || 0;
      merged[normalizedKey] = {
        count: existingCount + importedCount,
        last: importedTime >= existingTime ? importedLast : existing.last,
        user: existing.user || value.user.trim(),
      };
    }

    return trimHistory(merged);
  }

  function isUnwatchedOnly() {
    try {
      return localStorage.getItem(UNWATCHED_ONLY_KEY) === 'true';
    } catch (err) {
      console.error('Error loading unwatched filter preference:', err);
      return false;
    }
  }

  function updateUnwatchedToggle() {
    const button = document.getElementById('toggleUnwatchedClips');
    if (!button) return;
    const enabled = isUnwatchedOnly();
    button.textContent = 'Unwatched only';
    button.setAttribute('aria-pressed', String(enabled));
  }

  function markClipWatched(vodLink) {
    if (!vodLink) return;
    const watched = loadWatchedClips();
    watched.add(vodLink);
    saveWatchedClips(watched);
    if (isUnwatchedOnly()) {
      setTimeout(() => {
        if (state) renderLatestMatches(state.allVods, state.notFound);
      }, 0);
    }
  }

  const unwatchedToggleButton = document.getElementById('toggleUnwatchedClips');
  if (unwatchedToggleButton) {
    updateUnwatchedToggle();
    unwatchedToggleButton.addEventListener('click', () => {
      try {
        localStorage.setItem(UNWATCHED_ONLY_KEY, String(!isUnwatchedOnly()));
      } catch (err) {
        console.error('Error saving unwatched filter preference:', err);
      }
      updateUnwatchedToggle();
      if (state) renderLatestMatches(state.allVods, state.notFound);
    });
  }

  let state = null;

  const markAllHistoryClipsWatchedButton = document.getElementById('markAllHistoryClipsWatched');
  if (markAllHistoryClipsWatchedButton) {
    markAllHistoryClipsWatchedButton.addEventListener('click', () => {
      if (!state?.allVods.length) return;
      if (!confirm('Mark all currently loaded highlights as watched?')) return;

      const watchedClips = loadWatchedClips();
      state.allVods.forEach((vod) => {
        if (vod.vodLink) watchedClips.add(vod.vodLink);
      });
      saveWatchedClips(watchedClips);
      renderLatestMatches(state.allVods, state.notFound);
    });
  }

  function normalizePlayerName(name) {
    return name.toLowerCase();
  }

  function updateLatestGroupsToggle() {
    const toggleButton = document.getElementById('toggleLatestHistoryGroups');
    const groups = document.querySelectorAll('#latestMatchesContainer .player-group');
    if (!toggleButton) return;

    toggleButton.hidden = groups.length === 0;
    toggleButton.disabled = groups.length === 0;
    toggleButton.textContent = Array.from(groups).every((group) => group.open) ? 'Collapse all' : 'Expand all';
  }

  const toggleLatestGroupsButton = document.getElementById('toggleLatestHistoryGroups');
  if (toggleLatestGroupsButton) {
    toggleLatestGroupsButton.addEventListener('click', () => {
      const groups = document.querySelectorAll('#latestMatchesContainer .player-group');
      const expand = Array.from(groups).some((group) => !group.open);
      groups.forEach((group) => {
        group.open = expand;
      });
      updateLatestGroupsToggle();
    });
  }

  function renderLatestMatches(vods, notFound = [], error) {
    const container = document.getElementById('latestMatchesContainer');
    const statusDiv = document.getElementById('latestFromHistoryStatus');
    if (!container) return;

    const groupOpenStates = new Map(
      Array.from(container.querySelectorAll('.player-group')).map((group) => [group.dataset.player, group.open]),
    );
    container.innerHTML = '';
    updateLatestGroupsToggle();

    if (notFound.length > 0) {
      appendDetailsMessage(
        container,
        `Note: ${notFound.length} user${notFound.length === 1 ? '' : 's'} not found: ${notFound.join(', ')}`,
        `${notFound.length} invalid user${notFound.length === 1 ? '' : 's'}`,
      );
    }

    if (error) {
      const errorP = document.createElement('p');
      errorP.style.color = 'red';
      errorP.textContent = error;
      container.appendChild(errorP);
      if (statusDiv) statusDiv.innerHTML = '';
      return;
    }

    // ---------- Group by player ----------
    const groups = new Map(); // nickname → { nickname, vods: [] }
    const watchedClips = loadWatchedClips();
    const unwatchedOnly = isUnwatchedOnly();

    for (const vod of vods || []) {
      const key = vod.vodNickname || '(unknown)';
      const normalizedName = normalizePlayerName(key);
      if (!groups.has(normalizedName)) {
        groups.set(normalizedName, { nickname: key, vods: [] });
      }
      groups.get(normalizedName).vods.push(vod);
    }

    const notFoundNames = new Set(notFound.map(normalizePlayerName));
    for (const entry of state?.history || []) {
      if (!entry.user || notFoundNames.has(normalizePlayerName(entry.user))) continue;
      const normalizedName = normalizePlayerName(entry.user);
      if (!groups.has(normalizedName)) {
        groups.set(normalizedName, { nickname: entry.user, vods: [] });
      }
    }

    const sortedGroups = Array.from(groups.values());
    const noUnwatchedPlayers = [];
    const noHighlightsPlayers = [];

    for (const group of sortedGroups) {
      const groupVods = unwatchedOnly ? group.vods.filter((vod) => !watchedClips.has(vod.vodLink)) : group.vods;
      const normalizedName = normalizePlayerName(group.nickname);
      const before = state?.pagination?.get(normalizedName);

      if (group.vods.length === 0) {
        noHighlightsPlayers.push({ ...group, before });
        continue;
      }

      if (unwatchedOnly && group.vods.length > 0 && groupVods.length === 0) {
        noUnwatchedPlayers.push({ ...group, before });
        continue;
      }

      const details = document.createElement('details');
      details.className = 'player-group';
      details.dataset.player = normalizedName;
      details.open = groupOpenStates.get(normalizedName) ?? true;
      details.addEventListener('toggle', updateLatestGroupsToggle);

      const summary = document.createElement('summary');

      const playerLink = createPlayerLink(group.nickname, {
        paddingRight: '4px',
        includeText: true,
      });
      playerLink.addEventListener('click', (e) => e.stopPropagation());
      summary.appendChild(playerLink);

      const countSpan = document.createElement('span');
      countSpan.className = 'count';
      countSpan.textContent = `· ${groupVods.length}`;
      summary.appendChild(countSpan);

      // "latest" button → most recent VOD
      if (groupVods[0]?.vodLink) {
        const latestLink = document.createElement('a');
        latestLink.href = groupVods[0].vodLink;
        latestLink.rel = 'noreferrer';
        latestLink.target = '_blank';
        latestLink.textContent = 'latest';
        latestLink.title = 'Open most recent highlight';
        latestLink.className = 'latest-btn';
        latestLink.addEventListener('click', (e) => e.stopPropagation());
        latestLink.addEventListener('click', () => markClipWatched(groupVods[0].vodLink));
        summary.appendChild(latestLink);
      }

      // most recent time (right-aligned)
      if (groupVods[0]?.vodTime) {
        const timeSpan = document.createElement('span');
        timeSpan.className = 'last-time';
        timeSpan.textContent = groupVods[0].vodTime;
        summary.appendChild(timeSpan);
      }

      details.appendChild(summary);

      // --- body: the individual highlights ---
      const body = document.createElement('div');
      body.className = 'highlights';

      for (const vod of groupVods) {
        const p = document.createElement('p');

        const link = document.createElement('a');
        link.href = vod.vodLink;
        link.rel = 'noreferrer';
        link.target = '_blank';
        link.textContent = vod.vodTime;
        if (watchedClips.has(vod.vodLink)) {
          link.title = 'Watched';
          link.className = 'watched-clip';
          const watchedLabel = document.createElement('small');
          watchedLabel.className = 'watched-label';
          watchedLabel.textContent = ' watched';
          p.appendChild(link);
          p.appendChild(watchedLabel);
        } else {
          p.appendChild(link);
        }
        link.addEventListener('click', () => markClipWatched(vod.vodLink));

        body.appendChild(p);
      }

      if (before != null) {
        const olderLink = document.createElement('a');
        olderLink.href = '#';
        olderLink.textContent = 'More';
        olderLink.setAttribute('aria-label', `Load older highlights for ${group.nickname}`);
        olderLink.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          fetchOlderHistoryPage(group.nickname);
        });
        body.appendChild(olderLink);

        const pageError = state.pageErrors.get(normalizedName);
        if (pageError) {
          const errorMessage = document.createElement('p');
          errorMessage.style.color = 'red';
          errorMessage.textContent = pageError;
          body.appendChild(errorMessage);
        }

        const pageMessage = state.pageMessages.get(normalizedName);
        if (pageMessage) {
          const message = document.createElement('p');
          message.textContent = pageMessage;
          body.appendChild(message);
        }
      }

      details.appendChild(body);
      container.appendChild(details);
    }

    if (noUnwatchedPlayers.length > 0) {
      const details = document.createElement('details');
      details.className = 'player-group empty-player-group empty-unwatched-group';
      details.dataset.player = '__no_unwatched__';
      details.open = groupOpenStates.get('__no_unwatched__') ?? false;
      details.addEventListener('toggle', updateLatestGroupsToggle);

      const summary = document.createElement('summary');
      summary.textContent = 'No new highlights';
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = `· ${noUnwatchedPlayers.length} player${noUnwatchedPlayers.length === 1 ? '' : 's'}`;
      summary.appendChild(count);
      details.appendChild(summary);

      const body = document.createElement('div');
      body.className = 'highlights';
      for (const group of noUnwatchedPlayers) {
        const row = document.createElement('p');
        row.appendChild(createPlayerLink(group.nickname, { includeText: true }));

        if (group.before != null) {
          const olderLink = document.createElement('a');
          olderLink.href = '#';
          olderLink.textContent = ' More';
          olderLink.setAttribute('aria-label', `Load older highlights for ${group.nickname}`);
          olderLink.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            fetchOlderHistoryPage(group.nickname);
          });
          row.appendChild(olderLink);
        }

        body.appendChild(row);
      }
      details.appendChild(body);
      container.appendChild(details);
    }

    if (noHighlightsPlayers.length > 0) {
      const details = document.createElement('details');
      details.className = 'player-group empty-player-group';
      details.dataset.player = '__no_highlights__';
      details.open = groupOpenStates.get('__no_highlights__') ?? false;
      details.addEventListener('toggle', updateLatestGroupsToggle);

      const summary = document.createElement('summary');
      summary.textContent = 'No highlights found';
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = `· ${noHighlightsPlayers.length} player${noHighlightsPlayers.length === 1 ? '' : 's'}`;
      summary.appendChild(count);
      details.appendChild(summary);

      const body = document.createElement('div');
      body.className = 'highlights';
      for (const group of noHighlightsPlayers) {
        const row = document.createElement('p');
        row.appendChild(createPlayerLink(group.nickname, { includeText: true }));

        if (group.before != null) {
          const olderLink = document.createElement('a');
          olderLink.href = '#';
          olderLink.textContent = ' More';
          olderLink.setAttribute('aria-label', `Load older highlights for ${group.nickname}`);
          olderLink.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            fetchOlderHistoryPage(group.nickname);
          });
          row.appendChild(olderLink);
        }

        body.appendChild(row);
      }
      details.appendChild(body);
      container.appendChild(details);
    }

    if (!container.querySelector('.player-group')) {
      const p = document.createElement('p');
      p.textContent = 'No highlights found.';
      container.appendChild(p);
    }

    updateLatestGroupsToggle();

    if (statusDiv) {
      statusDiv.innerHTML = '';
    }
  }

  async function fetchOlderHistoryPage(player) {
    if (!state) return;

    const normalizedName = normalizePlayerName(player);
    const before = state.pagination.get(normalizedName);
    if (before == null || state.loadingPlayers.has(normalizedName)) return;

    state.loadingPlayers.add(normalizedName);
    state.pageErrors.delete(normalizedName);
    state.pageMessages.delete(normalizedName);
    renderLatestMatches(state.allVods, state.notFound);

    try {
      const params = new URLSearchParams({
        players: player,
        before: String(before),
      });
      if (state.season !== undefined) params.set('season', String(state.season));

      const res = await fetch('/api/latest?' + params.toString());
      if (!res.ok) {
        throw new Error('Could not fetch older highlights. An unexpected error occurred.');
      }

      const json = await res.json();
      const updatedVods = state.allVods
        .concat(removeExpiredMatches(json.vods))
        .sort((a, b) => (b.eventUnix || 0) - (a.eventUnix || 0));
      const seenLinks = new Set();
      state.allVods = updatedVods.filter((vod) => {
        if (seenLinks.has(vod.vodLink)) return false;
        seenLinks.add(vod.vodLink);
        return true;
      });
      if (!json.vods?.length) {
        state.pageMessages.set(normalizedName, 'No highlights found on this page. Try the next page.');
      }

      const nextPage = (json.pagination || []).find((page) => normalizePlayerName(page.player) === normalizedName);
      state.pagination.set(normalizedName, nextPage?.before);
    } catch (err) {
      state.pageErrors.set(
        normalizedName,
        'Could not fetch older highlights. Check the browser console for more info.',
      );
      console.error(err);
    } finally {
      state.loadingPlayers.delete(normalizedName);
      renderLatestMatches(state.allVods, state.notFound);
    }
  }

  async function fetchLatestFromHistory(loadMore = false) {
    const container = document.getElementById('latestMatchesContainer');
    if (!container) return;

    if (!loadMore || !state) {
      const history = loadHistory();
      const entries = Object.entries(history).map(([key, value]) => ({ key, ...value }));

      if (entries.length === 0) {
        state = null;
        renderLatestMatches([], []);
        return;
      }

      let season;
      const seasonInput = document.getElementById('season');
      if (seasonInput && seasonInput.value && seasonInput.value.trim() !== '') {
        season = Number(seasonInput.value);
      }

      state = {
        allVods: [],
        season: season,
        history: entries,
        notFound: [],
        pagination: new Map(),
        loadingPlayers: new Set(),
        pageErrors: new Map(),
        pageMessages: new Map(),
      };
    }

    const players = state.history.map((e) => e.user).filter(Boolean);
    if (players.length === 0) {
      renderLatestMatches([], []);
      return;
    }

    try {
      const params = new URLSearchParams();
      params.set('players', players.join(','));

      if (state.season !== undefined) params.set('season', String(state.season));

      const res = await fetch('/api/latest?' + params.toString());
      if (!res.ok) {
        renderLatestMatches([], [], 'Could not fetch latest matches. An unexpected error occurred.');
        return;
      }
      const json = await res.json();
      state.allVods = removeExpiredMatches(json.vods);
      state.notFound = json.notFound || [];
      state.pagination = new Map(
        (json.pagination || []).map((page) => [normalizePlayerName(page.player), page.before]),
      );
    } catch (err) {
      renderLatestMatches([], [], 'An internal error occurred. Check the browser console for more info.');
      console.error(err);
      return;
    }

    renderLatestMatches(state.allVods, state.notFound);
  }

  // --- Search history (client-side using localStorage) ---

  function renderHistory() {
    const tableBody = document.getElementById('historyTableBody');
    const infoMessage = document.getElementById('historyInfoMessage');
    const historyTable = document.getElementById('historyTable');
    const loadMatchDatesBtn = document.getElementById('loadLastMatchDates');
    if (!tableBody || !infoMessage) return;

    const history = loadHistory();
    const hasHistory = Object.keys(history).length > 0;

    if (historyTable) {
      historyTable.style.display = hasHistory ? '' : 'none';
    }
    if (clearButton) {
      clearButton.style.display = hasHistory ? '' : 'none';
    }
    if (loadMatchDatesBtn) {
      loadMatchDatesBtn.style.display = hasHistory ? '' : 'none';
    }

    const entries = Object.entries(history).map(([key, value]) => ({ key, ...value }));
    if (entries.length === 0) {
      tableBody.innerHTML = '';
      infoMessage.innerHTML = 'No history yet. Searches will be recorded here.';
      infoMessage.style.display = '';
      return;
    }

    entries.sort((a, b) => new Date(b.last) - new Date(a.last));
    infoMessage.innerHTML = `Search history (${entries.length}/${MAX_HISTORY}). <span title="Your ${MAX_HISTORY} most recent searches are saved; older searches are automatically removed.">&#9432;</span>`;
    infoMessage.style.display = '';

    tableBody.innerHTML = '';

    for (const entry of entries) {
      const tr = document.createElement('tr');

      const playerTd = document.createElement('td');
      playerTd.appendChild(createPlayerLink(entry.user, { includeText: true }));
      tr.appendChild(playerTd);

      const countTd = document.createElement('td');
      countTd.textContent = String(entry.count || 0);
      tr.appendChild(countTd);

      const searchedTd = document.createElement('td');
      const searchedAt = Date.parse(entry.last);
      searchedTd.textContent = Number.isNaN(searchedAt) ? '—' : new Date(searchedAt).toLocaleString();
      searchedTd.setAttribute('data-sort', Number.isNaN(searchedAt) ? '' : String(searchedAt));
      tr.appendChild(searchedTd);

      const notLoadedText = 'Match dates not loaded yet';

      const publicTd = document.createElement('td');
      publicTd.textContent = '—';
      publicTd.title = notLoadedText;
      publicTd.setAttribute('data-player-streamed', entry.user || '');
      publicTd.setAttribute('data-sort', '');
      tr.appendChild(publicTd);

      // Latest match (placeholder)
      const latestTd = document.createElement('td');
      latestTd.textContent = '—';
      latestTd.title = notLoadedText;
      latestTd.setAttribute('data-player-latest', entry.user || '');
      latestTd.setAttribute('data-sort', '');
      tr.appendChild(latestTd);

      // Delete button
      const delTd = document.createElement('td');
      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'button-danger';
      deleteButton.textContent = 'Delete';
      deleteButton.addEventListener('click', () => {
        tr.style.transition = 'opacity 0.3s ease';
        tr.style.opacity = '0';
        setTimeout(() => {
          const updatedHistory = loadHistory();
          delete updatedHistory[entry.key];
          saveHistory(updatedHistory);
          const remaining = Object.keys(updatedHistory).length;
          if (remaining === 0) {
            renderHistory();
          } else {
            tr.remove();
            infoMessage.innerHTML = `Search history (${remaining}/${MAX_HISTORY}). <span title="Your ${MAX_HISTORY} most recent searches are saved; older searches are automatically removed.">ⓘ</span>`;
          }
        }, 300);
      });
      delTd.appendChild(deleteButton);
      tr.appendChild(delTd);

      tableBody.appendChild(tr);
    }
  }

  // Fetch last match dates from server and populate table
  async function reloadLastPublicMatches() {
    const players = getPlayersFromHistory();
    if (players.length === 0) return;

    try {
      const params = new URLSearchParams();
      params.set('players', players.join(','));
      const res = await fetch('/api/lastPublicMatches?' + params.toString());
      if (!res.ok) {
        alert('Could not fetch last matches.');
        return;
      }
      const json = await res.json();
      const latestStreamed = json.latestStreamed || {};
      const latestAll = json.latestAll || {};
      let hasStreamedMatch = false;
      let hasAnyMatch = false;

      document.querySelectorAll('[data-player-streamed]').forEach((el) => {
        const player = el.getAttribute('data-player-streamed') || '';
        const iso = latestStreamed[player] || null;
        if (iso) {
          hasStreamedMatch = true;
          const ms = Date.parse(iso);
          el.textContent = new Date(iso).toLocaleString();
          el.setAttribute('data-sort', String(ms));
          el.title = '';
        } else {
          el.textContent = 'None';
          el.setAttribute('data-sort', '');
          el.title = 'No public match with VOD found';
        }
      });

      document.querySelectorAll('[data-player-latest]').forEach((el) => {
        const player = el.getAttribute('data-player-latest') || '';
        const iso = latestAll[player] || null;
        if (iso) {
          hasAnyMatch = true;
          const ms = Date.parse(iso);
          el.textContent = new Date(iso).toLocaleString();
          el.setAttribute('data-sort', String(ms));
          el.title = '';
        } else {
          el.textContent = 'None';
          el.setAttribute('data-sort', '');
          el.title = 'No public match found';
        }
      });

      if (hasStreamedMatch) {
        document.getElementById('lastMatch')?.classList.remove('no-sort');
      }
      if (hasAnyMatch) {
        document.getElementById('latestMatch')?.classList.remove('no-sort');
      }
    } catch (err) {
      console.error(err);
      alert('Error while reloading last matches.');
    }
  }

  // Bind load button
  const loadLastMatchesBtn = document.getElementById('loadLastMatchDates');
  if (loadLastMatchesBtn) {
    loadLastMatchesBtn.addEventListener('click', () => {
      loadLastMatchesBtn.textContent = 'Loading...';
      loadLastMatchesBtn.disabled = true;
      reloadLastPublicMatches().finally(() => {
        loadLastMatchesBtn.textContent = 'Re-load match dates';
        loadLastMatchesBtn.disabled = false;
      });
    });
  }

  function initializeView() {
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view');

    if (viewParam === 'splits') {
      const splitsTable = document.getElementById('splitsTable');

      if (splitsTable && typeof window.DataTable === 'function') {
        const escapeHtml = (value) =>
          String(value).replace(/[&<>"']/g, (character) => {
            const entities = {
              '&': '&amp;',
              '<': '&lt;',
              '>': '&gt;',
              '"': '&quot;',
              "'": '&#39;',
            };
            return entities[character];
          });

        const filterSelect = document.getElementById('splitAnalysisFilter');
        const filterDescription = document.getElementById('splitAnalysisDescription');

        if (!filterSelect || !filterDescription) {
          console.error('Split analysis filter elements missing from template');
          return;
        }

        const filterDescriptions = {
          all: 'Browse all available splits.',
          sh_end_smallest:
            'Stronghold → End. Find runs with exceptionally short stronghold navigation times, which may indicate a portal room close to the stronghold entrance.',
          fb_sh_smallest:
            'Fortress/Bastion → Stronghold. Find direct stronghold spawns. Some false positives if ranked does not detect "finding stronghold" correctly.',
          ow_fortress:
            'Overworld / Nether entry → Fortress. Investigate fortress-first routes and runs where a fortress is found unusually early.',
          ow_bastion:
            'Overworld / Nether entry → Bastion. Investigate close bastion access and possible hoglin-related incidents.',
          bastion_fortress_smallest:
            'Bastion → Fortress. Find unusually close structure combinations that may indicate fastions.',
          fast_overworld: 'Overworld → entered nether / bastion / fortress. Find fastest overworld routes.',
        };

        const splitSelectionsByFilter = {
          all: [],
          sh_end_smallest: ['stronghold -> end', 'finding stronghold -> end'],
          fb_sh_smallest: ['fortress -> stronghold', 'bastion -> stronghold'],
          ow_fortress: ['entered nether -> fortress', 'overworld -> fortress'],
          ow_bastion: ['entered nether -> bastion', 'overworld -> bastion'],
          bastion_fortress_smallest: ['bastion -> fortress'],
          fast_overworld: ['overworld -> entered nether', 'overworld -> bastion', 'overworld -> fortress'],
        };

        function normalizeSplitValue(value) {
          return String(value)
            .replace(/\s+/g, ' ')
            .replace(/\s*->\s*/g, ' -> ')
            .trim()
            .toLowerCase();
        }

        // All "find short / early" analyses should sort ascending
        const smallestDifferenceFilters = new Set([
          'sh_end_smallest',
          'fb_sh_smallest',
          'ow_fortress',
          'ow_bastion',
          'bastion_fortress_smallest',
          'fast_overworld',
        ]);

        const dataTable = new window.DataTable(splitsTable, {
          ajax: {
            url: '/api/splits',
          },
          serverSide: true,
          processing: true,
          order: [[4, 'desc']],
          pageLength: 25,
          lengthMenu: [10, 25, 50, 100],
          paging: true,
          ordering: true,
          searching: true,
          scrollX: true,
          columns: [
            {
              data: 'player',
              render: (player, type) =>
                type !== 'display'
                  ? player
                  : `<a href="?user=${encodeURIComponent(player)}"><img class="avatar" src="https://mineskin.eu/avatar/${encodeURIComponent(player)}/8.svg" alt="Player Avatar" /> ${escapeHtml(player)}</a>`,
            },
            {
              data: 'rankName',
              render: (rankName, type, row) =>
                type !== 'display'
                  ? (row.elo ?? -1)
                  : `${escapeHtml(row.rankEmoji)} ${escapeHtml(rankName)}${row.elo === null ? '' : ` (${row.elo})`}`,
            },
            {
              data: 'split',
              render: (split, type) => escapeHtml(split),
            },
            {
              data: 'seedType',
              render: (seedType) => escapeHtml(seedType),
            },
            {
              data: 'durationSeconds',
              render: (duration, type, row) => (type !== 'display' ? duration : escapeHtml(row.duration)),
            },
            {
              data: 'eventUnix',
              render: (eventUnix, type, row) =>
                type !== 'display'
                  ? eventUnix
                  : `<a href="${escapeHtml(row.vodLink)}" rel="noreferrer" target="_blank">${escapeHtml(row.date)}</a>`,
            },
          ],
          columnControl: ['order', ['search', 'spacer', 'orderAsc', 'orderDesc', 'orderClear']],
          columnDefs: [
            {
              target: 1,
              columnControl: {
                target: 0,
                content: [
                  'order',
                  [{ extend: 'searchList', ajaxOnly: true }, 'spacer', 'orderAsc', 'orderDesc', 'orderClear'],
                ],
              },
            },
            {
              target: 2,
              columnControl: {
                target: 0,
                content: [
                  'order',
                  [{ extend: 'searchList', ajaxOnly: true }, 'spacer', 'orderAsc', 'orderDesc', 'orderClear'],
                ],
              },
            },
            {
              target: 3,
              columnControl: {
                target: 0,
                content: [
                  'order',
                  [{ extend: 'searchList', ajaxOnly: true }, 'spacer', 'orderAsc', 'orderDesc', 'orderClear'],
                ],
              },
            },
          ],
          ordering: {
            indicators: false,
          },
          layout: {
            topStart: 'pageLength',
            topEnd: 'search',
            bottomStart: 'info',
            bottomEnd: 'paging',
          },
        });

        // Hide the dropdown while we programmatically interact with it
        const style = document.createElement('style');
        style.textContent = `
          body.dtcc-silent .dtcc-dropdown,
          body.dtcc-silent .dtcc-list {
            visibility: hidden !important;
            pointer-events: none !important;
            opacity: 0 !important;
          }
        `;
        document.head.appendChild(style);

        let applyingSplitFilter = false;

        /**
         * Walk the live ColumnControl DOM and click the correct option buttons.
         * The dropdown is temporarily hidden so the user never sees it open/close.
         */
        function applySplitColumnFilter(filter) {
          if (applyingSplitFilter) return;
          applyingSplitFilter = true;

          const desired = (splitSelectionsByFilter[filter] || []).map(normalizeSplitValue);

          const splitHeader = document.querySelector('#splitsTable_wrapper .dt-scroll-head th[data-dt-column="2"]');
          const dropdownButton = splitHeader?.querySelector('.dtcc-button_dropdown');

          if (!dropdownButton) {
            applyingSplitFilter = false;
            return;
          }

          const wasOpen = dropdownButton.getAttribute('aria-expanded') === 'true';

          // Hide before we open
          document.body.classList.add('dtcc-silent');

          const finish = () => {
            document.body.classList.remove('dtcc-silent');
            applyingSplitFilter = false;
          };

          try {
            if (!wasOpen) {
              dropdownButton.click();
            }

            setTimeout(() => {
              try {
                const list =
                  document.querySelector('#splitsTable_wrapper .dtcc-list') || document.querySelector('.dtcc-list');

                if (!list) {
                  finish();
                  return;
                }

                // Clear via the official Deselect control
                const deselectBtn = list.querySelector('.dtcc-list-selectNone');
                if (deselectBtn) {
                  deselectBtn.click();
                }

                // Click the matching option buttons
                const optionButtons = list.querySelectorAll('.dtcc-list-buttons .dtcc-button');
                optionButtons.forEach((btn) => {
                  const labelEl = btn.querySelector('.dtcc-button-text');
                  if (!labelEl) return;

                  const text = normalizeSplitValue(labelEl.textContent || '');
                  const shouldBeActive = desired.includes(text);
                  const isActive = btn.classList.contains('dtcc-button_active');

                  if (shouldBeActive && !isActive) {
                    btn.click();
                  }
                });

                // Close only if we opened it
                if (!wasOpen && dropdownButton.getAttribute('aria-expanded') === 'true') {
                  dropdownButton.click();
                }
              } finally {
                finish();
              }
            }, 40);
          } catch (err) {
            console.error(err);
            finish();
          }
        }

        // Run once after the table is fully initialised
        dataTable.on('init.dt', () => {
          setTimeout(() => applySplitColumnFilter(filterSelect.value), 100);
        });

        // Analysis filter changed
        filterSelect.addEventListener('change', () => {
          const selectedFilter = filterSelect.value;

          filterDescription.textContent = filterDescriptions[selectedFilter];

          const direction = smallestDifferenceFilters.has(selectedFilter) ? 'asc' : 'desc';
          dataTable.order([[4, direction]]);

          dataTable.one('draw.dt', () => {
            setTimeout(() => applySplitColumnFilter(selectedFilter), 50);
          });

          dataTable.draw();
        });
      } else if (splitsTable) {
        console.error('DataTables or ColumnControl failed to load; splits table enhancements are unavailable.');
      }
    }

    if (viewParam === 'history') {
      renderHistory();
      return;
    }

    if (viewParam === 'latest-from-history') {
      fetchLatestFromHistory();
      return;
    }

    const userParam = params.get('user');
    if (userParam && userParam.trim() !== '' && !hasErrorMessage()) {
      recordSearch(userParam, document.getElementById('user')?.dataset.canonicalUser);
    }
  }

  initializeView();

  const FILTER_BY_HISTORY_COOKIE = 'filterByHistory';
  const FILTER_BY_HISTORY_MAX_AGE = 31536000; // 1 year

  function getFilterByHistoryCookie() {
    return document.cookie.split('; ').some((c) => c === `${FILTER_BY_HISTORY_COOKIE}=true`);
  }

  function setFilterByHistoryCookie(enabled) {
    document.cookie = `${FILTER_BY_HISTORY_COOKIE}=${enabled ? 'true' : 'false'}; path=/; max-age=${FILTER_BY_HISTORY_MAX_AGE}`;
  }

  /** Views that support the history-players filter. */
  const HISTORY_FILTER_VIEWS = new Set(['forfeits', 'dragon-race', 'end-race', 'run-extremes']);

  /**
   * Build href for a history-filter view, appending players when preference is on.
   */
  function hrefForHistoryFilterView(view, players) {
    const params = new URLSearchParams();
    params.set('view', view);
    if (players.length > 0) {
      params.set('players', players.join(','));
    }
    return `/?${params.toString()}`;
  }

  /**
   * Rewrite navbar (and any other) links to forfeits / dragon-race so the
   * first navigation is already filtered when the cookie is on.
   */
  function updateHistoryFilterNavLinks() {
    const enabled = getFilterByHistoryCookie();
    const players = enabled ? getPlayersFromHistory() : [];

    document.querySelectorAll('a[href]').forEach((anchor) => {
      let url;
      try {
        url = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname !== '/' && url.pathname !== '') return;

      const view = url.searchParams.get('view');
      if (!view || !HISTORY_FILTER_VIEWS.has(view)) return;

      // Preserve only the view (+ players when enabled). Drop stale players when off.
      anchor.href = hrefForHistoryFilterView(view, players);
    });
  }

  /**
   * Wire a "Filter by players in history" form.
   * Preference is stored in a cookie; navbar links are updated after submit intent.
   */
  function wireHistoryPlayerFilter(formId, checkboxId, hiddenInputId) {
    const form = document.getElementById(formId);
    const checkbox = document.getElementById(checkboxId);
    const hidden = document.getElementById(hiddenInputId);
    if (!form || !checkbox || !hidden) return;

    const params = new URLSearchParams(window.location.search);
    const hasPlayersInUrl = Boolean(params.get('players')?.trim());

    // Sync checkbox: URL wins, otherwise cookie
    if (hasPlayersInUrl) {
      checkbox.checked = true;
    } else if (getFilterByHistoryCookie()) {
      checkbox.checked = true;
      // Optional safety net for direct/bookmarked URLs without players:
      // one replace so the page matches the preference. Comment out if you
      // prefer nav-only and accept unfiltered until the next nav click.
      const players = getPlayersFromHistory();
      if (players.length > 0) {
        const url = new URL(window.location.href);
        url.searchParams.set('players', players.join(','));
        window.location.replace(url.toString());
        return;
      }
    }

    const filterControls = form.querySelectorAll('input:not([type="hidden"]):not([type="submit"]), select, textarea');
    if (filterControls.length === 1 && filterControls[0] === checkbox) {
      checkbox.addEventListener('change', () => form.requestSubmit());
    }

    form.addEventListener('submit', () => {
      const enabled = checkbox.checked;
      setFilterByHistoryCookie(enabled);
      updateHistoryFilterNavLinks();

      if (enabled) {
        const players = getPlayersFromHistory();
        if (players.length === 0) {
          hidden.value = '';
          hidden.disabled = true;
        } else {
          hidden.disabled = false;
          hidden.value = players.join(',');
        }
      } else {
        hidden.value = '';
        hidden.disabled = true;
      }
    });
  }

  // --- boot ---
  updateHistoryFilterNavLinks();
  wireHistoryPlayerFilter('forfeitsForm', 'filterByHistory', 'historyPlayers');
  wireHistoryPlayerFilter('dragonRaceForm', 'dragonRaceFilterByHistory', 'dragonRaceHistoryPlayers');
  wireHistoryPlayerFilter('endRaceForm', 'endRaceFilterByHistory', 'endRaceHistoryPlayers');
  wireHistoryPlayerFilter('runExtremesForm', 'runExtremesFilterByHistory', 'runExtremesHistoryPlayers');

  // --- Clear history button ---
  if (clearButton) {
    clearButton.addEventListener('click', () => {
      if (confirm('Clear all search history?')) {
        clearHistory();
      }
    });
  }

  // --- Export/import history ---
  const exportHistoryButton = document.getElementById('exportHistory');
  const importHistoryButton = document.getElementById('importHistory');
  const importHistoryFile = document.getElementById('importHistoryFile');

  if (exportHistoryButton) {
    exportHistoryButton.addEventListener('click', () => {
      const data = exportHistoryData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const date = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `mcsr-history-${date}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    });
  }

  if (importHistoryButton && importHistoryFile) {
    importHistoryButton.addEventListener('click', () => {
      importHistoryFile.click();
    });

    importHistoryFile.addEventListener('change', async () => {
      const file = importHistoryFile.files?.[0];
      importHistoryFile.value = '';
      if (!file) return;

      const infoMessage = document.getElementById('historyInfoMessage');
      try {
        const imported = JSON.parse(await file.text());
        const mergedHistory = mergeImportedHistory(loadHistory(), imported);
        if (!mergedHistory) {
          throw new Error('This is not a supported MCSR history export.');
        }

        saveHistory(mergedHistory);

        const importedWatched = Array.isArray(imported.watchedMatches)
          ? imported.watchedMatches.filter((link) => typeof link === 'string' && link.trim())
          : [];
        if (importedWatched.length > 0) {
          const watched = loadWatchedClips();
          importedWatched.forEach((link) => watched.add(link));
          saveWatchedClips(watched);
        }

        if (typeof imported.unwatchedOnly === 'boolean') {
          localStorage.setItem(UNWATCHED_ONLY_KEY, String(imported.unwatchedOnly));
        }

        if (infoMessage) {
          infoMessage.textContent = `History imported: ${Object.keys(mergedHistory).length} player${Object.keys(mergedHistory).length === 1 ? '' : 's'} and ${loadWatchedClips().size} watched match${loadWatchedClips().size === 1 ? '' : 'es'}.`;
          infoMessage.style.display = '';
        }
        renderHistory();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not import this history file.';
        if (infoMessage) {
          infoMessage.textContent = message;
          infoMessage.style.display = '';
        } else {
          alert(message);
        }
      }
    });
  }
});
