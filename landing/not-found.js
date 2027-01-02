const englishPath = /^\/en(?:\/|$)/;
const asked = new URLSearchParams(location.search).get('lang');
const referrer = document.referrer.startsWith(`${location.origin}/`) ? new URL(document.referrer).pathname : '';
let english = asked === 'en';
if (asked !== 'en' && asked !== 'fr') {
  english = englishPath.test(location.pathname);
  if (!english && referrer && !/^\/app(?:\/|$)/.test(referrer)) english = englishPath.test(referrer);
  else if (!english) {
    try {
      english = (localStorage.getItem('tiwi-lang') ?? localStorage.getItem('kibo-lang')) === 'en';
    } catch {
      // The French page stays available when storage is blocked.
    }
  }
}
if (english) {
  document.documentElement.lang = 'en';
  document.title = 'Tiwi: Page not found';
  document.querySelector('h1').textContent = 'Page not found';
  const home = document.querySelector('a');
  home.href = '/en/';
  home.textContent = 'Back to the home page';
}
