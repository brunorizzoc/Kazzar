function createCampaignArtwork(content: string): string {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 128" fill="none">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#343c35"/>
          <stop offset="1" stop-color="#111710"/>
        </linearGradient>
        <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="#384233"/>
          <stop offset="1" stop-color="#131a12"/>
        </linearGradient>
      </defs>
      <rect width="240" height="128" fill="url(#sky)"/>
      <path d="M0 93 23 78l17 8 26-28 25 25 24-19 22 17 26-31 31 33 25-16 21 15v46H0z" fill="#222b22"/>
      <path d="M0 101h240v27H0z" fill="url(#ground)"/>
      <g stroke="#c7ac65" stroke-opacity=".16" stroke-width="1">
        <path d="M10 19h68M162 15h65M13 25h34M181 22h42"/>
        <path d="M8 112c27-18 46-17 74-1s45 14 67 0 47-17 80-3"/>
      </g>
      <path d="M12 12h16M12 12v9M228 116h-16M228 116v-9" stroke="#e0bb4e" stroke-opacity=".62" stroke-width="1.5"/>
      ${content}
      <path d="M0 0h240v128H0z" stroke="#d9c99c" stroke-opacity=".16"/>
    </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const CAMPAIGN_ARTWORKS: Record<number, string> = {
  1: createCampaignArtwork(`
    <path d="M0 88h240v40H0z" fill="#263323"/>
    <path d="M20 95v-25l8-8 8 8v25M51 101V77l8-10 8 10v24M189 94V67l10-9 10 9v27M220 100V76l7-8 7 8v24" fill="#46543a" stroke="#788461" stroke-width="2"/>
    <path d="M91 96V73h28v23M87 73l18-14 18 14" fill="#4a4937" stroke="#c2aa68" stroke-width="2"/>
    <path d="M104 82h7v14h-7zM102 57v-20m0 7 7-6" stroke="#bca565" stroke-width="2"/>
    <path d="M17 112h45M145 118h58" stroke="#9a9a64" stroke-opacity=".55" stroke-width="2"/>
  `),
  2: createCampaignArtwork(`
    <path d="M0 96h240v32H0z" fill="#222a24"/>
    <path d="M16 95V63h47v32M10 63l29-15 30 15M76 95V48h46v47M71 48l28-18 29 18" fill="#333d37" stroke="#778176" stroke-width="2"/>
    <path d="M91 30V13h8v17M108 30V8h7v22M145 96V66h51v30M140 66l30-16 30 16" fill="#3c4740" stroke="#737d72" stroke-width="2"/>
    <path d="M24 72h9v12h-9M43 72h9v12h-9M86 57h8v10h-8M105 57h8v10h-8M156 76h12v10h-12M178 76h12v10h-12" fill="#d1a954" fill-opacity=".72"/>
    <path d="M0 105h240" stroke="#d3ad5c" stroke-opacity=".35" stroke-width="2"/>
  `),
  3: createCampaignArtwork(`
    <path d="M0 91 40 77l39 13 40-12 42 13 38-15 41 13v39H0z" fill="#25352e"/>
    <path d="M31 49h178v47H31z" fill="#45534a" stroke="#99a18d" stroke-width="2"/>
    <path d="M42 57h156M42 66h156M42 75h156M42 84h156" stroke="#788579" stroke-width="2"/>
    <path d="M48 51v43M82 51v43M116 51v43M150 51v43M184 51v43" stroke="#2a332e" stroke-width="3"/>
    <path d="M15 99c18-8 31-8 49 0s31 8 49 0 31-8 49 0 31 8 49 0" stroke="#72a9a2" stroke-opacity=".8" stroke-width="3"/>
    <path d="M69 43V26h17v17M154 43V23h17v20" fill="#343d38" stroke="#a8ad9e" stroke-width="2"/>
    <path d="M76 30v9M161 27v12" stroke="#e0bb4e" stroke-width="2"/>
  `),
  4: createCampaignArtwork(`
    <path d="M0 95 25 72l18 11 25-41 20 31 17-17 22 35 23-45 19 29 18-21 25 34 8-7v27H0z" fill="#34372d"/>
    <path d="m0 104 54-27 21 11 37-31 28 25 38-24 62 37v33H0z" fill="#222820"/>
    <path d="M36 85 61 43l18 34M139 82l25-43 18 34M104 110l41-28 30 18" stroke="#8c8062" stroke-width="2" stroke-opacity=".7"/>
    <path d="M91 102v-23h19v23M86 79h29M100 79V61m0 6 8-6" stroke="#b6a36b" stroke-width="2"/>
    <path d="M14 118h52M173 116h47" stroke="#d1ad61" stroke-opacity=".42" stroke-width="2"/>
  `),
  5: createCampaignArtwork(`
    <circle cx="197" cy="33" r="13" fill="#d7c58c" fill-opacity=".65"/>
    <path d="M0 91h240v37H0z" fill="#202c28"/>
    <path d="M22 91V57h47v34M16 57h60M30 62h11v11H30M49 62h11v11H49M89 91V67h55v24M84 67h65M97 72h12v12H97M119 72h17v12h-17" fill="#40514b" stroke="#819087" stroke-width="2"/>
    <path d="M165 92V44h6v48M158 44h44M171 50l31 20M171 56l-28 18M163 44l-8-8h57l-8 8" stroke="#abb09f" stroke-width="2"/>
    <path d="M0 103c34-5 53-4 82 0s59 4 82 0 47-4 76 0" stroke="#78a29a" stroke-opacity=".7" stroke-width="2"/>
  `),
};

export function getCampaignStageImageUrl(stageIndex: number): string {
  return CAMPAIGN_ARTWORKS[stageIndex] ?? CAMPAIGN_ARTWORKS[1];
}
