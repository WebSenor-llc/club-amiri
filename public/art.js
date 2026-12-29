// Icons, club mark and membership card
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
const ICON = {
  home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  members: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 5a3.5 3.5 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.700 3.500 5.500"/>',
  circles: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="3.500" r="1.800"/><circle cx="4.600" cy="16.200" r="1.800"/><circle cx="19.400" cy="16.200" r="1.800"/>',
  referrals: '<path d="M4 8h13l-4-4M20 16H7l4 4"/>',
  hands: '<path d="M3 8l4-3 5 2 5-2 4 3v7l-3 1-5 4-2.500-1L8 17l-3-1-2-1zM12 7l-3.500 4c1 1.500 3 1.500 4.500 0l5 5"/>', law: '<path d="M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z"/>', gov: '<path d="M3 9l9-5 9 5zM5 9v8M10 9v8M14 9v8M19 9v8M3 20h18M3 17h18"/>', coin: '<circle cx="12" cy="12" r="8.500"/><path d="M14.800 9.200c-.6-1-1.600-1.400-2.800-1.400-1.600 0-2.800.8-2.800 2.100 0 3 5.800 1.300 5.800 4.300 0 1.300-1.300 2.100-3 2.100-1.300 0-2.500-.5-3-1.500M12 6v12"/>', page: '<path d="M6 3h9l4 4v14H6zM9 11h7M9 15h7M9 7h3"/>', bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>', edit: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>',
  chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4"/>',
  heart: '<path d="M12 20S4 15 4 9.500A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.500C20 15 12 20 12 20z"/>',
  save: '<path d="M6 4h12v16l-6-4.500L6 20z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>',
  send: '<path d="M4 12 20 4l-5 16-3.500-6.500z"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>',
  cal: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>',
  down: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  lock: '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', photo: '<path d="M4 7h4l1.500-2h5L16 7h4v12H4z"/><circle cx="12" cy="13" r="3.500"/>', bin: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>', desk: '<path d="M4 5h16v14H4zM4 10h16M9 10v9"/>', plus: '<path d="M12 5v14M5 12h14"/>'
};
const icon = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

const star = (x, y, r) => `<path d="M${x - r} ${y - r}h${2 * r}v${2 * r}h-${2 * r}zM${x} ${y - r * 1.414}l${r * 1.414} ${r * 1.414}-${r * 1.414} ${r * 1.414}-${r * 1.414}-${r * 1.414}z"/>`;
const mark = (c = '') => `<svg class="mark ${c}" viewBox="0 0 48 48" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2">${star(24, 24, 14)}</g><circle cx="24" cy="24" r="5" fill="currentColor"/></svg>`;

let cardN = 0;
function memberCard(name, tier, no, city) {
  const B = tier === 'B', id = 'c' + (++cardN), ink = B ? '#ffd8c9' : '#3b0a1c';
  let g = '';
  for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) g += star(x * 48 + 12, y * 48 + 8, 15);
  return `<svg class="card" viewBox="0 0 340 214" role="img" aria-label="${B ? 'Billionaire' : 'Millionaire'} membership card for ${esc(name)}"><defs>
  <linearGradient id="${id}a" x2="1" y2="1">${B ? '<stop stop-color="#7c1a3a"/><stop offset=".5" stop-color="#3b0a1c"/><stop offset="1" stop-color="#1e040d"/>' : '<stop stop-color="#fff"/><stop offset=".5" stop-color="#dcd3d9"/><stop offset="1" stop-color="#b3a5af"/>'}</linearGradient>
  <linearGradient id="${id}b" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".34"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="${id}c"><rect width="340" height="214" rx="16"/></clipPath></defs>
  <g clip-path="url(#${id}c)"><rect width="340" height="214" fill="url(#${id}a)"/><g fill="none" stroke="${ink}" stroke-width=".8" opacity="${B ? .26 : .17}">${g}</g><path d="M0 0h250L110 214H0z" fill="url(#${id}b)"/></g>
  <rect x=".75" y=".75" width="338.500" height="212.500" rx="15.500" fill="none" stroke="${ink}" stroke-opacity=".4"/>
  <g fill="${ink}"><text x="24" y="48" font-family="Amiri,Georgia,serif" font-size="29">Club Amiri</text><g transform="translate(270 14) scale(.95)" fill="none" stroke="${ink}" stroke-width="2">${star(24, 24, 13)}<circle cx="24" cy="24" r="4.500" fill="${ink}"/></g>
  <rect x="24" y="80" width="40" height="29" rx="5" fill="${B ? '#eeb49e' : '#8f6f7f'}"/><path d="M24 90h13v9H24M64 90H51v9h13M37 80v29M51 80v29" fill="none" stroke="${B ? '#6b2334' : '#efe7ec'}" stroke-width="1.200"/>
  <g font-family="Figtree,sans-serif"><text x="24" y="152" font-size="17" font-weight="600">${esc(name.length > 26 ? name.slice(0, 25) + '…' : name)}</text><text x="24" y="172" font-size="12" opacity=".8">${esc((city || '').slice(0, 24))}</text><text x="24" y="194" font-size="12.500" opacity=".85">${no}</text><text x="316" y="194" font-size="14" font-weight="600" text-anchor="end">${B ? 'Billionaire' : 'Millionaire'}</text></g></g></svg>`;
}
