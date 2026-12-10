/* Local ZIP photo import. No network requests or filesystem extraction. */
(function () {
    'use strict';
    const MB = 1024 * 1024;
    const MAX_ZIP = 80 * MB, MAX_TOTAL = 100 * MB, MAX_PHOTO = 20 * MB;
    const types = {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',heic:'image/heic',heif:'image/heif',bmp:'image/bmp'};
    async function inflate(bytes, expected) {
        if (!globalThis.DecompressionStream) throw Error('此浏览器不支持解压，请用 Chrome 或创建不压缩的 ZIP');
        let stream;
        try { stream = new DecompressionStream('deflate-raw'); }
        catch (_) { throw Error('此浏览器不支持 ZIP 解压，请用 Chrome 或创建不压缩的 ZIP'); }
        const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
        const result = new Uint8Array(expected);
        let pos = 0;
        try {
            while (true) {
                const {done,value} = await reader.read();
                if (done) break;
                if (pos + value.length > expected) throw Error('ZIP 解压大小异常');
                result.set(value,pos); pos += value.length;
            }
            if (pos !== expected) throw Error('ZIP 解压大小不符');
            return result;
        } finally { try { await reader.cancel(); } catch (_) {} }
    }
    window.readPhotoZip = async function (file) {
        if (!file || file.size > MAX_ZIP) throw Error('ZIP 文件需小于 80 MB');
        const data = new Uint8Array(await file.arrayBuffer());
        const view = new DataView(data.buffer);
        const u16 = p => view.getUint16(p,true), u32 = p => view.getUint32(p,true);
        let end = -1;
        for (let p = data.length - 22; p >= Math.max(0,data.length - 65557); p--) {
            if (u32(p) === 0x06054b50 && p + 22 + u16(p+20) === data.length) { end = p; break; }
        }
        if (end < 0 || u16(end+4) || u16(end+6) || u16(end+8) !== u16(end+10)) throw Error('不是完整的普通 ZIP 文件');
        const count = u16(end+10), offset = u32(end+16), size = u32(end+12);
        if (count > 2000 || offset + size > end) throw Error('ZIP 目录过大或损坏');
        let p = offset, total = 0;
        const entries = [], decoder = new TextDecoder();
        for (let i=0;i<count;i++) {
            if (p+46>offset+size || u32(p)!==0x02014b50) throw Error('ZIP 目录损坏');
            const flags=u16(p+8), method=u16(p+10), packed=u32(p+20), plain=u32(p+24);
            const n=u16(p+28), extra=u16(p+30), comment=u16(p+32), local=u32(p+42);
            const next=p+46+n+extra+comment;
            if (next>offset+size) throw Error('ZIP 文件名损坏');
            const full=decoder.decode(data.subarray(p+46,p+46+n));
            p=next;
            const name=full.split(/[\\/]/).pop();
            const type=types[name.split('.').pop().toLowerCase()];
            if (!name || !type || full.startsWith('__MACOSX/') || name.startsWith('._')) continue;
            if ((flags&1) || (method!==0 && method!==8)) throw Error('不支持加密或特殊压缩格式的 ZIP');
            if (plain>MAX_PHOTO || total+plain>MAX_TOTAL || entries.length>=100) throw Error('一次最多 100 张、单张 20 MB、解压合计 100 MB');
            if (local+30>offset || u32(local)!==0x04034b50 || u16(local+8)!==method) throw Error('ZIP 文件头损坏');
            const start=local+30+u16(local+26)+u16(local+28);
            if (start+packed>offset) throw Error('ZIP 图片数据损坏');
            if (method===0 && packed!==plain) throw Error('ZIP 图片大小不符');
            entries.push({name,type,method,plain,start,packed}); total+=plain;
        }
        if (!entries.length) throw Error('ZIP 内未找到支持的图片');
        const result=[];
        for(const entry of entries) {
            const bytes=data.subarray(entry.start,entry.start+entry.packed);
            const raw=entry.method===0?bytes:await inflate(bytes,entry.plain);
            result.push(new File([raw],entry.name,{type:entry.type,lastModified:file.lastModified}));
        }
        return result;
    };
})();