// 게임 첫 화면 로고(index.html #title과 같은 모양)를 투명 PNG로, 순차 등장용 낱말별 PNG(_what, _if, _wars)도 같이: node tools/showreel/logo.mjs <출력.png>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 500, height: 300 }, deviceScaleFactor: 4 });
await p.setContent(`<style>body{margin:0;background:transparent}#t{position:absolute;left:20px;top:20px;white-space:nowrap;font:900 80px/.86 Inter;letter-spacing:-.045em;color:#1c1c1f;padding:30px 20px 20px 14px;-webkit-text-stroke:9px #f4f0e6;paint-order:stroke fill}
.l{display:block;width:max-content}.a{margin-left:8px}.a em{font-style:normal;display:inline-block;font-size:56px;transform:rotate(-12deg) translateY(-14px);margin-left:6px;color:#cc4a05}.b{margin-left:70px;font-size:104px;transform:rotate(-2deg);color:#cc4a05}</style>
<div id="t"><span class="l a">What<em>If</em></span><span class="l b">Wars</span></div>`);
const out = process.argv[2]; await p.screenshot({ path: out, omitBackground: true });
for (const [id, css] of [['what', '.a em,.b{visibility:hidden}'], ['if', '.a,.b{visibility:hidden}.a em{visibility:visible}'], ['wars', '.a,.a em{visibility:hidden}']]) {
  const st = await p.addStyleTag({ content: css }); await p.screenshot({ path: out.replace('.png', `_${id}.png`), omitBackground: true }); await st.evaluate((e) => e.remove());
}
await b.close();
