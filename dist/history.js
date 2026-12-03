'use strict';
const list = document.querySelector('#recentImages');
const historyNote = document.querySelector('#historyNote');
const dbReady = new Promise((resolve, reject) => {
  const request = indexedDB.open('binary-visuals-history', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('entries', {keyPath:'id'});
    request.result.createObjectStore('images');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function historyTransaction(stores, mode, operation) {
  const db = await dbReady;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const request = operation(tx);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

async function refreshHistory() {
  const entries = await historyTransaction(['entries'], 'readonly', tx => tx.objectStore('entries').getAll());
  entries.sort((a,b) => b.savedAt - a.savedAt);
  list.replaceChildren();
  for (const entry of entries) {
    const row = document.createElement('li');
    const open = document.createElement('button');
    open.className = 'history-open';
    open.textContent = entry.name;
    const date = document.createElement('small');
    date.textContent = new Date(entry.savedAt).toLocaleString();
    open.append(date);
    open.onclick = async () => {
      try {
        const file = await historyTransaction(['images'], 'readonly', tx => tx.objectStore('images').get(entry.id));
        if (!file) throw new Error('Missing image');
        await loadImage(file, false);
      } catch { historyNote.textContent = 'Could not reopen this image.'; }
    };
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + entry.name);
    remove.onclick = async () => {
      try {
        await historyTransaction(['entries','images'], 'readwrite', tx => {
          tx.objectStore('entries').delete(entry.id);
          return tx.objectStore('images').delete(entry.id);
        });
        await refreshHistory();
      } catch { historyNote.textContent = 'Could not remove this image.'; }
    };
    row.append(open, remove);
    list.append(row);
  }
  historyNote.textContent = entries.length ? 'Saved in this browser. Select an image to reopen it.' : 'Pictures you upload will appear here on this device.';
}

async function rememberImage(file) {
  try {
    const id = crypto.randomUUID();
    await historyTransaction(['entries','images'], 'readwrite', tx => {
      tx.objectStore('entries').add({id, name:file.name, savedAt:Date.now()});
      return tx.objectStore('images').add(file, id);
    });
    await refreshHistory();
  } catch { historyNote.textContent = 'This image opened, but browser storage could not save it.'; }
}
refreshHistory().catch(() => { historyNote.textContent = 'History storage is unavailable in this browser.'; });

