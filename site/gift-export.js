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
            license.content.appendChild(doc.createTextNode("\n                                 Apache License\n                           Version 2.0, January 2004\n                        http://www.apache.org/licenses/\n\n   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION\n\n   1. Definitions.\n\n      \"License\" shall mean the terms and conditions for use, reproduction,\n      and distribution as defined by Sections 1 through 9 of this document.\n\n      \"Licensor\" shall mean the copyright owner or entity authorized by\n      the copyright owner that is granting the License.\n\n      \"Legal Entity\" shall mean the union of the acting entity and all\n      other entities that control, are controlled by, or are under common\n      control with that entity. For the purposes of this definition,\n      \"control\" means (i) the power, direct or indirect, to cause the\n      direction or management of such entity, whether by contract or\n      otherwise, or (ii) ownership of fifty percent (50%) or more of the\n      outstanding shares, or (iii) beneficial ownership of such entity.\n\n      \"You\" (or \"Your\") shall mean an individual or Legal Entity\n      exercising permissions granted by this License.\n\n      \"Source\" form shall mean the preferred form for making modifications,\n      including but not limited to software source code, documentation\n      source, and configuration files.\n\n      \"Object\" form shall mean any form resulting from mechanical\n      transformation or translation of a Source form, including but\n      not limited to compiled object code, generated documentation,\n      and conversions to other media types.\n\n      \"Work\" shall mean the work of authorship, whether in Source or\n      Object form, made available under the License, as indicated by a\n      copyright notice that is included in or attached to the work\n      (an example is provided in the Appendix below).\n\n      \"Derivative Works\" shall mean any work, whether in Source or Object\n      form, that is based on (or derived from) the Work and for which the\n      editorial revisions, annotations, elaborations, or other modifications\n      represent, as a whole, an original work of authorship. For the purposes\n      of this License, Derivative Works shall not include works that remain\n      separable from, or merely link (or bind by name) to the interfaces of,\n      the Work and Derivative Works thereof.\n\n      \"Contribution\" shall mean any work of authorship, including\n      the original version of the Work and any modifications or additions\n      to that Work or Derivative Works thereof, that is intentionally\n      submitted to Licensor for inclusion in the Work by the copyright owner\n      or by an individual or Legal Entity authorized to submit on behalf of\n      the copyright owner. For the purposes of this definition, \"submitted\"\n      means any form of electronic, verbal, or written communication sent\n      to the Licensor or its representatives, including but not limited to\n      communication on electronic mailing lists, source code control systems,\n      and issue tracking systems that are managed by, or on behalf of, the\n      Licensor for the purpose of discussing and improving the Work, but\n      excluding communication that is conspicuously marked or otherwise\n      designated in writing by the copyright owner as \"Not a Contribution.\"\n\n      \"Contributor\" shall mean Licensor and any individual or Legal Entity\n      on behalf of whom a Contribution has been received by Licensor and\n      subsequently incorporated within the Work.\n\n   2. Grant of Copyright License. Subject to the terms and conditions of\n      this License, each Contributor hereby grants to You a perpetual,\n      worldwide, non-exclusive, no-charge, royalty-free, irrevocable\n      copyright license to reproduce, prepare Derivative Works of,\n      publicly display, publicly perform, sublicense, and distribute the\n      Work and such Derivative Works in Source or Object form.\n\n   3. Grant of Patent License. Subject to the terms and conditions of\n      this License, each Contributor hereby grants to You a perpetual,\n      worldwide, non-exclusive, no-charge, royalty-free, irrevocable\n      (except as stated in this section) patent license to make, have made,\n      use, offer to sell, sell, import, and otherwise transfer the Work,\n      where such license applies only to those patent claims licensable\n      by such Contributor that are necessarily infringed by their\n      Contribution(s) alone or by combination of their Contribution(s)\n      with the Work to which such Contribution(s) was submitted. If You\n      institute patent litigation against any entity (including a\n      cross-claim or counterclaim in a lawsuit) alleging that the Work\n      or a Contribution incorporated within the Work constitutes direct\n      or contributory patent infringement, then any patent licenses\n      granted to You under this License for that Work shall terminate\n      as of the date such litigation is filed.\n\n   4. Redistribution. You may reproduce and distribute copies of the\n      Work or Derivative Works thereof in any medium, with or without\n      modifications, and in Source or Object form, provided that You\n      meet the following conditions:\n\n      (a) You must give any other recipients of the Work or\n          Derivative Works a copy of this License; and\n\n      (b) You must cause any modified files to carry prominent notices\n          stating that You changed the files; and\n\n      (c) You must retain, in the Source form of any Derivative Works\n          that You distribute, all copyright, patent, trademark, and\n          attribution notices from the Source form of the Work,\n          excluding those notices that do not pertain to any part of\n          the Derivative Works; and\n\n      (d) If the Work includes a \"NOTICE\" text file as part of its\n          distribution, then any Derivative Works that You distribute must\n          include a readable copy of the attribution notices contained\n          within such NOTICE file, excluding those notices that do not\n          pertain to any part of the Derivative Works, in at least one\n          of the following places: within a NOTICE text file distributed\n          as part of the Derivative Works; within the Source form or\n          documentation, if provided along with the Derivative Works; or,\n          within a display generated by the Derivative Works, if and\n          wherever such third-party notices normally appear. The contents\n          of the NOTICE file are for informational purposes only and\n          do not modify the License. You may add Your own attribution\n          notices within Derivative Works that You distribute, alongside\n          or as an addendum to the NOTICE text from the Work, provided\n          that such additional attribution notices cannot be construed\n          as modifying the License.\n\n      You may add Your own copyright statement to Your modifications and\n      may provide additional or different license terms and conditions\n      for use, reproduction, or distribution of Your modifications, or\n      for any such Derivative Works as a whole, provided Your use,\n      reproduction, and distribution of the Work otherwise complies with\n      the conditions stated in this License.\n\n   5. Submission of Contributions. Unless You explicitly state otherwise,\n      any Contribution intentionally submitted for inclusion in the Work\n      by You to the Licensor shall be under the terms and conditions of\n      this License, without any additional terms or conditions.\n      Notwithstanding the above, nothing herein shall supersede or modify\n      the terms of any separate license agreement you may have executed\n      with Licensor regarding such Contributions.\n\n   6. Trademarks. This License does not grant permission to use the trade\n      names, trademarks, service marks, or product names of the Licensor,\n      except as required for reasonable and customary use in describing the\n      origin of the Work and reproducing the content of the NOTICE file.\n\n   7. Disclaimer of Warranty. Unless required by applicable law or\n      agreed to in writing, Licensor provides the Work (and each\n      Contributor provides its Contributions) on an \"AS IS\" BASIS,\n      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or\n      implied, including, without limitation, any warranties or conditions\n      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A\n      PARTICULAR PURPOSE. You are solely responsible for determining the\n      appropriateness of using or redistributing the Work and assume any\n      risks associated with Your exercise of permissions under this License.\n\n   8. Limitation of Liability. In no event and under no legal theory,\n      whether in tort (including negligence), contract, or otherwise,\n      unless required by applicable law (such as deliberate and grossly\n      negligent acts) or agreed to in writing, shall any Contributor be\n      liable to You for damages, including any direct, indirect, special,\n      incidental, or consequential damages of any character arising as a\n      result of this License or out of the use or inability to use the\n      Work (including but not limited to damages for loss of goodwill,\n      work stoppage, computer failure or malfunction, or any and all\n      other commercial damages or losses), even if such Contributor\n      has been advised of the possibility of such damages.\n\n   9. Accepting Warranty or Additional Liability. While redistributing\n      the Work or Derivative Works thereof, You may choose to offer,\n      and charge a fee for, acceptance of support, warranty, indemnity,\n      or other liability obligations and/or rights consistent with this\n      License. However, in accepting such obligations, You may act only\n      on Your own behalf and on Your sole responsibility, not on behalf\n      of any other Contributor, and only if You agree to indemnify,\n      defend, and hold each Contributor harmless for any liability\n      incurred by, or claims asserted against, such Contributor by reason\n      of your accepting any such warranty or additional liability.\n\n   END OF TERMS AND CONDITIONS\n\n   APPENDIX: How to apply the Apache License to your work.\n\n      To apply the Apache License to your work, attach the following\n      boilerplate notice, with the fields enclosed by brackets \"[]\"\n      replaced with your own identifying information. (Don't include\n      the brackets!)  The text should be enclosed in the appropriate\n      comment syntax for the file format. We also recommend that a\n      file or class name and description of purpose be included on the\n      same \"printed page\" as the copyright notice for easier\n      identification within third-party archives.\n\n   Copyright [yyyy] [name of copyright owner]\n\n   Licensed under the Apache License, Version 2.0 (the \"License\");\n   you may not use this file except in compliance with the License.\n   You may obtain a copy of the License at\n\n       http://www.apache.org/licenses/LICENSE-2.0\n\n   Unless required by applicable law or agreed to in writing, software\n   distributed under the License is distributed on an \"AS IS\" BASIS,\n   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.\n   See the License for the specific language governing permissions and\n   limitations under the License.\n" + '\n\nThree.js MIT License\nCopyright 2010-2023 Three.js Authors\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.'));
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
