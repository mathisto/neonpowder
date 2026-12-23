// Exercise pause, camera, clean PNG output and HUD map in a real WebGPU frame.
export default async ({run,page,log}) => {
    const assert = (v,m)=>{ if (!v) throw Error(m); };
    const {mill,map} = await run(async()=>{
        const g = SNOWFLOW;
        const {setHudSetting} = await import("/src/ui/hudSettings.js");
        if (g.course) {
            const placed = g.placeRider(3,2945,{speed:0});
            await g.ride(2,{render:true});
            await placed;
        } else setHudSetting("map","always");
        await g.ride(.2,{render:true});
        const el = document.querySelector(".trail-map");
        if (el.hidden) throw Error("map not shown");
        return {mill:!!g.course, map:el.textContent};
    });
    log({mill,map});
    if (process.env.FRAME) await page.screenshot({path:process.env.FRAME+".png"});
    await run(()=>SNOWFLOW.menu.open());
    await page.getByRole("button",{name:"Photo mode",exact:true}).click({timeout:4000});
    const first = await run(async()=>{
        const g=SNOWFLOW;
        await g.ride(.1,{render:true});
        return [g.rig.camera.position.x,g.character.position.z];
    });
    await page.keyboard.down("ArrowRight");
    const next = await run(async()=>{
        const g=SNOWFLOW;
        await g.ride(.3,{render:true});
        return [g.rig.camera.position.x,g.character.position.z];
    });
    await page.keyboard.up("ArrowRight");
    assert(first[0]!==next[0] && first[1]===next[1],"orbit must leave rider frozen");
    if (process.env.FRAME) await page.screenshot({path:process.env.FRAME+"-camera.png"});
    await page.keyboard.press("h");
    assert(await run(()=>document.querySelector(".ride-photo > div").hidden),"controls visible");
    const download = page.waitForEvent("download",{timeout:10000});
    await page.keyboard.press("Enter");
    await run(()=>SNOWFLOW.ride(.1,{render:true}));
    const file = await download;
    const stream = await file.createReadStream();
    let bytes = 0;
    for await(const chunk of stream) bytes+=chunk.length;
    assert(bytes>40000,"empty PNG");
    log({bytes});
    if (process.env.FRAME) await file.saveAs(process.env.FRAME+"-saved.png");
    await page.keyboard.press("Escape");
    assert(await run(async()=>{
        const g=SNOWFLOW;
        await g.ride(.1,{render:true});
        return !g.photo.active && g.menu.isOpen;
    }),"return to pause");
};
