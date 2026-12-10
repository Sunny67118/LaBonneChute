// FICHIER GÉNÉRÉ par scripts/chuti-build.ts à partir de public/brand/mascotte/chuti.svg — NE PAS MODIFIER À LA MAIN.
// Le dessin officiel de Chuti est utilisé tel quel : seuls les identifiants sont préfixés et les éléments regroupés.
export const CHUTI_VIEWBOX = "0 0 420 460";
/** Cadrage « tête et casque » (avatar) : haut du personnage, sans le badge texte. */
export const CHUTI_HEAD_VIEWBOX = "66 34 236 236";

export function ChutiArt({ uid, lite = false, headOnly = false }: { uid: string; lite?: boolean; headOnly?: boolean }) {
  return (
    <>
      <defs>
      <radialGradient id={`chuti-storkBodyGrad-${uid}`} cx="42%" cy="35%" r="62%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="68%" stopColor="#F1F5F9" />
        <stop offset="100%" stopColor="#CBD5E1" />
      </radialGradient>
      <radialGradient id={`chuti-storkHeadGrad-${uid}`} cx="45%" cy="35%" r="60%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="72%" stopColor="#F8FAFC" />
        <stop offset="100%" stopColor="#CBD5E1" />
      </radialGradient>
      <linearGradient id={`chuti-storkBeak3D-${uid}`} x1="0%" y1="0%" x2="100%" y2="50%">
        <stop offset="0%" stopColor="#FF7A2F" />
        <stop offset="55%" stopColor="#EA580C" />
        <stop offset="100%" stopColor="#9A3412" />
      </linearGradient>
      <radialGradient id={`chuti-helmet3D-${uid}`} cx="40%" cy="25%" r="70%">
        <stop offset="0%" stopColor="#22C55E" />
        <stop offset="50%" stopColor="#0E764A" />
        <stop offset="100%" stopColor="#064E3B" />
      </radialGradient>
      <radialGradient id={`chuti-shirt3D-${uid}`} cx="45%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#FEFDFB" />
        <stop offset="75%" stopColor="#F1EFEA" />
        <stop offset="100%" stopColor="#D6D3CD" />
      </radialGradient>
      <linearGradient id={`chuti-featherBlack3D-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#334155" />
        <stop offset="50%" stopColor="#1E293B" />
        <stop offset="100%" stopColor="#090D16" />
      </linearGradient>
      {!lite && (
        <filter id={`chuti-softShadow-${uid}`} x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#0F172A" floodOpacity="0.16" />
        </filter>
      )}
      {!lite && (
        <filter id={`chuti-chipGlow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      )}
      </defs>
      {!headOnly && (
        <>
        <g className="chuti-ombre" data-part="ombre" id={`chuti-ombre-${uid}`}>
          <ellipse cx="215" cy="434" rx="85" ry="13" fill="#94A3B8" opacity="0.35" />
        </g>
        <g className="chuti-pattes" data-part="pattes" id={`chuti-pattes-${uid}`}>
          <g>
            <path d="M 190 342 L 188 386 L 190 422" fill="none" stroke={`url(#chuti-storkBeak3D-${uid})`} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="188" cy="386" r="5.5" fill="#EA580C" />
            <path d="M 168 426 Q 190 419 208 426" fill="none" stroke="#EA580C" strokeWidth="6.5" strokeLinecap="round" />
            <path d="M 190 421 L 186 431" stroke="#EA580C" strokeWidth="6.5" strokeLinecap="round" />
            <path d="M 240 342 L 242 386 L 240 424" fill="none" stroke={`url(#chuti-storkBeak3D-${uid})`} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="242" cy="386" r="5.5" fill="#EA580C" />
            <path d="M 222 428 Q 240 421 262 428" fill="none" stroke="#EA580C" strokeWidth="6.5" strokeLinecap="round" />
            <path d="M 240 423 L 244 433" stroke="#EA580C" strokeWidth="6.5" strokeLinecap="round" />
          </g>
        </g>
        <g className="chuti-corps" data-part="corps" id={`chuti-corps-${uid}`}>
          <path d="M 282 308 C 318 304, 332 316, 320 326 C 328 332, 320 342, 305 340 Z" fill="#E2E8F0" />
          <ellipse cx="215" cy="285" rx="84" ry="74" fill={`url(#chuti-storkBodyGrad-${uid})`} filter={lite ? undefined : `url(#chuti-softShadow-${uid})`} />
          <g className="chuti-aile-droite" data-part="aile-droite" id={`chuti-aile-droite-${uid}`}>
            <g transform="translate(284, 232) rotate(-10)" filter={lite ? undefined : `url(#chuti-softShadow-${uid})`}>
              <path d="M 12 42 C 42 52, 48 82, 34 94 C 28 102, 18 98, 16 88 C 10 96, 0 94, 0 82 C -6 88, -14 82, -10 68 Z" fill={`url(#chuti-featherBlack3D-${uid})`} />
              <path d="M -8 4 C 22 0, 42 28, 42 56 C 22 60, 4 54, -8 42 Z" fill={`url(#chuti-storkBodyGrad-${uid})`} />
            </g>
          </g>
          <g filter={lite ? undefined : `url(#chuti-softShadow-${uid})`}>
            <path d="M 146 222 C 176 234, 250 234, 280 220 C 296 248, 300 286, 288 312 C 242 325, 184 325, 138 310 C 128 284, 132 248, 146 222 Z" fill={`url(#chuti-shirt3D-${uid})`} />
            <path d="M 276 220 C 296 226, 310 240, 314 256 L 284 266 C 280 250, 278 234, 276 220 Z" fill={`url(#chuti-shirt3D-${uid})`} />
            <path d="M 284 263 L 313 253" stroke="#0E764A" strokeWidth="4.5" strokeLinecap="round" />
            <path d="M 174 220 Q 214 238 254 220" fill="none" stroke="#0E764A" strokeWidth="6.5" strokeLinecap="round" />
            <g transform="translate(143, 252) rotate(1.5)">
              <rect x="0" y="0" width="142" height="42" rx="9" fill="#F8FAFC" stroke="#0E764A" strokeWidth="2.8" />
              <g transform="translate(8, 6) scale(0.27)">
                <path d="M 0 0 L 42 0 L 42 20 L 62 20 L 62 40 L 82 40 L 82 60 L 102 60 L 102 104 L 0 104 Z" fill="#14171A" />
                <g transform="translate(62, -16) rotate(11)">
                  <path d="M 0 0 L 62 0 L 62 60 L 40 60 L 40 40 L 20 40 L 20 20 L 0 20 Z" fill="#14171A" />
                </g>
                <text x="5" y="65" fontFamily="Arial Black, system-ui, sans-serif" fontSize="13" fontWeight="900" fill="#FFFFFF">
                  {"LA"}
                </text>
                <text x="5" y="81" fontFamily="Arial Black, system-ui, sans-serif" fontSize="13" fontWeight="900" fill="#FFFFFF">
                  {"BONNE"}
                </text>
                <text x="5" y="97" fontFamily="Arial Black, system-ui, sans-serif" fontSize="13" fontWeight="900" fill="#FFFFFF">
                  {"CHUTE"}
                </text>
              </g>
              <text x="42" y="26" fontFamily="system-ui, -apple-system, sans-serif" fontSize="13" fontWeight="800" fill="#1E293B" letterSpacing="-0.2">
                {"La Bonne Chute"}
              </text>
            </g>
          </g>
        </g>
        <g className="chuti-aile-gauche" data-part="aile-gauche" id={`chuti-aile-gauche-${uid}`}>
          <g filter={lite ? undefined : `url(#chuti-softShadow-${uid})`}>
            <path d="M 150 220 C 128 224, 112 236, 108 250 L 136 262 C 140 246, 146 232, 150 220 Z" fill={`url(#chuti-shirt3D-${uid})`} />
            <path d="M 109 248 L 135 259" stroke="#0E764A" strokeWidth="4.5" strokeLinecap="round" />
            <path d="M 130 256 C 106 256, 90 244, 84 226 L 108 218 C 114 232, 124 238, 134 242 Z" fill={`url(#chuti-storkBodyGrad-${uid})`} />
            <path d="M 96 248 C 88 258, 92 266, 100 262 C 102 268, 110 266, 112 256 Z" fill={`url(#chuti-featherBlack3D-${uid})`} />
            <g transform="translate(74, 184)">
              <path d="M 18 34 C 14 14, 22 2, 30 4 C 36 6, 35 20, 32 33 Z" fill={`url(#chuti-featherBlack3D-${uid})`} />
              <rect x="6" y="27" width="27" height="31" rx="11" fill={`url(#chuti-featherBlack3D-${uid})`} />
              <path d="M 8 37 L 23 37 M 8 45 L 23 45 M 10 52 L 21 52" stroke="#475569" strokeWidth="2" strokeLinecap="round" />
            </g>
          </g>
        </g>
        </>
      )}
      <g className="chuti-cou" data-part="cou" id={`chuti-cou-${uid}`}>
        <path d="M 176 175 C 174 200, 168 218, 164 228 Q 214 244 262 228 C 256 218, 250 200, 248 175 Z" fill={`url(#chuti-storkBodyGrad-${uid})`} />
        <path d="M 192 226 L 198 235 L 205 227 L 213 237 L 221 227 L 228 235 L 234 226" fill="#F1F5F9" />
      </g>
      <g className="chuti-tete" data-part="tete" id={`chuti-tete-${uid}`}>
        <g filter={lite ? undefined : `url(#chuti-softShadow-${uid})`}>
          <path d="M 154 142 C 150 92, 276 92, 272 142 C 278 168, 260 192, 213 192 C 166 192, 148 168, 154 142 Z" fill={`url(#chuti-storkHeadGrad-${uid})`} />
        </g>
        <g className="chuti-yeux" data-part="yeux" id={`chuti-yeux-${uid}`}>
          <g>
            <ellipse cx="182" cy="134" rx="18" ry="16" fill="#1E293B" />
            <circle cx="184" cy="134" r="13.5" fill="#FFFFFF" />
            <circle cx="186" cy="134" r="9" fill="#451A03" />
            <circle cx="187" cy="134" r="5" fill="#0F172A" />
            <circle cx="183" cy="130" r="3.5" fill="#FFFFFF" />
            <path d="M 168 113 Q 182 108 194 114" fill="none" stroke="#334155" strokeWidth="3" strokeLinecap="round" />
            <ellipse cx="242" cy="134" rx="18" ry="16" fill="#1E293B" />
            <circle cx="240" cy="134" r="13.5" fill="#FFFFFF" />
            <circle cx="238" cy="134" r="9" fill="#451A03" />
            <circle cx="237" cy="134" r="5" fill="#0F172A" />
            <circle cx="235" cy="130" r="3.5" fill="#FFFFFF" />
            <path d="M 230 114 Q 242 108 256 113" fill="none" stroke="#334155" strokeWidth="3" strokeLinecap="round" />
          </g>
        </g>
        <g className="chuti-bec" data-part="bec" id={`chuti-bec-${uid}`}>
          <g filter={lite ? undefined : `url(#chuti-softShadow-${uid})`}>
            <path d="M 218 160 Q 198 175 178 164 L 82 162 C 78 162, 78 158, 84 157 L 195 154 Z" fill="#9A3412" />
            <path d="M 206 140 C 218 142, 224 152, 220 158 C 188 164, 118 163, 76 160 C 71 159, 71 155, 76 154 C 118 148, 182 140, 206 140 Z" fill={`url(#chuti-storkBeak3D-${uid})`} />
            <path d="M 86 154 L 198 144" fill="none" stroke="#FED7AA" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
            <ellipse cx="192" cy="149" rx="4.5" ry="1.3" transform="rotate(-5, 192, 149)" fill="#7C2D12" />
          </g>
        </g>
        <g className="chuti-casque" data-part="casque" id={`chuti-casque-${uid}`}>
          <g filter={lite ? undefined : `url(#chuti-softShadow-${uid})`}>
            <path d="M 150 100 C 150 42, 276 42, 276 100 Z" fill={`url(#chuti-helmet3D-${uid})`} />
            <path d="M 192 49 L 234 49 L 240 96 L 186 96 Z" fill="#15803D" opacity="0.45" />
            <path d="M 140 98 C 184 108, 242 108, 286 98 C 291 97, 290 105, 280 108 C 236 116, 190 116, 146 108 C 136 105, 135 97, 140 98 Z" fill="#065F46" />
            <path d="M 146 98 C 188 106, 238 106, 280 98" fill="none" stroke="#34D399" strokeWidth="1.5" opacity="0.6" />
            <g className="chuti-puce-ia" data-part="puce-ia" id={`chuti-puce-ia-${uid}`} transform="translate(213, 73)" filter={lite ? undefined : `url(#chuti-chipGlow-${uid})`}>
              <g stroke="#A7F3D0" strokeWidth="1.5" fill="none">
                <path d="M -8 -13 L -8 -19 M 0 -13 L 0 -21 M 8 -13 L 8 -19" />
                <path d="M -8 13 L -8 19 M 0 13 L 0 21 M 8 13 L 8 19" />
                <path d="M -15 -5 L -21 -5 M -15 0 L -23 0 M -15 5 L -21 5" />
                <path d="M 15 -5 L 21 -5 M 15 0 L 23 0 M 15 5 L 21 5" />
                <circle cx="0" cy="-21" r="1.5" fill="#A7F3D0" />
                <circle cx="0" cy="21" r="1.5" fill="#A7F3D0" />
                <circle cx="-23" cy="0" r="1.5" fill="#A7F3D0" />
                <circle cx="23" cy="0" r="1.5" fill="#A7F3D0" />
              </g>
              <rect x="-14" y="-12" width="28" height="24" rx="5" fill="#064E3B" stroke="#A7F3D0" strokeWidth="2" />
              <text x="0" y="4.5" fontFamily="system-ui, -apple-system, sans-serif" fontSize="13" fontWeight="900" fill="#FFFFFF" textAnchor="middle">
                {"IA"}
              </text>
            </g>
          </g>
        </g>
      </g>
    </>
  );
}
