/**
 * Original orthographic miniatures. Fixed upper-left light.
 * Fire, ship, wakes, and rings stay separate vector layers.
 */

export function CaliforniaWildfireArt() {
  return (
    <svg className="hero-art" viewBox="0 0 228 156" aria-hidden="true">
      <polygon points="16,78 104,40 214,70 126,112" fill="#849574" />
      <polygon points="16,78 126,112 126,136 16,102" fill="#3a4436" />
      <polygon points="126,112 214,70 214,94 126,136" fill="#2a3127" />
      <polygon points="36,76 104,46 176,68 108,100" fill="#97a886" />
      <polygon points="108,100 176,68 176,80 108,112" fill="#55634c" />
      <Tree x={48} y={74} h={36} />
      <Tree x={74} y={64} h={46} />
      <Tree x={104} y={58} h={40} />
      <Tree x={132} y={64} h={50} />
      <Tree x={162} y={74} h={34} />
      <Tree x={90} y={86} h={28} />
      <Tree x={122} y={90} h={32} />
      <Tree x={150} y={92} h={26} />
      <path className="hero-fire-edge" d="M42 94 C64 86, 88 98, 112 90 C132 83, 150 94, 172 86" fill="none" stroke="#e63946" strokeWidth="3" strokeLinecap="round" />
      <path className="hero-fire-edge hero-fire-ember" d="M54 97 C76 91, 98 100, 124 92" fill="none" stroke="#f0b15a" strokeWidth="1.8" strokeLinecap="round" />
      <path className="hero-flame" d="M70 90 C66 74, 76 68, 72 54 C84 68, 80 78, 84 90 Z" fill="#e63946" />
      <path className="hero-flame hero-flame-b" d="M108 86 C104 70, 114 64, 110 50 C122 64, 118 74, 122 86 Z" fill="#f0b15a" />
      <path className="hero-flame hero-flame-c" d="M146 84 C143 70, 152 66, 148 54 C158 66, 154 76, 158 84 Z" fill="#e85a4a" />
    </svg>
  );
}

function Tree({ x, y, h }: { x: number; y: number; h: number }) {
  const top = y - h;
  const shoulder = y - h * 0.38;
  return (
    <g>
      <rect x={x - 1.6} y={shoulder} width="3.2" height={y - shoulder + 1} fill="#3b2d24" />
      <polygon points={`${x},${top} ${x - 12},${shoulder + 2} ${x - 2},${shoulder + 8}`} fill="#a8bc94" />
      <polygon points={`${x},${top} ${x + 12},${shoulder + 2} ${x + 2},${shoulder + 8}`} fill="#4a5c44" />
      <polygon points={`${x - 12},${shoulder + 2} ${x},${shoulder + 10} ${x + 12},${shoulder + 2} ${x},${shoulder - 4}`} fill="#738866" />
      <polygon points={`${x - 8},${shoulder + 8} ${x},${shoulder + 16} ${x + 8},${shoulder + 8}`} fill="#5d7054" />
    </g>
  );
}

export function RotterdamHarborArt() {
  return (
    <svg className="hero-art" viewBox="0 0 236 156" aria-hidden="true">
      <polygon points="6,86 230,86 230,148 6,148" fill="#1a3348" />
      <polygon points="6,86 230,86 230,94 6,94" fill="#2a4c66" />
      <polygon points="8,68 86,62 96,74 18,82" fill="#8b9aab" />
      <polygon points="18,82 96,74 96,90 18,98" fill="#465564" />
      <polygon points="150,60 226,66 220,80 144,74" fill="#93a2b2" />
      <polygon points="144,74 220,80 220,96 144,90" fill="#455462" />
      <Block x={24} y={48} w={16} h={16} top="#c5d2de" side="#6d8092" />
      <Block x={42} y={44} w={16} h={20} top="#9aafc0" side="#536678" />
      <Block x={168} y={42} w={18} h={20} top="#e0c48a" side="#8d7344" />
      <Block x={190} y={40} w={16} h={22} top="#b7c6d4" side="#5c6e80" />
      {/* Erasmus Bridge pylon: asymmetric bend, cables only on the long deck side. */}
      <path d="M126 78 L132 46 L146 22 L154 28 L142 50 L136 78 Z" fill="#e7eef3" />
      <path d="M146 22 L154 28 L150 34 L142 28 Z" fill="#ffffff" />
      <path d="M136 78 L132 46 L138 48 L140 78 Z" fill="#b7c4ce" />
      <path d="M148 30 L176 74" stroke="#e7eef3" strokeWidth="1.15" />
      <path d="M146 36 L186 74" stroke="#d5dee6" strokeWidth="1.05" />
      <path d="M144 42 L196 74" stroke="#d5dee6" strokeWidth="1.05" />
      <path d="M142 48 L206 74" stroke="#c5d0d8" strokeWidth="1" />
      <path d="M140 54 L214 74" stroke="#c5d0d8" strokeWidth="1" />
      <path d="M134 40 L108 74" stroke="#d5dee6" strokeWidth="1" />
      <g className="hero-ship">
        <polygon points="86,112 128,108 142,116 128,124 86,122" fill="#2a4c6c" />
        <polygon points="86,112 128,108 128,112 86,116" fill="#3f678c" />
        <rect x="94" y="102" width="11" height="8" fill="#9aafc0" />
        <rect x="107" y="101" width="11" height="9" fill="#e0c48a" />
        <rect x="120" y="102" width="10" height="8" fill="#6d8294" />
        <rect x="128" y="106" width="8" height="8" fill="#e7eef3" />
      </g>
      <path className="hero-wake" d="M84 124 C68 126, 54 123, 38 128" fill="none" stroke="#e7f2f8" strokeWidth="1.6" strokeLinecap="round" />
      <path className="hero-wake hero-wake-b" d="M84 130 C66 132, 52 129, 36 134" fill="none" stroke="#b7cddd" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function Block({ x, y, w, h, top, side }: { x: number; y: number; w: number; h: number; top: string; side: string }) {
  return (
    <g>
      <polygon points={`${x},${y} ${x + w},${y - 4} ${x + w + 6},${y} ${x + 6},${y + 4}`} fill={top} />
      <polygon points={`${x},${y} ${x + 6},${y + 4} ${x + 6},${y + h} ${x},${y + h - 4}`} fill={side} />
      <polygon points={`${x + 6},${y + 4} ${x + w + 6},${y} ${x + w + 6},${y + h - 4} ${x + 6},${y + h}`} fill={side} opacity="0.82" />
    </g>
  );
}
