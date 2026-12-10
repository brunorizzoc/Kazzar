import paperdollImg from '../assets/images/survivor_paperdoll_1796765649132.jpg';
import helmetImg from '../assets/images/item_tactical_helmet_1796765650988.jpg';
import vestImg from '../assets/images/item_tactical_vest_1796765650583.jpg';
import medkitImg from '../assets/images/item_medkit_1796765650200.jpg';
import energyImg from '../assets/images/item_energy_drink_1796765650886.jpg';
import roastedMeatImg from '../assets/images/item_roasted_meat_1796765650780.jpg';
import type { BackpackItemId } from './items';

export const SURVIVOR_PAPERDOLL_IMAGE = paperdollImg;

const GENERATED_ITEM_IMAGES: Partial<Record<BackpackItemId, string>> = {
  medkit: medkitImg,
  energetico: energyImg,
  carne_assada: roastedMeatImg,
  colete_leve: vestImg,
  colete_balistico: vestImg,
  capacete_tatico: helmetImg,
  capacete_pesado: helmetImg,
};

function encodeSvg(svgBody: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="none">${svgBody}</svg>`,
  )}`;
}

const SVG_ITEM_ICONS: Partial<Record<BackpackItemId, string>> = {
  bandagem: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <circle cx="48" cy="48" r="34" fill="#23291d"/>
    <rect x="26" y="31" width="44" height="34" rx="8" fill="#dfd7c2" stroke="#8b7d65" stroke-width="2.5"/>
    <rect x="33" y="31" width="30" height="34" fill="#ece5d3"/>
    <path d="M48 39v18M39 48h18" stroke="#c84338" stroke-width="5" stroke-linecap="round"/>
    <path d="M24 39h8v18h-8a3 3 0 0 1-3-3V42a3 3 0 0 1 3-3Z" fill="#bfb59e"/>
  `),
  carne_crua: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <circle cx="48" cy="48" r="34" fill="#251817"/>
    <path d="M24 54c-3-13 9-28 28-29 14-1 25 8 23 20-2 13-15 24-30 24-11 0-19-5-21-15Z" fill="#a83732" stroke="#e2b49c" stroke-width="3"/>
    <path d="M35 45c6-7 17-9 26-5M39 56c8-3 17-3 22 2" stroke="#ebd1c4" stroke-width="3" stroke-linecap="round" opacity="0.8"/>
    <circle cx="33" cy="52" r="5" fill="#ede4d3"/>
  `),
  racao_militar: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <rect x="23" y="18" width="50" height="60" rx="5" fill="#5e6b43" stroke="#98a770" stroke-width="2.5"/>
    <rect x="28" y="25" width="40" height="10" rx="2" fill="#3a4329"/>
    <text x="48" y="33" text-anchor="middle" fill="#e5d7a3" font-family="monospace" font-size="8" font-weight="bold">MRE</text>
    <rect x="31" y="42" width="34" height="24" rx="3" fill="#465132" stroke="#7d8c5d" stroke-width="1.5"/>
    <path d="M40 54h16M48 46v16" stroke="#d5c894" stroke-width="2.5" stroke-linecap="round"/>
  `),
  adrenalina: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <g transform="rotate(-35 48 48)">
      <rect x="40" y="24" width="16" height="40" rx="4" fill="#262b30" stroke="#c07ae6" stroke-width="2.5"/>
      <rect x="43" y="31" width="10" height="26" rx="2" fill="#a84fe0"/>
      <rect x="45" y="14" width="6" height="10" fill="#b4bec4"/>
      <rect x="38" y="11" width="20" height="4" rx="2" fill="#d9dfe4"/>
      <path d="M48 64v17" stroke="#d9dfe4" stroke-width="2.5" stroke-linecap="round"/>
    </g>
  `),
  agua_purificada: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <rect x="40" y="15" width="16" height="9" rx="2" fill="#6b757d"/>
    <path d="M31 28c0-3 3-5 6-5h22c3 0 6 2 6 5l4 14v29c0 6-5 10-11 10H38c-6 0-11-4-11-10V42l4-14Z" fill="#2c4c6b" stroke="#6aaee6" stroke-width="2.5"/>
    <path d="M31 54c8-4 15 3 23 0 5-2 9-1 11 1v15c0 4-3 7-7 7H38c-4 0-7-3-7-7V54Z" fill="#4f9cd9" opacity="0.85"/>
  `),
  caixa_balas: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <rect x="19" y="29" width="58" height="44" rx="4" fill="#465232" stroke="#8e9b64" stroke-width="2.5"/>
    <rect x="19" y="25" width="58" height="11" rx="3" fill="#5b6941" stroke="#b6c286" stroke-width="2"/>
    <g fill="#dfb34c" stroke="#6b4e16" stroke-width="1.2">
      <rect x="31" y="42" width="7" height="22" rx="2"/>
      <path d="M31 42l3.5-7 3.5 7Z" fill="#c97d3c"/>
      <rect x="44" y="42" width="7" height="22" rx="2"/>
      <path d="M44 42l3.5-7 3.5 7Z" fill="#c97d3c"/>
      <rect x="57" y="42" width="7" height="22" rx="2"/>
      <path d="M57 42l3.5-7 3.5 7Z" fill="#c97d3c"/>
    </g>
  `),
  sucata: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <circle cx="42" cy="46" r="17" fill="#5e6870" stroke="#aeb8c0" stroke-width="3" stroke-dasharray="6 4"/>
    <circle cx="42" cy="46" r="6" fill="#161b12"/>
    <rect x="49" y="47" width="26" height="18" rx="3" fill="#7c6344" stroke="#c89f68" stroke-width="2"/>
    <path d="M55 56h14M62 50v12" stroke="#dfd3b6" stroke-width="2.2" stroke-linecap="round"/>
  `),
  luvas_taticas: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <path d="M30 74V46c0-4 2-6 5-6s5 2 5 6v-9c0-4 2-6 5-6s5 2 5 6v-2c0-4 2-6 5-6s5 2 5 6v6c0-3 2-5 5-5s4 2 4 6v22c0 9-6 14-14 14H40c-6 0-10-4-10-8Z" fill="#3a4a4f" stroke="#7cb6cc" stroke-width="2.5"/>
    <rect x="33" y="48" width="32" height="9" rx="3" fill="#232c30" stroke="#99cede" stroke-width="1.5"/>
  `),
  luvas_assalto: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <path d="M30 74V46c0-4 2-6 5-6s5 2 5 6v-9c0-4 2-6 5-6s5 2 5 6v-2c0-4 2-6 5-6s5 2 5 6v6c0-3 2-5 5-5s4 2 4 6v22c0 9-6 14-14 14H40c-6 0-10-4-10-8Z" fill="#4a422b" stroke="#e0bb4e" stroke-width="2.6"/>
    <rect x="33" y="47" width="32" height="11" rx="3" fill="#242017" stroke="#e0bb4e" stroke-width="1.8"/>
    <circle cx="41" cy="52" r="2" fill="#e0bb4e"/>
    <circle cx="49" cy="52" r="2" fill="#e0bb4e"/>
    <circle cx="57" cy="52" r="2" fill="#e0bb4e"/>
  `),
  botas_taticas: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <path d="M30 22h20l2 30 19 8c4 2 6 5 6 10v5H25V58l5-36Z" fill="#5e523a" stroke="#b5a074" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="24" y="71" width="54" height="7" rx="2" fill="#28241d" stroke="#8c7a56" stroke-width="1.5"/>
    <path d="M36 33h11M36 41h11M36 49h11" stroke="#dfd3b6" stroke-width="2.4" stroke-linecap="round"/>
  `),
  botas_combate: encodeSvg(`
    <rect width="96" height="96" rx="10" fill="#161b12"/>
    <path d="M30 22h20l2 30 19 8c4 2 6 5 6 10v5H25V58l5-36Z" fill="#3a3d33" stroke="#e0bb4e" stroke-width="2.6" stroke-linejoin="round"/>
    <rect x="24" y="71" width="54" height="7" rx="2" fill="#1c1f18" stroke="#e0bb4e" stroke-width="1.8"/>
    <path d="M36 33h11M36 41h11M36 49h11" stroke="#e0bb4e" stroke-width="2.4" stroke-linecap="round"/>
  `),
};

const GRENADE_ICON_SVG = encodeSvg(`
  <rect width="96" height="96" rx="10" fill="#161b12"/>
  <rect x="42" y="18" width="12" height="10" rx="2" fill="#8b949e"/>
  <path d="M54 21l11 5 4 14" stroke="#b6bec7" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="37" cy="24" r="5" stroke="#e0bb4e" stroke-width="2.6"/>
  <ellipse cx="48" cy="54" rx="20" ry="24" fill="#3f4d32" stroke="#9eb37c" stroke-width="2.6"/>
  <path d="M30 46h36M30 58h36M41 31v46M55 31v46" stroke="#252e1d" stroke-width="2.2"/>
`);

export function getItemImageUrl(id: BackpackItemId | 'grenade'): string {
  if (id === 'grenade') return GRENADE_ICON_SVG;
  return GENERATED_ITEM_IMAGES[id] ?? SVG_ITEM_ICONS[id] ?? medkitImg;
}
