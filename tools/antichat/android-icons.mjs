// Draws the Android launcher icons from the iPhone icon's sources
// (ios/AntiChat/AppIcon.icon: background.png + mark.svg), so both phones show
// the same icon. Run after the iPhone icon changes:
//   node tools/antichat/android-icons.mjs
import {Resvg} from '@resvg/resvg-js';
import {readFileSync, writeFileSync, rmSync, existsSync} from 'node:fs';
import {join} from 'node:path';

const root = new URL('../..', import.meta.url).pathname;
const src = join(root, 'ios/AntiChat/AppIcon.icon/Assets');
const res = join(root, 'android/app/src/main/res');
const bg = 'data:image/png;base64,' + readFileSync(join(src, 'background.png')).toString('base64');
const markSvg = readFileSync(join(src, 'mark.svg'), 'utf8');
// Inner content of mark.svg (defs + path), drawn in a 1024 box.
const mark = markSvg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

// Frosted white mark with the iPhone icon's soft neutral shadow.
const markLayer = (opacity = 0.93) => `
  <filter id="sh" x="-20%" y="-20%" width="140%" height="140%">
    <feDropShadow dx="0" dy="10" stdDeviation="18" flood-color="#5a4a40" flood-opacity="0.28"/>
  </filter>
  <g filter="url(#sh)" opacity="${opacity}">${mark}</g>`;

const render = (svg, px, out) => {
  const png = new Resvg(svg, {fitTo: {mode: 'width', value: px}}).render().asPng();
  writeFileSync(out, png);
};

// Adaptive layers are 108dp; the launcher shows the middle 72dp, so the
// 1024 artwork maps onto that middle part: a 1536 canvas with 256 margin.
const fg = `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1536" viewBox="-256 -256 1536 1536">${markLayer()}</svg>`;
const back = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1536" height="1536" viewBox="-256 -256 1536 1536"><image x="-256" y="-256" width="1536" height="1536" preserveAspectRatio="xMidYMid slice" xlink:href="${bg}"/></svg>`;
const mono = `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1536" viewBox="-256 -256 1536 1536">${mark}</svg>`;
// Legacy (Android 7): full square and round icons with the same picture.
const legacy = round => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs><clipPath id="c">${round ? '<circle cx="512" cy="512" r="512"/>' : '<rect width="1024" height="1024" rx="180"/>'}</clipPath></defs>
  <g clip-path="url(#c)"><image width="1024" height="1024" xlink:href="${bg}"/>
  <g transform="translate(512 512) scale(1.05) translate(-512 -512)">${markLayer()}</g></g></svg>`;

const densities = {mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4};
for (const [d, k] of Object.entries(densities)) {
  const dir = join(res, `mipmap-${d}`);
  render(fg, 108 * k, join(dir, 'ic_launcher_foreground.png'));
  render(back, 108 * k, join(dir, 'ic_launcher_background.png'));
  render(mono, 108 * k, join(dir, 'ic_launcher_monochrome.png'));
  render(legacy(false), 48 * k, join(dir, 'ic_launcher.png'));
  render(legacy(true), 48 * k, join(dir, 'ic_launcher_round.png'));
}
// The adaptive icon points at the bitmaps above, not the old vector drawables.
for (const f of ['ic_launcher_foreground.xml', 'ic_launcher_monochrome.xml']) {
  const p = join(res, 'drawable', f);
  if (existsSync(p)) rmSync(p);
}
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
`;
for (const f of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  writeFileSync(join(res, 'mipmap-anydpi-v26', f), adaptive);
}
console.log('android icons written');
