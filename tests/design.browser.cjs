const {chromium}=require('playwright'), assert=require('node:assert/strict'), http=require('node:http'), fs=require('node:fs'), path=require('node:path');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{let file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(file===root)file=path.join(root,'index.html');if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}try{res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});for(const width of [320,390,1280]){const ctx=await browser.newContext({viewport:{width,height:900}});const page=await ctx.newPage();await ctx.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
await page.addInitScript(()=>{window.__dbAccess=0;window.firebase={apps:[],initializeApp(){},database(){return {ref(){window.__dbAccess++;throw Error('isolated local test')}}},auth(){return {onAuthStateChanged(){window.__dbAccess++;throw Error('isolated local test')}}}}});
await page.goto(origin+'/index.html?utm_source=chatgpt');
await page.locator("main").first().waitFor({state:'visible'});
await page.locator("#pickHost").first().waitFor({state:'visible'});await page.locator("#pickJoin").first().waitFor({state:'visible'});
assert.equal(await page.evaluate(()=>{const s=[...document.styleSheets].find(s=>s.href?.includes('design-refresh.css'));return Boolean(s&&s.cssRules.length)}),true,'new design stylesheet failed to load');

assert.equal(await page.locator('#pickHost').evaluate(e=>e.tagName),'BUTTON');assert.equal(await page.locator('#pickJoin').evaluate(e=>e.tagName),'BUTTON');
assert.ok(await page.locator('#pickHost').evaluate(e=>e.getBoundingClientRect().height)>=100);
const metrics=await page.evaluate(()=>{const sheet=[...document.styleSheets].find(s=>s.href?.includes('design-refresh.css'));const after=document.documentElement.scrollWidth;sheet.disabled=true;const before=document.documentElement.scrollWidth;sheet.disabled=false;return {after,before,width:innerWidth};});
assert.ok(metrics.after<=Math.max(metrics.before,metrics.width)+1,'new design must not increase horizontal overflow '+JSON.stringify(metrics));
await page.locator('#pickHost').focus();await page.keyboard.press('Enter'); await page.locator('#dryRunBtn').waitFor(); await page.click('#dryRunBtn'); await page.locator('.choice-btn').first().waitFor();
await ctx.close();console.log('PASS actual index entry '+width+'px; design loaded, primary controls reachable, local-only interaction, no additional overflow');}}finally{await browser?.close();await new Promise(r=>server.close(r))}})().catch(e=>{console.error(e);process.exitCode=1});
