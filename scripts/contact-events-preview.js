(() => {
  try {
    if (new URLSearchParams(location.search).get('dcr_test') === '1') {
      sessionStorage.setItem('dcr_preview_contact_test', '1');
    }
    window.dcrPreviewContactTest = sessionStorage.getItem('dcr_preview_contact_test') === '1';
  } catch {
    return;
  }
  if (!window.dcrPreviewContactTest) return;

  let firstIdentifiers;
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const url = new URL(entry.name);
      if (!/(^|\.)google-analytics\.com$/.test(url.hostname) || url.pathname !== '/g/collect') continue;
      const query = url.searchParams;
      const client = query.get('cid');
      const session = query.get('sid');
      firstIdentifiers ||= {client, session};
      console.info('DCR preview GA4 request', JSON.stringify({
        event: query.get('en'),
        endpoint: url.origin + url.pathname,
        destination: query.get('tid'),
        campaign: query.get('ep.dcr_campaign_id') || query.get('epn.dcr_campaign_id'),
        _dbg: query.get('_dbg'),
        clientPresent: Boolean(client),
        sessionPresent: Boolean(session),
        sameClientAsFirst: Boolean(client && client === firstIdentifiers.client),
        sameSessionAsFirst: Boolean(session && session === firstIdentifiers.session),
        gcs: query.get('gcs'),
        gcd: query.get('gcd'),
        safePage: query.get('dl') === 'https://www.dubaicarrecovery.site/',
        containsClickIdentifier: ['gclid', 'dclid', 'wbraid', 'gbraid'].some((key) => query.has(key)),
        status: entry.responseStatus || null,
      }));
    }
  });
  observer.observe({ type: 'resource', buffered: true });
})();
