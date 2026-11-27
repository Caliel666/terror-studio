// Terror Studio web: the skin of the drawn gear and panels (rig.css, [data-skin] on <html>). Terror is the default;
// Frost keeps Frost's own blue. The choice is remembered in this browser.
const SKINS = ['terror', 'frost', 'vintage', 'noir'];
const KEY = 'frost.skin';

export function startSkins() {
  let skin = 'terror';
  try { skin = localStorage.getItem(KEY) || 'terror'; } catch {}
  if (!SKINS.includes(skin)) skin = 'terror';
  document.documentElement.dataset.skin = skin;
  const pick = document.getElementById('skin');
  if (!pick) return;
  pick.value = skin;
  pick.addEventListener('change', () => {
    const next = SKINS.includes(pick.value) ? pick.value : 'terror';
    document.documentElement.dataset.skin = next;
    try { localStorage.setItem(KEY, next); } catch {}
  });
}
