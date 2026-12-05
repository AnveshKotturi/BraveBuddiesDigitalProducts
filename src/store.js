export async function getJson(env, key) {
  const o = await env.BOOKS.get(key);
  return o ? o.json() : null;
}
export const putJson = (env, key, d) => env.BOOKS.put(key, JSON.stringify({ ...d, updatedAt: new Date().toISOString() }));
