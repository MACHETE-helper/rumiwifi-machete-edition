"use strict";
// Work on a whole label. Do not replace arbitrary fragments of device names.
const MiRu = (() => {
  const han = /\p{Script=Han}/u;
  const clean = s => s.normalize("NFKC").replace(/[\s\u200b\u200c\ufeff]+/g, "")
    .replace(/[‐‑–]/g, "-").replace(/[“”„]/g,'"').replace(/wi-?fi/gi, "wifi").toLowerCase();
  const book = new Map(Object.entries(MI_RU_WORDS).map(([s, t]) => [clean(s), t]));
  const zones = new Map(Object.entries(MI_RU_ZONES).map(([s,t])=>[clean(s),t]));
  const extra = new Map();
  const lookup = key => extra.get(key) || book.get(key);
  function validSource(s) {
    // Only short UI strings. Omit addresses, account-like tokens, URLs and arbitrary Latin names.
    return typeof s === "string" && s.length > 0 && s.length <= 240 && han.test(s)
      && !/[\x00-\x1f<>{}\[\]@_\\=|$#&%`]|https?:|www\.|stok|token|[a-z0-9]{16}|\d{6}|(?:\d+\.){2}\d|(?:[\da-f]{2}[:-]){2}|[^\s]\/\//i.test(s)
      && !/[a-z]/i.test(s.replace(/mu[-‑ ]?mimo|beamforming|pptp|l2tp|dynamic domain name (?:server|service|system)|point[ -]to[ -]point tunneling protocol|layer 2 tunneling protocol|virtual private network|app|utc|gmt|wi-?fi|mesh|iptv|wpa\d?|miui|redmi|xiaomi|qos|wan|lan|ipv[46]|pppoe|dhcp|wps|mtu|ddns|dns|vpn|upnp|nat|cpu|mac|ssid|dmz|tcp|udp|ip|led|usb|rom|mbps|mb\/s|gbps|ghz|mhz|2\.4g|5g|[0-9]+[gmk]/gi,""));
  }
  const validTarget = s => typeof s === "string" && !!s.trim() && s.length <= 480 && !/[\p{Script=Han}<>\x00-\x1f]/u.test(s);
  function fill(pairs) {
    extra.clear();
    if (Array.isArray(pairs)) for (const row of pairs) {
      if (Array.isArray(row) && validSource(row[0]) && validTarget(row[1])) {
        extra.set(clean(row[0]), row[1].trim());
      }
    }
  }
  function simple(k) {
    const direct = lookup(k);
    if (direct) return direct;
    const m = k.match(/^(.+?)(\.{2,}|。|:|!|\?|,|、)$/);
    if (m && lookup(m[1])) {
      const ru = lookup(m[1]);
      const mark = m[2].startsWith(".") ? "…" : ({"。":".","、":","}[m[2]] || m[2]);
      return /[.!?…]$/.test(ru) ? ru : ru + mark;
    }
    const parenthesized = k.match(/^\((.+)\)$/);
    if (parenthesized && lookup(parenthesized[1])) return "(" + lookup(parenthesized[1]) + ")";
    return null;
  }
  // Only translate cities within a zone label. A city on its own can be a device name.
  const zonePrefix=/^(\(?(?:UTC|GMT)\s*(?:[+-]\s*\d{1,2}(?::\d{2})?)?\)?)\s*/i;
  function timeZone(text, inZone=false) {
    const src=text.normalize("NFKC").replace(/[−‐‑–]/g,"-").replace(/[\u200b-\u200f\ufeff]/g,"").trim();
    const m=src.match(zonePrefix);
    if (!m && !inZone && !/[,、]/.test(src)) return null;
    const prefix=m ? m[1].replace(/\s/g,"")+" " : "";
    const names=src.slice(m ? m[0].length : 0);
    // Keep the firmware's original offset, including fractional hours.
    const utc=clean(names).match(/^(?:协调世界时|世界协调时|协调世界时间|世界标准时间)([+-])(\d{1,2})(?::?(\d{2}))?$/);
    if(utc && (m || inZone)){
      const offset=(utc[1]==="-"?"−":"+")+utc[2].padStart(2,"0")+":"+(utc[3]||"00");
      return prefix+"Всемирное время "+offset;
    }
    const parts=names.split(/[,、]/).map(s=>s.trim());
    if(parts.some(s=>!s))return null;
    const translations=parts.map(s=>zones.get(clean(s)));
    // A new spelling should not prevent the other cities from displaying in Russian.
    if(!translations.some(Boolean) || (!m && !inZone && !translations.every(Boolean)))return null;
    return prefix+translations.map((ru,i)=>ru||parts[i]).join(", ");
  }
  const kind={稳定版:"стабильная",开发版:"для разработчиков",内测版:"тестовая",测试版:"тестовая",公测版:"бета",正式版:"официальная"};
  function firmware(text) {
    const s=text.replace(/[：]/g,":").replace(/[\s\u200b]+/g," ").trim();
    const m=s.match(/^(?:(Mi\s*WiFi|系统版本|系统ROM版本|固件版本)\s*:?\s*)?(?:(稳定版|开发版|内测版|测试版|公测版|正式版)\s*)?(v?\d+(?:\.\d+){1,4})?\s*(稳定版|开发版|内测版|测试版|公测版|正式版)?\s*(?:[|·]?\s*MAC\s*地址\s*:?\s*((?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2})?)?$/i);
    if (!m || (!m[2]&&!m[4]&&!/MAC\s*地址/i.test(s))) return null;
    const channel = kind[m[2]||m[4]];
    const prefix = !m[1] ? "" : /^mi/i.test(m[1]) ? "MiWiFi" : "Прошивка:";
    const chunks = [prefix,m[3],channel && (m[3] || /MAC\s*地址/i.test(s) ? "("+channel+")":channel)].filter(Boolean);
    if(/MAC\s*地址/i.test(s)){
      if(chunks.length)chunks.push("·");
      chunks.push("MAC-адрес:");
      if(m[5])chunks.push(m[5]);
    }
    return chunks.join(" ");
  }
  // Preserve the device name verbatim. Only the trailing MiWiFi marker is UI.
  function deviceLabel(text) {
    return text.replace(/\s*[|｜丨]\s*(本机|本機)(\s*)$/u,
      (_,key,end)=>" | "+lookup(key)+end);
  }
  function render(source, wifi=false, speed=false, inZone=false) {
    const txt = source.trim();
    if (!txt || txt.length > 1200) return source;
    if (speed && /^mbps$/i.test(txt)) return source.replace(txt,"Мбит/с");
    if (!han.test(txt)) return source;
    const k = clean(txt);
    let out = simple(k);
    let m;
    if(speed && !extra.has(k) && /^(上传|下载):?$/.test(k)){
      out=(k.startsWith("上传")?"Отдача":"Загрузка")+(k.endsWith(":")?":":"");
    }
    if(!out && (m=k.match(/^数字输入格式(?:应)?为:?["'「]?([x0#]{1,8})\.([x0#]{1,4})["'」]?[。.!]?$/))) {
      const digits="123456789012";
      out="Формат "+digits.slice(0,m[1].length)+"."+digits.slice(m[1].length,m[1].length+m[2].length);
    }
    if(!out && (inZone || /utc|gmt|[,、]/.test(k))) out=timeZone(txt,inZone);
    if(!out && /版|mac地址/.test(k)) out=firmware(txt);
    if(!out && k.length>15 && /ddns|beamforming|pptp|l2tp|vpn/.test(k)) {
      // Redmi uses several punctuation and quotation variants in help panels.
      const key=k.replace(/[“”「」"]/g,"").replace(/帐号/g,"账号").replace(/波束成型/g,"波束成形")
        .replace(/多用户多输入多输出/g,"多用户多入多出").replace(/^(\d+)[、)]/,"$1.").replace(/[;。.]$/,"");
      out=lookup(key)||lookup(key+"。")||lookup(key+";");
    }
    if (!out && (m=k.match(/^连接设备数量:?(\d+|--|—)(?:台|个)?$/))) {
      out="Устройств в сети: " + (m[1]==="--" ? "—" : m[1]);
    }
    if (!out && (m=k.match(/^©(\d{4}(?:-\d{4})?)(redmi|小米)路由器$/))) {
      out="© "+m[1]+" "+(m[2]==="redmi"?"Redmi":"Xiaomi");
    }
    if (!out && (m=txt.match(/^服务热线\s*[:：]?\s*([0-9][0-9 -]{4,24})$/))) out="Поддержка: "+m[1];
    if (!out && (m=txt.match(/^当前使用的MAC地址是\s*[:：]?\s*((?:[a-f0-9]{2}[:-]){5}[a-f0-9]{2})$/i))) out="Текущий MAC-адрес: "+m[1];
    if (wifi && /^名称:?$/.test(k) && !extra.has(k)) out = "Имя сети" + (k.endsWith(":") ? ":" : "");
    if (!out && (m=k.match(/^当前版本:?v?(\d+(?:\.\d+){1,4})[,。]?(?:你|您)的版本是最新的,无需升级[。.]?$/))) {
      out = "Версия " + m[1] + " актуальна. Обновление не требуется.";
    }
    if (!out && (m=k.match(/^[,。]((?:你|您)的版本是最新的,无需升级)[。.]?$/))) out = ". Обновление не требуется.";
    if (!out && (m=k.match(/^(当前版本|最新版本|系统版本|固件版本|rom版本|版本|路由器版本):?v?(\d+(?:\.\d+){1,4})(,?)$/))) {
      out = lookup(m[1]) + " " + m[2] + (m[3] ? ". " : "");
    }
    if (!out && (m=txt.match(/^(.{1,22}?)\s*[:：]\s*((?:[0-9a-fA-F.:%\-\u00a0/ ]+|[0-9.]+\s*(?:[kmg]?b(?:ps|\/s)?|mhz|ghz))?)$/i)) && lookup(clean(m[1]))) {
      out = lookup(clean(m[1])) + ": " + m[2];
    }
    if (!out && (m=txt.match(/^((?:IP|MAC)\s*地址)\s+([a-fA-F\d.:-]+)$/i))) out = lookup(clean(m[1])) + ": " + m[2];
    if (!out && (m=k.match(/^(2\.4g|5g(?:-1|-2)?|6g)(?:hz)?(?:无线|wifi)?(?:连网|联网|接入|连接)设备(?:\(?(\d+)(?:台)?\)?)?$/))) {
      out = "Устройства Wi-Fi " + m[1].replace("2.4","2,4").replace(/g(-(\d))?$/,(_,a,b)=>" ГГц"+(b?" ("+b+")":"")) + (m[2]?" ("+m[2]+")":"");
    }
    if (!out && (m=k.match(/^(\d+)(?:台|个)(?:设备|终端|设备已连接|在线设备|连网设备|联网设备)?$/))) out=m[1]+" устр.";
    if (!out && (m=k.match(/^(.+?)\((\d+)(?:个|台)?\)$/)) && simple(m[1])) out = simple(m[1])+" ("+m[2]+")";
    if (!out && (m=k.match(/^(?:自动(?:选择)?\()?当前(?:信道|频道):?(\d+)\)?$/))) out = (k.startsWith("自动")?"Авто · ":"") + "канал " + m[1];
    if (!out && (m=k.match(/^信道(\d+)$/))) out = "Канал "+m[1];
    if (!out && (m=k.match(/^自动\((\d+)(mhz)?\)$/))) out = "Авто (" + m[1] + (m[2]?" МГц":"") + ")";
    if (!out && (m=k.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日([\d:]{0,8})$/))) {
      out=m[3].padStart(2,"0")+"."+m[2].padStart(2,"0")+"."+m[1]+(m[4]?" "+m[4]:"");
    }
    if (!out && (m=k.match(/^(在线时长|运行时间|已运行时间|系统运行时间|连接时长|已运行|剩余|已连接|租约时间)?:?((?:\d+(?:天|小时|分钟|时|分|秒))+)$/))) {
      const prefix = m[1] === "已运行" ? "Время работы" : lookup(m[1]);
      out=(prefix ? prefix+": ":"") + [...m[2].matchAll(/(\d+)(天|小时|分钟|时|分|秒)/g)].map(a=>a[1]+" "+lookup(a[2])).join(" ");
    }
    if (!out && (m=k.match(/^(?:倒计时)?(\d+)秒后(自动重启|重启|重新连接|返回首页|重试|自动关闭)$/))) {
      out = (lookup(m[2]) || "Автоматическое закрытие") + " через " + m[1] + " с";
    }
    if (!out && (m=k.match(/^(.{1,28}):(.{1,28})$/)) && simple(m[1]) && simple(m[2])) out = simple(m[1])+": "+simple(m[2]);
    if (!out && k.includes("。")) {
      const parts=k.split("。").filter(Boolean).map(simple);
      if (parts.length > 1 && parts.every(Boolean)) out=parts.map(p=>/[.!?…]$/.test(p)?p:p+".").join(" ");
    }
    if (!out) return source;
    return source.slice(0,source.indexOf(txt)) + out + source.slice(source.indexOf(txt)+txt.length);
  }
  return {render, deviceLabel, fill, validSource, validTarget, clean, han, size:book.size};
})();
