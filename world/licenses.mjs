import { readFile, writeFile } from 'node:fs/promises';

const sections = ['DASURA 2047 — THIRD-PARTY NOTICES\n\nScene geometry, custom Blender assets and synthesized ambience were authored for this project, with the following source exceptions. The drone derives from David’s existing assembly. The character head derives from the MakeHuman base mesh and male-young shape target described below, with custom proportional shaping, hair, materials, clothing and rig. The character is an authored approximation, not a scan of David. Vehicle and clothing brands remain their owners’ trademarks.'];
sections.push(`MakeHuman anatomical head topology and shape target\nMakeHuman Team / MakeHuman Community\nBundled base mesh and targets: CC0 1.0 Universal.\nSource: https://github.com/makehumancommunity/makehuman\nLicense: https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md\nCC0: https://creativecommons.org/publicdomain/zero/1.0/\nThe application source license is separate from the CC0 graphical assets. No MakeHuman application code is bundled.\n${await readFile(new URL('./art/vendor/makehuman/LICENSE.ASSETS.md',import.meta.url),'utf8')}
Source file URLs and SHA-256 hashes:
${await readFile(new URL('./art/vendor/makehuman/sources.json',import.meta.url),'utf8')}`);
for (const name of ['three', '@dimforge/rapier3d-compat']) {
  const pkg=JSON.parse(await readFile(new URL(`./node_modules/${name}/package.json`,import.meta.url),'utf8'));
  const license=await readFile(new URL(`./node_modules/${name}/LICENSE`,import.meta.url),'utf8');
  sections.push(`${name} ${pkg.version}\n${license}`);
}
const font=JSON.parse(await readFile(new URL('./src/fonts/helvetiker_regular.typeface.json',import.meta.url),'utf8'));
sections.push('Cyberpunk City, Future Noir, and Endless Cyber Runner by Eric Matyas, soundimage.org. CC BY 4.0: https://creativecommons.org/licenses/by/4.0/ . Sources: https://opengameart.org/content/cyberpunk-city-looping ; https://opengameart.org/content/future-noir-looping ; https://opengameart.org/content/endless-cyber-runner-looping . Changes: loudness normalization, brief fade-in, MP3 encoding. Full credits: music-credits.html.');
sections.push(`Helvetiker display font (distributed with Three.js)\n${font.original_font_information.license_description}`);
for (const file of ['Inter-LICENSE.txt','SpaceGrotesk-OFL.txt']) sections.push(await readFile(new URL('../assets/fonts/'+file,import.meta.url),'utf8'));
await writeFile(new URL('../2047/THIRD-PARTY-NOTICES.txt',import.meta.url),sections.join('\n\n---\n\n'));
