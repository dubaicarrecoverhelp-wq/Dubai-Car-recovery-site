// Optional visit analytics. Contact actions keep their native behavior.
export function createConsentController({loadSdk, options, privacyBlocked = () => false, onState = () => {}}) {
  let epoch = 0, consented = false, active = false, sdk = null, pending = null;
  const current = run => run === epoch && consented && !privacyBlocked();
  const isActive = () => active && consented && !privacyBlocked();
  function inactive(run) {
    if (run === epoch) { consented = false; active = false; sdk?.stop(); onState('off'); }
    else if (!consented) sdk?.stop();
    return {active: false};
  }
  function choose(granted) {
    const allowed = granted === true && !privacyBlocked();
    if (allowed && consented && (pending || active)) return pending || Promise.resolve({active: true});
    consented = allowed;
    active = false;
    const run = ++epoch;
    if (!allowed) { pending = null; sdk?.stop(); onState('off'); return Promise.resolve({active: false}); }
    onState('loading');
    const attempt = (async () => {
      try {
        const loaded = await loadSdk();
        if (!current(run)) return inactive(run);
        sdk = loaded;
        const result = await sdk.start(options);
        if (!current(run)) return inactive(run);
        active = result?.active === true && result.initialEventAccepted === true;
        if (!active) sdk.stop();
        onState(active ? 'received' : 'unavailable');
        return {...result, active};
      } catch {
        if (run !== epoch) return {active: false};
        if (!current(run)) return inactive(run);
        active = false;
        sdk?.stop();
        onState('unavailable');
        return {active: false};
      }
    })();
    pending = attempt;
    const finished = () => { if (run === epoch && pending === attempt) pending = null; };
    void attempt.then(finished, finished);
    return attempt;
  }
  async function submitEnquiry(data) {
    const run = epoch;
    if (!isActive() || data?.permissionToContact !== true) throw Error('Active consent and enquiry permission are required.');
    const result = await sdk.submitEnquiry(data);
    if (!current(run) || !isActive()) throw Error('Consent changed while saving the enquiry.');
    if (result?.accepted !== true || typeof result.enquiryId !== 'string' || !result.enquiryId) throw Error('Enquiry receipt was not confirmed.');
    return result;
  }
  return {choose, isActive, submitEnquiry};
}

function mountVisitAnalytics() {
  const config = document.querySelector('script[data-click-caesar-site]');
  if (!config || !/^cc_[a-f0-9]{36}$/.test(config.dataset.clickCaesarSite || '')) return;
  const connectedOrigin = location.origin === config.dataset.clickCaesarOrigin;
  const privacyBlocked = () => !connectedOrigin || navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
  const key = 'click_caesar_visit_consent_v1';
  let choice = null, loaded;
  try { choice = localStorage.getItem(key); } catch {}
  const panel = document.createElement('aside');
  panel.className = 'cc-visit';
  panel.setAttribute('aria-label', 'Optional visit analytics');
  panel.innerHTML = '<p>Optional visit analytics helps us review repeated traffic. You can contact us either way. <a href="/privacy/#click-caesar-privacy">Privacy details</a></p><div><button type="button" data-cc-allow>Allow visit analytics</button> <button type="button" data-cc-deny>Decline visit analytics</button></div><p class="cc-visit-status" role="status" aria-live="polite"></p>';
  const style = document.createElement('style');
  style.textContent = '.cc-visit{margin:12px auto;padding:12px 16px;max-width:1180px;border:1px solid #c8c8c8;background:#fff;color:#171717;font:14px/1.5 system-ui,sans-serif;box-sizing:border-box}.cc-visit p{margin:0 0 8px}.cc-visit a{color:#174a85;text-decoration:underline}.cc-visit button{font:inherit;padding:8px 12px;border:1px solid #555;border-radius:4px;background:#f5f5f5;color:#171717;cursor:pointer}.cc-visit button:disabled{opacity:.6;cursor:default}.cc-visit-status{margin:8px 0 0!important}.cc-enquiry-choice{display:grid;gap:8px;grid-column:1/-1;margin:12px 0;padding:12px;border:1px solid #aaa;background:#fff;color:#171717;font:14px/1.5 system-ui,sans-serif}.cc-enquiry-choice label{display:flex;align-items:flex-start;gap:8px}.cc-enquiry-choice input{width:auto!important;min-height:0!important;flex:0 0 auto;margin-top:4px}.cc-enquiry-choice p{margin:0;font-size:13px}';
  document.head.append(style);
  (document.querySelector('main') || document.body).prepend(panel);
  const header = document.querySelector('header.site-header');
  function updateOffset() {
    const floating = header && ['absolute','fixed'].includes(getComputedStyle(header).position);
    panel.style.marginTop = (floating ? Math.ceil(header.getBoundingClientRect().height) + 12 : 12) + 'px';
  }
  updateOffset();
  window.addEventListener('resize', updateOffset, {passive: true});
  if (header && typeof ResizeObserver !== 'undefined') new ResizeObserver(updateOffset).observe(header);
  style.textContent += '.cc-visit,.cc-visit *,.cc-enquiry-choice,.cc-enquiry-choice *{text-shadow:none!important;-webkit-text-stroke:0!important;color:#171717!important}.cc-visit a{color:#174a85!important}.cc-visit{position:relative;z-index:2}';
  const allow = panel.querySelector('[data-cc-allow]');
  const deny = panel.querySelector('[data-cc-deny]');
  const status = panel.querySelector('[role="status"]');
  let enquiryPermission, enquiryNote;
  function syncEnquiry() {
    if (!enquiryPermission) return;
    enquiryPermission.disabled = !controller.isActive();
    if (enquiryPermission.disabled) enquiryPermission.checked = false;
    enquiryNote.textContent = controller.isActive() ? 'Your supplied phone and chosen service are saved only if you select this option and submit the form.' : 'Allow visit analytics above to enable this optional copy. WhatsApp works without it.';
  }
  function loadSdk() {
    if (loaded) return loaded;
    loaded = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(() => { script.remove(); reject(Error('Visit analytics unavailable.')); }, 12000);
      script.src = 'https://click-caesar.vercel.app/tracker.js';
      script.async = true;
      script.onload = () => { clearTimeout(timer); if (!window.TowGuardCollector) reject(Error('Collector unavailable.')); else resolve(window.TowGuardCollector); };
      script.onerror = () => { clearTimeout(timer); script.remove(); reject(Error('Visit analytics unavailable.')); };
      document.head.append(script);
    }).catch(error => { loaded = null; throw error; });
    return loaded;
  }
  const controller = createConsentController({
    loadSdk,
    options: {endpoint: 'https://click-caesar.vercel.app', clientId: config.dataset.clickCaesarSite, consent: true, enforceWebsite: false},
    privacyBlocked,
    onState(state) {
      allow.disabled = state === 'loading' || state === 'received' || privacyBlocked();
      deny.textContent = state === 'received' || state === 'loading' ? 'Turn off visit analytics' : 'Decline visit analytics';
      status.textContent = !connectedOrigin ? 'Visit analytics is disabled on this preview.' : privacyBlocked() ? 'Your browser privacy preference keeps visit analytics off.' : state === 'loading' ? 'Starting optional visit analytics...' : state === 'received' ? 'A website visit was received. This does not confirm a Google Ads block.' : state === 'unavailable' ? 'Visit analytics is unavailable. Your contact options still work.' : 'Visit analytics is off.';
      syncEnquiry();
    }
  });
  function selectChoice(granted) {
    choice = granted && !privacyBlocked() ? 'allow' : 'deny';
    try { localStorage.setItem(key, choice); } catch {}
    return controller.choose(choice === 'allow');
  }
  allow.addEventListener('click', () => { void selectChoice(true); });
  deny.addEventListener('click', () => { void selectChoice(false); });
  document.addEventListener('visibilitychange', () => { if (privacyBlocked()) void selectChoice(false); });
  for (const link of document.querySelectorAll('a[href^="tel:"]')) link.setAttribute('data-towguard-call', '');
  const form = document.querySelector('input[type="tel"][name="phone"]')?.form;
  if (form) {
    const wrapper = document.createElement('div');
    wrapper.className = 'cc-enquiry-choice';
    const label = document.createElement('label');
    enquiryPermission = document.createElement('input');
    enquiryPermission.type = 'checkbox';
    enquiryPermission.disabled = true;
    const description = document.createElement('span');
    description.textContent = 'Save a copy of this enquiry for follow-up.';
    label.append(enquiryPermission, description);
    enquiryNote = document.createElement('p');
    const result = document.createElement('p');
    result.setAttribute('role', 'status');
    result.setAttribute('aria-live', 'polite');
    wrapper.append(label, enquiryNote, result);
    const submit = form.querySelector('button[type="submit"]') || [...form.querySelectorAll('button')].find(button => button.textContent.trim() === 'Continue on WhatsApp');
    if (submit) submit.parentNode.insertBefore(wrapper, submit); else form.append(wrapper);
    let saving = false, savedSignature = '';
    form.addEventListener('submit', () => {
      if (!enquiryPermission.checked || !controller.isActive() || !form.checkValidity() || saving) return;
      const phone = form.querySelector('[name="phone"]')?.value || '';
      const service = form.querySelector('[name="service"]');
      const requestedService = (service?.selectedOptions[0]?.textContent || '').trim();
      const signature = phone + '\n' + requestedService;
      if (signature === savedSignature) { result.textContent = 'Your optional enquiry copy was already saved. Send your WhatsApp message separately.'; return; }
      saving = true;
      result.textContent = 'Saving your optional enquiry copy...';
      controller.submitEnquiry({phone, requestedService, permissionToContact: true}).then(receipt => {
        if (receipt.accepted !== true) throw Error('Missing acknowledgement');
        savedSignature = signature;
        result.textContent = 'Enquiry copy received. Review and send your WhatsApp message separately. Dispatch is confirmed by our team.';
      }).catch(() => { result.textContent = 'The optional enquiry copy could not be confirmed. Continue using WhatsApp or call us.'; }).finally(() => { saving = false; });
    }, true);
    syncEnquiry();
  }
  if (privacyBlocked() || choice === 'deny') void selectChoice(false);
  else if (choice === 'allow') void controller.choose(true);
  else { status.textContent = 'Visit analytics is off until you choose.'; syncEnquiry(); }
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountVisitAnalytics, {once: true});
  else mountVisitAnalytics();
}
