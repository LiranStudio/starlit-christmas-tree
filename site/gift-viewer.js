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
            url.searchParams.set('giftview','1');url.searchParams.set('v','gift6');
            status.textContent='作品已读取，正在打开…';location.assign(url.href);
        }catch(e){status.textContent=e.message||String(e);input.disabled=false;input.value='';}
    });
}
async function receiveViewer(){
    const start=document.getElementById('init-btn'),status=document.getElementById('sys-status');
    start.disabled=true;
    try{
        const gift=await transfer();
        if(!gift||!Array.isArray(gift.photos))throw Error('未找到待打开作品，请返回打开器重新选择文件');
        // Same-origin data only, no user-supplied scripts or imported HTML execution.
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
        status.textContent='作品已在本地载入。点击授权摄像头，随后点击开始欣赏。';
        start.disabled=false;
    }catch(e){
        status.textContent=e.message||String(e);
        start.textContent='返回作品打开器';start.removeAttribute('onclick');
        start.addEventListener('click',()=>location.assign('./gift-viewer.html'),{once:true});start.disabled=false;start.style.display='block';
    }
}
if(document.getElementById('gift-file'))importViewer();
else if(new URLSearchParams(location.search).get('giftview')==='1'){
    if(document.readyState==='complete')receiveViewer();else window.addEventListener('load',receiveViewer,{once:true});
}
})();