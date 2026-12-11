/* Shared background audio controller. Local files stay in the browser. */
(function () {
    'use strict';
    // Add only audio with permission to distribute, for example:
    // { title: 'Track', url: './music/track.mp3' }
    const BUILTIN_TRACKS = [
    {
        "title": "We Wish You a Merry Christmas · 铃声版",
        "url": "./music/we-wish-you-a-merry-christmas-bells.mp3",
        "credit": "Alexander / Orange Free Sounds · CC BY 4.0",
        "source": "https://orangefreesounds.com/we-wish-you-a-merry-christmas-bells/"
    },
    {
        "title": "圣诞颂歌 · 复古八音盒",
        "url": "./music/christmas-carol-antique-music-box.mp3",
        "credit": "thulitt · CC0 1.0",
        "source": "https://freesound.org/people/thulitt/sounds/150026/"
    }
];
    const byId = id => document.getElementById(id);
    const player = new Audio();
    player.preload = 'none';
    let localUrl = '', activeSrc = '', started = false, timer = null, attempt = 0;
    const status = message => {
        byId('music-status').textContent = message;
        byId('music-live-status').textContent = message;
    };
    const syncButtons = () => {
        byId('music-preview').textContent = player.paused ? '试听音乐' : '暂停试听';
        byId('music-toggle').textContent = player.paused ? '♫ 播放音乐' : 'Ⅱ 暂停音乐';
    };
    const clearWatch = () => { clearTimeout(timer); timer = null; };
    function reset() {
        attempt++;
        clearWatch();
        player.pause();
        player.removeAttribute('src');
        player.load();
        activeSrc = '';
        syncButtons();
    }
    function source() {
        if (!byId('music-enabled').checked) return '';
        const mode = byId('music-source').value;
        if (mode === 'none') return '';
        if (mode === 'local') return localUrl;
        if (mode === 'builtin') return BUILTIN_TRACKS[Number(byId('music-track').value)]?.url || '';
        const raw = byId('music-url').value.trim();
        if (!raw) return '';
        let url;
        try { url = new URL(raw); } catch (_) { throw Error('请输入完整的 HTTPS 音频地址'); }
        if (url.protocol !== 'https:' || url.username || url.password) throw Error('仅支持不含登录信息的 HTTPS 音频地址');
        const host = url.hostname.toLowerCase();
        if (host === '163cn.tv' || host === 'y.qq.com' || host === 'music.163.com' ||
            host === 'www.music.163.com' || host === 'c.y.qq.com' || host === 'i.y.qq.com') {
            throw Error('这是音乐平台分享页，不是可直接播放的音频文件');
        }
        return url.href;
    }
    function settingsChanged() {
        const volume = Math.max(0, Math.min(100, Number(byId('music-volume').value) || 0));
        byId('music-volume-label').textContent = volume + '%';
        player.volume = volume / 100;
        player.loop = byId('music-loop').checked;
    }
    function sourceChanged() {
        const track = BUILTIN_TRACKS[Number(byId('music-track').value)];
        const credit = byId('music-track-credit');
        if (credit && track) { credit.textContent = track.credit; credit.href = track.source; }
        reset();
        try { status(source() ? '已选择音乐，可试听。' : '未选择音频，可直接开始。'); }
        catch (error) { status(error.message); }
    }
    function setEnabled() {
        const enabled = byId('music-enabled').checked;
        byId('music-enabled-label').textContent = enabled ? '开启' : '关闭';
        byId('music-settings').hidden = !enabled;
        if (!enabled) {
            pause();
            status('背景音乐已关闭。');
            byId('music-controls').hidden = true;
        } else {
            sourceChanged();
        }
    }
    function changeMode() {
        const mode = byId('music-source').value;
        for (const name of ['local', 'online', 'builtin']) byId('music-' + name).hidden = mode !== name;
        byId('music-preview').hidden = mode === 'none';
        sourceChanged();
    }
    function selectFile(input) {
        const file = input.files && input.files[0];
        input.value = '';
        if (!file) return;
        reset();
        if (localUrl) URL.revokeObjectURL(localUrl);
        localUrl = URL.createObjectURL(file);
        byId('music-btn').classList.add('selected');
        byId('music-btn').textContent = file.name;
        byId('music-source').value = 'local';
        changeMode();
    }
    function play() {
        let src;
        try { src = source(); }
        catch (error) { status(error.message); return; }
        if (!src) { status('未选择音频。'); return; }
        if (activeSrc !== src || player.error) {
            reset();
            player.src = src;
            activeSrc = src;
        }
        settingsChanged();
        const token = ++attempt;
        clearWatch();
        status('正在加载音乐…');
        timer = setTimeout(() => {
            if (token === attempt) status('音乐加载较慢，可暂停后重试；不影响圣诞树体验。');
        }, 15000);
        // Call play synchronously from the user's click, before any await.
        try {
            const result = player.play();
            if (result && result.catch) result.catch(error => {
                if (token !== attempt) return;
                clearWatch();
                status(error.name === 'NotAllowedError' ? '浏览器限制播放，请点击播放重试。' :
                    '音乐播放失败，请检查链接、格式或网络。');
                syncButtons();
            });
        } catch (_) {
            clearWatch(); status('音乐播放失败，请检查链接或文件。'); syncButtons();
        }
    }
    function pause() { attempt++; clearWatch(); player.pause(); status('音乐已暂停。'); syncButtons(); }
    function stop() {
        reset();
        // Keep controls available if the browser restores this scene from history.
        status('音乐已停止。');
    }
    function toggle() { if (player.paused) play(); else pause(); }
    function start() {
        if (started) return;
        started = true;
        const mode = byId('music-source').value;
        let configured = false;
        try { configured = !!source(); } catch (error) { status(error.message); }
        byId('music-controls').hidden = !byId('music-enabled').checked || mode === 'none' || (!configured && mode !== 'online');
        if (configured) {
            if (player.paused) play(); else { settingsChanged(); syncButtons(); }
        }
    }
    player.addEventListener('playing', () => { if (!activeSrc) return; clearWatch(); status('音乐播放中'); syncButtons(); });
    player.addEventListener('pause', syncButtons);
    player.addEventListener('ended', () => { if (!activeSrc) return; clearWatch(); status('音乐播放结束'); syncButtons(); });
    player.addEventListener('error', () => { if (!activeSrc || !player.error) return; clearWatch(); status('无法播放此音频，可能是链接、网络、格式或平台限制。'); syncButtons(); });
    // Snapshot only the selected audio source/settings; no data is uploaded.
    function exportSelection() {
        const src=source();
        if (!src) return null;
        const track=byId('music-source').value==='builtin' ? BUILTIN_TRACKS[Number(byId('music-track').value)] : null;
        return {src,volume:Math.max(0,Math.min(100,Number(byId('music-volume').value)||0))/100,
            loop:byId('music-loop').checked,credit:track ? track.title+' · '+track.credit+' · '+track.source : ''};
    }
    window.treeMusic = { changeMode, sourceChanged, selectFile, settingsChanged, setEnabled, preview:toggle, toggle, start, stop, exportSelection };
    // The script runs after the setup elements are present.
    const trackSelect = byId('music-track');
    if (BUILTIN_TRACKS.length) {
        const option = byId('music-source').querySelector('option[value="builtin"]');
        option.hidden = false; option.disabled = false;
        BUILTIN_TRACKS.forEach((track,i) => {
            const opt = document.createElement('option');
            opt.value = String(i); opt.textContent = track.title; trackSelect.append(opt);
        });
    }
    settingsChanged(); changeMode(); setEnabled();
    // Stop before navigation, including browsers that keep the old document in bfcache.
    document.addEventListener('click', event => {
        const target = event.target;
        if (target && target.closest && target.closest('#back-menu')) stop();
    }, true);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) pause();
    });
    window.addEventListener('pagehide', event => {
        stop();
        if (!event.persisted && localUrl) { URL.revokeObjectURL(localUrl); localUrl = ''; }
    });
    window.addEventListener('pageshow', event => {
        if (event.persisted) stop();
    });
})();