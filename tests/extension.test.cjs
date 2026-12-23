"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const extension = path.join(__dirname, "..", "MiWiFi-RU");
const read = file => fs.readFileSync(path.join(extension, file), "utf8");
const manifest = JSON.parse(read("manifest.json"));
const { MiRu, MI_RU_WORDS, MI_RU_ZONES } = vm.runInNewContext(
  read("dictionary.js") + "\n" + read("translate.js") +
  "\n;({ MiRu, MI_RU_WORDS, MI_RU_ZONES })"
);

test("Manifest, scope and bundled files", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["storage"]);
  assert.equal(manifest.content_scripts.length, 1);
  const [content] = manifest.content_scripts;
  assert.deepEqual(content.matches, ["http://192.168.31.1/*", "https://192.168.31.1/*"]);
  for (const file of [...content.js, manifest.background.service_worker, "panel.js"]) {
    new vm.Script(read(file), { filename: file });
  }
  for (const file of [...content.css, ...Object.values(manifest.icons), "panel.html", "panel.css"]) {
    assert.ok(fs.statSync(path.join(extension, file)).size > 0, file);
  }
});

test("Every dictionary entry translates as a full label and preserves outer spaces", () => {
  for (const [zh, ru] of Object.entries(MI_RU_WORDS)) {
    assert.equal(MiRu.render(zh), ru, zh);
    assert.equal(MiRu.render(" " + zh + " "), " " + ru + " ", zh);
    assert.equal(MiRu.render(ru), ru);
  }
});

test("Time zones keep the firmware offset and handle alternate city names", () => {
  for (const [zh, ru] of Object.entries(MI_RU_ZONES)) {
    assert.equal(MiRu.render("(UTC)" + zh), "(UTC) " + ru, zh);
  }
  const cases = [
    ["(UTC-6)萨斯克彻温", "(UTC-6) Саскачеван"],
    ["(UTC-4)乔治敦,拉巴斯,马瑙斯,圣湖安", "(UTC-4) Джорджтаун, Ла-Пас, Манаус, Сан-Хуан"],
    ["(UTC+1)阿姆斯特丹,柏林,伯尔尼,罗马,斯德歌尔摩,维也纳", "(UTC+1) Амстердам, Берлин, Берн, Рим, Стокгольм, Вена"],
    ["(UTC+12:45)查塔姆群岛标准时间", "(UTC+12:45) Острова Чатем"],
    ["(UTC+8)北京,重庆,香港特别行政区,乌鲁木齐", "(UTC+8) Пекин, Чунцин, Гонконг, Урумчи"],
    ["(UTC-2)协调世界时-02", "(UTC-2) Всемирное время −02:00"],
    ["(UTC+8)北京,新地区,上海", "(UTC+8) Пекин, 新地区, Шанхай"],
    ["北京", "北京"]
  ];
  for (const [zh, ru] of cases) assert.equal(MiRu.render(zh), ru, zh);
});

test("Context, dynamic numbers and mixed-language labels", () => {
  assert.equal(MiRu.render("名称", true), "Имя сети");
  assert.equal(MiRu.render("上传", false, true), "Отдача");
  assert.equal(MiRu.render("上传"), "Загрузить");
  const cases = [
    ["从备份恢复路由器设置", "Восстановление настроек из копии"],
    ["当前版本2.0.23，你的版本是最新的，无需升级。", "Версия 2.0.23 актуальна. Обновление не требуется."],
    ["2.4G连网设备", "Устройства Wi-Fi 2,4 ГГц"],
    ["连接设备数量：17", "Устройств в сети: 17"],
    ["MAC 地址：02:00:00:00:AA:fF", "MAC-адрес: 02:00:00:00:AA:fF"],
    ["IP地址：192.0.2.10", "IP-адрес: 192.0.2.10"],
    ["TCP和UDP", "TCP и UDP"],
    ["路由器配置_5G", "路由器配置_5G"]
  ];
  for (const [zh, ru] of cases) assert.equal(MiRu.render(zh), ru, zh);
});

test("Current-device markers preserve names, separators and nearby labels", () => {
  assert.equal(MiRu.render("本机"), "Это устройство");
  assert.equal(MiRu.render("本机MAC地址"), "MAC-адрес этого устройства");
  assert.equal(MiRu.render("访问外网"), "Доступ в интернет");
  assert.equal(MiRu.deviceLabel("Lab-PC | 本机"), "Lab-PC | Это устройство");
  assert.equal(MiRu.deviceLabel("我的电脑｜本機"), "我的电脑 | Это устройство");
  assert.equal(MiRu.deviceLabel("Lab | A | 本机"), "Lab | A | Это устройство");
  assert.equal(MiRu.deviceLabel("Lab | 本机MAC地址"), "Lab | 本机MAC地址");
  assert.equal(MiRu.deviceLabel("本机"), "本机");
});

test("Backup dialog and log upload notifications on Redmi AC2100", () => {
  const cases = [
    ["备份路由器设置", "Копия настроек роутера"],
    ["可选备份", "Что включить в копию"],
    ["wifi设置(wifi名称和密码等)", "Настройки Wi-Fi (имя сети и пароль)"],
    ["Wi-Fi 设置（Wi-Fi 名称和密码等）", "Настройки Wi-Fi (имя сети и пароль)"],
    ["上网设置(拨号方式和宽带账号密码等)", "Тип подключения, логин и пароль"],
    ["上网设置（拨号方式和宽带帐号密码等）", "Тип подключения, логин и пароль"],
    ["DHCP服务和局域网IP设置", "DHCP и локальный IP-адрес"],
    ["路由器名和管理密码", "Имя роутера и пароль администратора"],
    ["开始备份", "Создать копию"],
    ["提示信息", "Уведомление"],
    ["日志上传成功", "Журнал успешно отправлен."],
    ["日志上传失败。", "Не удалось отправить журнал."],
    ["上传日志成功", "Журнал отправлен"]
  ];
  for (const [zh, ru] of cases) assert.equal(MiRu.render(zh), ru, zh);
});

test("Review filter rejects address, account and HTML-like strings", () => {
  for (const s of ["设备: 02:00:00:00:00:11", "IP地址:192.0.2.15", "设备名 MyPhone",
    "配置 user@example.invalid", "标签 <b>", "登录 /cgi-bin/luci/;stok=example"]) {
    assert.equal(MiRu.validSource(s), false);
  }
});

test("Local corrections take precedence and can be removed", () => {
  const initial = MiRu.render("开启");
  try {
    MiRu.fill([["开启", "Включено"]]);
    assert.equal(MiRu.render("开启"), "Включено");
  } finally {
    MiRu.fill([]);
  }
  assert.equal(MiRu.render("开启"), initial);
});
