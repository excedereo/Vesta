function orbitMark(id, compact = false) {
  // The taskbar needs the entire ring inside a square without shrinking the V.
  const arc = compact
    ? 'M27.957 11.1058A16.6 5.9 -20 1 1 8.8628 16.2162'
    : 'M31.4228 4.8239A23 8.5 -20 1 1 6.2661 11.5097'
  const width = compact ? 2.2 : 2.4
  const path = `d="${arc}" fill="none" pathLength="100" clip-path="url(#${id}-ends)"`
  // Both cut planes follow the V's 16:29 slope, offset horizontally by 1.6 units.
  return `<svg class="orbit-mark" viewBox="${compact ? '0 .6 34 34' : '0 0 34 32'}" fill="url(#iris)" aria-hidden="true">
    <path d="M1 3h7l9 18L26 3h7L17 32Z" mask="url(#${id}-cut)"/>
    <path class="orbit-core" d="M12 3h10l-5 10Z"/>
    <defs>
      <clipPath id="${id}-ends">
        <path d="M-10 -4.25H-4.6L9.4 21.125 28.6 13.875 38.6 -4.25H44V36H-10Z"/>
      </clipPath>
      <linearGradient id="${id}-light" x1="0" y1="1" x2="1" y2="0">
        <stop stop-color="#9471e8"/>
        <stop offset=".29" stop-color="#c5a5ff"/>
        <stop offset=".52" stop-color="#f0e5ff"/>
        <stop offset=".79" stop-color="#bca2ff"/>
        <stop offset="1" stop-color="#8866e3"/>
      </linearGradient>
      <mask id="${id}-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="34" height="32">
        <rect width="34" height="32" fill="white"/>
        <path class="orbit-cut" ${path} stroke="black" stroke-width="${width + 1.6}"/>
      </mask>
    </defs>
    <path class="orbit-band" ${path} stroke="url(#${id}-light)" stroke-width="${width}"/>
  </svg>`
}

if (typeof module !== 'undefined') module.exports = { orbitMark }
