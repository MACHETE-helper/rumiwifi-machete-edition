"use strict";
const $ = id => document.getElementById(id);
const tabId=Number(location.hash.slice(1));
const phrases=new Map(), edits=new Map(), skipped=new Set();
const fields=new Map(), saved=new Map();
let mode="new", port, online=false, busy=false;
const language={sourceLanguage:"zh",targetLanguage:"ru"};
let localTranslator;
const forms={one:"фраза",few:"фразы",many:"фраз",other:"фразы"};
$("size").textContent=MiRu.size.toLocaleString("ru-RU")+" "+forms[new Intl.PluralRules("ru").select(MiRu.size)];
$("build").textContent="Версия "+chrome.runtime.getManifest().version;

function notice(text) {
  $("notice").textContent=text;
  $("notice").hidden=!text;
}
function current() {return mode==="new" ? phrases : saved;}
function counts() {
  $("num").textContent=phrases.size;
  $("ownNum").textContent=saved.size;
  $("untranslated").setAttribute("aria-pressed",String(mode==="new"));
  $("custom").setAttribute("aria-pressed",String(mode==="saved"));
  $("table").hidden=!current().size;
  $("empty").hidden=!!current().size;
  $("machine").hidden=mode==="saved";
  $("download").hidden=mode==="saved";
  $("explain").textContent=mode==="new" ?
    "Введи перевод вручную или запроси подсказки у встроенного переводчика Chrome. При первом запуске Chrome может скачать языковые пакеты. Проверь варианты перед сохранением." :
    "Так переводятся твои подписи. Чтобы вернуть исходный вариант, нажми × рядом с нужной строкой.";
  $("status").textContent=online?"Вкладка роутера подключена":"Нет связи с вкладкой";
  $("status").className=online?"up":"";
  $("emptyTitle").textContent=mode==="saved"?"Своих переводов пока нет":
    online?"Новых подписей пока нет":"Открой меню роутера";
  $("emptyMessage").textContent=mode==="saved"?"Здесь появятся переводы, которые ты сохранишь.":
    online?"На текущем экране не найдено подходящих фраз. Открой другие разделы, подсказки и списки на вкладке роутера.":
    "Открой 192.168.31.1, обнови страницу и нажми значок MiWiFi RU в этой же вкладке.";
}
function addRow(source,draft) {
  const row=document.createElement("div");
  row.className="row";
  const text=document.createElement("span");
  text.lang="zh-CN";text.textContent=source;
  const field=document.createElement("textarea");
  field.name="translation";
  field.rows=1;field.maxLength=480;
  field.placeholder="Перевод на русский";
  field.setAttribute("aria-label","Перевод для "+source);
  field.value=edits.get(source) ?? draft;
  field.addEventListener("input",()=>edits.set(source,field.value));
  const del=document.createElement("button");
  del.className="remove";del.type="button";del.textContent="×";
  del.title=mode==="new"?"Исключить из этого списка":"Убрать из моего словаря";
  del.setAttribute("aria-label",del.title+" · "+source);
  del.addEventListener("click",async()=>{
    if(mode==="saved") {
      if(!confirm("Убрать перевод «"+source+"» из своего словаря?")) return;
      const updated=new Map(saved);
      updated.delete(source);
      try {await chrome.storage.local.set({corrections:[...updated]});}
      catch {notice("Chrome не удалось сохранить изменения.");return;}
      saved.delete(source);
      skipped.delete(source);
    } else {
      phrases.delete(source);
      skipped.add(source);
    }
    edits.delete(source);fields.delete(source);row.remove();
    counts();
  });
  row.append(text,field,del);fields.set(source,field);
  $("rows").append(row);
}
function draw() {
  fields.clear();$("rows").replaceChildren();
  for (const [source,ru] of current()) addRow(source,ru);
  counts();
}
function merge(data) {
  if(data?.type!=="labels"||!Array.isArray(data.rest))return;
  online=true;
  for(const source of data.rest){
    if(!MiRu.validSource(source) || saved.has(source) || phrases.has(source) || skipped.has(source)) continue;
    if(phrases.size>=500) {notice("Собрано 500 подписей. Сохрани список, затем открой редактор заново.");break;}
    phrases.set(source,"");
    if(mode==="new")addRow(source,"");
  }
  counts();
}
function connect() {
  if(!Number.isInteger(tabId)||tabId<=0){counts();return;}
  if(port)port.disconnect();
  const live=chrome.tabs.connect(tabId,{name:"mi-ru-review",frameId:0});
  port=live;
  live.onMessage.addListener(merge);
  live.onDisconnect.addListener(()=>{
    void chrome.runtime.lastError;
    if (live!==port)return;
    online=false;port=null;counts();
  });
}
chrome.tabs.onUpdated.addListener((id,change)=>{
  if(id===tabId && change.status==="complete")connect();
});
$("scan").onclick=()=>{notice("");if(port)port.postMessage({type:"scan"});else connect();};
for(const [id,next] of [["untranslated","new"],["custom","saved"]]){
  $(id).onclick=()=>{if(!busy){mode=next;notice("");draw();}};
}
$("download").onclick=()=>{
  const blob=new Blob(["\uFEFF"+[...phrases.keys()].join("\r\n")+"\r\n"],{type:"text/plain;charset=utf-8"});
  const link=document.createElement("a");
  link.href=URL.createObjectURL(blob);link.download="MiWiFi-phrases.txt";
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
};
$("save").onclick=async()=>{
  const next=new Map(saved);
  const updated=[];
  for(const [source,el] of fields) {
    const ru=el.value.trim().replace(/[\n\r\t]+/g," ");
    if(!ru && mode==="new")continue;
    if(!MiRu.validSource(source) || !MiRu.validTarget(ru)) {
      notice("Проверь выделенную строку. Нужен перевод без иероглифов и угловых скобок.");
      el.focus();return;
    }
    if(next.get(source)!==ru) {next.set(source,ru);updated.push(source);}
  }
  if(!updated.length) {notice("Нет новых переводов для сохранения.");return;}
  try {await chrome.storage.local.set({corrections:[...next]});}
  catch {notice("Chrome не удалось сохранить переводы. Проверь свободное место на диске.");return;}
  for(const s of updated){saved.set(s,next.get(s));phrases.delete(s);edits.delete(s);}
  draw();notice("Сохранено переводов — "+updated.length+". Изменения применяются на странице роутера.");
};
$("machine").onclick=async()=>{
  if(busy || mode!=="new")return;
  if(!("Translator" in self)){
    notice("В этом Chrome нет встроенного переводчика. Введи перевод вручную или скачай список фраз.");
    return;
  }
  const todo=[...fields].filter(([,el])=>!el.value.trim());
  if(!todo.length){notice("Все поля уже заполнены.");return;}
  busy=true;
  for(const id of ["save","machine","untranslated","custom"]) $(id).disabled=true;
  try {
    notice("Подготовка языковых пакетов Chrome. Оставь эту вкладку открытой.");
    if(!localTranslator) {
      const state=await Translator.availability(language);
      if(state==="unavailable") throw Error("no model");
      localTranslator=await Translator.create({...language,monitor(m){
        m.addEventListener("downloadprogress",e=>notice("Загрузка языковых пакетов Chrome · "+Math.round(e.loaded*100)+" %"));
      }});
    }
    let done=0;
    for(const [source,el] of todo){
      if(!el.isConnected || el.value.trim())continue;
      const result=(await localTranslator.translate(source)).trim().replace(/[\n\r\t]+/g," ");
      if(el.isConnected && !el.value.trim() && MiRu.validTarget(result)){
        el.value=result;edits.set(source,result);done++;
      }
    }
    notice("Подготовлено подсказок — "+done+". Проверь их и нажми «Сохранить».");
  } catch {
    notice("Chrome не смог выполнить локальный перевод. Можно ввести свой вариант или скачать список фраз.");
  } finally {
    busy=false;
    for(const id of ["save","machine","untranslated","custom"]) $(id).disabled=false;
  }
};
async function init() {
  const data=await chrome.storage.local.get("corrections");
  for (const [zh,ru] of data.corrections||[]) if(MiRu.validSource(zh)&&MiRu.validTarget(ru))saved.set(zh,ru);
  draw();connect();
}
init();
