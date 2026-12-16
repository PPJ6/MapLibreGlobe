/** A version-pinned engine, with a second CDN if the first is unavailable. */
function withTimeout(promise, milliseconds, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })
  ]).finally(() => clearTimeout(timer));
}

function loadStylesheet(href, timeoutMs) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset.maplibreEngine = 'true';
  const loaded = new Promise((resolve, reject) => {
    link.onload = () => resolve(link);
    link.onerror = () => reject(new Error('The map stylesheet could not be downloaded.'));
  });
  // App rules follow the engine stylesheet and can override its defaults.
  document.head.insertBefore(link, document.head.querySelector('link[rel="stylesheet"]'));
  return withTimeout(loaded, timeoutMs, 'The map stylesheet download timed out.').catch(error => {
    link.remove();
    throw error;
  });
}

export async function loadMapLibre(settings) {
  const bases = settings.mode === 'local'
    ? [new URL(settings.localBase, document.baseURI).href]
    : settings.cdnBases;
  const failures = [];
  for (const base of bases) {
    const url = new URL('maplibre-gl.mjs', base).href;
    let stylesheet;
    try {
      const results = await Promise.allSettled([
        loadStylesheet(new URL('maplibre-gl.css', base).href, settings.timeoutMs),
        withTimeout(import(url), settings.timeoutMs, 'The map engine download timed out.')
      ]);
      if (results[0].status === 'fulfilled') stylesheet = results[0].value;
      const failed = results.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
      const maplibre = results[1].value;
      if (typeof maplibre.Map !== 'function' || typeof maplibre.Popup !== 'function') throw new Error('The map engine exports are incomplete.');
      return maplibre;
    } catch (error) {
      stylesheet?.remove();
      failures.push(`${base}: ${error.message}`);
    }
  }
  console.error('MapLibre dependency errors:', failures);
  throw new Error(settings.mode === 'local'
    ? 'The local MapLibre files could not load. Run tools/download_maplibre.py or set engine.mode to "cdn" in js/config.js.'
    : 'MapLibre could not be downloaded. Check your internet connection or content blocker, then reload. The flight list remains available. See the README for hosting MapLibre locally.');
}
