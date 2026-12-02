import assert from "node:assert/strict";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { startServer } from "./serve-site.mjs";

const local = process.env.SITE_TEST_URL ? null : await startServer();
const base = new URL(process.env.SITE_TEST_URL || local.url).origin;
const captureDir = process.env.SITE_EVIDENCE_DIR;
if (captureDir) await mkdir(captureDir, { recursive: true });
const launch = {
  headless: true,
  args: ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-timer-throttling"],
};
if (process.env.SITE_CHROME_CHANNEL) launch.channel = process.env.SITE_CHROME_CHANNEL;
const browser = await chromium.launch(launch);
const timeout = 60_000;
let passed = 0;
const pass = name => { passed++; console.log("PASS", name); };
const wait = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout });
const shot = async (page, id, index) => {
  await page.evaluate(id => document.getElementById(id).scrollIntoView({ block:"start", behavior:"instant" }), id);
  await wait(page, ([id,n]) => {
    const r=document.getElementById(id).getBoundingClientRect();
    return Math.abs(Number(document.querySelector("#atlasStage").dataset.progress)-n)<.16
      && r.top>=-1 && r.top<innerHeight;
  }, [id,index]);
};
const state = (page, name) => wait(page, name => document.querySelector("#atlasStage").dataset.workflow === name, name);
const canvasState = (page, key, value) => wait(page, ([key,value]) => document.querySelector("#atlasCanvas").dataset[key] === value, [key,value]);
const width = async page => {
  // A remote stylesheet can arrive after DOMContentLoaded, before the first paint.
  await page.waitForLoadState("load", { timeout });
  await page.evaluate(()=>document.fonts.ready);
  const size = await page.evaluate(() => {
    const scroll=document.documentElement.scrollWidth;
    const overflow=scroll>innerWidth+1?[...document.querySelectorAll("body *")].filter(el=>{
      const r=el.getBoundingClientRect();
      return r.right>innerWidth+1&&!el.closest(".table-wrap,pre");
    }).slice(0,8).map(el=>({tag:el.tagName,class:typeof el.className==="string"?el.className:"",right:Math.round(el.getBoundingClientRect().right)})):[];
    return {width:innerWidth,scroll,overflow};
  });
  assert(size.scroll <= size.width + 1, JSON.stringify(size));
};
const ready = async page => {
  await wait(page, () => document.querySelector("#atlasStage").dataset.mode === "3d");
  await wait(page, () => document.querySelector("#atlasCanvas").dataset.revision === "181");
  await wait(page, () => document.querySelector("#atlasStage").dataset.intro === "done");
};
async function capture(page, name, scene = false) {
  if (!captureDir) return;
  await page.screenshot({ path:join(captureDir,name+".png") });
  if (scene) await page.locator("#atlasViewport").screenshot({ path:join(captureDir,name+"-scene.png") });
}
async function navigate(page, pathname="/") {
  const response = await page.goto(base+pathname,{ waitUntil:"domcontentloaded", timeout });
  assert(response?.ok(), pathname+" did not load");
}
async function ok(pathname) {
  const response = await fetch(base+pathname);
  assert(response.ok, pathname+" returned "+response.status);
  return response;
}

try {
  const page = await browser.newPage({ viewport:{width:1440,height:900}, deviceScaleFactor:1 });
  page.setDefaultTimeout(timeout);
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("response",r=>{if(r.url().startsWith(base+"/")&&r.status()>=400)errors.push(r.status()+" "+r.url());});
  await navigate(page);
  await ready(page);
  assert.match(await page.locator("h1").innerText(), /production/);
  assert.equal(await page.locator("#atlasStill").isVisible(),false);
  const budget = await page.locator("#atlasCanvas").evaluate(c=>({
    calls:Number(c.dataset.drawCalls), triangles:Number(c.dataset.triangles), pixels:c.width*c.height,
  }));
  assert(budget.calls > 0 && budget.calls < 150, JSON.stringify(budget));
  assert(budget.triangles > 0 && budget.triangles < 100_000, JSON.stringify(budget));
  assert(budget.pixels <= 1_460_000, JSON.stringify(budget));
  console.log("RENDER", JSON.stringify(budget));
  await width(page);
  await capture(page,"desktop-overview",true);
  pass("Live Three.js overview, render budget and desktop layout");

  // Hit the document station through the real canvas raycaster, not just tabs.
  const sceneRect=await page.locator("#atlasCanvas").boundingBox();
  let hit=null;
  for (const [x,y] of [[.43,.36],[.43,.34],[.47,.36],[.39,.40],[.48,.43],[.36,.37]]) {
    const point={x:sceneRect.x+x*sceneRect.width,y:sceneRect.y+y*sceneRect.height};
    await page.mouse.move(point.x,point.y);
    if(await page.locator("#atlasCanvas").getAttribute("data-hover-shot")==="1"){hit=point;break;}
  }
  assert(hit,"Document station must be pickable in the real 3D overview");
  await page.mouse.click(hit.x,hit.y);
  await wait(page,()=>document.querySelector("#sceneName").textContent==="Documents");
  assert.equal(new URL(page.url()).hash,"#step-01");
  await shot(page,"step-01",1);
  await wait(page,()=>Math.abs(Number(document.querySelector("#atlasCanvas").dataset.tokenX)+3.75)<.2);
  await capture(page,"desktop-documents",true);
  await page.locator('[data-shot="2"]').click();
  await shot(page,"step-02",2);
  await wait(page,()=>Math.abs(Number(document.querySelector("#atlasCanvas").dataset.tokenX)-3.75)<.2);
  await capture(page,"desktop-context",true);
  pass("Real 3D picking, accessible route links, camera and record movement");

  await shot(page,"step-04",3);
  await state(page,"waiting");
  assert(await page.locator("#approveDemo").isVisible());
  assert(await page.locator("#rejectDemo").isVisible());
  await canvasState(page,"gateAngle","0.000");
  await canvasState(page,"delivered","false");
  await page.waitForTimeout(450);
  assert.equal(await page.locator("#atlasStage").getAttribute("data-workflow"),"waiting");
  await capture(page,"desktop-gate",true);
  await page.locator("#rejectDemo").click();
  await state(page,"rejected");
  await canvasState(page,"gateAngle","0.000");
  await canvasState(page,"delivered","false");
  assert.match(await page.locator("#demoStatus").innerText(),/Pending.*Nothing was applied/);
  assert.match(await page.locator("#sceneDetail").innerText(),/R-021 Pending/);
  await capture(page,"desktop-rejected");
  pass("Human rejection keeps gate closed and record Pending");

  await page.locator("#runDemo").click();
  await state(page,"waiting");
  await page.locator("#runDemo").click();
  await state(page,"idle");
  assert.equal(await page.locator("#demoChoices").isVisible(),false);
  await page.locator("#runDemo").click();
  await state(page,"waiting");
  await page.locator("#approveDemo").click();
  await state(page,"reviewed");
  await canvasState(page,"delivered","true");
  await wait(page,()=>Number(document.querySelector("#atlasCanvas").dataset.gateAngle)>1.55);
  assert.match(await page.locator("#demoStatus").innerText(),/Reviewed/);
  await capture(page,"desktop-gate-open",true);
  await page.getByRole("link",{name:"Follow the result"}).click();
  await wait(page,()=> {
    const r=document.getElementById("step-03").getBoundingClientRect();
    return r.top>=0&&r.top<innerHeight&&document.querySelector("#sceneName").textContent==="Production";
  });
  await wait(page,()=>Math.abs(Number(document.querySelector("#atlasCanvas").dataset.tokenX)+3.75)<.2 && document.querySelector("#atlasCanvas").dataset.delivered==="true");
  assert.match(await page.locator("#sceneDetail").innerText(),/R-021 Reviewed/);
  const bounds = await page.locator("#atlasStage").evaluate(el=>({top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom,nav:document.querySelector(".nav").getBoundingClientRect().bottom,height:innerHeight}));
  assert(bounds.top >= bounds.nav-2 && bounds.bottom <= bounds.height+2,JSON.stringify(bounds));
  await capture(page,"desktop-production-reviewed",true);
  pass("Replay, cancel, explicit approval and production delivery; final pinned stage");

  await page.locator("#motionToggle").click();
  assert.equal(await page.locator("body").getAttribute("data-motion"),"off");
  await page.waitForTimeout(500);
  const frames = Number(await page.locator("#atlasCanvas").getAttribute("data-frames"));
  await page.waitForTimeout(500);
  assert(Number(await page.locator("#atlasCanvas").getAttribute("data-frames"))-frames<=2);
  assert.deepEqual(errors,[]);
  pass("Pause motion stops idle rendering; no JavaScript errors");

  // Capture a pending production still separately from the approved result.
  if (captureDir) {
    await navigate(page);
    await ready(page);
    await shot(page,"step-03",4);
    await capture(page,"desktop-production-pending",true);
  }
  await page.close();

  const mobile = await browser.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:1, isMobile:true, hasTouch:true });
  mobile.setDefaultTimeout(timeout);
  await navigate(mobile);
  await ready(mobile);
  await width(mobile);
  const order = await mobile.evaluate(()=>document.querySelector("h1").getBoundingClientRect().top < document.querySelector("#atlasStage").getBoundingClientRect().top);
  assert(order,"Mobile headline must come before the scene");
  await capture(mobile,"mobile-overview");
  await shot(mobile,"step-04",3);
  await state(mobile,"waiting");
  await mobile.locator("#rejectDemo").click();
  await state(mobile,"rejected");
  await mobile.locator("#runDemo").click();
  await state(mobile,"waiting");
  await capture(mobile,"mobile-gate");
  await mobile.locator("#approveDemo").click();
  await state(mobile,"reviewed");
  await canvasState(mobile,"delivered","true");
  const receiptBounds=await mobile.evaluate(()=>{const r=document.querySelector("#demoStatus").getBoundingClientRect();return {top:r.top,bottom:r.bottom,stage:document.querySelector("#atlasStage").getBoundingClientRect().bottom,height:innerHeight};});
  assert(receiptBounds.top>=receiptBounds.stage-1&&receiptBounds.bottom<=receiptBounds.height+1,JSON.stringify(receiptBounds));
  await mobile.setViewportSize({width:320,height:700});
  await shot(mobile,"home",0);
  await width(mobile);
  pass("Mobile 390px and 320px, touch layout, both decision paths");
  await mobile.close();

  const reduced = await browser.newPage({ viewport:{width:1280,height:800}, reducedMotion:"reduce" });
  reduced.setDefaultTimeout(timeout);
  await navigate(reduced,"/#step-04");
  await ready(reduced);
  await shot(reduced,"step-04",3);
  await state(reduced,"waiting");
  assert.equal(await reduced.locator("#motionToggle").innerText(),"Resume motion");
  assert.equal(await reduced.locator("body").getAttribute("data-motion"),"off");
  await reduced.locator("#approveDemo").click();
  await state(reduced,"reviewed");
  await canvasState(reduced,"delivered","true");
  pass("Reduced motion uses still camera poses and instant decision states");
  await reduced.close();

  const fallback = await browser.newPage({ viewport:{width:1280,height:800} });
  fallback.setDefaultTimeout(timeout);
  await fallback.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type==="webgl2" ? null : original.call(this,type,...args);
    };
  });
  await navigate(fallback);
  await wait(fallback,()=>!document.querySelector("#runDemo").hidden);
  assert.equal(await fallback.locator("#atlasStage").getAttribute("data-mode"),"still");
  await wait(fallback,()=>document.querySelector("#atlasStill").complete&&document.querySelector("#atlasStill").naturalWidth>0);
  await shot(fallback,"step-04",3);
  await state(fallback,"waiting");
  await fallback.locator("#approveDemo").click();
  await state(fallback,"reviewed");
  await wait(fallback,()=>document.querySelector("#atlasStill").src.endsWith("atlas-approval-open.webp")&&document.querySelector("#atlasStill").complete&&document.querySelector("#atlasStill").naturalWidth>0);
  pass("No WebGL: real still assets and usable approval workflow");
  await fallback.close();

  const noJs = await browser.newContext({ javaScriptEnabled:false, viewport:{width:1280,height:800} });
  const plain = await noJs.newPage();
  await navigate(plain);
  assert(await plain.locator("h1").isVisible());
  assert(await plain.locator("#atlasStill").isVisible());
  assert.equal(await plain.locator("#atlasCanvas").isVisible(),false);
  assert.equal(await plain.locator("#runDemo").isVisible(),false);
  assert(await plain.locator('noscript').count());
  pass("Disabled JavaScript leaves readable content and static atlas");
  await noJs.close();

  const entries = await readdir(new URL("../writing/",import.meta.url),{withFileTypes:true});
  const writing = ["/writing/",...entries.filter(e=>e.isDirectory()).map(e=>"/writing/"+e.name+"/")];
  for (const pathname of writing) {
    const html = await (await ok(pathname)).text();
    assert(html.includes('/assets/site.css'),pathname+" missing shared theme");
  }
  for (const pathname of ["/trending/privacy/","/fukuoka-trip/","/okinawa-trip/","/writing/oil-motion-without-api-key/demo/explainer.html","/assets/atlas-mark.svg","/assets/fonts/manrope-latin.woff2"]) await ok(pathname);
  for (const name of ["atlas-still","atlas-documents","atlas-context","atlas-approval","atlas-production","atlas-approval-open","atlas-production-reviewed"]) await ok("/assets/world/"+name+".webp");
  pass("All published writing, travel, privacy and experiment routes preserved");

  const reader = await browser.newPage({ viewport:{width:390,height:844}, reducedMotion:"reduce",deviceScaleFactor:1 });
  reader.setDefaultTimeout(timeout);
  await reader.route("**/assets/site.css", async route=>{
    await new Promise(resolve=>setTimeout(resolve,500));
    await route.continue();
  },{times:1});
  await navigate(reader,"/writing/");
  assert(await reader.locator(".post-list li").count()>=writing.length-1);
  await width(reader);
  await capture(reader,"mobile-writing");
  await navigate(reader,"/writing/docling-table-claims/");
  assert(await reader.locator("article h1").isVisible());
  await width(reader);
  await reader.evaluate(()=>{
    const p=document.createElement("p"),code=document.createElement("code");
    code.textContent="PdfPipelineOptions().do_table_structure".repeat(3);
    p.id="wrap-test";p.append(code);document.querySelector("article").append(p);
  });
  await width(reader);
  await reader.evaluate(()=>document.getElementById("wrap-test").remove());
  await capture(reader,"mobile-article");
  await navigate(reader,"/trending/");
  await wait(reader,()=>document.querySelectorAll(".repo__name").length>0);
  await width(reader);
  for (const period of ["daily","monthly","weekly"]) {
    await reader.locator('[data-since="'+period+'"]').click();
    assert.equal(await reader.locator('[data-since="'+period+'"]').getAttribute("aria-pressed"),"true");
    assert(await reader.locator(".repo__name").count()>0);
  }
  const save = reader.locator(".repo__save").first();
  const saveId = await save.getAttribute("data-id");
  const before = await save.getAttribute("aria-pressed");
  await save.click();
  await wait(reader,([id,before])=>[...document.querySelectorAll(".repo__save")].filter(e=>e.dataset.id===id).every(e=>e.getAttribute("aria-pressed")!==before),[saveId,before]);
  await reader.reload({waitUntil:"domcontentloaded"});
  await wait(reader,([id,before])=>[...document.querySelectorAll(".repo__save")].some(e=>e.dataset.id===id&&e.getAttribute("aria-pressed")!==before),[saveId,before]);
  await capture(reader,"mobile-trending");
  await reader.setViewportSize({width:320,height:700});
  for (const period of ["daily","monthly","weekly"]) {
    await reader.locator('[data-since="'+period+'"]').click();
    await width(reader);
  }
  pass("Writing and Trending rendering, 320px layout, time ranges and save persistence on mobile");
  await reader.close();
  console.log("ACCEPTANCE", passed+" checks passed",base);
} finally {
  await browser.close();
  if (local) await new Promise(resolve=>local.server.close(resolve));
}
