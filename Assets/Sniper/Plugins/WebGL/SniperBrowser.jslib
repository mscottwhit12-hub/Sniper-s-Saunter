// Browser helpers for the in-game pose editor's export.
// The game usually runs inside a launcher/host page (iframe), where downloads and clipboard access from the
// game loop are often blocked silently. So SniperShowExport opens a real HTML window over the game with the
// text in a box and buttons the user clicks directly (a genuine click is what browsers require).
mergeInto(LibraryManager.library, {
  SniperShowExport: function (namePtr, textPtr) {
    var name = UTF8ToString(namePtr), text = UTF8ToString(textPtr);
    var old = document.getElementById('sniper-export'); if (old) old.remove();
    var wrap = document.createElement('div'); wrap.id = 'sniper-export';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font:14px system-ui,sans-serif';
    var box = document.createElement('div');
    box.style.cssText = 'background:#fff;color:#111;border-radius:10px;padding:16px;width:min(720px,92vw);max-height:90vh;display:flex;flex-direction:column;gap:10px;box-shadow:0 8px 30px rgba(0,0,0,.4)';
    var h = document.createElement('div'); h.innerHTML = '<b>Send these corrections to Claude</b><br>Click <b>Copy</b> and paste into the chat, or <b>Download</b> to save <code>' + name + '</code> and upload it.';
    var ta = document.createElement('textarea'); ta.value = text; ta.readOnly = true;
    ta.style.cssText = 'width:100%;height:40vh;font:12px monospace;box-sizing:border-box';
    var msg = document.createElement('div'); msg.style.cssText = 'min-height:1.2em;font-weight:600';
    var row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
    function btn(label, fn) { var b = document.createElement('button'); b.textContent = label; b.style.cssText = 'padding:8px 14px;font-size:14px;cursor:pointer'; b.onclick = fn; row.appendChild(b); return b; }
    function fallbackCopy() {
      ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      msg.style.color = ok ? '#08702a' : '#a00';
      msg.textContent = ok ? 'Copied. Paste it into the chat with Ctrl+V (Cmd+V on a Mac).' : 'Your browser blocked copying. The text is selected: press Ctrl+C (Cmd+C on a Mac), then paste it into the chat.';
    }
    btn('Copy', function () {
      if (navigator.clipboard && navigator.clipboard.writeText)
        navigator.clipboard.writeText(text).then(function () { msg.style.color = '#08702a'; msg.textContent = 'Copied. Paste it into the chat with Ctrl+V (Cmd+V on a Mac).'; }, fallbackCopy);
      else fallbackCopy();
    });
    var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    var a = document.createElement('a'); a.href = url; a.download = name; a.textContent = 'Download ' + name;
    a.style.cssText = 'padding:8px 14px;border:1px solid #888;border-radius:3px;color:#111;text-decoration:none;background:#eee';
    a.onclick = function () { msg.style.color = '#333'; msg.textContent = 'If nothing was saved, your browser or the launcher blocked downloads here. Use Copy instead.'; };
    row.appendChild(a);
    btn('Close', function () { URL.revokeObjectURL(url); wrap.remove(); });
    // keep the game from swallowing keys (Ctrl+C etc.) while this window is open
    ['keydown', 'keyup', 'keypress'].forEach(function (ev) { wrap.addEventListener(ev, function (e) { e.stopPropagation(); }, true); });
    box.appendChild(h); box.appendChild(ta); box.appendChild(msg); box.appendChild(row); wrap.appendChild(box);
    document.body.appendChild(wrap);
    ta.focus(); ta.select();
  }
});
