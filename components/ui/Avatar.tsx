/**
 * Unique avatar for every user, generated from their handle (same handle = same face, everywhere).
 * Every face is different: skin, hair (bald, short, long, curly, mohawk, bun, spiky...), beards, glasses, hats,
 * expressions (happy, angry, surprised, smirk, sleepy, neutral, cool) and clothes (tee, hoodie, suit, turtleneck, tank...).
 * Pure SVG, nothing to store or upload.
 */
function seedFn(str: string) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = 0;
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); a = (h ^= h >>> 16) >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const BGS = ['#f4e5cf', '#d9ecea', '#f6dcd8', '#dde6f6', '#e8efd9', '#efe0f3', '#fbe9c6', '#d6eef7', '#e9d8c4', '#cfe3d4', '#f3d4e0', '#d8d9f3'];
const SKINS = [['#f6d5bc', '#e3a98a'], ['#f0c29f', '#d4906b'], ['#d9a07a', '#b97a55'], ['#b9805a', '#96603f'], ['#8c5a3c', '#6c412a'], ['#5d3b28', '#442a1b']];
const HAIRS = ['#1f2233', '#3a2a22', '#6b4a2f', '#a5642a', '#d9a441', '#c9573f', '#8c8c99', '#2f6f73', '#5a3d6b', '#3a4f7a'];
const TOPS = ['#e0714a', '#4a6fa5', '#2f8f6f', '#7a4db3', '#d9b13f', '#c94c6b', '#2b2f45', '#e9e3d3', '#3d9a9a', '#9b2f3f'];
const INK = '#1d2238';

export function Avatar({ handle, size = 40, className = '' }: { handle: string; size?: number; className?: string }) {
  const r = seedFn(handle.toLowerCase());
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const chance = (p: number) => r() < p;
  const bg = pick(BGS), [skin, shade] = pick(SKINS), hair = pick(HAIRS), top = pick(TOPS);
  const hairStyle = Math.floor(r() * 8);
  const mood = pick(['happy', 'angry', 'neutral', 'surprised', 'smirk', 'sleepy', 'cool', 'happy', 'neutral']);
  const beard = pick(['none', 'none', 'none', 'stubble', 'full', 'mustache', 'goatee']);
  const glasses = chance(0.2) ? 'round' : mood === 'cool' ? 'sun' : 'none';
  const headwear = chance(0.22) ? pick(['cap', 'beanie', 'band']) : 'none';
  const outfit = pick(['tee', 'hoodie', 'suit', 'turtle', 'tank', 'vneck']);
  const earring = chance(0.2);
  const bgShape = Math.floor(r() * 3);
  const hairDark = hair;
  const id = `av${Math.abs(handle.split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7))}`;
  const showHair = headwear === 'none' || headwear === 'band';

  const eyes = (() => {
    if (glasses === 'sun') return null;
    if (mood === 'happy') return <><path d="M36 44 Q41 39 46 44" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" /><path d="M54 44 Q59 39 64 44" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" /></>;
    if (mood === 'sleepy') return <><path d="M36 44 Q41 47 46 44" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" /><path d="M54 44 Q59 47 64 44" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" /></>;
    if (mood === 'surprised') return <><circle cx="41" cy="44" r="4.2" fill="#fff" stroke={INK} strokeWidth="1.2" /><circle cx="59" cy="44" r="4.2" fill="#fff" stroke={INK} strokeWidth="1.2" /><circle cx="41" cy="44" r="1.9" fill={INK} /><circle cx="59" cy="44" r="1.9" fill={INK} /></>;
    return <><ellipse cx="41" cy="44" rx="2.6" ry={mood === 'angry' ? 2 : 3} fill={INK} /><ellipse cx="59" cy="44" rx="2.6" ry={mood === 'angry' ? 2 : 3} fill={INK} /></>;
  })();
  const brows = (() => {
    if (mood === 'angry') return <><path d="M34 37 L47 41.5" stroke={hairDark} strokeWidth="3" strokeLinecap="round" /><path d="M66 37 L53 41.5" stroke={hairDark} strokeWidth="3" strokeLinecap="round" /></>;
    if (mood === 'surprised') return <><path d="M36 35 Q41 32 46 35" stroke={hairDark} strokeWidth="2.4" fill="none" strokeLinecap="round" /><path d="M54 35 Q59 32 64 35" stroke={hairDark} strokeWidth="2.4" fill="none" strokeLinecap="round" /></>;
    if (mood === 'smirk') return <><path d="M36 38 L46 38" stroke={hairDark} strokeWidth="2.6" strokeLinecap="round" /><path d="M54 36 Q59 33 64 36" stroke={hairDark} strokeWidth="2.6" fill="none" strokeLinecap="round" /></>;
    if (mood === 'cool' || glasses === 'sun') return null;
    return <><path d="M36 38 L46 38" stroke={hairDark} strokeWidth="2.6" strokeLinecap="round" /><path d="M54 38 L64 38" stroke={hairDark} strokeWidth="2.6" strokeLinecap="round" /></>;
  })();
  const mouth = (() => {
    if (mood === 'happy' || mood === 'cool') return <path d="M40 58 Q50 70 60 58 Z" fill="#fff" stroke={INK} strokeWidth="2" strokeLinejoin="round" />;
    if (mood === 'angry') return <path d="M42 64 Q50 57 58 64" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />;
    if (mood === 'surprised') return <ellipse cx="50" cy="62" rx="4" ry="5" fill={INK} />;
    if (mood === 'smirk') return <path d="M43 62 Q52 64 59 58" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />;
    if (mood === 'sleepy') return <path d="M45 62 L55 62" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />;
    return <path d="M43 62 L57 62" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />;
  })();

  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`Avatar for ${handle}`} className={`shrink-0 rounded-full ${className}`} style={{ width: size, height: size }}>
      <defs><clipPath id={id}><circle cx="50" cy="50" r="50" /></clipPath></defs>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" fill={bg} />
        {bgShape === 0 && <circle cx="20" cy="24" r="22" fill={top} opacity=".35" />}
        {bgShape === 1 && <rect x="60" y="-6" width="50" height="46" rx="6" fill={top} opacity=".3" transform="rotate(12 80 20)" />}
        {bgShape === 2 && <path d="M-6 66 L44 108 L-6 108Z" fill={top} opacity=".3" />}

        {/* long hair / bun behind head */}
        {hairStyle === 2 && showHair && <path d="M26 40 C24 70 26 84 34 92 L66 92 C74 84 76 70 74 40Z" fill={hair} />}

        {/* clothes */}
        {outfit === 'hoodie' && <><path d="M26 100 C26 80 36 72 50 72 C64 72 74 80 74 100Z" fill={top} /><path d="M34 74 C38 90 62 90 66 74 C58 70 42 70 34 74Z" fill={top} stroke="#00000022" strokeWidth="1.5" /><path d="M44 80 L44 92 M56 80 L56 92" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".85" /></>}
        {outfit === 'tee' && <><path d="M24 100 C26 80 36 73 50 73 C64 73 74 80 76 100Z" fill={top} /><path d="M40 73 C44 82 56 82 60 73" fill={shade} /></>}
        {outfit === 'vneck' && <><path d="M24 100 C26 80 36 73 50 73 C64 73 74 80 76 100Z" fill={top} /><path d="M40 73 L50 90 L60 73Z" fill={shade} /></>}
        {outfit === 'turtle' && <><path d="M24 100 C26 80 36 72 50 72 C64 72 74 80 76 100Z" fill={top} /><rect x="39" y="64" width="22" height="14" rx="6" fill={top} stroke="#00000022" strokeWidth="1.4" /></>}
        {outfit === 'tank' && <><path d="M30 100 L36 74 L42 74 C44 82 56 82 58 74 L64 74 L70 100Z" fill={top} /><path d="M18 100 C20 84 28 78 36 74 L34 100Z M82 100 C80 84 72 78 64 74 L66 100Z" fill={shade} /></>}
        {outfit === 'suit' && <><path d="M22 100 C24 80 36 73 50 73 C64 73 76 80 78 100Z" fill={INK} /><path d="M40 73 L50 96 L60 73 L56 73 L50 84 L44 73Z" fill="#fff" /><path d="M48 84 L52 84 L53 98 L47 98Z" fill={top} /></>}
        {/* neck */}
        {outfit !== 'turtle' && <rect x="43" y="62" width="14" height="16" fill={shade} />}
        {outfit === 'tee' && <path d="M40 73 C44 82 56 82 60 73 L57 73 C54 78 46 78 43 73Z" fill={shade} />}

        {/* head + ears */}
        <circle cx="29" cy="48" r="4.2" fill={shade} /><circle cx="71" cy="48" r="4.2" fill={shade} />
        {earring && <circle cx="29" cy="53" r="1.8" fill="#e8c24a" />}
        <ellipse cx="50" cy="46" rx="21" ry="25" fill={skin} />
        <ellipse cx="58" cy="50" rx="13" ry="22" fill={shade} opacity=".22" />

        {/* hair (front) */}
        {showHair && hairStyle === 1 && <path d="M28 42 C26 20 40 12 52 13 C66 14 74 24 72 42 C68 34 62 28 50 28 C38 28 32 34 28 42Z" fill={hair} />}
        {showHair && hairStyle === 2 && <path d="M28 44 C26 18 40 12 52 13 C66 14 76 22 72 44 C68 34 60 26 50 26 C40 26 32 34 28 44Z" fill={hair} />}
        {showHair && hairStyle === 3 && <path d="M43 28 C42 10 46 4 50 2 C54 4 58 10 57 28Z" fill={hair} />}
        {showHair && hairStyle === 4 && <g fill={hair}>{[[30, 30, 9], [40, 20, 10], [52, 17, 10], [63, 21, 10], [71, 31, 9], [27, 40, 6], [73, 41, 6]].map(([x, y, rr], i) => <circle key={i} cx={x} cy={y} r={rr} />)}</g>}
        {showHair && hairStyle === 5 && <><circle cx="50" cy="10" r="8" fill={hair} /><path d="M28 42 C26 20 40 14 52 14 C66 14 74 24 72 42 C68 34 62 29 50 29 C38 29 32 34 28 42Z" fill={hair} /></>}
        {showHair && hairStyle === 6 && <path d="M27 44 C24 18 44 10 58 14 C70 18 76 30 73 44 C66 30 52 24 38 32 C32 35 29 40 27 44Z" fill={hair} />}
        {showHair && hairStyle === 7 && <path d="M28 40 L30 18 L38 28 L44 10 L50 26 L58 8 L62 28 L70 16 L72 40 C66 32 60 28 50 28 C40 28 34 32 28 40Z" fill={hair} />}
        {headwear === 'band' && <rect x="28" y="30" width="44" height="6" rx="3" fill={top} />}
        {headwear === 'cap' && <><path d="M27 36 C27 14 40 10 50 10 C62 10 73 16 73 36Z" fill={top} /><path d="M52 34 L82 34 C82 40 70 41 52 38Z" fill={top} stroke="#00000022" strokeWidth="1.4" /></>}
        {headwear === 'beanie' && <><path d="M27 38 C27 12 40 6 50 6 C62 6 73 14 73 38Z" fill={top} /><rect x="26" y="32" width="48" height="8" rx="4" fill={shade} opacity=".35" /><circle cx="50" cy="5" r="4" fill={top} /></>}

        {/* face */}
        {brows}
        {eyes}
        {glasses === 'round' && <g fill="none" stroke={INK} strokeWidth="2"><circle cx="41" cy="44" r="7" /><circle cx="59" cy="44" r="7" /><path d="M48 44 L52 44" /></g>}
        {glasses === 'sun' && <g><rect x="32" y="39" width="17" height="11" rx="4" fill={INK} /><rect x="51" y="39" width="17" height="11" rx="4" fill={INK} /><path d="M49 43 L51 43" stroke={INK} strokeWidth="2" /><path d="M35 42 L40 42" stroke="#fff" strokeWidth="1.4" opacity=".5" /></g>}
        <path d="M50 46 L47.5 54 L52.5 54" stroke={shade} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />

        {/* facial hair (under the mouth drawn first so the mouth stays visible) */}
        {beard === 'stubble' && <path d="M30 52 C30 70 40 74 50 74 C60 74 70 70 70 52 C66 60 58 58 50 58 C42 58 34 60 30 52Z" fill={hair} opacity=".28" />}
        {beard === 'full' && <path d="M29 50 C27 74 38 80 50 80 C62 80 73 74 71 50 C68 62 62 56 50 56 C38 56 32 62 29 50Z" fill={hair} />}
        {beard === 'goatee' && <path d="M43 66 C43 76 57 76 57 66 C54 70 46 70 43 66Z" fill={hair} />}
        {(beard === 'mustache' || beard === 'full') && <path d="M38 57 C42 53 48 55 50 57 C52 55 58 53 62 57 C58 60 52 58 50 58 C48 58 42 60 38 57Z" fill={hair} />}
        {mouth}
      </g>
    </svg>
  );
}
