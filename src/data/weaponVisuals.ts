import type { WeaponId } from '../types/weapons';

function createWeaponImage(content: string): string {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 128" fill="none">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop stop-color="#293022"/>
          <stop offset="1" stop-color="#10150f"/>
        </linearGradient>
        <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#a8ad9e"/>
          <stop offset=".42" stop-color="#62695f"/>
          <stop offset="1" stop-color="#343a34"/>
        </linearGradient>
        <linearGradient id="polymer" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#59604a"/>
          <stop offset="1" stop-color="#292f25"/>
        </linearGradient>
      </defs>
      <rect width="360" height="128" rx="8" fill="url(#bg)"/>
      <path d="M12 101h336" stroke="#e0bb4e" stroke-opacity=".22"/>
      <path d="M12 14h336" stroke="#fff" stroke-opacity=".04"/>
      <g stroke="#11150f" stroke-linejoin="round" stroke-linecap="round">
        ${content}
      </g>
      <path d="M18 112h25M317 112h25" stroke="#e0bb4e" stroke-opacity=".45" stroke-width="2"/>
    </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const WEAPON_IMAGES: Record<WeaponId, string> = {
  pistola_k9: createWeaponImage(`
    <path d="M57 47h136l16 8-7 29H88l-8-12H57z" fill="url(#steel)" stroke-width="3"/>
    <path d="M73 40h112l13 7H65z" fill="#c2c6b8" stroke-width="2.5"/>
    <path d="M81 42h74M164 42h17" stroke="#414840" stroke-width="3"/>
    <path d="M192 55h29l8 6-4 23h-26z" fill="#333a34" stroke-width="3"/>
    <path d="M105 83l-4 10 5 6h37l7-7-3-9" fill="#343a32" stroke-width="3"/>
    <path d="M126 84c0 11-7 15-15 15" stroke="#b3b8a8" stroke-width="2"/>
    <path d="M88 60h8M174 60h8" stroke="#e0bb4e" stroke-width="2"/>
    <path d="M211 58h17v11h-17z" fill="#70766b" stroke-width="2"/>
    <path d="M58 54h-8v13h8M228 61h17" stroke="#171c16" stroke-width="4"/>
    <path d="M106 96h33" stroke="#777e70" stroke-width="2"/>
  `),
  escopeta_tatica: createWeaponImage(`
    <path d="M32 52h57l14 9v20l-14 8H32l-7-9V61z" fill="url(#polymer)" stroke-width="3"/>
    <path d="M91 52h98l16 7v24l-17 7H91l12-10V62z" fill="url(#steel)" stroke-width="3"/>
    <path d="M197 61h123v10H197z" fill="#777e73" stroke-width="3"/>
    <path d="M205 78h110v7H205z" fill="#414840" stroke-width="2.5"/>
    <path d="M317 60h14v12h-14M327 62h11v8h-11" fill="#252b25" stroke-width="2"/>
    <path d="M121 87l-7 8v7h34l8-8-4-7" fill="#343a32" stroke-width="3"/>
    <path d="M146 87c0 10-7 14-14 14" stroke="#afb4a5" stroke-width="2"/>
    <path d="M176 59h12v24h-12z" fill="#343a32" stroke-width="2"/>
    <path d="M100 58h66M102 64h62M102 70h62M102 76h62" stroke="#bdc2b3" stroke-opacity=".38" stroke-width="2"/>
    <path d="M67 54v30M54 55v28" stroke="#889080" stroke-opacity=".45" stroke-width="2"/>
    <path d="M194 58h11v5h-11" fill="#e0bb4e" stroke-width="1.5"/>
  `),
  rifle_assalto: createWeaponImage(`
    <path d="M28 52h56l22 10v19L84 91H28l-8-8V60z" fill="url(#polymer)" stroke-width="3"/>
    <path d="M82 57h35v27H82z" fill="#363d34" stroke-width="3"/>
    <path d="M111 51h92l16 8v24l-17 8h-91z" fill="url(#steel)" stroke-width="3"/>
    <path d="M208 59h111v9H208z" fill="#747b70" stroke-width="3"/>
    <path d="M210 78h85v7h-85z" fill="#3c433b" stroke-width="2.5"/>
    <path d="M316 58h14v12h-14M327 60h12v8h-12" fill="#252b25" stroke-width="2"/>
    <path d="M146 88l-6 7v7h34l8-8-4-6" fill="#343a32" stroke-width="3"/>
    <path d="M169 88c0 10-7 14-14 14" stroke="#b2b7a8" stroke-width="2"/>
    <path d="M122 82h20l-2 23h-17z" fill="#3e4638" stroke-width="3"/>
    <path d="M119 88h24M120 95h23" stroke="#87907d" stroke-width="2"/>
    <path d="M136 47h49v5h-49zM147 41h28v6h-28z" fill="#555d52" stroke-width="2"/>
    <path d="M159 42v-6h5v6M119 56h24M190 58h10" stroke="#e0bb4e" stroke-width="2"/>
    <path d="M57 57h15v5H57zM57 80h15v5H57z" fill="#9da392" stroke-width="1.5"/>
  `),
  sniper_tatica: createWeaponImage(`
    <path d="M25 54h62l18 9v18l-20 10H25l-8-8V63z" fill="url(#polymer)" stroke-width="3"/>
    <path d="M86 57h37v26H86z" fill="#363d34" stroke-width="3"/>
    <path d="M119 53h96l16 8v23l-17 8h-95z" fill="url(#steel)" stroke-width="3"/>
    <path d="M222 63h112v7H222z" fill="#777e73" stroke-width="3"/>
    <path d="M332 61h12v11h-12M340 63h9v7h-9" fill="#252b25" stroke-width="2"/>
    <path d="M159 88l-7 8v6h34l8-8-4-6" fill="#343a32" stroke-width="3"/>
    <path d="M184 88c0 10-7 14-14 14" stroke="#b2b7a8" stroke-width="2"/>
    <path d="M141 49h57v5h-57z" fill="#4a5147" stroke-width="2"/>
    <path d="M151 38h38l9 5v9h-56v-9z" fill="#51594e" stroke-width="3"/>
    <path d="M158 42h22M185 42h6" stroke="#e0bb4e" stroke-width="2"/>
    <path d="M170 53v5M179 53v5" stroke="#adb3a4" stroke-width="2"/>
    <path d="M129 83l-8 17h4l13-14M204 83l10 17h-4l-14-14" fill="#50574c" stroke-width="2.5"/>
    <path d="M100 61h12M100 67h12M100 73h12M100 79h12" stroke="#bdc2b3" stroke-opacity=".34" stroke-width="2"/>
  `),
};

export function getWeaponImageUrl(weaponId: WeaponId): string {
  return WEAPON_IMAGES[weaponId];
}
