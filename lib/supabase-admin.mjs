export function createSupabaseClient({ url, apiKey, fetchImpl = globalThis.fetch } = {}) {
  if (!url) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is required');
  }
  if (!apiKey) {
    throw new Error('Supabase API key is required');
  }

  const baseUrl = url.replace(/\/+$/, '');

  async function rest(restPath, { method = 'GET', body, prefer } = {}) {
    const headers = {
      apikey: apiKey,
      authorization: `Bearer ${apiKey}`,
      accept: 'application/json',
    };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    if (prefer) {
      headers.prefer = prefer;
    }

    const res = await fetchImpl(`${baseUrl}/rest/v1/${restPath.replace(/^\/+/, '')}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    return { ok: res.ok, status: res.status, data };
  }

  return {
    rest,
    select: (table, query = 'select=*&limit=1') => rest(`${table}?${query}`),
    insert: (table, rows) =>
      rest(table, {
        method: 'POST',
        body: rows,
        prefer: 'return=representation',
      }),
    upsert: (table, rows, onConflict) =>
      rest(`${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
        method: 'POST',
        body: rows,
        prefer: 'resolution=merge-duplicates,return=representation',
      }),
  };
}
