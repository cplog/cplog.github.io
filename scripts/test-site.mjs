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

  assert.equal(await page.locator("#atlasCanvas").getAttribute("data-projection"),"orthographic");
  const sceneRect=await page.locator("#atlasCanvas").boundingBox();
  let hit=null;
  for (const [x,y] of [[.43,.28],[.44,.32],[.50,.30],[.40,.35],[.47,.37]]) {
    const point={x:sceneRect.x+x*sceneRect.width,y:sceneRect.y+y*sceneRect.height};
    await page.mouse.move(point.x,point.y);
    if(await page.locator("#atlasCanvas").getAttribute("data-hover-shot")==="1"){hit=point;break;}
  }
  assert(hit,"Document station must be pickable in the real 3D overview");
  const initialScroll=await page.evaluate(()=>scrollY);
  await page.mouse.click(hit.x,hit.y);
  await wait(page,()=>document.querySelector("#sceneName").textContent==="Documents");
  assert.equal(await page.evaluate(()=>scrollY),initialScroll,"Inspecting a machine must not jump the page");
  await wait(page,()=>Math.abs(Number(document.querySelector("#atlasCanvas").dataset.cameraX)+3.75)<.01);
  await capture(page,"desktop-documents",true);
  await page.locator("#resetView").click();
  await wait(page,()=>Math.abs(Number(document.querySelector("#atlasCanvas").dataset.cameraX))<.01);
  await page.mouse.move(sceneRect.x+sceneRect.width*.5,sceneRect.y+sceneRect.height*.45);
  await page.mouse.down();
  await page.mouse.move(sceneRect.x+sceneRect.width*.5+100,sceneRect.y+sceneRect.height*.45,{steps:12});
  await page.mouse.up();
  assert(Number(await page.locator("#atlasCanvas").getAttribute("data-yaw"))>.3);
  assert.equal(await page.locator("#sceneName").innerText(),"Overview","Dragging must not click a station");
  await page.locator("#turnLeft").focus();
  await page.keyboard.press("Enter");
  await wait(page,()=>Number(document.querySelector("#atlasCanvas").dataset.yaw)<.25);
  await page.locator("#resetView").click();
  await wait(page,()=>document.querySelector("#atlasCanvas").dataset.yaw==="0.000");
  pass("Orthographic model, real picking, captured drag, keyboard rotation and reset");

  await page.mouse.move(sceneRect.x+sceneRect.width*.5,sceneRect.y+sceneRect.height*.4);
  await page.mouse.wheel(0,1);
  await wait(page,()=>scrollY>=1);
  assert.equal(await page.locator("#sceneName").innerText(),"Overview","A tiny scroll must not steal the selected view");
  await page.mouse.wheel(0,1200);
  await wait(page,()=>scrollY>700&&Number(document.querySelector("#atlasStage").dataset.progress)>=1);
  await page.locator('[data-shot="2"]').click();
  await shot(page,"step-02",2);
  await state(page,"idle");
  await page.evaluate(()=>{
    window.factorySeen=[];
    window.factoryClips=[];
    const sample=()=>{
      const c=document.querySelector("#atlasCanvas").dataset;
      window.factorySeen.push(c.activity);
      if (document.querySelector("#factoryPhase").textContent!=="EXTRACT"
          && ["approaching","delivering","returning"].includes(document.querySelector("#atlasStage").dataset.workflow)
          && (Math.abs(Number(c.tokenScreenX))>1 || Math.abs(Number(c.tokenScreenY))>1)) {
        window.factoryClips.push({x:c.tokenScreenX,y:c.tokenScreenY});
      }
      window.factoryObserver=requestAnimationFrame(sample);
    };
    sample();
  });
  await page.locator("#runDemo").click();
  await state(page,"waiting");
  const machines=await page.evaluate(()=>[...new Set(window.factorySeen)]);
  assert(machines.includes("1")&&machines.includes("2"),JSON.stringify(machines));
  await canvasState(page,"gateAngle","0.000");
  await canvasState(page,"delivered","false");
  await capture(page,"desktop-gate",true);
  await page.waitForTimeout(250);
  await state(page,"waiting");
  await page.locator("#rejectDemo").click();
  await state(page,"rejected");
  await canvasState(page,"gateAngle","0.000");
  await canvasState(page,"delivered","false");
  assert.match(await page.locator("#demoStatus").innerText(),/Pending.*Nothing was applied/);
  pass("Scanner and context run, human gate waits, rejection stays Pending");

  await page.locator("#runDemo").click();
  await state(page,"approaching");
  await page.locator("#runDemo").click();
  await state(page,"idle");
  await page.waitForTimeout(300);
  await state(page,"idle");
  await page.locator("#runDemo").click();
  await state(page,"waiting");
  await page.locator("#approveDemo").click();
  await state(page,"reviewed");
  await canvasState(page,"delivered","true");
  await wait(page,()=>Number(document.querySelector("#atlasCanvas").dataset.gateAngle)>1.55);
  assert.match(await page.locator("#demoStatus").innerText(),/Reviewed/);
  await capture(page,"desktop-production-reviewed",true);
  await shot(page,"step-03",4);
  const bounds=await page.locator("#atlasStage").evaluate(el=>({top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom,nav:document.querySelector(".nav").getBoundingClientRect().bottom,height:innerHeight}));
  assert(bounds.top>=bounds.nav-2&&bounds.bottom<=bounds.height+2,JSON.stringify(bounds));
  const clips=await page.evaluate(()=>{cancelAnimationFrame(window.factoryObserver);return window.factoryClips});
  assert.equal(clips.length,0,"Travelling record left the viewport: "+JSON.stringify(clips.slice(0,5)));
  pass("Interruptible run, replay, explicit approval, output and pinned console");

  await page.locator("#messyDemo").click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),"runDemo","Hidden trigger must hand focus to Stop");
  await state(page,"blocked");
  assert.equal(await page.locator("#approveDemo").isVisible(),false);
  await canvasState(page,"delivered","false");
  await canvasState(page,"gateAngle","0.000");
  await capture(page,"desktop-missing-id",true);
  await page.locator("#fixDemo").click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),"runDemo");
  await state(page,"waiting");
  assert.equal(await page.locator("#fixDemo").isVisible(),false);
  await page.locator("#approveDemo").click();
  await state(page,"reviewed");
  await canvasState(page,"delivered","true");
  pass("Missing ID stops the line; repair resumes it without bypassing approval");

  await page.locator("#motionToggle").click();
  await page.waitForTimeout(200);
  const frames=Number(await page.locator("#atlasCanvas").getAttribute("data-frames"));
  await page.waitForTimeout(350);
  assert(Number(await page.locator("#atlasCanvas").getAttribute("data-frames"))<=frames+1);
  assert.equal(errors.length,0,JSON.stringify(errors));
  pass("Pause stops rendering; no console or local response errors");
  await page.close();

  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  mobile.setDefaultTimeout(timeout);
  await navigate(mobile);await ready(mobile);await width(mobile);
  assert.equal(await mobile.locator("#viewControls span").isVisible(),false,"Hide the redundant drag hint before it overlaps touch controls");
  assert(await mobile.evaluate(()=>document.querySelector("h1").getBoundingClientRect().top<document.querySelector("#atlasStage").getBoundingClientRect().top));
  await mobile.locator("#runDemo").tap();await state(mobile,"waiting");
  const controls=await mobile.locator("#workflow").boundingBox();
  assert(controls.y>=56&&controls.y+controls.height<=844,JSON.stringify(controls));
  await capture(mobile,"mobile-gate");
  const touch=await mobile.context().newCDPSession(mobile);
  const region=await mobile.locator("#atlasCanvas").boundingBox();
  const touchX=region.x+region.width*.45,touchY=region.y+region.height*.45;
  const beforeSwipe=await mobile.evaluate(()=>scrollY);
  await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:touchX,y:touchY}]});
  await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:touchX+60,y:touchY}]});
  await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await wait(mobile,()=>Number(document.querySelector("#atlasCanvas").dataset.yaw)>.1);
  assert(Math.abs(await mobile.evaluate(()=>scrollY)-beforeSwipe)<2,"Horizontal rotation must not scroll the page");
  await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:touchX,y:touchY}]});
  await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:touchX,y:touchY-90}]});
  await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await wait(mobile,y=>scrollY>y+20,beforeSwipe);
  await touch.detach();
  await mobile.locator("#rejectDemo").tap();await state(mobile,"rejected");
  await mobile.locator("#runDemo").click();await state(mobile,"waiting");
  await mobile.locator("#approveDemo").click();await state(mobile,"reviewed");
  await capture(mobile,"mobile-output");
  await mobile.setViewportSize({width:320,height:700});await width(mobile);
  await mobile.locator("#runDemo").click();await state(mobile,"waiting");
  const narrow=await mobile.locator("#workflow").boundingBox();
  assert(narrow.y>=56&&narrow.y+narrow.height<=700,JSON.stringify(narrow));
  await capture(mobile,"mobile-320-gate");
  pass("Mobile 390/320, visible console and approval/rejection paths");
  await mobile.close();

  const reduced=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:"reduce"});
  await navigate(reduced);await ready(reduced);
  assert.equal(await reduced.locator("body").getAttribute("data-motion"),"off");
  await reduced.locator("#runDemo").click();await state(reduced,"waiting");
  await reduced.locator("#approveDemo").click();await state(reduced,"reviewed");
  await canvasState(reduced,"delivered","true");
  await reduced.locator("#messyDemo").click();await state(reduced,"blocked");
  await reduced.locator("#rejectDemo").click();await state(reduced,"rejected");
  await reduced.locator("#messyDemo").focus();
  await reduced.keyboard.press("Enter");
  await state(reduced,"waiting");
  assert.match(await reduced.locator("#demoStatus").innerText(),/CRM: Closed/);
  await reduced.locator("#approveDemo").focus();await reduced.keyboard.press("Enter");
  await state(reduced,"reviewed");await canvasState(reduced,"flagged","true");
  assert.match(await reduced.locator("#demoStatus").innerText(),/Conflict shipped/);
  await reduced.locator("#runDemo").click();await state(reduced,"waiting");
  await reduced.locator("#approveDemo").click();await state(reduced,"reviewed");
  await canvasState(reduced,"flagged","false");
  pass("Reduced motion reaches the final state without moving camera or machinery");
  await reduced.close();

  const fallback=await browser.newPage({viewport:{width:1280,height:800}});
  await fallback.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){return type==="webgl2"?null:original.call(this,type,...args)};
  });
  await navigate(fallback);
  await wait(fallback,()=>!document.querySelector("#runDemo").hidden);
  assert.equal(await fallback.locator("#atlasStage").getAttribute("data-mode"),"still");
  await fallback.locator("#runDemo").click();await state(fallback,"waiting");
  await fallback.locator("#approveDemo").click();await state(fallback,"reviewed");
  await wait(fallback,()=>document.querySelector("#atlasStill").src.endsWith("atlas-production-reviewed.webp")&&document.querySelector("#atlasStill").complete&&document.querySelector("#atlasStill").naturalWidth>0);
  pass("No WebGL: still assets and usable factory console");
  await fallback.close();

  const noJs=await browser.newContext({javaScriptEnabled:false,viewport:{width:1280,height:800}});
  const plain=await noJs.newPage();await navigate(plain);
  assert(await plain.locator("h1").isVisible());assert(await plain.locator("#atlasStill").isVisible());
  assert.equal(await plain.locator("#atlasCanvas").isVisible(),false);
  assert.equal(await plain.locator("#runDemo").isVisible(),false);
  assert(await plain.locator("noscript").count());
  pass("Disabled JavaScript leaves readable content and static atlas");
  await noJs.close();

  const entries = await readdir(new URL("../writing/",import.meta.url),{withFileTypes:true});
  const writing = ["/writing/",...entries.filter(e=>e.isDirectory()).map(e=>"/writing/"+e.name+"/")];
  for (const pathname of writing) {
    const html = await (await ok(pathname)).text();
    assert(html.includes('/assets/site.css'),pathname+" missing shared theme");
  }
  for (const pathname of ["/trending/privacy/","/fukuoka-trip/","/okinawa-trip/","/writing/oil-motion-without-api-key/demo/explainer.html","/assets/atlas-mark.svg","/assets/fonts/manrope-latin.woff2"]) await (await ok(pathname)).arrayBuffer();
  for (const name of ["atlas-still","atlas-documents","atlas-context","atlas-approval","atlas-production","atlas-approval-open","atlas-production-reviewed","atlas-production-flagged"]) await (await ok("/assets/world/"+name+".webp")).arrayBuffer();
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
