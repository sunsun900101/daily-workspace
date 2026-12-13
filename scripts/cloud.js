import { cloudConfig } from './config.js';

export const cloudEnabled = cloudConfig.enabled === true && /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cloudConfig.url) && /^sb_publishable_[A-Za-z0-9_-]+$/.test(cloudConfig.publishableKey);

export async function createCloud() {
  if (!cloudEnabled) return null;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../vendor/supabase/supabase.js', import.meta.url).href;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load sign-in.'));
    document.head.append(script);
  });
  return window.supabase.createClient(cloudConfig.url, cloudConfig.publishableKey, {
    auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
    global: { fetch: (url, options) => fetch(url, { ...options, signal: options?.signal ?? AbortSignal.timeout(20_000) }) },
  });
}

export function createRepository(client, owner) {
  return {
    async list() {
      const all = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await client.from('workspace_days').select('day,content,revision').eq('user_id', owner).order('day').range(offset, offset + 499);
        if (error) throw error;
        all.push(...data);
        if (data.length < 500) return all;
      }
    },
    async save(day, attempt) {
      const { data, error } = await client.rpc('save_workspace_day', {
        p_owner: owner, p_day: day, p_content: attempt.data,
        p_expected: attempt.expected, p_revision: attempt.revision,
      });
      if (error) throw error;
      return data;
    },
    async import(rows) {
      for (let offset = 0; offset < rows.length; offset += 100) {
        const { error } = await client.from('workspace_days').upsert(
          rows.slice(offset, offset + 100).map((row) => ({ ...row, user_id: owner })),
          { onConflict: 'user_id,day', ignoreDuplicates: true },
        );
        if (error) throw error;
      }
    },
  };
}
