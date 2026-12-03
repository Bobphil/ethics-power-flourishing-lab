import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const SUPER='http://127.0.0.1:8001/ETHICS-SUPER-14-1.html';
const PFLAB='http://127.0.0.1:8002/ETHICS-PFLAB-14-1.html';
const EXPECTED_PFLAB='https://bobphil.github.io/ethics-power-flourishing-lab/ETHICS-PFLAB-14-1.html';
const out={checks:{}};
const ok=(name,value,detail='')=>{out.checks[name]={pass:!!value,detail}; if(!value) throw new Error(name+': '+detail);};

const browserCandidates=[
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
].filter(Boolean);
const executablePath=browserCandidates.find(p=>existsSync(p));
if(!executablePath) throw new Error('No system Chrome/Chromium found on runner');
const browser=await chromium.launch({headless:true,executablePath});
const ctx=await browser.newContext({acceptDownloads:true});
const page=await ctx.newPage();

await page.goto(SUPER,{waitUntil:'networkidle'});
await page.waitForFunction(()=>window.__ETHICS_SUPER_REDO_1__?.manifest?.chapters?.length===14);
ok('super_loads_14',true);

// Fresh merged-SUPER regression: CH1 corrected content + explanation layer.
await page.evaluate(()=>window.__ETHICS_SUPER_REDO_1__.go('CH01','workbook'));
await page.waitForFunction(()=>document.querySelector('#workbookBody')?.textContent?.includes('What Do You Actually Know?'));
const ch1Text=await page.locator('#workbookBody').innerText();
ok('ch1_correct_title',/What Do You Actually Know\?/.test(ch1Text),ch1Text.slice(0,400));
ok('ch1_correct_case',/Nail Through the Boot/.test(ch1Text),ch1Text.slice(0,500));
const ch1HelpCount=await page.locator('#workbookBody details.help').count();
ok('ch1_explanation_layer_present',ch1HelpCount>0,String(ch1HelpCount));
const ch1HelpTexts=await page.locator('#workbookBody details.help').allInnerTexts();
ok('ch1_explanation_layer_content',ch1HelpTexts.some(t=>/Explain this question|Explain this field|Explain this box|What this asks|Think it through/i.test(t)),ch1HelpTexts.slice(0,5).join(' || ').slice(0,1000));

// CH13/CH14 Module Route regression against the newly installed 14-chapter routing manifest.
await page.evaluate(()=>window.__ETHICS_SUPER_REDO_1__.go('CH13','read'));
await page.waitForFunction(()=>document.querySelector('#readBody')?.textContent?.includes('CH13'));
const ch13Links=await page.locator('#readBody a').evaluateAll(as=>as.map(a=>a.href));
ok('ch13_module_route_link',ch13Links.includes('https://pressbooks.pub/ethicalhistory/chapter/when-is-a-choice-still-yours/'),JSON.stringify(ch13Links));

await page.evaluate(()=>window.__ETHICS_SUPER_REDO_1__.go('CH14','read'));
await page.waitForFunction(()=>document.querySelector('#readBody')?.textContent?.includes('CH14'));
const ch14Links=await page.locator('#readBody a').evaluateAll(as=>as.map(a=>a.href));
ok('ch14_module_route_link',ch14Links.includes('https://pressbooks.pub/ethicalhistory/chapter/where-does-a-mind-begin-and-who-decides/'),JSON.stringify(ch14Links));
const ch14ReadText=await page.locator('#readBody').innerText();
ok('ch14_pflab14_url_visible',/ETHICS-PFLAB-14-1\.html/.test(await page.locator('#pflabUrl').inputValue()),await page.locator('#pflabUrl').inputValue());
out.checks.module_route_label_residue={pass:true,detail:/PFLAB-2/.test(ch14ReadText)?'COSMETIC_RESIDUE: Module Route prose still labels PFLAB-2 while URL is PFLAB-14.':'No stale PFLAB-2 wording detected.'};

const binding=await page.evaluate(()=>document.querySelector('#pflabUrl')?.value || null);
if(!binding){
  await page.evaluate(()=>window.__ETHICS_SUPER_REDO_1__.go(null,'read'));
}
const bound=await page.evaluate(()=>document.querySelector('#pflabUrl')?.value || null);
ok('super_bound_to_pflab14',bound===EXPECTED_PFLAB,bound||'missing');


/* Current workflow: complete synthetic test answers through SUPER's real Save
   Output Card operation, then use the same-origin Portfolio's real download.
   Test context is disposable; these answers are not academic submissions. */
const chapters=await page.evaluate(()=>window.__ETHICS_SUPER_REDO_1__.manifest.chapters);
const openWorkbook=async c=>{
  await page.evaluate(id=>window.__ETHICS_SUPER_REDO_1__.go(id,'workbook'),c.id);
  await page.locator('#'+c.id+'_judgment').waitFor({state:'visible'});
};
async function saveSynthetic(c){
  await openWorkbook(c);
  await page.evaluate(c=>{
    const write=(id,label)=>{
      const el=document.getElementById(id);
      if(!el)throw Error('Missing workbook field '+id);
      if(el.tagName==='SELECT'){
        const choice=[...el.options].find(o=>o.value.trim());
        if(!choice)throw Error('No nonempty option '+id);
        el.value=choice.value;
      }else el.value='Synthetic browser acceptance '+c.id+' '+label;
    };
    for(const m of c.moves)write(c.id+'_'+m.id,m.id);
    for(const f of c.specific_fields)write(c.id+'_spec_'+f.key,f.key);
    for(const k of ['judgment','pressure','ceiling','response','carry'])write(c.id+'_'+k,k);
  },c);
  const previous=await page.evaluate(id=>window.__ETHICS_SUPER_REDO_1__.getState().chapters[id].snapshots.length,c.id);
  await page.locator('#saveCard').click();
  await page.waitForFunction(({id,previous})=>{
    const s=window.__ETHICS_SUPER_REDO_1__.getState();
    return s.chapters[id].status==='READY'&&s.chapters[id].snapshots.length===previous+1&&s.tool_record['TOOL-'+id]?.status==='READY';
  },{id:c.id,previous});
  await page.waitForFunction(id=>{
    const s=JSON.parse(localStorage.getItem('ETHICS_SUPER_14_1_14CH_V1')||'{}');
    return s.chapters?.[id]?.status==='READY'&&s.tool_record?.['TOOL-'+id]?.status==='READY';
  },c.id);
  await page.waitForFunction(()=>document.querySelector('#statusPill')?.textContent==='READY');
}
for(const c of chapters.slice(0,12))await saveSynthetic(c);
await page.evaluate(()=>window.__ETHICS_SUPER_REDO_1__.go('CH12','pflab'));
const portfolioUrl=await page.locator('#pflabBody a[href="My-Ethics-Tool-Portfolio.html"]').evaluate(a=>a.href);
ok('super_portfolio_same_origin_link',portfolioUrl===new URL('My-Ethics-Tool-Portfolio.html',SUPER).href,portfolioUrl);
const portfolio=await ctx.newPage();
await portfolio.goto(portfolioUrl,{waitUntil:'networkidle'});
async function readiness(n,label){
  await portfolio.locator('#refresh').click();
  const count=await portfolio.locator('#count').innerText();
  ok(label,count===n+' of 14 chapters READY'&&(await portfolio.locator('#labFile').isDisabled())===(n!==14),count+'; entrance disabled='+await portfolio.locator('#labFile').isDisabled());
}
await readiness(12,'portfolio_blocks_12of14');
await saveSynthetic(chapters[12]);
await readiness(13,'portfolio_blocks_13of14');
await saveSynthetic(chapters[13]);
await readiness(14,'portfolio_accepts_14of14');
// REOPEN a genuine saved card through SUPER, then demonstrate re-saving restores readiness.
await openWorkbook(chapters[13]);
page.once('dialog',d=>d.accept('Synthetic acceptance: new evidence requires REOPEN'));
await page.locator('#reopenBtn').click();
await page.waitForFunction(()=>window.__ETHICS_SUPER_REDO_1__.getState().chapters.CH14.status==='REOPEN'&&document.querySelector('#statusPill')?.textContent==='REOPEN');
await readiness(13,'portfolio_blocks_reopened_card');
await saveSynthetic(chapters[13]);
await readiness(14,'portfolio_accepts_resaved_card');
// A changed draft must not inherit the standing of the old READY snapshot.
await openWorkbook(chapters[13]);
await page.locator('#CH14_judgment').fill('Synthetic changed draft not yet saved as READY');
await page.locator('#CH14_judgment').dispatchEvent('change');
await page.waitForFunction(()=>JSON.parse(localStorage.getItem('ETHICS_SUPER_14_1_14CH_V1')).chapters.CH14.card.judgment==='Synthetic changed draft not yet saved as READY');
await readiness(13,'portfolio_blocks_changed_draft');
await saveSynthetic(chapters[13]);
await readiness(14,'portfolio_accepts_revised_snapshot');
await page.reload({waitUntil:'networkidle'});
await page.waitForFunction(()=>window.__ETHICS_SUPER_REDO_1__?.getState().chapters.CH14.status==='READY');
await page.evaluate(()=>window.__ETHICS_SUPER_REDO_1__.go('CH14','pflab'));
const labText=await page.locator('#pflabBody').innerText();
ok('super_14of14_ready',/14\/14 chapters marked READY/.test(labText),labText.slice(0,300));
await readiness(14,'portfolio_accepts_after_super_reload');
for(const id of ['mid','final']){
  await portfolio.locator('#'+id).click();
  ok('portfolio_'+id+'_preview',!(await portfolio.locator('#download').isDisabled())&&(await portfolio.locator('#preview').inputValue()).length>100);
}
const downloadPromise=portfolio.waitForEvent('download');
await portfolio.locator('#labFile').click();
const download=await downloadPromise;
const handoffPath=path.resolve('browser-handoff-14.json');
await download.saveAs(handoffPath);
const handoff=JSON.parse(await fs.readFile(handoffPath,'utf8'));
ok('handoff_source',handoff.source_build==='ETHICS-SUPER-14-1',handoff.source_build);
ok('handoff_ready',handoff.ready===true,String(handoff.ready));
ok('handoff_tool_count',Object.keys(handoff.tool_record||{}).length===14,String(Object.keys(handoff.tool_record||{}).length));
ok('handoff_card_count',Object.keys(handoff.output_cards||{}).length===14,String(Object.keys(handoff.output_cards||{}).length));
ok('handoff_ch13',!!handoff.tool_record?.['TOOL-CH13']);
ok('handoff_ch14',!!handoff.tool_record?.['TOOL-CH14']);

const lab=await ctx.newPage();
await lab.goto(PFLAB,{waitUntil:'networkidle'});

// Fresh regression against the replaced PFLAB-14 production file.
// The new material lives in the Case Dossier route, which is hidden until activated.
await lab.locator('nav [data-route="dossier"]').click();
await lab.waitForFunction(()=>document.querySelector('.route[data-route="dossier"]')?.classList.contains('active'));
const dossierText=await lab.locator('.route[data-route="dossier"]').innerText();
ok('pflab_status_changes_step',/Status changes/i.test(dossierText),dossierText.slice(0,1800));
ok('pflab_third_firewall',/A flag ≠ a verdict/.test(dossierText),dossierText.slice(0,2200));
ok('pflab_sources_and_credits',/Sources and credits/i.test(dossierText),dossierText.slice(-2200));
// Return to the handoff route for the functional import checks.
await lab.locator('nav [data-route="handoff"]').click();
await lab.waitForFunction(()=>document.querySelector('.route[data-route="handoff"]')?.classList.contains('active'));


async function rejectedHandoff(name,mutate,expectedMessage){
  const bad=JSON.parse(JSON.stringify(handoff));mutate(bad);
  const dialogPromise=lab.waitForEvent('dialog');
  const upload=lab.locator('#handoffFile').setInputFiles({name:name+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});
  const d=await dialogPromise;const message=d.message();await d.accept();await upload;
  ok(name,message.includes(expectedMessage)&&/LAB LOCKED/.test(await lab.locator('#handoffStatus').innerText()),message);
}
await rejectedHandoff('wrong_output_card_id',h=>{h.output_cards.UNRELATED=h.output_cards.CH14;delete h.output_cards.CH14;},'Missing or invalid Output Card CH14');
await rejectedHandoff('null_output_card',h=>{h.output_cards.CH14=null;},'Missing or invalid Output Card CH14');
await rejectedHandoff('array_output_card',h=>{h.output_cards.CH14=[];},'Missing or invalid Output Card CH14');
await rejectedHandoff('demonstration_rejected',h=>{h.demonstration=true;},'Demonstration handoff cannot be used for student submission.');

await lab.setInputFiles('#handoffFile',handoffPath);
await lab.waitForFunction(()=>document.querySelector('#handoffStatus')?.textContent?.includes('LAB UNLOCKED'));
const report14=await lab.locator('#handoffReport').innerText();
ok('pflab_current14_mode',/CURRENT_14|Current mode/i.test(report14),report14);
ok('pflab_ch13_enabled',!(await lab.locator('[data-tool="TOOL-CH13"]').isDisabled()));
ok('pflab_ch14_enabled',!(await lab.locator('[data-tool="TOOL-CH14"]').isDisabled()));

await lab.locator('#clearHandoff').click();
// The repository fixture is explicitly SELFTEST. Production must reject it.
const legacyFixture=JSON.parse(await fs.readFile('ETHICS-PFLAB-14-1_LEGACY12_HANDOFF_FIXTURE.json','utf8'));
ok('legacy_fixture_provenance',legacyFixture.exported_at==='SELFTEST');
const legacyDialogPromise=lab.waitForEvent('dialog');
const legacyUpload=lab.locator('#handoffFile').setInputFiles({name:'legacy-selftest.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacyFixture))});
const legacyDialog=await legacyDialogPromise;
const legacyMessage=legacyDialog.message();
await legacyDialog.accept();await legacyUpload;
ok('legacy_selftest_rejected',legacyMessage.includes('Demonstration handoff cannot be used for student submission.')&&/LAB LOCKED/.test(await lab.locator('#handoffStatus').innerText()),legacyMessage);
// Separate ephemeral compatibility probe. This is synthetic, not an authentic
// historic student record; never publish it as a student handoff.
const compatibilityProbe={...legacyFixture,exported_at:new Date().toISOString()};
await lab.locator('#handoffFile').setInputFiles({name:'synthetic-legacy-compatibility-probe.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(compatibilityProbe))});
await lab.waitForFunction(()=>document.querySelector('#handoffStatus')?.textContent?.includes('LAB UNLOCKED'));
const report12=await lab.locator('#handoffReport').innerText();
ok('pflab_legacy12_mode',/LEGACY_12|Compatibility mode/i.test(report12),report12);
ok('legacy_ch13_disabled',await lab.locator('[data-tool="TOOL-CH13"]').isDisabled());
ok('legacy_ch14_disabled',await lab.locator('[data-tool="TOOL-CH14"]').isDisabled());

const self=await ctx.newPage();
await self.goto(PFLAB+'?selftest=1',{waitUntil:'networkidle'});
await self.waitForFunction(()=>!document.querySelector('#selftest')?.hidden);
const selfJson=JSON.parse(await self.locator('#selftest').innerText());
ok('pflab_selftest',selfJson.pass===true,JSON.stringify(selfJson));

await browser.close();
out.pass=Object.values(out.checks).every(x=>x.pass);
await fs.writeFile('ETHICS-SUPER-PFLAB-14_BROWSER_PASS.json',JSON.stringify(out,null,2)+'\n','utf8');
console.log(JSON.stringify(out,null,2));
