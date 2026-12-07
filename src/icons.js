const paths = {
  road: '<path d="m8 3-6 18m14-18 6 18M12 3v3m0 4v4m0 3v4"/>',
  wave: '<path d="M2 10c4 0 6-5 11-5-2 4-1 7 3 7 2 0 4-1 6-3M2 17q3 3 6 0 3 3 6 0 3 3 8 0"/>',
  anchor:
    '<circle cx="12" cy="5" r="2.6"/><path d="M12 8v13M7 11h10M3 15q0 5 9 6 9-1 9-6m-18 0 3 1m15-1-3 1"/>',
  hand: '<path d="M7 13V7a1.4 1.4 0 0 1 2.8 0v5-8a1.4 1.4 0 0 1 2.8 0v8-7a1.4 1.4 0 0 1 2.8 0v7-5a1.4 1.4 0 0 1 2.8 0v8q0 6-6 6-3 0-5-3l-4-5q-1-3 2-2z"/>',
  pulse: '<path d="M3 7h13l4 2v4h-9l-3 5H4l2-7H3zM13 8v4m3-4v4m5-3h2"/>',
  ion: '<path d="M2 9h3V6h12v2h5v4h-9l-2 5H7l1-5H5l-3 2zM14 7v5m3-4v3m-8-4v3"/>',
  nova: '<path d="m3 8 4-3h10l4 3v6l-4 2-4-1-2 4H7l1-6-5-1z"/><circle cx="15" cy="10" r="2.6"/><path d="M1 6l2 1m19-2 1-2"/>',

  logo: '<path fill="currentColor" stroke="none" d="M2 22 10 4h5l4 10 4-10h6l-8 18h-5l-4-10-4 10z"/><path fill="currentColor" stroke="none" d="M25 22 33 4h3l-8 18z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  wallet: '<path d="M3 7h17v12H3zM3 7l13-4 1 4m3 4h-6v4h6"/><path d="M16.5 13h.1"/>',
  star: '<path d="m12 2.5 2.8 5.8 6.5.9-4.7 4.6 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.7-4.6 6.5-.9z"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM15.5 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3.5"/>',
  play: '<path d="m7 4 13 8-13 8z"/>',
  map: '<path d="m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2zM9 3v15m6-12v15"/>',
  pin: '<path d="M19 10c0 4.8-7 11-7 11S5 14.8 5 10a7 7 0 0 1 14 0z"/><circle cx="12" cy="10" r="2.2"/>',
  music:
    '<path d="M8 17V6l12-3v12M8 9l12-3"/><ellipse cx="5" cy="18" rx="3" ry="2.2"/><ellipse cx="17" cy="16" rx="3" ry="2.2"/>',
  levels: '<path d="M3 10v4m4-9v14m5-17v20m5-17v14m4-9v4"/>',
  glass: '<path d="m3 4 9 10 9-10zM12 14v6m-5 1h10M7 8h10"/>',
  spade:
    '<path d="M12 2C9 6 3 9 3 13.2c0 4.5 5.2 6.3 8.2 2.4L9.6 21h4.8l-1.6-5.4c3 3.9 8.2 2.1 8.2-2.4C21 9 15 6 12 2Z"/>',
  door: '<path d="M13 3H4v18h9M9 12h12m-5-5 5 5-5 5"/>',
  car: '<path d="M3 12l2.7-7h12.6l2.7 7v6H3zM4 11h16M6 15h2m8 0h2M5 18v3m14-3v3"/>',
  parcel: '<path d="m12 2 9 5-9 5-9-5zM3 7v11l9 5 9-5V7m-9 5v10M7 5l9 5"/>',
  mouse: '<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 3v6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  next: '<path d="m5 5 11 7-11 7zM19 5v14"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  radio:
    '<circle cx="12" cy="12" r="2"/><path d="M7.7 7.7a6 6 0 0 0 0 8.6m8.6-8.6a6 6 0 0 1 0 8.6M4.5 4.5a10.5 10.5 0 0 0 0 15m15-15a10.5 10.5 0 0 1 0 15"/>',
  diamond: '<path d="m12 2 10 10-10 10L2 12z"/><circle cx="12" cy="12" r="2"/>',
  talk: '<path d="M20 15a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  keys: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m3 0h1m3 0h1m3 0h1M6 13h1m3 0h1m3 0h1M8 16h8"/>',
  shield: '<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6z"/><path d="m8.5 11 2.5 2.5 4.5-5"/>',
  target:
    '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>',
  smoke:
    '<path d="M7 18a4 4 0 0 1-.4-7.9A5.2 5.2 0 0 1 16.5 8a4.2 4.2 0 0 1 .7 8.3H7z"/><path d="M9 21h6m-4-3v3m2-3v3"/>',
  flash:
    '<path d="M12 2v4m0 12v4M2 12h4m12 0h4M4.9 4.9l2.9 2.9m8.4 8.4 2.9 2.9M19.1 4.9l-2.9 2.9m-8.4 8.4-2.9 2.9"/><circle cx="12" cy="12" r="3.4"/>',
  frag:
    '<ellipse cx="12" cy="14" rx="5.5" ry="6.5"/><path d="M9.5 7.5h5V5.2h-5zM14.5 5.6c2.2.2 3.6 1.5 3.8 4.4M7.2 12.2h9.6M7.2 15.8h9.6M12 7.5v13M8 5.2a1.6 1.6 0 1 1-1.6-1.6"/>',
  knife:
    '<path d="M20.5 3.5 11.4 12.6l-2.6-2.6 7.4-5.7c1.6-1.2 3.2-1.2 4.3-.8zM11.4 12.6l-2.1 2.1-3.9 3.9a1.8 1.8 0 0 1-2.5-2.5l3.9-3.9 2-2.2m-.5-1.5 4.2 4.2"/>',
}
export function icon(key, cls = '') {
  return (
    '<svg class="icon ' +
    cls +
    '" viewBox="0 0 ' +
    (key === 'logo' ? '38 26' : '24 24') +
    '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[key] || '') +
    '</svg>'
  )
}
