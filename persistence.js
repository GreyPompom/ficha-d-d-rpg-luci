/* Session storage stays on this device. No session data is sent to GitHub. */
(() => {
  const status = document.getElementById('saveStatus');
  const fileStatus = document.getElementById('jsonFileStatus');
  const offlineStatus = document.getElementById('offlineStatus');
  let db, fileHandle = null, fileQueue = Promise.resolve(), revision = 0;
  const say = text => { status.textContent = text; };
  const openDb = new Promise(resolve => {
    try {
      const request = indexedDB.open('luci-offline', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('storage');
      request.onsuccess = () => { db = request.result; resolve(db); };
      request.onerror = () => resolve(null);
    } catch (_) { resolve(null); }
  });
  async function read(id) {
    await openDb;
    if (!db) return null;
    return new Promise(resolve => {
      const request = db.transaction('storage').objectStore('storage').get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
  }
  async function put(id, value) {
    await openDb;
    if (!db) return false;
    return new Promise(resolve => {
      try {
        const transaction = db.transaction('storage', 'readwrite');
        transaction.objectStore('storage').put(value, id);
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = transaction.onabort = () => resolve(false);
      } catch (_) { resolve(false); }
    });
  }
  function valid(value) {
    return value && typeof value === 'object' && !Array.isArray(value) && value.version === 1;
  }
  function showFile() {
    fileStatus.textContent = fileHandle ? `Arquivo vinculado: ${fileHandle.name}.` : 'Nenhum arquivo vinculado. A ficha continua salva neste navegador.';
    document.getElementById('disconnectJson').hidden = !fileHandle;
    document.getElementById('reconnectJson').hidden = !fileHandle;
  }
  function writeFile(snapshot) {
    if (!fileHandle) return;
    const target = fileHandle;
    fileQueue = fileQueue.catch(() => {}).then(async () => {
      if (target !== fileHandle) return;
      if (await target.queryPermission({mode:'readwrite'}) !== 'granted') {
        fileStatus.textContent = `Arquivo ${target.name}: clique em Reconectar JSON para autorizar a gravação. Os dados continuam salvos no navegador.`;
        return;
      }
      const writable = await target.createWritable();
      await writable.write(snapshot);
      await writable.close();
      fileStatus.textContent = `JSON atualizado: ${target.name}, ${new Date().toLocaleTimeString('pt-BR')}.`;
    }).catch(() => {
      fileStatus.textContent = 'Não foi possível atualizar o JSON. Os dados continuam no navegador; exporte um backup.';
    });
  }
  save = function () {
    revision++;
    const snapshot = JSON.stringify({...state, savedAt:new Date().toISOString()});
    let local = false;
    try { localStorage.setItem(key, snapshot); local = true; } catch (_) {}
    if (local) say(`Salvo neste aparelho às ${new Date().toLocaleTimeString('pt-BR')}.`);
    put('session', JSON.parse(snapshot)).then(ok => {
      if (!local) say(ok ? 'Salvo neste aparelho (banco local).' : 'Não foi possível salvar. Exporte um backup JSON antes de fechar.');
    });
    writeFile(snapshot);
  };
  // Save while typing, including when the field still has focus at close time.
  document.addEventListener('input', event => {
    const el = event.target;
    if (el.id === 'notebook') return; // Already connected to save() by the sheet.
    const limits = {humanHp:D.hp,tempHp:9999,beastHp:current()?.hp || 0,d8:2,d10:1,deathSuccess:3,deathFail:3};
    const resourceLimits = {slots:3,wild:2,hands:5,divine:2};
    const resource = el.dataset.resource;
    if (resource in resourceLimits && el.value !== '') {
      state[resource] = clamp(el.value, 0, resourceLimits[resource]); save();
    } else if (el.id in limits && el.value !== '') {
      state[el.id] = clamp(el.value, 0, limits[el.id]); save();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  window.addEventListener('pagehide', () => save());
  async function restore() {
    const startRevision = revision;
    let primary = null;
    try { primary = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) {}
    const backup = await read('session');
    if (revision === startRevision && !valid(primary) && valid(backup)) {
      state = sanitize(backup); render();
      say('Sessão recuperada da cópia local.');
    } else if (valid(primary)) say('Sessão restaurada. Alterações são salvas automaticamente neste aparelho.');
    else say('Salvamento automático ativo neste aparelho.');
    fileHandle = await read('jsonHandle');
    showFile();
    if (!('showSaveFilePicker' in window)) fileStatus.textContent = 'Este navegador permite exportar e importar JSON. O vínculo automático com arquivo exige um navegador compatível, como Chrome ou Edge.';
    if (fileHandle) writeFile(JSON.stringify({...state,savedAt:new Date().toISOString()}));
  }
  document.getElementById('connectJson').addEventListener('click', async () => {
    try {
      const handle = await window.showSaveFilePicker({suggestedName:'luci-sessao.json',types:[{description:'Sessão de Luci',accept:{'application/json':['.json']}}]});
      fileHandle = handle; await put('jsonHandle', handle); showFile(); save();
    } catch (error) {
      if (error.name !== 'AbortError') fileStatus.textContent = 'Arquivo não vinculado. Use Exportar backup JSON para salvar uma cópia.';
    }
  });
  document.getElementById('reconnectJson').addEventListener('click', async () => {
    try {
      if (fileHandle && await fileHandle.requestPermission({mode:'readwrite'}) === 'granted') save();
      else fileStatus.textContent = 'Permissão não concedida; a sessão continua salva no navegador.';
    } catch (_) { fileStatus.textContent = 'Não foi possível reconectar; vincule novamente o arquivo.'; }
  });
  document.getElementById('disconnectJson').addEventListener('click', async () => {
    await fileQueue.catch(() => {}); fileHandle = null; await put('jsonHandle', null); showFile();
  });
  document.getElementById('connectJson').hidden = !('showSaveFilePicker' in window);
  if (!('showSaveFilePicker' in window)) fileStatus.textContent = 'Este navegador permite exportar e importar JSON; o vínculo automático com arquivo exige um navegador compatível, como Chrome ou Edge.';
  restore();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    offlineStatus.textContent = 'Preparando ficha, imagens, livro e documentos para acesso offline…';
    navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
      offlineStatus.textContent = 'Disponível offline neste aparelho. Reabra este mesmo endereço, mesmo sem internet.';
      if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
    }).catch(() => {
      offlineStatus.textContent = 'O modo offline não foi preparado. Mantenha a página aberta ou baixe e extraia o pacote completo.';
    });
  } else {
    offlineStatus.textContent = 'Versão local: mantenha os arquivos extraídos juntos para abrir a ficha e suas imagens sem internet.';
  }
})();
