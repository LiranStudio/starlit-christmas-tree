/* Offline gift export. Everything is assembled in the sender's browser. */
(function () {
    'use strict';
    const MAX_BYTES = 48 * 1024 * 1024;
    const root = new URL('./', location.href);
    const read = async url => {
        const r = await fetch(url, {cache:'no-cache'});
        if (!r.ok) throw Error('无法读取导出所需资源：' + r.status + ' ' + new URL(url,root).pathname);
        return r;
    };
    const text = async url => (await read(url)).text();
    const dataURL = blob => new Promise((resolve,reject)=>{
        const fr = new FileReader(); fr.onload=()=>resolve(fr.result); fr.onerror=()=>reject(Error('素材读取失败')); fr.readAsDataURL(blob);
    });
    // This deliberately accepts only the static import/export forms used by the
    // vendored Three.js r160 modules and perf.js. Fail closed if they change.
    function transformModule(src, resolve, scene) {
        let names=[], deps=[];
        src=src.replace(/^[ \t]*import\s+(\*\s+as\s+\w+|\{[\s\S]*?\})\s+from\s+['"]([^'"]+)['"]\s*;/gm,(_,binding,path)=>{
            const key=resolve(path); deps.push(key);
            if(binding.startsWith('*')) return 'const '+binding.split(/\s+/).pop()+' = __modules['+JSON.stringify(key)+'];';
            const items=binding.slice(1,-1).split(',').map(x=>x.trim()).filter(Boolean).map(x=>x.replace(/\s+as\s+/,': '));
            return 'const {'+items.join(',')+'} = __modules['+JSON.stringify(key)+'];';
        });
        src=src.replace(/^[ \t]*export\s*\{([^}]+)\}\s*;/gm,(_,list)=>{
            list.split(',').map(x=>x.trim()).filter(Boolean).forEach(x=>{
                const parts=x.split(/\s+as\s+/); names.push([parts[1]||parts[0],parts[0]]);
            }); return '';
        });
        src=src.replace(/^[ \t]*export\s+(const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm,(_,kind,name)=>{names.push([name,name]);return kind+' '+name;});
        if (/^[ \t]*(?:import|export)\s/m.test(src) || /\bimport\.meta\b/.test(src)) throw Error('导出模块格式已变化，请更新网站后重试');
        const result=scene?src:src+'\nreturn {'+names.map(([key,val])=>JSON.stringify(key)+':'+val).join(',')+'};';
        return {code:result,deps};
    }
    async function bundle(sceneCode, sceneUrl) {
        const done=new Map(), pending=new Set(), parts=[];
        const stub='offline:hand';
        const resolve=(specifier,base)=>{
            if(specifier==='./hand-loader.js') return stub;
            const url=new URL(specifier,base);
            if(url.origin!==root.origin || !url.pathname.startsWith(root.pathname) || !(/\/vendor\/three\/.+\.js$/.test(url.pathname)||url.pathname===new URL('perf.js',root).pathname)) throw Error('不支持的离线依赖：'+url.pathname);
            return url.href;
        };
        async function visit(key) {
            if(done.has(key)) return;
            if(pending.has(key)) throw Error('离线模块循环依赖');
            pending.add(key);
            if(key===stub) parts.push('__modules["offline:hand"]={prepareHandAssets:()=>Promise.resolve(),createHandTracker:()=>Promise.reject(Error("离线作品不启用摄像头"))};');
            else {
                const mod=transformModule(await text(key),path=>resolve(path,key),false);
                for(const dep of mod.deps) await visit(dep);
                parts.push('__modules['+JSON.stringify(key)+']=(function(){ "use strict";\n'+mod.code+'\n})();');
            }
            pending.delete(key); done.set(key,true);
        }
        const main=transformModule(sceneCode,path=>resolve(path,sceneUrl),true);
        for(const dep of main.deps) await visit(dep);
        return '(function(){ "use strict"; const __modules=Object.create(null);\n'+parts.join('\n')+'\n'+main.code+'\n})();';
    }
    function script(doc, code) {
        const el=doc.createElement('script');
        // The HTML parser must never interpret embedded text as a closing tag.
        el.textContent=code.replace(/<\/script/gi,'<\\/script');
        doc.body.appendChild(el);
    }
    function rewriteOnce(src, old, replacement) {
        if(src.split(old).length!==2) throw Error('离线作品模板不匹配，请刷新页面');
        return src.replace(old,()=>replacement);
    }
    function offlineBoot() {
        window.onload=null;
        const gift=window.__GIFT__, by=id=>document.getElementById(id);
        const player=new Audio();
        if(gift.audio){player.src=gift.audio.data;player.loop=gift.audio.loop;player.volume=gift.audio.volume;player.preload='metadata';}
        function sync(){by('gift-audio').textContent=player.paused?'♫ 播放音乐':'Ⅱ 暂停音乐';}
        function play(){if(!gift.audio)return;try{const p=player.play();if(p&&p.catch)p.catch(()=>{by('gift-note').textContent='音乐无法自动播放，请点击音乐按钮重试。';sync();});}catch(_){by('gift-note').textContent='该浏览器无法播放此音频格式。';}}
        function pause(){player.pause();sync();}
        window.treeMusic={toggle(){player.paused?play():pause();},stop:pause,start:play};
        player.addEventListener('playing',sync);player.addEventListener('pause',sync);player.addEventListener('ended',sync);
        player.addEventListener('error',()=>{by('gift-note').textContent='此浏览器无法播放内嵌音频，画面仍可欣赏。';});
        window.addEventListener('pagehide',pause);
        document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
        const init=()=>{
            by('main-title').textContent=gift.greeting;
            by('setup-screen').style.display='none';
            by('sys-spinner').style.display='none';
            by('sys-status').textContent='一份送给你的圣诞祝福。点击下方开始欣赏，完全离线。';
            const btn=by('init-btn');btn.removeAttribute('onclick');btn.style.display='block';btn.textContent='开始欣赏';
            by('gift-audio').hidden=!gift.audio;
            by('gift-next').hidden=!gift.photos.length;
            by('gift-credit').textContent=gift.audio&&gift.audio.credit?gift.audio.credit:'';
            btn.addEventListener('click',()=>{
                // Keep the audio play call inside a real user gesture.
                play();
                try {
                    if(typeof window.startThreeEngine!=='function') throw Error('此浏览器未能加载 3D 引擎');
                    window.startThreeEngine();
                    if(window.__threeFailed) throw Error(window.__threeFailed);
                    window.addPhotosToRunningScene(gift.photos);
                    by('system-loader').style.display='none';by('fade-in').classList.add('gone');
                    window.__demoActivate();
                    by('gift-controls').hidden=false;
                } catch(e){pause();by('sys-status').textContent='无法启动 3D：'+(e.message||e)+'。请使用系统浏览器或 Chrome / Safari 打开。';}
            },{once:true});
            by('gift-audio').addEventListener('click',()=>window.treeMusic.toggle());
            by('gift-next').addEventListener('click',()=>window.giftNextPhoto());
            by('gift-tree').addEventListener('click',()=>window.giftToggleTree());
            by('gift-full').addEventListener('click',()=>{try{const el=document.documentElement;if(document.fullscreenElement&&document.exitFullscreen)document.exitFullscreen();else if(el.requestFullscreen)el.requestFullscreen().catch(()=>{});else if(el.webkitRequestFullscreen)el.webkitRequestFullscreen();}catch(_){}});
            ['mousedown','touchstart'].forEach(type=>by('gift-controls').addEventListener(type,e=>e.stopPropagation()));
        };
        if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
    }
    async function exportGift() {
        const btn=document.getElementById('gift-export');
        if(btn.disabled)return;
        btn.disabled=true; const original=btn.textContent;
        try {
            const snapshot=window.getTreeGiftData();
            let used=0;
            const photos=[];
            const pack=async (src, kind)=>{
                const response=await read(src); const blob=await response.blob();
                if(kind==='audio' && /text\/|application\/(?:json|xml)/i.test(blob.type)) throw Error('音乐链接不是可直接保存的音频，请使用本地音频');
                used+=blob.size;
                if(used>MAX_BYTES) throw Error('照片与音乐合计超过 48 MB，请减少照片或压缩音频后重试');
                return dataURL(blob);
            };
            btn.textContent='打包照片…';
            for(const photo of snapshot.photos) photos.push({src:await pack(photo.src,'photo'),aspect:photo.aspect});
            let audio=null;
            if(snapshot.music&&snapshot.music.src){
                btn.textContent='打包音乐…';
                try {audio={data:await pack(new URL(snapshot.music.src,root).href,'audio'),loop:snapshot.music.loop,volume:snapshot.music.volume,credit:snapshot.music.credit||''};}
                catch(e){throw Error('音乐未能离线打包：'+e.message+'。若为在线音频，请改用已下载的本地音乐或关闭音乐后导出。');}
            }
            btn.textContent='打包3D引擎…';
            const sceneUrl=new URL(location.pathname,location.origin).href;
            const doc=new DOMParser().parseFromString(await text(sceneUrl),'text/html');
            const main=doc.querySelector('script[type="module"]');
            const setup=[...doc.querySelectorAll('script:not([src])')].find(e=>e.textContent.includes('let userPhotos = []'));
            if(!main||!setup)throw Error('未找到当前场景的离线模板');
            let scene=main.textContent;
            // Use embedded config rather than URL parameters; no camera initialization.
            scene=scene.replace(/new URLSearchParams\(location\.search\)/g,'new URLSearchParams(window.__GIFT__.query)');
            scene=rewriteOnce(scene,"else if (!isCameraReady && !new URLSearchParams(window.__GIFT__.query).has('demo'))","else if (false)");
            scene+='\nwindow.giftToggleTree=()=>changeState(STATE.mode==="TREE"?"SCATTER":"TREE");\nwindow.giftNextPhoto=()=>{const ps=particleSystem.filter(p=>p.type==="PHOTO");if(!ps.length)return;STATE.photoIndex=(STATE.photoIndex+1)%ps.length;STATE.focusTarget=ps[STATE.photoIndex].mesh;STATE.mode="FOCUS";};\n';
            let classic=rewriteOnce(setup.textContent,"const DEMO = new URLSearchParams(location.search).has('demo');","const DEMO = true;");
            // Keep declarations and touch handlers, but cancel the online startup path.
            const code=await bundle(scene,sceneUrl);
            const config={photos,audio,greeting:snapshot.greeting,query:snapshot.query};
            // The recipient can open the file offline, regardless of the sender's quality lock.
            doc.querySelectorAll('script').forEach(e=>e.remove());
            doc.querySelectorAll('a[href]').forEach(e=>{e.removeAttribute('href');e.removeAttribute('target');});
            doc.querySelectorAll('style').forEach(e=>{if(e.textContent.includes('@font-face'))e.textContent=e.textContent.replace(/@font-face\s*\{[^}]*\}/g,'');});
            doc.querySelectorAll('#gift-export').forEach(e=>e.remove());
            doc.querySelectorAll('link:not([href^="data:"])').forEach(e=>e.remove());
            const policy=doc.createElement('meta');policy.httpEquiv='Content-Security-Policy';policy.content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'";doc.head.prepend(policy);
            doc.title=snapshot.greeting+' · 专属圣诞树';
            const style=doc.createElement('style');
            style.textContent='#diag,#webcam-wrapper,#back-menu,#music-controls,#setup-screen{display:none!important} #gift-controls[hidden],#gift-controls button[hidden]{display:none!important} #gift-controls{position:fixed;z-index:220;bottom:max(12px,env(safe-area-inset-bottom));right:12px;max-width:calc(100vw - 24px);display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;font:12px/1.4 system-ui;color:#efdfb8} #gift-controls button{border:1px solid #ffffff40;border-radius:16px;background:#101827e8;color:#f5ead3;padding:9px 12px;cursor:pointer;font:inherit} #gift-note,#gift-credit{width:100%;text-align:right;font-size:10px;opacity:.8;overflow-wrap:anywhere}';
            doc.head.appendChild(style);
            const controls=doc.createElement('div');controls.id='gift-controls';controls.hidden=true;
            controls.innerHTML='<button id="gift-tree" type="button">聚拢 / 散开</button><button id="gift-next" type="button">下一张照片</button><button id="gift-audio" type="button">♫ 播放音乐</button><button id="gift-full" type="button">全屏</button><div id="gift-note"></div><div id="gift-credit"></div>';
            doc.body.appendChild(controls);
            const notice=doc.createComment('Starlit Christmas Tree / LiranStudio. Original: echoezy9527/christmas-tree-generated-by-gemini-3; upstream: wangxj26/starlit-christmas-tree. Apache-2.0. Three.js r160 Copyright 2010-2023 Three.js Authors (MIT).');
            doc.body.appendChild(notice);
            const license = doc.createElement('template'); license.id='gift-license';
            license.content.appendChild(doc.createTextNode(await text(new URL('../LICENSE',root).href) + '\n\nThree.js MIT License\nCopyright 2010-2023 Three.js Authors\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.'));
            doc.body.appendChild(license);
            // User strings are data, never executable code.
            script(doc,'window.__GIFT__='+JSON.stringify(config).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')+';');
            script(doc,classic);
            script(doc,code);
            script(doc,'('+offlineBoot.toString()+')();');
            const blob=new Blob(['<!doctype html>\n'+doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'});
            const name=(snapshot.greeting||'专属圣诞树').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,40)+' · 圣诞树.html';
            const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
            btn.textContent='已生成 '+(blob.size/1048576).toFixed(1)+' MB';
            setTimeout(()=>{btn.textContent=original;},5000);
        }catch(e){alert('导出未完成：'+(e.message||e));btn.textContent=original;}
        finally{btn.disabled=false;}
    }
    window.exportTreeGift=exportGift;
})();
