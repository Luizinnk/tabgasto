// Gera todos os arquivos da marca TabGasto a partir de uma única definição.
// Uso: npm run marca   (precisa de: npm install)
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- Paleta ----------
export const COR = {
  verdeClaro: '#25A565',   // topo do degradê do ícone
  verde: '#1A7F4B',        // cor principal da marca
  floresta: '#0D5533',     // base do degradê / fundos escuros
  lima: '#D2F56E',         // a "moeda": destaque
  papel: '#F9F9F7',
  tinta: '#0B0B0B',
  verdeNoEscuro: '#3FB67A',
};

const FONTE = "ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, -apple-system, 'Segoe UI', sans-serif";

// ---------- Símbolo: três células de planilha + uma moeda ----------
// Desenhado num quadro de 1024 × 1024; o bloco ocupa 232 → 792.
function simbolo({ celula = '#FFFFFF', moeda = COR.lima, anel = COR.floresta, anelOpacidade = 0.24, sombra = true } = {}) {
  return `<g${sombra ? ' filter="url(#sombra)"' : ''}>
    <rect x="232" y="232" width="256" height="256" rx="64" fill="${celula}"/>
    <rect x="536" y="232" width="256" height="256" rx="64" fill="${celula}"/>
    <rect x="232" y="536" width="256" height="256" rx="64" fill="${celula}"/>
    <circle cx="664" cy="664" r="128" fill="${moeda}"/>
    <circle cx="664" cy="664" r="82" fill="none" stroke="${anel}" stroke-opacity="${anelOpacidade}" stroke-width="18"/>
  </g>`;
}

function defs({ vertical = false } = {}) {
  const [x2, y2] = vertical ? [0, 1] : [1, 1];
  return `<defs>
    <linearGradient id="fundo" x1="0" y1="0" x2="${x2}" y2="${y2}">
      <stop offset="0" stop-color="${COR.verdeClaro}"/>
      <stop offset="1" stop-color="${COR.floresta}"/>
    </linearGradient>
    <filter id="sombra" x="-20%" y="-20%" width="140%" height="150%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="14"/>
      <feOffset dy="14"/>
      <feComponentTransfer><feFuncA type="linear" slope="0.22"/></feComponentTransfer>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>`;
}

/** Ícone do app: quadrado cheio (o iPhone arredonda os cantos sozinho). */
const iconeApp = (px = 1024) => `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 1024 1024">
  ${defs()}
  <rect width="1024" height="1024" fill="url(#fundo)"/>
  ${simbolo()}
</svg>`;

/** Símbolo com cantos arredondados, para usar na web, documentos etc. */
const simboloArredondado = (px = 512) => `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 1024 1024">
  ${defs()}
  <rect width="1024" height="1024" rx="228" fill="url(#fundo)"/>
  ${simbolo()}
</svg>`;

/** Versão de uma cor só (usa a cor do texto onde for aplicada). */
const simboloMono = () => `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="560" viewBox="232 232 560 560" fill="currentColor">
  <rect x="232" y="232" width="256" height="256" rx="64"/>
  <rect x="536" y="232" width="256" height="256" rx="64"/>
  <rect x="232" y="536" width="256" height="256" rx="64"/>
  <circle cx="664" cy="664" r="108" fill="none" stroke="currentColor" stroke-width="40"/>
</svg>`;

/** Logo horizontal: símbolo + nome. */
const logoHorizontal = ({ escuro = false } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="300" viewBox="0 0 1200 300">
  ${defs()}
  <g transform="scale(0.29296875)">
    <rect width="1024" height="1024" rx="228" fill="url(#fundo)"/>
    ${simbolo()}
  </g>
  <text x="352" y="210" font-family="${FONTE}" font-weight="800" font-size="176" letter-spacing="-5">
    <tspan fill="${escuro ? '#F0EFEC' : COR.tinta}">tab</tspan><tspan fill="${escuro ? COR.verdeNoEscuro : COR.verde}">gasto</tspan>
  </text>
</svg>`;

/** Tela de abertura do iPhone: fundo verde e o símbolo no centro. */
const telaAbertura = (w, h) => {
  const s = (w * 0.3) / 560;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  ${defs({ vertical: true })}
  <rect width="${w}" height="${h}" fill="url(#fundo)"/>
  <g transform="translate(${w / 2} ${h / 2 - h * 0.02}) scale(${s}) translate(-512 -512)">${simbolo()}</g>
</svg>`;
};

// Tamanhos de tela dos iPhones (retrato): largura × altura em pontos e densidade.
export const TELAS_IPHONE = [
  [440, 956, 3], // 16 Pro Max, 17 Pro Max
  [420, 912, 3], // iPhone Air
  [402, 874, 3], // 16 Pro, 17, 17 Pro
  [430, 932, 3], // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16, 16e
  [428, 926, 3], // 12 Pro Max, 13 Pro Max, 14 Plus
  [390, 844, 3], // 12, 12 Pro, 13, 13 Pro, 14
  [414, 896, 3], // XS Max, 11 Pro Max
  [375, 812, 3], // X, XS, 11 Pro, 12 mini, 13 mini
  [414, 896, 2], // XR, 11
  [375, 667, 2], // 8, SE (2ª e 3ª geração)
];

async function png(svg, file, size) {
  let img = sharp(Buffer.from(svg));
  if (size) img = img.resize(size, size);
  await mkdir(dirname(file), { recursive: true });
  await img.flatten({ background: COR.floresta }).png({ compressionLevel: 9 }).toFile(file);
}

async function main() {
  const marca = join(ROOT, 'www', 'marca');
  const icons = join(ROOT, 'www', 'icons');
  await mkdir(marca, { recursive: true });
  await mkdir(join(icons, 'abertura'), { recursive: true });

  // SVGs da marca
  await writeFile(join(marca, 'icone-app.svg'), iconeApp());
  await writeFile(join(marca, 'simbolo.svg'), simboloArredondado());
  await writeFile(join(marca, 'simbolo-mono.svg'), simboloMono());
  await writeFile(join(marca, 'logo-horizontal.svg'), logoHorizontal());
  await writeFile(join(marca, 'logo-horizontal-escuro.svg'), logoHorizontal({ escuro: true }));
  await writeFile(join(icons, 'favicon.svg'), simboloArredondado(64));

  // PNGs do ícone
  const icone = iconeApp(1024);
  await png(icone, join(marca, 'icone-app-1024.png'));
  await png(icone, join(icons, 'apple-touch-icon.png'), 180);
  await png(icone, join(icons, 'icon-192.png'), 192);
  await png(icone, join(icons, 'icon-512.png'), 512);
  await png(icone, join(icons, 'icon-maskable-512.png'), 512); // o símbolo já fica dentro da área segura
  const fav = await sharp(Buffer.from(simboloArredondado(512))).resize(64, 64).png().toBuffer();
  await sharp(fav).toFile(join(icons, 'favicon-64.png'));

  // Telas de abertura
  for (const [w, h, dpr] of TELAS_IPHONE) {
    const W = w * dpr, H = h * dpr;
    await png(telaAbertura(W, H), join(icons, 'abertura', `abertura-${W}x${H}.png`));
  }

  // Trecho do <head> com as telas de abertura (para colar no index.html se a lista mudar)
  const links = TELAS_IPHONE.map(([w, h, dpr]) =>
    `  <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" href="icons/abertura/abertura-${w * dpr}x${h * dpr}.png">`).join('\n');
  await writeFile(join(marca, 'telas-de-abertura.html.txt'), `${links}\n`);
  console.log('Marca gerada em www/marca e www/icons.');
}

main().catch((err) => { console.error(err); process.exit(1); });
