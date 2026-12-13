import { loadWorkspace, saveWorkspace, emptyWorkspace, hasRecord } from './store.js';
import { cloudEnabled, createCloud, createRepository } from './cloud.js';
import { cloudConfig } from './config.js';
import { CloudStore } from './cloud-store.js';

export const syncMessages = {
  loading: 'Opening your pages…', saved: 'Your pages are synced.', pending: 'Changes saved on this device. Waiting to sync…',
  syncing: 'Syncing your pages…', offline: 'Could not sync. Your changes will retry when you reconnect.',
  conflict: 'This day changed on another device. Your unsynced copy is safe here. Download it before loading the cloud copy.',
  'local-error': 'This browser could not keep a backup. Keep this tab open until your pages are synced.',
};

export function initializeAccount({ storage, onWorkspace, onChange }) {
  const state = { enabled: cloudEnabled, initializing: cloudEnabled, user: null, loading: false, status: 'guest', busy: false, message: '' };
  let client = null;
  let store = null;
  let generation = 0;

  const changed = () => onChange(state);
  function status(value) { state.status = value; changed(); }
  async function activate(user, { force = false } = {}) {
    if (!force && user?.id === state.user?.id && (store?.loaded || !user && !state.initializing)) return;
    const request = ++generation;
    store?.stop();
    store = null;
    state.user = user || null;
    state.initializing = false;
    state.loading = Boolean(user);
    state.message = '';
    state.status = user ? 'loading' : 'guest';
    onWorkspace(user ? emptyWorkspace() : loadWorkspace(storage), { reset: true });
    changed();
    if (!user) return;
    const current = new CloudStore({
      repository: createRepository(client, user.id), storage,
      key: `daily-workspace.cloud.${new URL(cloudConfig.url).hostname}.${user.id}`,
      onStatus: (value) => { if (request === generation) status(value); },
    });
    store = current;
    try {
      const workspace = await current.load();
      if (request !== generation) return;
      state.loading = false;
      onWorkspace(workspace);
      changed();
      current.flush();
    } catch {
      if (request !== generation) return;
      state.message = 'Could not open your cloud pages. Retry when you are connected.';
      state.status = 'offline';
      changed();
    }
  }

  async function start() {
    if (!cloudEnabled) return;
    try {
      client = await createCloud();
      const callback = new URL(window.location.href);
      const code = callback.searchParams.get('code');
      const authError = callback.searchParams.has('error');
      let exchangeError = null;
      if (code) ({ error: exchangeError } = await client.auth.exchangeCodeForSession(code));
      if (code || authError) {
        for (const key of ['code', 'error', 'error_code', 'error_description']) callback.searchParams.delete(key);
        callback.hash = code && !exchangeError ? 'home' : 'welcome';
        history.replaceState(null, '', callback);
      }
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      client.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION') return;
        // Do not perform other Supabase calls inside its auth lock.
        setTimeout(() => activate(session?.user), 0);
      });
      await activate(data.session?.user, { force: true });
      if (authError || exchangeError) {
        state.message = 'Sign-in was not completed. Please try again.';
        changed();
      }
    } catch {
      state.initializing = false;
      state.message = 'Sign-in could not load. You can continue as a guest and try again later.';
      changed();
    }
  }

  async function signIn() {
    if (state.busy || state.initializing || !cloudEnabled) return;
    if (state.user) { window.location.hash = 'home'; return; }
    state.busy = true;
    state.message = '';
    changed();
    try {
      // PKCE needs its verifier to survive the trip to Google and back.
      storage.setItem('daily-workspace.storage-check', '1');
      storage.removeItem('daily-workspace.storage-check');
      client ??= await createCloud();
      const redirect = new URL('./index.html', window.location.href);
      const { data, error } = await client.auth.signInWithOAuth({ provider: 'google', options: {
        redirectTo: redirect.href, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' },
      } });
      if (error || !data.url) throw error || new Error('No redirect');
      window.location.assign(data.url);
    } catch {
      state.message = 'Could not start Google sign-in. Allow this site to save browser data, then try again.';
      state.busy = false;
      changed();
    }
  }

  async function signOut() {
    if (state.busy || !client) return;
    state.busy = true;
    changed();
    await store?.flush();
    const { error } = await client.auth.signOut({ scope: 'local' });
    state.busy = false;
    if (error) { state.message = 'Could not sign out. Please reconnect and try again.'; changed(); return; }
    await activate(null, { force: true });
    window.location.hash = 'account';
  }

  function downloadCopy() {
    const workspace = store?.workspace || loadWorkspace(storage);
    const url = URL.createObjectURL(new Blob([JSON.stringify(workspace, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'daily-workspace-backup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function accountAction(action) {
    if (action === 'sign-out') return signOut();
    if (action === 'download-pages') return downloadCopy();
    if (state.busy || !state.user) return;
    if (action === 'retry-cloud' && !store?.loaded) return activate(state.user, { force: true });
    if (!store?.loaded) return;
    const current = store;
    state.busy = true;
    state.message = '';
    changed();
    try {
      let workspace;
      if (action === 'retry-cloud') {
        if (await current.flush()) workspace = await current.load();
      } else if (action === 'import-guest') {
        if (!await current.flush()) return;
        workspace = await current.importGuest(loadWorkspace(storage));
        state.message = 'Guest pages imported. Existing cloud days were kept. Your guest copy is still in this browser.';
      } else if (action === 'use-cloud-copy') {
        if (!window.confirm('Replace the unsynced copy on this device with your cloud pages? Download a backup first if you want to keep it.')) return;
        workspace = await current.useCloudCopy();
      }
      if (workspace && current === store) onWorkspace(workspace);
    } catch {
      state.message = 'Could not finish. Your pages have been kept. Please try again.';
    } finally {
      state.busy = false;
      changed();
    }
  }

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-google-sign-in]')) signIn();
    const action = event.target.closest('[data-account-action]')?.dataset.accountAction;
    if (action) accountAction(action);
  });
  window.addEventListener('online', () => {
    if (store?.loaded) store.flush();
    else if (state.user) activate(state.user, { force: true });
  });
  window.addEventListener('pagehide', () => store?.flush());
  document.addEventListener('visibilitychange', () => { if (document.hidden) store?.flush(); });

  return {
    state, start,
    guestCount: () => Object.values(loadWorkspace(storage).days).filter(hasRecord).length,
    persist(workspace) {
      if (state.initializing || state.loading) return false;
      return state.user ? store?.capture(workspace) || false : saveWorkspace(storage, workspace);
    },
  };
}
