// FICHIER GÉNÉRÉ par scripts/chuti-build.ts à partir de public/brand/mascotte/chuti.svg — NE PAS MODIFIER À LA MAIN.
// Le dessin officiel de Chuti est utilisé tel quel : seuls les identifiants sont préfixés et les éléments regroupés.
// Partie « corps » (pleine taille) : chargée seulement avec le panneau ou les pages qui affichent Chuti en entier.
export function ChutiBody({ uid, lite = false }: { uid: string; lite?: boolean }) {
  return (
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
  );
}
