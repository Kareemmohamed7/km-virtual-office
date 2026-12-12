// Tiny fetch helper for the K&M office API.
export async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = { error: 'رد غير متوقع من السيرفر' };
  }
  if (!res.ok) {
    const error = new Error(payload && payload.error ? payload.error : 'حصل خطأ');
    error.status = res.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}
