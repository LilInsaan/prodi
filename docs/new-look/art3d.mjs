// Packs the Blender pieces (winter.py) as WebP into source/crm-page/mod-xmas-art3d.js. Needs web-up.sh running: PORT=.. node art3d.mjs <folder with x/> <drive.mjs> <out>
import fs from 'node:fs';
const [dir, drive, out] = process.argv.slice(2), { ev, close } = await import(drive);
const pack = async (file, w, h) => ev(`(async()=>{const i=new Image();i.src='data:image/png;base64,${fs.readFileSync(dir + '/' + file).toString('base64')}';await i.decode();const c=document.createElement('canvas');c.width=${w};c.height=${h};const g=c.getContext('2d');g.imageSmoothingQuality='high';${file.startsWith('strip') ? "g.filter='brightness(1.14) saturate(1.1)';" : ''}g.drawImage(i,0,0,${w},${h});return c.toDataURL('image/webp',0.86)})()`);
const items = [...[0, 1, 2].map((i) => ['crystal' + i, `strip${i}.png`, 1536, 64]), ...[0, 1, 2, 3, 4, 5].map((i) => ['bauble' + i, `b${i}.png`, 78, 99]), ['drift', 'drift.png', 1600, 64]];
const rows = []; for (const [name, file, w, h] of items) rows.push(`  ${name}: { w: ${w}, h: ${h}, src: ${JSON.stringify(await pack(file, w, h))} },`);
fs.writeFileSync(out, '// Christmas art modelled and rendered in Blender (docs/new-look/winter.py), packed by docs/new-look/art3d.mjs. Generated: snow crystals (24 frames\n// of half a turn each), glass baubles and one seamless length of snowbank.\nObject.assign(prodiXmasArt, {\n' + rows.join('\n') + '\n});\n');
console.log(fs.statSync(out).size); close(); process.exit(0);
