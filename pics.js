/* Pictures you add: kept on this device, and shared through the "pictures" branch of the GitHub project.
   Every device reads that branch. Only a device with a GitHub key (made by the owner, kept on that device) can write to it. */
const Pics = (() => {
  const me = {repo:"senacrafted/core-six", branch:"pictures"};
  const raw = f => `https://raw.githubusercontent.com/${me.repo}/${me.branch}/${f}`;
  const read = (k,d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch(e){ return d; } };
  const openDB = () => new Promise((ok,no) => { const q = indexedDB.open("coresix-pictures",1); q.onupgradeneeded = () => q.result.createObjectStore("pics"); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  async function store(mode, fn){ const db = await openDB(); try { return await new Promise((ok,no) => { const t = db.transaction("pics",mode), r = fn(t.objectStore("pics")); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
  async function all(){ const ks = await store("readonly", s => s.getAllKeys()), vs = await store("readonly", s => s.getAll()); return Object.fromEntries(ks.map((k,i)=>[k,vs[i]])); }
  /* removed pictures are remembered with a time, so a removal travels to other devices too */
  const gone = () => read("coresix.gone",{}), setGone = (k,t) => { const g = gone(); if (t) g[k] = t; else delete g[k]; localStorage.setItem("coresix.gone", JSON.stringify(g)); };
  const put = async (k,rec) => { await store("readwrite", s => s.put(rec,k)); setGone(k); };
  const del = async k => { await store("readwrite", s => s.delete(k)); setGone(k, Date.now()); };
  const key = () => { try { return localStorage.getItem("coresix.ghkey") || ""; } catch(e){ return ""; } };
  const setKey = v => v ? localStorage.setItem("coresix.ghkey", v) : localStorage.removeItem("coresix.ghkey");
  /* bring in anything newer than what this device has; the newest change wins. Returns how many changed */
  async function pull(idx){
    if (!idx){ const r = await fetch(raw("pictures.json?"+Date.now()), {cache:"no-store"}); if (!r.ok) return 0; idx = await r.json(); }
    me.idx = idx;
    const have = await all(), g = gone(); let n = 0;
    for (const k of Object.keys(idx)){
      const r = idx[k]; if (!/^\w+$/.test(k) || !(r.t > Math.max(have[k] ? have[k].t : 0, g[k]||0))) continue;
      if (r.gone){ if (have[k]){ await store("readwrite", s => s.delete(k)); n++; } continue; }
      const f = await fetch(raw(r.f)); if (!f.ok) continue;
      await put(k, {buf:await f.arrayBuffer(), type:"image/jpeg", t:r.t}); n++;
    }
    return n;
  }
  async function api(path, body, method){
    const r = await fetch(`https://api.github.com/repos/${me.repo}/${path}`, {method:method||(body?"POST":"GET"), cache:"no-store", headers:{Authorization:"Bearer "+key(), Accept:"application/vnd.github+json"}, body:body?JSON.stringify(body):undefined});
    if (!r.ok){ const e = new Error("github"); e.status = r.status; throw e; } return r.json();
  }
  const b64 = buf => new Promise((ok,no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(",")+1)); r.onerror = no; r.readAsDataURL(new Blob([buf])); });
  /* both ways, in one commit */
  async function sync(tries=3){
    const ref = await api("git/ref/heads/"+me.branch), tip = ref.object.sha, base = (await api("git/commits/"+tip)).tree.sha;
    const idx = JSON.parse(atob((await api("contents/pictures.json?ref="+tip)).content.replace(/\s/g,"")));
    const got = await pull(idx), have = await all(), g = gone(), tree = []; let sent = 0;
    const old = k => { if (idx[k] && idx[k].f) tree.push({path:idx[k].f, mode:"100644", type:"blob", sha:null}); };
    for (const k in have) if (!k.startsWith("unsorted_") && have[k].t > (idx[k] ? idx[k].t : 0)){ const b = await api("git/blobs", {content:await b64(have[k].buf), encoding:"base64"}); old(k); const f = `${k}.${have[k].t}.jpg`; tree.push({path:f, mode:"100644", type:"blob", sha:b.sha}); idx[k] = {f, t:have[k].t}; sent++; }
    for (const k in g) if (idx[k] && !idx[k].gone && g[k] > idx[k].t){ old(k); idx[k] = {t:g[k], gone:1}; sent++; }
    if (sent){
      tree.push({path:"pictures.json", mode:"100644", type:"blob", content:JSON.stringify(idx,null,1)});
      const t = await api("git/trees", {base_tree:base, tree}), c = await api("git/commits", {message:`Pictures: ${sent} change${sent===1?"":"s"}`, tree:t.sha, parents:[tip]});
      try { await api("git/refs/heads/"+me.branch, {sha:c.sha}, "PATCH"); } catch(e){ if ((e.status===409||e.status===422) && tries>1) return sync(tries-1); throw e; }   // another device wrote first
    }
    return {got, sent, total:Object.keys(have).length};
  }
  return {me, store, all, put, del, key, setKey, pull, sync};
})();
