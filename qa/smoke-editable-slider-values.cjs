const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const errors=[];
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9J6ofLwAAAABJRU5ErkJggg==','base64');
 async function review(mobile){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1380,height:900},isMobile:mobile,hasTouch:mobile});
  const page=await context.newPage();page.on('pageerror',err=>errors.push(err.message));
  try{
   await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded'});
   await page.locator('#startupChoiceDialog[open]').waitFor();
   await page.locator('#createNewProject').click();
   const sliderIds=['shapeScale','borderWidth','cornerCut','collageGap','zoom','rotate','emojiCoverSize',
    'filterBrightness','filterContrast','filterSaturation','filterGrayscale','filterSepia','enhanceSharpness','enhanceDenoise'];
   for(const id of sliderIds){
    assert.equal(await page.locator('#'+id+'Number').count(),1,id+' has an editable value');
    assert.equal(await page.locator('#'+id+'Number').getAttribute('type'),'number');
    assert.equal(await page.locator('#'+id+'Value').isHidden(),true,id+' old badge is hidden');
    assert.equal(await page.locator('#'+id+'Number').inputValue(),await page.locator('#'+id).inputValue());
    const limits=await page.locator('#'+id+'Number').evaluate(el=>[el.min,el.max,el.step]);
    const base=await page.locator('#'+id).evaluate(el=>[el.min,el.max,el.step||'1']);
    assert.deepEqual(limits,base,id+' inherits allowed values');
   }
   assert.equal(await page.locator('#zoomNumber').isDisabled(),true,'Zoom cannot be changed without photo');

   if(mobile)await page.locator('#mobileEditToggle').click();
   await page.locator('[data-panel="1"]').click();
   await page.locator('#shapePreset').selectOption('rect');
   // Every preset and custom polygon must share the same freeform geometry.
   await page.evaluate(()=>{
    const types=['rect','bevel','roundrect','circle','ellipse','triangle-up','triangle-down','triangle-left','triangle-right','diamond','pentagon','hexagon','octagon','star','heart','polygon'];
    const W=app.frame.width,H=app.frame.height,box={x:W*.2,y:H*.2,w:W*.4,h:H*.4};
    const close=(a,b)=>Math.abs(a-b)<.001;
    for(const type of types){
     const shape=type==='polygon'?{type,points:[{x:box.x,y:box.y},{x:box.x+box.w,y:box.y},{x:box.x+box.w*.7,y:box.y+box.h*.5},{x:box.x+box.w,y:box.y+box.h},{x:box.x,y:box.y+box.h}]}:createPreset(type,box);
     setShape(shape);
     const original={...app.rect},count=app.shape.points.length,handles=scaleHandles();
     if(handles.length!==8)throw Error(type+' requires eight handles');
     const target=openingDragBounds(original,'r',-original.w*.2,0,W,H,false);
     applyOpeningBounds(target);
     if(!close(app.rect.w,original.w*.8)||!close(app.rect.h,original.h)||app.shape.type!==type||app.shape.points.length!==count)throw Error(type+' independent width resize failed');
     const after={...app.rect};
     applyOpeningBounds(openingDragBounds(after,'b',0,-after.h*.25,W,H,false));
     if(!close(app.rect.w,after.w)||!close(app.rect.h,after.h*.75))throw Error(type+' independent height resize failed');
     undo();
     if(!close(app.rect.h,after.h))throw Error(type+' undo failed');
     redo();
     if(!close(app.rect.h,after.h*.75))throw Error(type+' redo failed');
    }
    setShape(createPreset('rect',box));
   });
   const bounds=()=>page.evaluate(()=>({...app.rect}));
   const before=await bounds();
   assert.equal(await page.locator('#openingAspectLock').isChecked(),false,'Freeform is the default');
   await page.locator('#openingWidth').fill(String(before.w*.7));
   await page.locator('#openingWidth').press('Enter');
   let resized=await bounds();
   assert.ok(Math.abs(resized.w-before.w*.7)<.01&&Math.abs(resized.h-before.h)<.01,'Numeric width must not alter height');
   await page.locator('#openingHeight').fill(String(resized.h*.8));
   await page.locator('#openingHeight').press('Enter');
   const shorter=await bounds();
   assert.ok(Math.abs(shorter.w-resized.w)<.01&&Math.abs(shorter.h-resized.h*.8)<.01,'Numeric height must not alter width');
   await page.locator('#openingAspectLock').check();
   await page.locator('#openingWidth').fill(String(shorter.w*.8));
   await page.locator('#openingWidth').press('Enter');
   resized=await bounds();
   assert.ok(Math.abs(resized.w/resized.h-shorter.w/shorter.h)<.001,'Aspect lock preserves proportions');
   await page.locator('#openingAspectLock').uncheck();
   await page.locator('#openingRatio').selectOption('16:9');
   resized=await bounds();
   assert.ok(Math.abs(resized.w/resized.h-16/9)<.001,'Landscape preset');
   await page.locator('#openingResetRatio').click();
   resized=await bounds();
   assert.ok(Math.abs(resized.w/resized.h-before.w/before.h)<.001,'Reset original proportions');
   // Dispatch pointer events on the real canvas; the drag must start without jumping.
   await page.evaluate(()=>{
    const canvas=document.getElementById('previewCanvas'),r={...app.rect},h=scaleHandles().find(v=>v.corner==='r'),b=canvas.getBoundingClientRect();
    if(!b.width||!b.height)throw Error('Canvas not visible');
    const x=b.left+h.x*b.width/app.frame.width,y=b.top+h.y*b.height/app.frame.height;
    const fire=(type,cx,cy)=>canvas.dispatchEvent(new PointerEvent(type,{pointerId:77,pointerType:'mouse',button:0,buttons:type==='pointerup'?0:1,clientX:cx,clientY:cy,bubbles:true,cancelable:true}));
    fire('pointerdown',x,y);fire('pointermove',x,y);
    if(Math.abs(app.rect.w-r.w)>.01)throw Error('Handle jumps on pointer down');
    fire('pointermove',x-r.w*.2*b.width/app.frame.width,y);fire('pointerup',x,y);
    if(Math.abs(app.rect.w-r.w*.8)>.1||Math.abs(app.rect.h-r.h)>.1)throw Error('Canvas edge drag failed');
   });
   assert.equal(await page.locator('#openingFitPhoto').isDisabled(),true,'Fit to photo requires a photo');

   await page.locator('#photosInput').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:png});
   await page.waitForFunction(()=>app.photos.length===1);
   await page.locator('#openingFitPhoto').click();
   const fitted=await bounds();
   assert.ok(Math.abs(fitted.w/fitted.h-1)<.001,'Fit to the imported square photo');
   const saved=await page.evaluate(()=>{const sh=cloneShape(app.shape);return {ratio:sh.resizeRatio,points:sh.points.length}});
   assert.ok(saved.ratio>0&&saved.points===4,'Shape serialization preserves proportions and points');

   await page.locator('[data-panel="4"]').click();
   await page.waitForFunction(()=>!document.getElementById('zoomNumber').disabled);

   async function type(id,value){
    const input=page.locator('#'+id+'Number');
    await input.fill(String(value));
    await input.press('Enter');
    return Number(await input.inputValue());
   }
   assert.equal(await type('zoom',175),175);
   assert.equal(await page.evaluate(()=>app.photos[0].zoom),1.75);
   assert.equal(await page.locator('#zoom').inputValue(),'175');
   assert.equal(await type('rotate',-42),-42);
   assert.equal(await page.evaluate(()=>app.photos[0].rot),-42);
   assert.equal(await page.locator('#rotate').inputValue(),'-42');
   assert.equal(await type('zoom',500),300,'Numeric entry is clamped to slider maximum');
   assert.equal(await page.evaluate(()=>app.photos[0].zoom),3);
   assert.equal(await type('zoom',0),10,'Numeric entry is clamped to slider minimum');
   assert.equal(await page.evaluate(()=>app.photos[0].zoom),.1);
   // Existing slider movements update the editable badge in both directions.
   await page.locator('#zoom').evaluate(el=>{el.value='140';el.dispatchEvent(new Event('input',{bubbles:true}))});
   await page.waitForFunction(()=>document.getElementById('zoomNumber').value==='140');
   assert.equal(await type('filterBrightness',127),127);
   assert.equal(await page.evaluate(()=>app.photos[0].filters.brightness),127);
   assert.equal(await type('filterContrast',111),111);
   assert.equal(await type('filterSaturation',88),88);
   assert.equal(await type('filterGrayscale',20),20);
   assert.equal(await type('filterSepia',55),55);
   assert.equal(await type('enhanceSharpness',46),45,'Enhancement respects 5% steps');
   assert.equal(await type('enhanceDenoise',25),25);
   await page.evaluate(()=>showPanel(3));
   assert.equal(await type('collageGap',2.5),2.5,'Half-percent step is supported');
   assert.equal(await page.evaluate(()=>app.collage.gap),2.5);
   await page.evaluate(()=>showPanel(1));
   assert.equal(await type('borderWidth',14),14);
   assert.equal(await page.evaluate(()=>app.appearance.borderWidth),14);
   await page.evaluate(()=>showPanel(4));
   await page.evaluate(()=>addEmojiCover('😎'));
   assert.equal(await type('emojiCoverSize',42),42);
   assert.equal(await page.evaluate(()=>Math.round(activeCover().size*100)),42);
   // Changing the active photo updates both slider and numeric editor (and stays local).
   await page.locator('#photosInput').setInputFiles({name:'second.png',mimeType:'image/png',buffer:png});
   await page.waitForFunction(()=>app.photos.length===2&&app.selected===1);
   await page.waitForFunction(()=>document.getElementById('zoomNumber').value==='100');
   assert.equal(await type('zoom',210),210);
   await page.evaluate(()=>selectPhoto(0));
   await page.waitForFunction(()=>document.getElementById('zoomNumber').value==='140');
   assert.equal(await page.evaluate(()=>app.photos[0].zoom),1.4);
   assert.equal(await page.evaluate(()=>app.photos[1].zoom),2.1);
   assert.deepEqual(errors,[],'No browser errors');
   console.log('PASS: '+(mobile?'mobile':'desktop')+' editable zoom/rotation and other sliders, bounds, steps, sync, photo isolation');
  }finally{await context.close()}
 }
 try{await review(false);await review(true)}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});