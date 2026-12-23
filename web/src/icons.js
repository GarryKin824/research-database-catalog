// Original line symbols in a common 24-unit grid.
const glyphs={
 search:'M20.5 20.5 16 16 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
 paper:'M6 3h9l4 4v14H5V3z M14 3v5h5 M9 12h6M9 16h6',
 grid:'M3 4h18v16H3zM3 10h18M3 15h18M10 4v16',
 bulb:'M9 17h6M10 21h4M9 17c0-5-4-4-4-9a7 7 0 0 1 14 0c0 5-4 4-4 9z',
 bookmark:'M6 3h12v18l-6-4-6 4z',add:'M12 5v14M5 12h14',check:'m4 12 5 5L20 6',
 close:'m6 6 12 12M18 6 6 18',down:'m6 9 6 6 6-6',
 stack:'m3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
 copy:'M9 9h12v12H9zM15 6V3H3v12h3',
 notebook:'M5 3h15v18H5zM3 8h4M3 16h4M10 8h6M10 12h4',
 filter:'M3 7h10M17 7h4M3 17h4M11 17h10M13 5h4v4h-4zM7 15h4v4H7z',
 calendar:'M3 5h18v16H3zM7 3v4M17 3v4M3 10h18M7 14h2M12 14h2M7 17h2',
 link:'M9 15l6-6M10 6l2-2a5.65 5.65 0 0 1 8 8l-2 2M14 18l-2 2a5.65 5.65 0 0 1-8-8l2-2',
 waves:'M2 6q2.5-3 5 0t5 0 5 0 5 0M2 12q2.5-3 5 0t5 0 5 0 5 0M2 18q2.5-3 5 0t5 0 5 0 5 0',
 temple:'m2 8 10-5 10 5zM3 20h18M5 17h14M6 11v6M12 11v6M18 11v6',
 earth:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M3 10h18M3 15h18M12 2q-9 10 0 20 9-10 0-20',
 school:'m2 9 10-5 10 5-10 5zM6 12v5q6 5 12 0v-5M22 9v7',
 chart:'M3 20h18M6 16v-4M12 16V8M18 16V4',
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 heart:'M2 10C1 4 8 1 12 7 16 1 23 4 22 10M5 15l7 6 7-6M2 12h6l2-3 3 6 2-3h7',
 braces:'M9 3C3 3 10 12 3 12 10 12 3 21 9 21M15 3c6 0-1 9 6 9-7 0 0 9-6 9M12 12h.1',
 cube:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
 scale:'M12 3v17M7 20h10M3 6h18M6 6l-4 9h8zM18 6l-4 9h8zM3 15q3 3 6 0M15 15q3 3 6 0',
 palette:'M22 12a10 10 0 1 0-10 10c6 0-2-7 5-7q5 0 5-3zM7 10h.2M11 6h.2M16 8h.2M7 15h.2',
 papers:'M8 3h12v15H8zM4 6v15h12M11 8h6M11 12h4',
 star:'m12 2 3 6 7 .9-5 5 1.3 7.1-6.3-3.4L5.7 21 7 14 2 9l7-1z',
 locate:'M19.5 10c0 6-7.5 12-7.5 12S4.5 16 4.5 10a7.5 7.5 0 0 1 15 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5M12 7.5v.1'
};
function icon(name,n=18){
 return `<svg width="${n}" height="${n}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]||''}"/></svg>`;
}
Object.assign(glyphs,{
 bolt:'M14 2 4 14h7l-1 8 10-12h-7z',
 restore:'M4 4v6h6M4 10a8 8 0 1 1 1 7',
 effort:'M4 18v-3m5 3v-7m5 7V7m5 11V3',
 chat:'M4 5h16v12H9l-5 4V5zm4 5h8m-8 3h5',
 arrow:'M4 12h16m-7-7 7 7-7 7',back:'M20 12H4m7 7-7-7 7-7',
 out:'M6 18 18 6M7 6h11v11',right:'m9 6 6 6-6 6',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 books:'M4 4v16M8 4v16M3 7h6M3 17h6M12 5l4-1 4 15-4 1z',
 refresh:'M20 10a8 8 0 0 0-14-3L4 9m0-5v5h5M4 14a8 8 0 0 0 14 3l2-2m0 5v-5h-5',
 clip:'M9.5 12.5 15 7a2 2 0 1 1 3 3l-8 8a4 4 0 1 1-6-6L14 2m-8 18c1.8 2.4 5.1 1.7 7-.3l7-7c3-3 2.8-7-.2-9',
 attach:'M19 11 10.8 19a5 5 0 1 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9.3 9.2a2 2 0 0 1-2.8-2.8L14 6',
 trend:'M3 3v17h18M6 14l5-6 4 3 5-6',pen:'M13 6 4 15l-1 5 5-1 9-9m-4-4 3-3q1-1 2 0l2 2q1 1 0 2l-3 3zM12 21h9',
 send:'M12 20V4m-7 7 7-7 7 7'
});
