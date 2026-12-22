"use strict";
(() => {
  if (location.hostname !== "192.168.31.1") return;
  const DEVICE_NAME="#deviceName,.device-name,.deviceName,.devname,.dev-name,.device .name,.devices .name,.device-list .name";
  const SKIP_TREE = [
    "script","style","noscript","template","textarea","pre","code","kbd","samp","svg","canvas",
    "[contenteditable]:not([contenteditable=false])","[translate=no]",".notranslate","[data-ssid]","[data-user-value]",
    ".ssid",".wifi-ssid",".ssid-value",
    "#ssid",".hostname",".host-name",".mac-address",".ip-address",
    ".password-value",".serial-number",".deviceid",".sn-value",".user-name",".username",".log-content"
  ].join(",");
  const SKIP=SKIP_TREE+","+DEVICE_NAME;
  const ROUTER_NAME=".router-name,.routername,.routerName,#routername,#routerName,#router-name,.router_name,#router_name";
  const LOCATION_SCOPE=ROUTER_NAME+",#hd,#header,header,.profile,.router-info,.router-location,.router-location-name,.router-place,.router-hd,.topbar,.router,.map-label,.mod-map,.topology,.router-status,.router-state,#router,#map,.map-router,#mapRouter,[id*='router' i],[class*='router-' i]";
  const NETWORK_NAME=".wifi-name,.wifiName,.ssid-name,#wifiName";
  const speedPanel="[id*='bandwidth' i],[id*='speed' i],[class*='bandwidth' i],[class*='speed' i],[class*='qos' i],#qos";
  const zonePanel="[class*='timezone' i],[id*='timezone' i],[name*='timezone' i],[class*='time-zone' i],[id*='time_zone' i]";
  const zoneStart=/^\s*[(（]?\s*(?:UTC|GMT)\s*(?:[+＋\-−－–]|[)）])/i;
  const zoneOnly=/^\s*[(（](?:UTC|GMT)\s*(?:[+＋\-−－–]\s*\d{1,2}(?:[:：]\d{2})?)?[)）]$/i;
  const places=new Map([["家","Дом"],["家庭","Дом"],["家里","Дом"],["公司","Офис"],["办公室","Офис"],["其他","Другое"],["其它","Другое"]]);
  const rangeLabel=/^(开始|起始|结束|终止)ip(?:地址)?:?$/;
  const plain = ["placeholder","title","alt","aria-label","aria-description","data-original-title","data-placeholder"];
  const watch = [...plain,"label","value","type"];
  const changes = new WeakMap();
  const ports = new Set();
  let reportTimer, applied=0, ready=false;

  // Remember only rewritten labels, on their DOM nodes. External redraws win.
  function rewrite(node, field, input, write, wifi, speed=false, zone=false, afterOffset=false) {
    if (!input) return;
    const fields = changes.get(node);
    const pair = fields && fields.get(field);
    if (!pair && !MiRu.han.test(input) && !(speed && /^Mbps$/i.test(input.trim()))) return;
    const raw = pair && pair.output === input ? pair.input : input;
    let output = MiRu.render(raw, wifi, speed, zone);
    if (field==="text" && output.trim()==="Доступ в интернет" &&
        /^(访问外网|访问互联网|上网权限)$/.test(MiRu.clean(raw))) {
      output=accessHeading(node.parentElement,output);
    }
    if (afterOffset && output!==raw && !/^\s/.test(output)) output=" "+output;
    if (field==="text" && /^当前使用的mac地址是:?$/i.test(MiRu.clean(raw)) && output.trim()!==raw.trim()) {
      output=output.trimEnd().replace(/:?$/,": ");
    }
    if (output === input) {
      if (pair && pair.output !== input) fields.delete(field);
      return;
    }
    write(output);
    if (output !== raw) {
      const cache = fields || new Map();
      cache.set(field, {input:raw, output});
      changes.set(node, cache);
      applied++;
    } else if (fields) fields.delete(field);
  }

  function accessHeading(el,caption) {
    const heading=el.closest("th,[role=columnheader],.panel-title,.mod-hd,.hd,.device-list,.devices,#devices,.device-hd,.list-hd");
    if (!heading) {
      const width=el.getBoundingClientRect().width;
      const group=el.parentElement;
      const nearby=group && group.childElementCount<=5 && !group.matches("body,form") &&
        /连网设备|联网设备|Устройства Wi-Fi|Проводные устройства/.test(group.textContent);
      if (!nearby && (!width || width>128))return caption;
    }
    if(!el.hasAttribute("title"))el.title=caption.trim();
    el.setAttribute("data-mi-ru-access","");
    return caption.replace("Доступ в интернет","Интернет");
  }
  function deviceMarker(node,el,name) {
    const marked=MiRu.deviceLabel(node.data);
    if(marked!==node.data) {
      node.data=marked;
      applied++;
      return true;
    }
    // Only allow a separate label after the name or the divider. An actual
    // device called 本机, even in an inner span, keeps its name.
    if(!name || !/^本[机機]$/.test(node.data.trim()))return false;
    const before=node.previousSibling || (el!==name && el.previousSibling);
    if(!before || !before.textContent.trim())return false;
    if(el===name && !/[|｜丨]\s*$/.test(before.textContent))return false;
    const space=/\s$/.test(before.textContent) || /^\s/.test(node.data) ? "" : " ";
    node.data=space+node.data.replace(/本[机機]/,word=>MiRu.render(word));
    applied++;
    return true;
  }
  function useLocation(node,el) {
    // Only a known, parenthesised location at the end. Preserve the whole name,
    // even when it is Chinese or includes brackets of its own.
    const source=node.data;
    const part=source.match(/^(.*?)(?:\s*)[（(]\s*(家|家庭|家里|公司|办公室|其他|其它)\s*[）)](\s*)$/s);
    if (part) {
      const leading=part[1] ? part[1]+" " : source.match(/^\s*/)[0];
      node.data=leading+"("+places.get(part[2])+")"+part[3];
      return true;
    }
    const word=source.trim();
    if(!places.has(word)) return false;
    let current=node;
    for(let depth=0;depth<=2 && current;depth++,current=current.parentElement){
      const before=current.previousSibling?.textContent || "";
      const after=current.nextSibling?.textContent || "";
      if(/[（(]\s*$/.test(before) && /^\s*[）)]/.test(after)) {
        node.data=source.replace(word,places.get(word));
        return true;
      }
      if(current===el.closest(LOCATION_SCOPE))break;
    }
    return false;
  }
  function speedContext(el) {
    if(el.closest(speedPanel))return true;
    const area=el.closest("form,[role=dialog],.dialog,.d-content,.dialog-content,.mod-bandwidth");
    return !!area && (/Mbps|Мбит\/с|设置外网带宽|Скорость интернета/i.test(area.textContent)
      || !!area.querySelector("input[name*='speed' i],input[name*='bandwidth' i],input[name='upload'],input[name='download'],input[name='upband'],input[name='downband']"));
  }
  function flagLayout(el,raw) {
    if (/^从备份(?:文件|中)?(?:恢复|还原)(?:路由器的?)?(?:设置|配置)$/.test(raw) && !el.children.length) {
      el.setAttribute("data-mi-ru-restore","");
      return;
    }
    let type="";
    if (/^当前管理终端的mac地址/.test(raw))type="mac";
    if (/^数字输入格式(?:应)?为/.test(raw))type="number";
    if (!type) return;
    const hint=el.closest(".t,.tip,.form-tip,.form-error,.err-tip,.error-msg,.validation-msg")||el;
    if(hint.matches("body,form,.form-item,.dialog")||hint.querySelector("input,button,select,textarea"))return;
    hint.setAttribute("data-mi-ru-hint",type);
  }
  // MiWiFi may build the list outside the dialog, then copy an already
  // translated label into the selected control. Detect both by the UTC prefix.
  function markZone(el) {
    if(el.closest("select,option,optgroup,textarea,input"))return;
    const row=el.closest("li,[role=option],.select-option,.select-item,.drop-item,.select-menu dd,.select-list dd");
    const field=el.closest("[role=combobox],.select-content,.select-text,.select-value,.select-title,.select-show,.form-item-select .ipt-text,.form-item-select .v");
    const menuItem=el.parentElement?.matches(".select-menu,.select-list,.select-options,.drop-list,[role=listbox]");
    const item=row || field || (menuItem || el.closest(".form-item-select") ? el : null);
    if (!item || item.querySelector("input,button,select,textarea,ul,ol,[role=listbox]"))return;
    const type=row || menuItem ? "option" : "current";
    if(item.getAttribute("data-mi-ru-zone")!==type)item.setAttribute("data-mi-ru-zone",type);
  }
  function followsZonePrefix(node) {
    let part=node;
    for(let depth=0;depth<3 && part;depth++,part=part.parentElement){
      if (part.previousSibling) return zoneOnly.test(part.previousSibling.textContent);
      if (!part.parentElement?.matches("span,b,strong,em,i,a,small")) break;
    }
    return false;
  }
  function isWifiValue(node) {
    // The firmware sometimes puts an unmarked span after the caption.
    // Its content can be a Chinese SSID or a password, not a menu item.
    for (let part=node, i=0; part && i<3; part=part.parentElement,i++) {
      let prev=part.previousSibling;
      while (prev && prev.nodeType===3 && !prev.data.trim()) prev=prev.previousSibling;
      if (prev && /^(?:wi[\s‐‑–-]*fi\s*(?:名称|密码)|(?:Имя сети|Пароль) Wi-Fi)\s*[:：]$/i.test(prev.textContent.trim())) return true;
      if (prev || !part.parentElement?.matches("span,b,strong,i,em,small")) break;
    }
    return false;
  }
  function wifiCaption(node) {
    // Keep the SSID byte-for-byte, even if it looks like a UI term.
    if (/^\s*Имя сети Wi-Fi\s*[:：]/i.test(node.data))return true;
    const prefix=/^(\s*)wi[\s‐‑–-]*fi\s*名称\s*[:：]([ \t\u00a0]?)/i;
    if (!prefix.test(node.data))return false;
    node.data=node.data.replace(prefix,(_,pre)=>pre+"Имя сети Wi-Fi: ");
    return true;
  }
  // Some help texts use inline emphasis around the protocol name.
  // Match only a known whole phrase and keep the original inline nodes.
  function inlineHelp(el) {
    const line=el.closest("p,li,h2,h3,h4,dd");
    if(!line || !line.childElementCount || line.childElementCount>8 ||
       ![...line.children].every(tag=>tag.matches("b,strong,span,em,i") &&
          !tag.attributes.length && !tag.childElementCount &&
          /^(DDNS|PPTP|L2TP|VPN|MU-MIMO|Beamforming|Wi-Fi)$/i.test(tag.textContent.trim())))return false;
    const src=line.textContent;
    if(!MiRu.han.test(src))return false;
    const ru=MiRu.render(src);
    if(ru===src || MiRu.han.test(ru))return false;
    let rest=ru;
    const replacements=[];
    for(const item of line.childNodes) {
      if(item.nodeType===1){
        if(!rest.startsWith(item.textContent))return false;
        rest=rest.slice(item.textContent.length);
      } else if(item.nodeType===3) {
        const end=item.nextElementSibling ? rest.indexOf(item.nextElementSibling.textContent) : rest.length;
        if(end<0)return false;
        replacements.push([item,rest.slice(0,end)]);
        rest=rest.slice(end);
      }
    }
    if(rest)return false;
    for(const [text,value] of replacements)text.data=value;
    applied++;
    return true;
  }
  function units(node,el) {
    const word=node.data.trim();
    if (/^Mbps$/i.test(word) && speedContext(el)) {
      node.data=node.data.replace(word,"Мбит/с");
    } else if (/^MU-MIMO\s*\/\s*Beamforming$/i.test(word) && el.closest("h1,h2,h3,h4,.hd,.tit,.title,.mod-hd")) {
      node.data=node.data.replace(word,"MU-MIMO и Beamforming");
    } else if (word==="SN" && el.closest("small,dt,th,.label,.k,.tit,.name,.title,.meta,.router-info,.info")) {
      node.data=node.data.replace(word,"Серийный номер");
    } else if (/^(?:2\.4|[56])G(?:Hz)?$/i.test(word) && el.closest(".freq,.frequency,.band,h2,h3,.wifi-info,.wifi-band,.wifi-hd,.wifi-status")) {
      const number=word.replace(/G(Hz)?$/i,"").replace(".",",");
      if(/Hz$/i.test(word))node.data=node.data.replace(word,number+" ГГц");
      else if(/^Hz$/i.test(node.nextSibling?.textContent?.trim()||"") && !node.nextSibling.firstElementChild){
        const next=node.nextSibling;
        node.data=node.data.replace(word,number);
        next.textContent="\u00a0ГГц";
      }
    }
  }
  function onText(node) {
    const el=node.parentElement;
    if (!el) return;
    const chinese=MiRu.han.test(node.data);
    const ascii=!chinese && /^(?:Mbps|SN|(?:2\.4|[56])G(?:Hz)?|MU-MIMO\s*\/\s*Beamforming)$/i.test(node.data.trim());
    const zoneLabel=zoneStart.test(node.data);
    if ((!chinese && !changes.has(node) && !ascii && !zoneLabel) || el.closest(SKIP_TREE))return;
    const choice = el.closest("option");
    if (choice && !choice.hasAttribute("value")) { onChoice(choice); return; }
    if (isWifiValue(node))return;
    const name=el.closest(DEVICE_NAME);
    if (!name && chinese && wifiCaption(node))return;
    if(el.closest(NETWORK_NAME))return;
    if (!choice && chinese && /本[机機]\s*$/.test(node.data) && !el.closest(ROUTER_NAME) && deviceMarker(node,el,name))return;
    if (name)return;
    if (chinese && (el.closest(LOCATION_SCOPE) || /[（(]\s*(?:家|家庭|家里|公司|办公室|其他|其它)\s*[）)]\s*$/.test(node.data)) && useLocation(node,el)) return;
    if (el.closest(ROUTER_NAME)) return;
    if (zoneLabel)markZone(el);
    if (!chinese && !ascii && !changes.has(node))return;
    if(ascii){units(node,el);return;}
    if (chinese && inlineHelp(el))return;
    if (/^[和与]$/.test(node.data.trim()) && [el,el.parentElement].some(parent=>
      parent && /^(tcp[和与]udp|udp[和与]tcp)$/.test(MiRu.clean(parent.textContent)))) {
      node.data=" и ";
      return;
    }
    // MiWiFi positions .k over a text field. A short visible caption and a
    // right inset leave the first three columns of digits unobstructed.
    if (chinese) {
      flagLayout(el,MiRu.clean(node.data));
      const label=el.closest(".k,label,.form-label,.input-label") || el;
      if (rangeLabel.test(MiRu.clean(node.data)) && !label.querySelector("input,textarea,select") &&
          (label.closest(".form-item,.input-group,.field") || label.parentElement?.querySelector(":scope > input"))) {
        label.setAttribute("data-mi-ru-range","");
      } else if (label.hasAttribute("data-mi-ru-range")) label.removeAttribute("data-mi-ru-range");
    }
    const previous=changes.get(node)?.get("text");
    const raw=previous?.output===node.data ? previous.input : node.data;
    const speed=/^(上传|下载)[:：]?$/.test(raw.trim()) && speedContext(el);
    const afterOffset=!zoneLabel && followsZonePrefix(node);
    rewrite(node,"text",node.data,value => {node.data=value;},isWifi(el),speed,afterOffset || !!el.closest(zonePanel),afterOffset);
  }
  function isWifi(el) {
    return !!el.closest("form[id*='wifi' i],form[class*='wifi' i],.wifi-settings,.wifi-set,[class*='ssid' i],label[for*='ssid' i]");
  }
  function onChoice(el) {
    if(el.hasAttribute("value")) {
      // The submitted value is explicit. Custom drop-downs can also read option.text.
      if(el.hasAttribute("label")) rewrite(el,"label",el.label,value=>{el.label=value;},false,false,!!el.closest(zonePanel));
      return;
    }
    // Changing the text of an option without a value changes form submission.
    // Translate its presentation label instead. Re-evaluate if the page rewrites it.
    const previous=changes.get(el)?.get("option");
    const implicit=!el.hasAttribute("label") || (previous?.implicit && previous.output === el.getAttribute("label"));
    const original = implicit ? el.text : (previous && previous.output === el.label ? previous.input : el.label);
    const output=MiRu.render(original,false,false,!!el.closest(zonePanel));
    if (implicit && output===original) {
      if (previous?.implicit && el.hasAttribute("label")) el.removeAttribute("label");
      changes.get(el)?.delete("option");
    } else if (el.label !== output) {
      el.label=output;
      const cache=changes.get(el)||new Map();
      cache.set("option",{input:original,output,implicit});
      changes.set(el,cache);
      applied++;
    }
  }
  function labelAttrs(el) {
    const attrs=plain.slice();
    if (el.localName==="optgroup") attrs.push("label");
    if (el.localName==="input" && ["button","submit","reset"].includes(el.type) && !el.hasAttribute("name")) attrs.push("value");
    return attrs;
  }
  function onElement(el) {
    if (el.closest(SKIP) || el.closest(ROUTER_NAME) || el.closest(NETWORK_NAME)) return;
    if (el.localName==="option") onChoice(el);
    for (const field of labelAttrs(el)) {
      if (!el.hasAttribute(field)) continue;
      const raw=el.getAttribute(field);
      const speed=field!=="value" && (/^(上传|下载|Mbps)[:：]?$/i.test(raw.trim()) || changes.get(el)?.has(field)) && speedContext(el);
      rewrite(el,field,raw,value=>el.setAttribute(field,value),isWifi(el),speed,!!el.closest(zonePanel));
    }
  }
  function scan(root) {
    if (root.nodeType===Node.TEXT_NODE) { onText(root); return; }
    if (root.nodeType===Node.ELEMENT_NODE) {
      if (root.closest(SKIP_TREE)) return;
      onElement(root);
    }
    const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
      acceptNode(n) {return n.nodeType===1 && n.matches(SKIP_TREE) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;}
    });
    let n;
    while((n=it.nextNode())) {
      if(n.nodeType===3) onText(n);
      else if(n.hasAttributes() || n.localName==="option") onElement(n);
    }
  }
  function sendReport() {
    reportTimer=undefined;
    if (!ports.size || !document.body) return;
    const rest=new Set();
    const collect=(text,el)=>{
      if(!text || !MiRu.han.test(text) || rest.size>=200) return;
      const trimmed=text.trim().replace(/\s+/g," ");
      if(!MiRu.validSource(trimmed) || !el || el.closest(SKIP) || el.closest(ROUTER_NAME) || el.closest(NETWORK_NAME) ||
          el.closest("[hidden],[aria-hidden=true],input[type=hidden],.device .name,[data-user-value]")) return;
      const target=el.closest("select")||el;
      if (!target.getClientRects().length || getComputedStyle(target).visibility==="hidden") return;
      rest.add(trimmed);
    };
    const it=document.createTreeWalker(document.body,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
    let n;
    while ((n=it.nextNode()) && rest.size<200) {
      if (n.nodeType===3) {
        if(!n.parentElement?.closest("option") && MiRu.han.test(n.data) && !isWifiValue(n)) collect(n.data,n.parentElement);
      } else {
        if (n.localName==="option") collect(n.label,n);
        for(const a of labelAttrs(n)) if(n.hasAttribute(a)) collect(n.getAttribute(a),n);
      }
    }
    for (const port of ports) {
      try {port.postMessage({type:"labels",rest:[...rest],size:MiRu.size,applied});}
      catch {ports.delete(port);}
    }
  }
  function wantReport() {
    if(ports.size && !reportTimer) reportTimer=setTimeout(sendReport,300);
  }
  const observer=new MutationObserver(records=>{
    const roots = new Set();
    for (const rec of records) {
      if (rec.type==="attributes") { if (rec.target.isConnected) onElement(rec.target); }
      else if (rec.type==="characterData") { if (rec.target.isConnected) onText(rec.target); }
      else {
        if (rec.target.localName==="option" && rec.target.isConnected && !rec.target.closest(SKIP)) onChoice(rec.target);
        for(const n of rec.addedNodes) if(n.nodeType===1 || n.nodeType===3) roots.add(n);
      }
    }
    for (const n of roots) {
      if (n.isConnected && !roots.has(n.parentNode)) scan(n);
    }
    wantReport();
  });
  const start=()=>{
    if(ready) return;
    ready=true;
    observer.observe(document,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:watch});
    scan(document);
    wantReport();
  };
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",start,{once:true});
  else start();
  function setCustom(rows) {
    MiRu.fill(rows);
    if(ready) {scan(document); wantReport();}
  }
  chrome.storage.local.get("corrections").then(data=>setCustom(data.corrections));
  chrome.storage.onChanged.addListener((diff,area)=>{
    if(area==="local" && diff.corrections) setCustom(diff.corrections.newValue);
  });
  chrome.runtime.onConnect.addListener(port=>{
    if(port.name!=="mi-ru-review" || port.sender?.id!==chrome.runtime.id) return;
    ports.add(port);
    port.onDisconnect.addListener(()=>ports.delete(port));
    port.onMessage.addListener(message=>{if(message?.type==="scan") {scan(document);wantReport();}});
    wantReport();
  });
})();
