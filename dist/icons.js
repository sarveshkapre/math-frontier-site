const paths={
 menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
 atlas:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4.2" ry="9"/><path d="M4 9h16M4 15h16"/>',
 discover:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z"/>',
 activity:'<path d="M2 12h4l3-7 5 14 3-7h5"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.3"/>',
 layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-8 9 8 4.5 8-4.5M4 16l8 4.5 8-4.5"/>',
 sliders:'<path d="M3 7h7m4 0h7M3 17h11m4 0h3"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
 down:'<path d="m7 10 5 5 5-5"/>',up:'<path d="m7 14 5-5 5 5"/>',right:'<path d="m9 6 6 6-6 6"/>',left:'<path d="m15 6-6 6 6 6"/>',
 plus:'<path d="M12 4v16M4 12h16"/>',minus:'<path d="M4 12h16"/>', fit:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
 key:'<circle cx="5" cy="6" r="1.4"/><circle cx="5" cy="12" r="1.4"/><circle cx="5" cy="18" r="1.4"/><path d="M10 6h10M10 12h10M10 18h10"/>',
 mouse:'<rect x="6.5" y="2" width="11" height="20" rx="5.5"/><path d="M12 5v4"/>', x:'<path d="m6 6 12 12M6 18 18 6"/>',
 check:'<path d="m4 12 5 5L20 6"/>',book:'<path d="M3 4c4-1 6 0 9 2 3-2 6-3 9-2v14c-4-1-6 0-9 2-3-2-6-3-9-2V4Zm9 2v14"/>',
 link:'<path d="m10 14 4-4m-5 6-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 4.5-.4m1.5.4 2-2a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-4.5.4"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',external:'<path d="M13 4h7v7m0-7L10 14m-1-9H4v15h15v-5"/>',
 target:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 branch:'<circle cx="5" cy="5" r="2"/><circle cx="18" cy="7" r="2"/><circle cx="7" cy="19" r="2"/><path d="m5.3 7 .9 10M7 17c1-6 8-3 10-8"/>',
 bulb:'<path d="M9 18h6m-5 3h4M8 14a7 7 0 1 1 8 0c-1 1-1.5 2-1.5 3h-5c0-1-.5-2-1.5-3Z"/>',table:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18m-12 0v11"/>'
};
export const icon=n=>'<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[n]||'')+'</svg>';
export function hydrateIcons(){document.querySelectorAll('i[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon))}
