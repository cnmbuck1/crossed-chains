// Rewarded ads. Everything that shows an ad goes through `watchRewardedAd`.
// On iPhone it plays a Google AdMob rewarded ad. These are Google's TEST ad units, so no real ads
// show and no money changes hands. On the web it plays a short simulated ad instead.
// Before release: swap in the real app ID (ios/App/App/Info.plist, GADApplicationIdentifier)
// and the real rewarded ad unit below, and set TEST_ADS to false.
import { Capacitor } from '@capacitor/core';
import { AdMob } from '@capacitor-community/admob';

export const TEST_ADS = true;
/** Google's public test rewarded unit for iOS. */
const REWARDED_UNIT = 'ca-app-pub-3940256099942544/1712485313';
/** Google's public test interstitial unit for iOS. */
const INTERSTITIAL_UNIT = 'ca-app-pub-3940256099942544/4411468910';
/** An interstitial plays on "Next puzzle" after every this many levels finished. */
export const INTERSTITIAL_EVERY = 3;
/** How long the simulated web ad runs, in seconds. */
const SIM_SECONDS = Number(new URLSearchParams(location.search).get('adsec') ?? 5);

const native = () => Capacitor.isNativePlatform();
let ready: Promise<void> | null = null;
let preloaded: Promise<unknown> | null = null;
/** Why the last ad didn't pay out ('' when it did, or when the player closed it early). Shown in the sheet. */
export let lastAdError = '';
const reason = (e: unknown) => {
  const o = e as { message?: string; code?: string | number };
  return [o?.message, o?.code != null ? `code ${o.code}` : ''].filter(Boolean).join(', ') || String(e);
};

function init() {
  if (!ready) ready = AdMob.initialize({ initializeForTesting: TEST_ADS }).catch(() => {});
  return ready;
}

/** Loads the next ad in the background so the following "Watch an ad" starts quickly. */
function preload() {
  preloaded = init().then(() => AdMob.prepareRewardVideoAd({ adId: REWARDED_UNIT, isTesting: TEST_ADS }));
  preloaded.catch(() => { preloaded = null; });
  return preloaded;
}

let interPreloaded: Promise<unknown> | null = null;
function preloadInterstitial() {
  interPreloaded = init().then(() => AdMob.prepareInterstitial({ adId: INTERSTITIAL_UNIT, isTesting: TEST_ADS }));
  interPreloaded.catch(() => { interPreloaded = null; });
  return interPreloaded;
}

/** Call once at start-up. */
export function initAds() {
  if (native()) { void preload(); void preloadInterstitial(); }
}

/** Plays an interstitial (no reward). Resolves when it closes, or at once if none could load. */
export async function showInterstitial(): Promise<void> {
  lastAdError = '';
  if (!native()) {
    // `?noads` skips the between-levels ad on the web (the level-by-level tests).
    if (!new URLSearchParams(location.search).has('noads')) await simulateAd(true);
    return;
  }
  try {
    await (interPreloaded ?? preloadInterstitial());
    await AdMob.showInterstitial();
  } catch (e) {
    lastAdError = `The ad didn’t play (${reason(e)}).`;
  } finally {
    interPreloaded = null;
    void preloadInterstitial();
  }
}

/** Plays a rewarded ad. Resolves true only if the player watched to the end and earned the reward. */
export async function watchRewardedAd(): Promise<boolean> {
  lastAdError = '';
  if (!native()) return simulateAd();
  try {
    try { await (preloaded ?? preload()); } catch (e) { lastAdError = `The ad didn’t load (${reason(e)}).`; return false; }
    const reward = await AdMob.showRewardVideoAd();
    return !!reward;
  } catch (e) {
    // Closing the ad before the reward isn't an error worth showing.
    if ((e as { code?: string })?.code !== 'REWARDED_AD_CANCELLED') lastAdError = `The ad didn’t play (${reason(e)}).`;
    return false;
  } finally {
    preloaded = null;
    void preload();
  }
}

/** Web stand-in: a full-screen "test ad" with a countdown, then a close button. Closing early earns nothing. */
function simulateAd(interstitial = false): Promise<boolean> {
  return new Promise((done) => {
    const wrap = document.createElement('div');
    wrap.className = 'sim-ad';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'Test ad');
    wrap.innerHTML = `<div class="sim-ad-tag">TEST AD</div>
      <div class="sim-ad-body"><div class="sim-ad-title">Your ad here</div><div class="sim-ad-sub">${interstitial ? 'An ad between levels plays here in the app.' : 'Rewarded ads will play here in the app.'}</div></div>
      <div class="sim-ad-foot"><span class="sim-ad-count"></span><button class="btn small sim-ad-close" type="button">Skip</button></div>`;
    const count = wrap.querySelector('.sim-ad-count') as HTMLElement;
    const close = wrap.querySelector('.sim-ad-close') as HTMLButtonElement;
    let left = SIM_SECONDS;
    const tick = () => {
      count.textContent = left > 0 ? `Reward in ${left}s` : 'Reward earned';
      close.textContent = left > 0 ? 'Skip' : 'Close';
      close.hidden = interstitial && left > 0;
    };
    tick();
    const timer = setInterval(() => { left--; tick(); if (left <= 0) clearInterval(timer); }, 1000);
    close.onclick = () => { clearInterval(timer); wrap.remove(); done(left <= 0); };
    document.body.append(wrap);
  });
}
