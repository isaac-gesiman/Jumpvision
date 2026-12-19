import type { ExerciseMode } from '../types';

export function RopeGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} fill="none" aria-hidden="true">
      <path
        d="M19 35c6 35 14 57 41 57s35-22 41-57"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M15 27l8 10M105 27l-8 10"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="60" cy="55" r="9" stroke="currentColor" strokeWidth="3.5" />
      <path
        d="M60 65v15M48 72l12 8 12-8M52 95l-5 13M68 95l5 13"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M42 40c9-7 27-7 36 0"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="3 5"
        opacity=".55"
      />
    </svg>
  );
}

export function ShadowRopeGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} fill="none" aria-hidden="true">
      <circle cx="60" cy="55" r="9" stroke="currentColor" strokeWidth="3.5" />
      <path
        d="M60 65v15M45 72l15 8 15-8M53 95l-5 13M67 95l5 13"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M45 72c-12-4-18-14-16-24M75 72c12-4 18-14 16-24"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M26 47a10 10 0 1 1 4 9M94 47a10 10 0 1 0-4 9"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray="4 4"
        opacity=".7"
      />
      <path
        d="M34 100c8-4 44-4 52 0"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="3 5"
        opacity=".5"
      />
    </svg>
  );
}

export function ExerciseGlyph({
  mode,
  className,
}: {
  mode: ExerciseMode;
  className?: string;
}) {
  return mode === 'jump-rope' ? (
    <RopeGlyph className={className} />
  ) : (
    <ShadowRopeGlyph className={className} />
  );
}

export function HeroFigure({ className }: { className?: string }) {
  const joints: Array<[number, number, boolean]> = [
    [210, 92, false],
    [172, 152, true],
    [248, 152, true],
    [138, 236, true],
    [282, 236, true],
    [190, 245, true],
    [226, 245, true],
    [183, 320, true],
    [236, 326, true],
    [174, 404, true],
    [266, 412, true],
  ];

  return (
    <svg
      viewBox="0 0 420 480"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="jvGlow" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#c6ff3d" stopOpacity=".16" />
          <stop offset="100%" stopColor="#c6ff3d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="jvLine" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#c6ff3d" />
          <stop offset="100%" stopColor="#57d8ff" />
        </linearGradient>
        <pattern id="jvGrid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 0H0V32" stroke="rgba(255,255,255,.055)" strokeWidth="1" />
        </pattern>
      </defs>

      <rect x="28" y="26" width="364" height="420" rx="28" fill="url(#jvGlow)" />
      <rect x="28" y="26" width="364" height="420" rx="28" fill="url(#jvGrid)" />
      <circle cx="210" cy="238" r="146" stroke="rgba(255,255,255,.07)" />
      <circle cx="210" cy="238" r="104" stroke="rgba(255,255,255,.05)" />
      <path
        d="M64 380c42 10 92-4 128-42 33-36 54-88 78-126 20-32 46-54 86-66"
        stroke="url(#jvLine)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="2 9"
        opacity=".9"
      />

      {/* corda / arco */}
      <path
        d="M130 250c4 122 42 188 80 188s76-66 80-188"
        stroke="rgba(87,216,255,.55)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="5 7"
      />

      {/* esqueleto */}
      <g stroke="#f4f7f1" strokeOpacity=".86" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M210 104v78" />
        <path d="M164 150h92" />
        <path d="M178 152l-40 84" />
        <path d="M246 152l36 84" />
        <path d="M198 244l-12 76" />
        <path d="M218 244l14 82" />
        <path d="M183 320l-8 84" />
        <path d="M236 326l22 86" />
        <circle cx="210" cy="90" r="18" />
        <path d="M138 236l-19 11M138 236l-10 20" />
        <path d="M282 236l18 10M282 236l11 19" />
      </g>

      {/* nós */}
      <g>
        {joints.map(([x, y, emphasized], index) => (
          <g key={index}>
            <circle cx={x} cy={y} r={emphasized ? 8 : 5} fill="rgba(198,255,61,.16)" />
            <circle
              cx={x}
              cy={y}
              r={emphasized ? 3.6 : 2.6}
              fill={emphasized ? '#c6ff3d' : '#f4f7f1'}
            />
          </g>
        ))}
        <circle cx="119" cy="258" r="3.2" fill="#57d8ff" />
        <circle cx="303" cy="255" r="3.2" fill="#57d8ff" />
      </g>

      {/* linha do chão */}
      <path d="M90 424h240" stroke="rgba(255,255,255,.18)" strokeWidth="2" strokeLinecap="round" />
      <path d="M154 108l-14 16M266 108l14 16" stroke="#c6ff3d" strokeWidth="2" strokeLinecap="round" opacity=".6" />

      {/* indicadores discretos */}
      <g fontFamily="JetBrains Mono, monospace" fontSize="9" fill="rgba(244,247,241,.55)" letterSpacing="1.4">
        <text x="52" y="58">33 PONTOS</text>
        <text x="286" y="446">LOCAL</text>
      </g>
      <circle cx="330" cy="54" r="3" fill="#c6ff3d" />
      <text x="340" y="57" fontFamily="JetBrains Mono, monospace" fontSize="8" fill="#c6ff3d" letterSpacing="1.4">
        LIVE
      </text>
    </svg>
  );
}
