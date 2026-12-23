import { memo } from 'react'

// A small deterministic point cloud and perspective wireframe. No network assets.
const fraction = (n: number) => {
  const s = Math.sin(n * 128.93 + 57) * 29812.23
  return s - Math.floor(s)
}
const path = (points: string[]) => 'M' + points.join('L')
const range = (count: number) => Array.from({ length: count }, (_, i) => i)
function terrain(column: number, depth: number) {
  const z = depth / 54
  const x = (column - 60) * (7 + 10 * z)
  const ridge = 1 - Math.exp(-x * x / 47000)
  const hill = Math.cos(x / 67 + z * 8) * 29 + Math.sin(x / 146 - z * 6) * 40
  const y = 529 + 367 * z * z - ridge * (119 + hill - z * 73) + 16 * Math.sin(z * 13 + x / 132)
  return (x + 340).toFixed(1) + ',' + y.toFixed(1)
}

export const Scene = memo(function Scene() {
  return <svg className="scene" viewBox="0 0 680 810" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
    <defs>
      <radialGradient id="sky" cx="49%" cy="48%" r="66%">
        <stop stopColor="#31532c"/><stop offset=".48" stopColor="#142818"/><stop offset="1" stopColor="#0e1612"/>
      </radialGradient>
      <linearGradient id="body" x1="0" y1="0" x2=".15" y2="1">
        <stop stopColor="#e5ffba"/><stop offset=".5" stopColor="#bafa78"/><stop offset="1" stopColor="#75de47"/>
      </linearGradient>
      <linearGradient id="trail" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#a3ff64" stopOpacity=".58"/><stop offset="1" stopColor="#94fc53" stopOpacity="0"/>
      </linearGradient>
      <linearGradient id="bottom" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#0b120f" stopOpacity="0"/><stop offset=".94" stopColor="#0b120f" stopOpacity=".96"/>
      </linearGradient>
      <pattern id="tiles" width="46" height="46" patternUnits="userSpaceOnUse">
        <path d="M46 0H0V46" fill="none" stroke="#ade780" strokeOpacity=".08" strokeWidth="1"/>
        <circle cx="0" cy="0" r="1.7" fill="#d4ffa3" opacity=".25"/>
      </pattern>
      <pattern id="pixels" width="9" height="9" patternUnits="userSpaceOnUse">
        <path d="M9 0H0V9" stroke="#3d7a18" strokeOpacity=".23" strokeWidth=".85" fill="none"/>
      </pattern>
      <filter id="shimmer" x="-80%" y="-80%" width="260%" height="260%">
        <feGaussianBlur stdDeviation="20"/>
      </filter>
      <path id="sprite" d="M-36 0H36V9H63V18H81V36H99V54H108V81H117V216H99V207H81V198H63V207H45V216H27V207H9V198H-9V207H-27V216H-45V207H-63V198H-81V207H-99V216H-117V81H-108V54H-99V36H-81V18H-63V9H-36Z"/>
    </defs>
    <path fill="url(#sky)" d="M0 0h680v810H0z"/>
    <path fill="url(#tiles)" d="M0 0h680v810H0z"/>
    {range(100).map(n => <rect key={n} x={fraction(n)*680} y={fraction(n+100)*565}
      width={n%4+1} height={n%4+1} opacity={.13+fraction(n+200)*.62} fill="#c6ff8c"/>)}
    {[[120,228],[548,200],[201,123],[458,485],[620,354],[170,395],[365,95]].map(([x,y], i) =>
      <path key={i} d="M-6 0H6M0 -6V6" transform={`translate(${x} ${y})`} stroke="#ccff90" strokeWidth={1.5} opacity=".8"/>)}
    <g fill="none" stroke="#9bec69" strokeWidth=".86">
      {range(55).map(row => <path key={row} d={path(range(121).map(col => terrain(col,row)))}
        opacity={.08 + .34 * Math.sin(Math.PI*row/55)} />)}
      {range(121).map(col => <path key={col} d={path(range(55).map(row => terrain(col,row)))} opacity=".27"/>)}
    </g>
    <path fill="url(#bottom)" d="M0 592h680v218H0z"/>
    <ellipse cx="340" cy="557" rx="105" ry="14" fill="#affc5b" opacity=".42" filter="url(#shimmer)"/>
    <g stroke="#baff7e" fill="none">
      <ellipse cx="340" cy="557" rx="122" ry="20" opacity=".35"/>
      <ellipse cx="340" cy="557" rx="91" ry="15" opacity=".77"/>
      <ellipse cx="340" cy="557" rx="71" ry="11" opacity=".86" strokeDasharray="3 5"/>
    </g>
    <g className="sprite">
      <g transform="translate(340 200)">
        {range(25).map(n => <rect key={n} x={(n-12)*9} y="194" width={n%3===0 ? 8 : 1}
          height={fraction(n+11)*140+30} fill="url(#trail)" opacity={n%3===0 ? .48 : .75}/>)}
        {range(42).map(n => <rect key={n} x={Math.round(fraction(n)*26-13)*9} y={Math.round(fraction(n+80)*12)*9 + 222}
          width={n%3===0?8:4} height={n%3===0?8:4} fill="#aeff65" opacity={.28+fraction(n+10)*.6}/>)}
        <use href="#sprite" fill="#abff57" opacity=".47" filter="url(#shimmer)"/>
        <use href="#sprite" fill="url(#body)"/>
        <use href="#sprite" fill="url(#pixels)"/>
        <path d="M-54 81h27v54h-27zM27 81h27v54H27z" fill="#132a17"/>
        <path d="M-81 63h9V45h18v-9h18" stroke="#f7ffe0" opacity=".7" fill="none" strokeWidth="8"/>
        <path d="M-126 171h36v9h-36zm207-27h54v9H81z" fill="#beff88"/>
      </g>
    </g>
  </svg>
})
