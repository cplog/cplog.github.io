import "./test-shift.mjs";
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
  args: process.platform === "win32" ? ["--disable-background-timer-throttling"]
    : ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-timer-throttling"],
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
  const gateReady = (page, id) => wait(page, id => document.querySelector("#atlasStage").dataset.ready === "true"
    && (!id || document.querySelector("#shiftQueue li b").textContent === String(id).padStart(2,"0")), id);
  const checked = page => wait(page, () => ["Clear","ID fixed","Conflict"].includes(document.querySelector("#atlasStage").dataset.front));
  const pickMachine = async (page, machine, number) => {
    const target=await page.locator("#atlasCanvas").evaluate((c,m)=>{
      const r=c.getBoundingClientRect();
      return {x:r.x+(Number(c.dataset[m+"ScreenX"])+1)*r.width/2,y:r.y+(1-Number(c.dataset[m+"ScreenY"]))*r.height/2};
    },machine);
    for(const [dx,dy] of [[0,0],[0,12],[12,12],[-12,12],[0,24]]){
      await page.mouse.move(target.x+dx,target.y+dy);
      if(await page.locator("#atlasCanvas").getAttribute("data-hover-shot")===String(number)){
        await page.mouse.click(target.x+dx,target.y+dy);
        assert(await page.evaluate(()=>!!document.activeElement.closest("#atlasStage")),"Pointer play must preserve scoped keyboard controls");
        return;
      }
    }
    assert.fail(machine+" must be directly operable on the 3D model");
  };
  await page.locator("#relaxedPace").check();
  await page.locator("#runShift").click();
  for(let i=1;i<=12;i++){
    await gateReady(page,i);
    if(i===1) await pickMachine(page,"context",2);
    else await page.locator("#checkRecord").click();
    await checked(page);
    const label=await page.locator("#atlasStage").getAttribute("data-front");
    if(i===2) await capture(page,"desktop-conflict",true);
    if(i===3) assert.equal(label,"ID fixed");
    if(i===1) await pickMachine(page,"gate",3);
    else if(i===2) await pickMachine(page,"hold",5);
    else await page.locator(label==="Conflict"?"#holdRecord":"#shipRecord").click();
  }
  await state(page,"won");
  assert.equal(await page.locator("#shiftScore").innerText(),"3,000");
  assert.equal(await page.locator("#shiftStrikes").innerText(),"0/3");
  assert.equal(await page.evaluate(()=>localStorage.getItem("factory-shift-best-relaxed")),"3000");
  await capture(page,"desktop-shift-won",true);
  pass("Full 12-record shift, direct 3D controls, repairs, streak scoring and saved personal best");

  await page.locator("#runShift").click();
  assert.equal(await page.locator("#shiftScore").innerText(),"0");
  await page.locator("#runShift").click();await state(page,"paused");
  await page.waitForTimeout(250);
  const frozen=await page.locator("#atlasCanvas").getAttribute("data-front-progress");
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#atlasCanvas").getAttribute("data-front-progress"),frozen);
  await page.locator("#runShift").click();await state(page,"playing");
  await page.evaluate(()=>document.querySelector("#contact").scrollIntoView({behavior:"instant"}));
  await wait(page,()=>document.querySelector("#atlasStage").dataset.inView==="false");
  const away=await page.locator("#atlasCanvas").getAttribute("data-frames");
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#atlasCanvas").getAttribute("data-frames"),away,"Off-screen factory must stop its clock and rendering");
  await page.evaluate(()=>document.querySelector("#atlasStage").scrollIntoView({behavior:"instant"}));
  await gateReady(page,1);
  await page.locator("#exitShift").click();await state(page,"idle");
  await page.reload();await ready(page);
  assert.equal(await page.evaluate(()=>localStorage.getItem("factory-shift-best-relaxed")),"3000");
  pass("Replay resets the shift; pause and off-screen suspension preserve it; best survives reload");

  await page.locator("#relaxedPace").uncheck();await page.locator("#runShift").click();
  await gateReady(page,1);await page.locator("#shipRecord").click();
  await gateReady(page,2);await page.locator("#shipRecord").click();
  await canvasState(page,"flagged","true");
  assert.equal(await page.locator("#shiftStrikes").innerText(),"1/3");
  await gateReady(page,3);await page.locator("#shipRecord").click();
  await wait(page,()=>document.querySelector("#atlasStage").dataset.jam==="true");
  assert.match(await page.locator("#demoStatus").innerText(),/Gate jam/);
  await page.locator("#checkRecord").focus();await page.keyboard.press("c");
  await checked(page);
  assert.equal(await page.locator("#atlasStage").getAttribute("data-jam"),"false");
  await page.keyboard.press("g");
  await wait(page,()=>Number(document.querySelector("#atlasStage").dataset.queue)===4);
  assert(Number(await page.locator("#atlasCanvas").getAttribute("data-record-count"))>=4);
  await capture(page,"desktop-rush-queue",true);
  await state(page,"lost");
  assert.equal(await page.locator("#shiftStrikes").innerText(),"3/3");
  assert.match(await page.locator("#demoStatus").innerText(),/Line halted/);
  await capture(page,"desktop-shift-lost",true);
  pass("Bad shipment, keyboard jam repair, multiple visible jobs and queue-overflow loss");

  await page.locator("#exitShift").click();
  await page.locator("#motionToggle").click();await page.waitForTimeout(200);
  const frames=Number(await page.locator("#atlasCanvas").getAttribute("data-frames"));
  await page.waitForTimeout(350);
  assert(Number(await page.locator("#atlasCanvas").getAttribute("data-frames"))<=frames+1);
  assert.equal(errors.length,0,JSON.stringify(errors));
  pass("Idle reduced-motion view stops rendering; no console or local response errors");
  await page.close();

  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  mobile.setDefaultTimeout(timeout);await navigate(mobile);await ready(mobile);await width(mobile);
  await mobile.locator("#atlasViewport").scrollIntoViewIfNeeded();
  const touch=await mobile.context().newCDPSession(mobile);
  const region=await mobile.locator("#atlasCanvas").boundingBox();
  const touchX=region.x+region.width*.45,touchY=region.y+region.height*.45;
  const beforeSwipe=await mobile.evaluate(()=>scrollY);
  await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:touchX,y:touchY}]});
  await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:touchX+60,y:touchY}]});
  await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await wait(mobile,()=>Number(document.querySelector("#atlasCanvas").dataset.yaw)>.1);
  assert(Math.abs(await mobile.evaluate(()=>scrollY)-beforeSwipe)<2);
  await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:touchX,y:touchY}]});
  await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:touchX,y:touchY-90}]});
  await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await wait(mobile,y=>scrollY>y+20,beforeSwipe);await touch.detach();
  await mobile.locator("#relaxedPace").check();await mobile.locator("#runShift").tap();
  await gateReady(mobile,1);await mobile.locator("#shipRecord").tap();
  await mobile.setViewportSize({width:320,height:700});await width(mobile);
  await gateReady(mobile,2);await mobile.locator("#checkRecord").tap();await checked(mobile);
  const controls=await mobile.locator("#workflow").boundingBox();
  assert(controls.y>=56&&controls.y+controls.height<=701,JSON.stringify(controls));
  await capture(mobile,"mobile-320-conflict");await mobile.locator("#holdRecord").tap();
  await wait(mobile,()=>document.querySelector("#shiftProgress").textContent==="2/12");
  await mobile.locator("#runShift").tap();await state(mobile,"paused");
  await mobile.setViewportSize({width:844,height:390});await width(mobile);
  const landscape=await mobile.locator("#workflow").boundingBox();
  assert(landscape.y>=56&&landscape.y+landscape.height<=391,JSON.stringify(landscape));
  await capture(mobile,"mobile-landscape");
  pass("390/320px touch game, rotate versus scroll gestures, visible controls and landscape layout");
  await mobile.close();

  const reduced=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:"reduce"});
  await navigate(reduced);await ready(reduced);
  assert.equal(await reduced.locator("body").getAttribute("data-motion"),"off");
  await reduced.locator("#relaxedPace").check();await reduced.locator("#runShift").focus();await reduced.keyboard.press("Enter");
  await gateReady(reduced,1);await reduced.keyboard.press("c");await checked(reduced);await reduced.keyboard.press("g");
  await gateReady(reduced,2);await reduced.keyboard.press("c");await checked(reduced);await reduced.keyboard.press("x");
  await wait(reduced,()=>document.querySelector("#shiftProgress").textContent==="2/12");
  assert.equal(await reduced.locator("#shiftScore").innerText(),"100");
  pass("Reduced-motion shift and all three keyboard actions");await reduced.close();

  const fallback=await browser.newPage({viewport:{width:1280,height:800}});
  await fallback.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){return type==="webgl2"?null:original.call(this,type,...args)};
    Object.defineProperty(window,"localStorage",{get(){throw new Error("Storage blocked")}});
  });
  await navigate(fallback);await wait(fallback,()=>!document.querySelector("#runShift").hidden);
  assert.equal(await fallback.locator("#atlasStage").getAttribute("data-mode"),"still");
  await fallback.locator("#relaxedPace").check();await fallback.locator("#runShift").click();
  assert.match(await fallback.locator("#sceneDetail").innerText(),/use Check/);
  await gateReady(fallback,1);await fallback.locator("#shipRecord").click();
  await gateReady(fallback,2);await fallback.locator("#checkRecord").click();await checked(fallback);await fallback.locator("#holdRecord").click();
  for(let i=3;i<=12;i++){
    await gateReady(fallback,i);await fallback.locator("#checkRecord").click();await checked(fallback);
    const front=await fallback.locator("#atlasStage").getAttribute("data-front");
    await fallback.locator(front==="Conflict"?"#holdRecord":"#shipRecord").click();
  }
  await state(fallback,"won");
  assert.match(await fallback.locator("#demoStatus").innerText(),/Best on this device: 3,050/);
  assert(await fallback.locator("#atlasStill").isVisible());
  pass("No WebGL and blocked storage: full winning shift and end screen remain usable");await fallback.close();

  const noJs=await browser.newContext({javaScriptEnabled:false,viewport:{width:1280,height:800}});
  const plain=await noJs.newPage();await navigate(plain);
  assert(await plain.locator("h1").isVisible());assert(await plain.locator("#atlasStill").isVisible());
  assert.equal(await plain.locator("#atlasCanvas").isVisible(),false);
  assert.equal(await plain.locator("#runShift").isVisible(),false);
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
