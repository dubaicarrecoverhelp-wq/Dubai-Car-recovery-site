((campaignIds) => {
  'use strict';

  const storageKey = 'dcr_ads_campaign';
  const consentKey = 'dcr_contact_analytics_choice';
  const campaignParameter = new URLSearchParams(location.search).get('dcr_campaign');
  let campaignId = campaignIds.includes(campaignParameter) ? campaignParameter : null;
  let choice;

  try {
    choice = sessionStorage.getItem(consentKey);
    if (campaignParameter === null) {
      const storedCampaign = sessionStorage.getItem(storageKey);
      if (campaignIds.includes(storedCampaign)) campaignId = storedCampaign;
    } else if (!campaignId) sessionStorage.removeItem(storageKey);
  } catch {
    // A choice can still be made for the current page.
  }

  const privacySignal = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
  if (privacySignal) choice = 'deny';
  const canMeasure = () => Boolean(campaignId) && choice === 'allow' && !privacySignal;
  const measurementId = __DCR_CONTACT_MEASUREMENT_ID__;
  const publicHome = 'https://www.dubaicarrecovery.site/';
  let tagLoaded = false;
  let bookingRecorded = false;
  let lastEvent;
  let lastEventAt = 0;

  function gtag() {
    (window.dataLayer ||= []).push(arguments);
  }

  function loadTag() {
    if (tagLoaded || !canMeasure()) return;
    tagLoaded = true;
    gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    gtag('set', {
      send_page_view: false,
      page_location: publicHome,
      page_referrer: publicHome,
      page_title: 'Dubai Car Recovery',
    });
    gtag('js', new Date());
    gtag('config', measurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: publicHome,
      page_referrer: publicHome,
      page_title: 'Dubai Car Recovery',
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.append(script);
  }

  function record(event, contactSurface) {
    if (!canMeasure()) return false;
    loadTag();
    const now = Date.now();
    if (event === lastEvent && now - lastEventAt < 800) return false;
    lastEvent = event;
    lastEventAt = now;
    gtag('event', event, {
      send_to: measurementId,
      dcr_campaign_id: campaignId,
      dcr_contact_surface: contactSurface,
      page_location: publicHome,
      page_referrer: publicHome,
      page_title: 'Dubai Car Recovery',
      ...(window.dcrPreviewContactTest && { debug_mode: true }),
    });
    return true;
  }

  function persistChoice() {
    try {
      sessionStorage.setItem(consentKey, choice);
      if (canMeasure()) sessionStorage.setItem(storageKey, campaignId);
      else sessionStorage.removeItem(storageKey);
    } catch {
      // Contact features work when storage is unavailable.
    }
  }

  function renderChoices() {
    const isPrivacyPage = location.pathname === '/privacy/';
    if ((!campaignId && !isPrivacyPage) || (!isPrivacyPage && choice) || privacySignal) return;
    const panel = document.createElement('aside');
    panel.className = 'wrap';
    panel.setAttribute('aria-label', 'Optional contact analytics');
    panel.innerHTML = '<p>Optional analytics counts taps on contact buttons. You can use every contact option either way. <a href="/privacy/">Privacy details</a></p><button type="button" data-dcr-choice="allow">Allow analytics</button> <button type="button" data-dcr-choice="deny">Decline analytics</button>';
    panel.addEventListener('click', (event) => {
      const selected = event.target.closest('[data-dcr-choice]')?.dataset.dcrChoice;
      if (!selected) return;
      choice = selected;
      window[`ga-disable-${measurementId}`] = choice !== 'allow';
      persistChoice();
      loadTag();
      panel.replaceChildren(document.createTextNode(choice === 'allow' ? 'Analytics allowed for this tab.' : 'Analytics declined for this tab.'));
    });
    document.querySelector('main')?.prepend(panel);
  }

  if (canMeasure()) {
    persistChoice();
    loadTag();
  }
  document.addEventListener('DOMContentLoaded', renderChoices, { once: true });
  if (!campaignId) return;

  document.addEventListener('click', (event) => {
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!anchor || event.defaultPrevented) return;

    if (anchor.protocol === 'tel:' && anchor.pathname.replace(/\D/g, '') === '971501263137') {
      if (window.dcrPreviewContactTest) event.preventDefault();
      record('dcr_telephone_tap', 'telephone_link');
    } else if (anchor.protocol === 'https:' && anchor.hostname === 'wa.me' && anchor.pathname === '/971501263137') {
      if (window.dcrPreviewContactTest) event.preventDefault();
      if (anchor.classList.contains('prepared-link')) {
        if (!bookingRecorded) bookingRecorded = record('dcr_booking_whatsapp_handoff', 'booking_form');
      } else {
        record('dcr_whatsapp_open', 'whatsapp_link');
      }
    }
  });

  document.addEventListener('dcr:booking-whatsapp-open', (event) => {
    if (window.dcrPreviewContactTest) event.preventDefault();
    const recorded = record('dcr_booking_whatsapp_handoff', 'booking_form');
    bookingRecorded ||= recorded;
  });
})(__DCR_CONTACT_CAMPAIGN_IDS__);
