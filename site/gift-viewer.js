/* Gift viewer: parse only embedded data; never execute the selected HTML. */
(function(){
'use strict';
const THEMES=['dream.html','dream-gold.html','polar.html'];
function decodeGift(source){
    const match=source.match(/<script(?:\s[^>]*)?>\s*window\.__GIFT__=([\s\S]*?);<\/script\s*>/i);
    if(!match)throw Error('不是本站生成的离线作品，或文件不完整');
    let p;try{p=JSON.parse(match[1]);}catch(_){throw Error('作品数据无法解析');}
    if(!p||!Array.isArray(p.photos)||p.photos.length>500)throw Error('照片数据格式不正确');
    const valid=(v,type)=>typeof v==='string'&&new RegExp('^data:'+type+'/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]*={0,2}$','i').test(v);
    const photos=p.photos.map(x=>{
        if(!x||!valid(x.src,'image')||!Number.isFinite(x.aspect)||x.aspect<=0)throw Error('存在无法读取的照片');
        return {src:x.src,aspect:x.aspect};
    });
    let audio=null;
    if(p.audio){
        const a=p.audio;
        if(!valid(a.data,'audio')&&!/^data:application\/octet-stream;base64,[A-Za-z0-9+/]*={0,2}$/i.test(a.data||''))throw Error('音频数据格式不正确');
        audio={data:a.data,loop:!!a.loop,volume:Math.max(0,Math.min(1,Number.isFinite(a.volume)?a.volume:.5)),credit:String(a.credit||'').slice(0,500)};
    }
    // Old exports did not include the theme field. Infer only from fixed storage keys.
    const theme=THEMES.includes(p.theme)?p.theme:source.includes('starlit.gold.cinema')?'dream-gold.html':source.includes('starlit.polar.cinema')?'polar.html':'dream.html';
    const q=new URLSearchParams(typeof p.query==='string'?p.query:'');
    const clean=new URLSearchParams();
    if(theme==='dream.html'&&q.get('custom')==='1'){
        clean.set('custom','1');
        for(const key of ['tree','lights','star','bs']){const v=q.get(key);if(v&&/^#?[0-9a-f]{6}$/i.test(v))clean.set(key,v);}
    }
    clean.set('cinema',q.get('cinema')==='1'?'1':'0');
    return {theme,query:clean.toString(),greeting:String(p.greeting||'Merry Christmas').slice(0,25),photos,audio};
}
function openDB(){
    return new Promise((resolve,reject)=>{
        const r=indexedDB.open('starlit-local-gift',1);
        r.onupgradeneeded=()=>r.result.createObjectStore('gift');
        r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('浏览器无法使用本地作品缓存'));
        r.onblocked=()=>reject(Error('请关闭其他作品打开器页面'));
    });
}
async function transfer(value){
    const db=await openDB();
    try{
        return await new Promise((resolve,reject)=>{
            const t=db.transaction('gift','readwrite'),store=t.objectStore('gift');
            let result;
            if(value){store.put(value,'pending');}
            else{const r=store.get('pending');r.onsuccess=()=>{result=r.result;store.delete('pending');};}
            t.oncomplete=()=>resolve(result);t.onerror=t.onabort=()=>reject(Error('本地作品缓存失败，请检查存储空间'));
        });
    }finally{db.close();}
}
async function importViewer(){
    const input=document.getElementById('gift-file'),status=document.getElementById('gift-status');
    input.addEventListener('change',async()=>{
        const file=input.files&&input.files[0];if(!file)return;
        input.disabled=true;status.textContent='正在本地读取作品…';
        try{
            if(file.size>160*1024*1024)throw Error('文件超过 160 MB，请使用较小作品');
            const data=decodeGift(await file.text());
            await transfer(data);
            const url=new URL(data.theme,location.href);url.search=data.query;
            url.searchParams.set('giftview','1');url.searchParams.set('v','immersive17');
            status.textContent='作品已读取，正在打开…';location.assign(url.href);
        }catch(e){status.textContent=e.message||String(e);input.disabled=false;input.value='';}
    });
}
// Permission requests may never settle. Stop any stream that arrives after cancellation.
function requestViewerCamera(onCancel) {
    let ended=false, timer;
    return new Promise((resolve,reject)=>{
        const fail=e=>{if(ended)return;ended=true;clearTimeout(timer);reject(e);};
        onCancel(()=>fail(Error('已取消摄像头授权')));
        timer=setTimeout(()=>fail(Error('摄像头授权未回应，请检查浏览器权限或直接触屏欣赏')),12000);
        let pending;
        try{
            if(!navigator.mediaDevices||typeof navigator.mediaDevices.getUserMedia!=='function')
                throw Error('此浏览器不支持摄像头授权');
            // Same constraints as the known working HTTPS scene.
            pending=navigator.mediaDevices.getUserMedia({video:{width:{ideal:480},height:{ideal:360},facingMode:'user'}});
        }catch(e){fail(e);return;}
        Promise.resolve(pending).then(stream=>{
            if(ended){stream.getTracks().forEach(t=>t.stop());return;}
            ended=true;clearTimeout(timer);resolve(stream);
        },fail);
    });
}
async function receiveViewer(){
    const start=document.getElementById('init-btn'),status=document.getElementById('sys-status');
    start.disabled=true;
    start.removeAttribute('onclick');
    start.style.display='block';
    start.textContent='正在读取作品…';
    const setup=document.getElementById('setup-screen');
    setup.style.display='none';
    let gift;
    try{
        gift=await transfer();
        if(!gift||!Array.isArray(gift.photos))throw Error('未找到待打开作品，请返回打开器重新选择文件');
        // Same-origin data only; never execute the imported HTML.
        userPhotos=gift.photos;
        document.getElementById('greeting-input').value=gift.greeting;
        updatePhotoStatus();
        if(gift.audio){
            const comma=gift.audio.data.indexOf(','),raw=atob(gift.audio.data.slice(comma+1)),bytes=new Uint8Array(raw.length);
            for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
            const type=gift.audio.data.slice(5,comma).split(';')[0];
            const file=new File([bytes],'作品内嵌音乐',{type});
            document.getElementById('music-enabled').checked=true;
            window.treeMusic.setEnabled();
            window.treeMusic.selectFile({files:[file],value:''});
            document.getElementById('music-volume').value=String(Math.round(gift.audio.volume*100));
            document.getElementById('music-loop').checked=gift.audio.loop;
            window.treeMusic.settingsChanged();
            if(gift.audio.credit)document.getElementById('music-status').textContent=gift.audio.credit;
        }else{
            document.getElementById('music-enabled').checked=false;window.treeMusic.setEnabled();
        }
    }catch(e){
        status.textContent=e.message||String(e);
        start.textContent='返回作品打开器';
        start.addEventListener('click',()=>location.assign('./gift-viewer.html?v=immersive17'),{once:true});start.disabled=false;
        return;
    }
    const touch=document.createElement('button');
    touch.type='button';touch.className='action-btn';touch.textContent='直接触屏欣赏';
    touch.style.cssText='display:block;margin-top:12px';
    start.after(touch);
    const note=document.createElement('div');
    note.style.cssText='font:12px/1.6 system-ui;color:#aeb9ca;margin:12px 0;text-align:center;max-width:85vw';
    note.textContent='已读取 '+gift.photos.length+' 张照片'+(gift.audio?' · 含音乐':' · 无音乐')+'。不需要重新添加素材。';
    touch.after(note);
    start.textContent='开启手势并欣赏';
    status.textContent=gift.greeting+' · 专属圣诞树';
    start.disabled=false;
    document.getElementById('sys-spinner').style.display='none';
    let launched=false, busy=false, cancel=null, generation=0;
    function launch(){
        if(launched)return;
        if(typeof window.startThreeEngine!=='function'){
            status.textContent='3D 引擎尚未就绪，请刷新后重新选择作品';
            start.disabled=false;return;
        }
        launched=true;busy=false;start.disabled=true;touch.disabled=true;
        // The original scene initializer consumes the imported assets, not the file picker.
        // It never displays the editor in this path.
        try{
            finishSetupAndReveal();
            if(window.__threeFailed)throw Error(window.__threeFailed);
            document.getElementById('system-loader').style.display='none';
            document.getElementById('fade-in').classList.add('gone');
            setup.style.display='none';
            document.getElementById('gift-export').style.display='none';
            const back=document.getElementById('back-menu');
            if(back){back.href='./gift-viewer.html?v=immersive17';back.textContent='← 打开其他作品';}
        }catch(e){
            launched=false;status.textContent='作品无法启动：'+(e.message||e);
            start.disabled=false;touch.disabled=false;
            if(window.treeMusic)window.treeMusic.stop();
        }
    }
    touch.addEventListener('click',()=>{
        if(launched)return;
        generation++;
        if(cancel)cancel();
        releaseCameraStream();
        // Start audio on the actual click, including on browsers requiring user activation.
        if(window.treeMusic)window.treeMusic.start();
        launch();
    });
    start.addEventListener('click',async()=>{
        if(busy||launched)return;
        if(globalStream&&globalStream.getVideoTracks().some(t=>t.readyState==='live')){
            if(window.resumeCameraPlayback)window.resumeCameraPlayback(true);
            launch();return;
        }
        busy=true;const token=++generation;
        start.disabled=true;status.textContent='正在请求摄像头权限…';
        // Audio and getUserMedia must be called before the first await.
        if(window.treeMusic)window.treeMusic.start();
        if(window.prepareHandAssets)window.prepareHandAssets().catch(()=>{});
        try{
            const stream=await requestViewerCamera(fn=>{cancel=fn;});
            cancel=null;
            if(token!==generation||cameraPageLeaving){stream.getTracks().forEach(t=>t.stop());return;}
            globalStream=stream;isCameraReady=true;
            status.textContent='已授权，正在验证摄像头画面…';
            const ready=window.checkCameraStart?await window.checkCameraStart(stream):false;
            if(token!==generation||cameraPageLeaving)return;
            if(ready){
                if(window.initMediaPipeModule)window.initMediaPipeModule(stream);
                launch();
            }else{
                // Keep the live stream and offer a second user-gesture playback.
                status.textContent='摄像头已授权，但没有收到画面。请点下方按钮启动视频，或直接触屏。';
                start.textContent='手动启动画面并欣赏';
                start.disabled=false;
            }
        }catch(e){
            if(token!==generation)return;
            releaseCameraStream();
            status.textContent=(e.name==='NotAllowedError'?'摄像头权限被拒绝':e.message||String(e))+'；可直接触屏欣赏。';
            start.disabled=false;
        }finally{if(token===generation){cancel=null;busy=false;}}
    });
}
if(document.getElementById('gift-file'))importViewer();
else if(new URLSearchParams(location.search).get('giftview')==='1'){
    if(document.readyState==='complete')receiveViewer();else window.addEventListener('load',receiveViewer,{once:true});
}
})();