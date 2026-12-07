export async function request(url, options = {}) {
  const timeout = AbortSignal.timeout(15000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response;
  try {
    response = await fetch(url, {...options, signal});
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(data?.error || 'Il server non ha completato la richiesta.');
      error.status = response.status;
      throw error;
    }
    if (!data || typeof data !== 'object') {
      throw new Error('Risposta del server non valida. Verifica che il servizio locale sia avviato.');
    }
    return data;
  } catch (error) {
    if (timeout.aborted && !options.signal?.aborted) {
      throw new Error('Il server non risponde. Verifica che il servizio locale sia avviato.');
    }
    if (!response && error.name !== 'AbortError') {
      throw new Error('Impossibile contattare il server. Verifica che il servizio locale sia avviato.');
    }
    throw error;
  }
}
