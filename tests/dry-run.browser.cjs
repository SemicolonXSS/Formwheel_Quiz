const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
(async()=>{
 const server = http.createServer((req,res)=>{
  const file = path.resolve(root, '.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  let content;try{content=fs.readFileSync(file);}catch{res.writeHead(404).end();return;}
  res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css':'text/plain');res.end(content);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try {
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 for (const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:800}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.__dbAccess=0;window.firebase={apps:[],initializeApp(){},database(){return {ref(){window.__dbAccess++;throw Error('dry run must not touch database')}}},auth(){return {onAuthStateChanged(){window.__dbAccess++;throw Error('dry run must not authenticate')}}}}});
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  await page.goto(origin+'/index.html');
  await page.click('#pickHost');
  await page.locator('.qtext-input').first().fill('');
  await page.click('#dryRunBtn');
  await page.getByText('모든 문제와 보기 4개, 정답을 채워주세요.').waitFor();
  await page.locator('.qtext-input').first().fill('수도?');
  await page.click('#dryRunBtn');
  await page.locator('.choice-btn').nth(1).click();
  await page.getByText('정답이에요!').waitFor();
  await page.click('#dryNext');
  await page.locator('.choice-btn').nth(0).click();
  await page.getByText('아쉬워요').waitFor();
  await page.click('#dryNext');
  await page.locator('.choice-btn').nth(1).click(); await page.click('#dryNext');
  await page.locator('.choice-btn').nth(1).click(); await page.click('#dryNext');
  await page.getByText('테스트 결과').waitFor();
  await page.getByText(/3 \/ 4 정답/).waitFor();
  await page.click('#dryAgain');
  await page.getByText('수도?').waitFor();
  await page.click('#dryExit'); assert.equal(await page.locator('.qtext-input').first().inputValue(),'수도?');
  assert.equal(await page.evaluate(()=>window.__dbAccess),0);assert.deepEqual(errors,[]);
  await page.close();console.log('PASS dry-run workflow '+width+'px · zero Firebase calls');
 }
 }finally{await browser?.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
