'use strict';
// QSDEC Browser 1.5.0 — проверка юридических документов (ред. 25.12.2026) и интеграций.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const project = path.join(root, '..');
const installerPath = path.join(project, 'installer', 'QSDECInstaller.cs');
let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }
function eq(a, b, msg) { assert.strictEqual(a, b, msg); n++; }
const rd = (p) => fs.readFileSync(p, 'utf8');
const legalDir = path.join(root, 'legal');
const files = {
  eula: path.join(legalDir, 'EULA.txt'),
  privacy: path.join(legalDir, 'PRIVACY.txt'),
  license: path.join(legalDir, 'LICENSE.txt'),
  third: path.join(legalDir, 'THIRD-PARTY-NOTICES.txt'),
  sourceCode: path.join(legalDir, 'SOURCE-CODE-LICENSE.txt'),
};
for (const [k, p] of Object.entries(files)) ok(fs.existsSync(p), 'файл существует: ' + k);
const eula = rd(files.eula), privacy = rd(files.privacy), license = rd(files.license), third = rd(files.third), sourceCode = rd(files.sourceCode);
const rootLicense = rd(path.join(root, 'LICENSE'));
const main = rd(path.join(root, 'src', 'main', 'main.js'));
const store = rd(path.join(root, 'src', 'main', 'store.js'));
const adblock = rd(path.join(root, 'src', 'main', 'adblock.js'));
const updates = rd(path.join(root, 'src', 'main', 'updates.js'));
const v13 = rd(path.join(root, 'src', 'main', 'v13.js'));
const pages = rd(path.join(root, 'src', 'renderer', 'pages.js'));
const i18n = rd(path.join(root, 'src', 'renderer', 'i18n.js'));
const legalJs = rd(path.join(root, 'src', 'renderer', 'legal.js'));
const v11tools = rd(path.join(root, 'src', 'renderer', 'v11tools.js'));
const pack = rd(path.join(root, 'scripts', 'pack.js'));
const readme = rd(path.join(root, 'README.md'));
const changelog = rd(path.join(root, 'CHANGELOG.md'));
const OLD_MAIL = ['prismbrowser.ru', 'gmail.com'].join('@');

// --- EULA ---
ok(eula.includes('Редакция от 25.12.2026 (ред. 8)'), 'EULA: редакция 8 от 25.12.2026');
ok(eula.includes('Применяется к выпуску QSDEC Browser 1.5.0.'), 'EULA: выпуск 1.5.0');
ok(eula.includes('© 2026 dmitriyrp_ru (Qsdec Browser). Все права защищены.'), 'EULA: копирайт автора');
ok(eula.includes('Правообладатель: dmitriyrp_ru (псевдоним автора Qsdec Browser). Контактный e-mail: qsdec.ru@gmail.com.'), 'EULA: правообладатель и e-mail');
for (let i = 1; i <= 13; i++) ok(new RegExp('(^|\\n)' + i + '\\. ').test(eula), 'EULA: раздел ' + i);
for (const kw of ['Термины', 'Лицензия и ограничения', 'Условия использования', 'Данные и конфиденциальность', 'Сторонние компоненты', 'Обновления', 'Интеллектуальная собственность', 'Сообщения об уязвимостях', 'Гарантии и ответственность', 'Прекращение действия лицензии', 'Изменение документов', 'Применимое право и споры', 'Контакты']) ok(eula.includes(kw), 'EULA: содержит «' + kw + '»');
for (const kw of ['1259', '1261', '1270', '1301', '1280', 'HMAC', 'LocalSync', 'WebDAV', 'qsdec.ru@gmail.com', 'SECURITY']) ok(eula.includes(kw), 'EULA: содержит «' + kw + '»');
ok(eula.includes('лицензию на использование Программы на устройствах под контролем Пользователя для личных некоммерческих целей'), 'EULA: личная некоммерческая лицензия');
ok(eula.includes('Бесплатное использование разрешено всем физическим лицам при соблюдении условий настоящего Соглашения. Использование юридическими лицами допускается только на основании коммерческой лицензии (п. 2.3).'), 'EULA: бесплатное использование физлицам и коммерческая лицензия для юрлиц');
ok(eula.includes('Правообладатель вправе отказаться от простой (неисключительной) лицензии в одностороннем внесудебном порядке, письменно уведомив Пользователя по каналам, указанным в разделе 13, не позднее чем за 30 календарных дней до прекращения лицензии (п. 2 ст. 1237 ГК РФ).'), 'EULA: отказ от простой лицензии с уведомлением за 30 дней (п. 2 ст. 1237 ГК РФ)');
ok(eula.includes('Коммерческое использование') && eula.includes('перепродажа, включение в другие продукты, использование компаниями и в предпринимательской деятельности, в платных услугах и SaaS'), 'EULA: коммерческие ограничения');
ok(eula.includes('тема «Коммерческая лицензия»'), 'EULA: контакт коммерческой лицензии');
ok(eula.includes('4.1. Все данные Профиля по умолчанию хранятся локально на устройстве Пользователя. Полный перечень данных и порядок их обработки — в PRIVACY.txt, разделы 2, 3 и 5.'), 'EULA: п. 4.1 о локальном хранении данных');
ok(eula.includes('4.2. Программа не выполняет автоматических сетевых запросов к внешним сервисам без согласия Пользователя. Перечень сетевых функций и передаваемых данных — в PRIVACY.txt, раздел 5; порядок обработки персональных данных при обращениях на контактный e-mail — раздел 4.'), 'EULA: п. 4.2 о сетевых запросах');
ok(eula.includes('ФИО, адрес, телефон, ИНН, ОГРН/ОГРНИП не раскрываются и предоставляются по письменному запросу на qsdec.ru@gmail.com'), 'EULA: скрытые реквизиты по запросу');
ok(/запрещены для всех лиц без предварительного письменного разрешения Правообладателя/.test(eula), 'EULA: распространение запрещено для всех');
ok(/не выполняет автоматических сетевых запросов к внешним сервисам без согласия Пользователя/.test(eula), 'EULA: автозапросы только по согласию');
ok(!eula.includes(OLD_MAIL) && !eula.includes('Редакция от 24.12.2026') && !eula.includes('[заполняется') && !eula.includes('[ссылка]'), 'EULA: нет старых данных/заглушек');

// --- PRIVACY ---
ok(privacy.includes('Редакция от 25.12.2026 (ред. 6)'), 'PRIVACY: редакция 6 от 25.12.2026');
ok(privacy.includes('Применяется к QSDEC Browser 1.5.0 для Windows 10/11 x64.'), 'PRIVACY: выпуск 1.5.0');
ok(privacy.includes('© 2026 dmitriyrp_ru (Qsdec Browser). Все права защищены.'), 'PRIVACY: копирайт');
ok(privacy.includes('Правообладатель и автор: dmitriyrp_ru (псевдоним автора Qsdec Browser). Контактный e-mail: qsdec.ru@gmail.com. Объём обработки персональных данных Автором минимален и ограничен рассмотрением обращений на контактный e-mail (раздел 4). При расширении объёма обработки Автор оценит применимость требований Федерального закона № 152-ФЗ и при необходимости подаст уведомление оператора в Роскомнадзор.'), 'PRIVACY: автор и объём обработки ПДн');
for (let i = 1; i <= 12; i++) ok(new RegExp('(^|\\n)' + i + '\\. ').test(privacy), 'PRIVACY: раздел ' + i);
for (const kw of ['local-first', 'телеметрии', 'safeStorage', 'AES-256-GCM', 'scrypt', 'HMAC', 'LocalSync', 'WebDAV', 'DoH', 'Ollama', 'VirusTotal', 'open-meteo', 'easylist.to', 'github.com', '152-ФЗ', 'несовершеннолетн', 'трансграничную', 'Gmail', 'qsdec.ru@gmail.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'translate.googleapis.com', 'api.pwnedpasswords.com', 'www.cbr-xml-daily.ru', 'yandex.ru/images/search', 'www.google.com/searchbyimage/upload', 'Add-Padding']) ok(privacy.toLowerCase().includes(kw.toLowerCase()), 'PRIVACY: содержит «' + kw + '»');
ok(privacy.includes('Программа не передаёт персональные данные разработчику; данные профиля хранятся только на устройстве Пользователя'), 'PRIVACY: фраза о локальных данных');
ok(privacy.includes('4.4. Обработка персональных данных Автором ограничена рассмотрением обращений на контактный e-mail в минимальном объёме (раздел 4).'), 'PRIVACY: п. 4.4 об обработке обращений');
ok(privacy.includes('12.1. Правообладатель и автор: dmitriyrp_ru (псевдоним автора Qsdec Browser); программа — Qsdec Browser. Обработка персональных данных Автором ограничена рассмотрением обращений (раздел 4).'), 'PRIVACY: п. 12.1');
ok(!privacy.includes('не является оператором персональных данных') && !privacy.includes('уведомление в Роскомнадзор не подавалось'), 'PRIVACY: нет утверждения об отсутствии статуса оператора ПДн');
ok(privacy.includes('Переписка хранится, пока сохраняется необходимость в ней'), 'PRIVACY: срок хранения переписки');
ok(privacy.includes('TOTP-секреты записей, шифруются AES-256-GCM + scrypt') || (privacy.includes('vault.json') && privacy.includes('AES-256-GCM + scrypt') && privacy.includes('отдельные TOTP-записи менеджера 2FA шифруются средствами ОС через safeStorage')), 'PRIVACY: различение TOTP vault и 2FA');
ok(/не шифруются на транспортном уровне/i.test(privacy), 'PRIVACY: предупреждение о LocalSync HTTP');
ok(/не реализованы встроенные системы аналитики, телеметрии/i.test(privacy), 'PRIVACY: нет телеметрии');
ok(privacy.includes('Автоматическая проверка обновлений, автоматическое обновление фильтров и виджет погоды по умолчанию отключены и включаются Пользователем в настройках.'), 'PRIVACY: согласие на автозапросы');
ok(privacy.includes('SHA-256 файла передаётся в VirusTotal для поиска по базе; сам файл загружается только при явном согласии Пользователя (uploadConsent)'), 'PRIVACY: VirusTotal');
ok(privacy.includes('5.5. Встроенные функции, обращающиеся к внешним сервисам по явному действию Пользователя:'), 'PRIVACY: п. 5.5');
ok(privacy.includes('10.1. Автор вправе изменять Политику. Новая редакция публикуется в каталоге legal/ (файл PRIVACY.txt) и в разделе «О браузере» → «Правовая информация и лицензия» с указанием даты и номера редакции.'), 'PRIVACY: п. 10.1 о публикации новой редакции');
ok(!/соответствует\s+152-ФЗ/i.test(privacy), 'PRIVACY: нет заявления «соответствует 152-ФЗ»');
ok(!privacy.includes(OLD_MAIL) && !privacy.includes('Редакция от 24.12.2026') && !privacy.includes('[заполняется') && !privacy.includes('[ссылка]'), 'PRIVACY: нет старых данных/заглушек');

// --- LICENSE и корневой LICENSE ---
ok(license.includes('Редакция от 25.12.2026 (ред. 6)'), 'LICENSE: редакция 6 от 25.12.2026');
ok(license.includes('Применяется к оригинальным материалам выпуска QSDEC Browser 1.5.0.'), 'LICENSE: выпуск 1.5.0');
ok(license.includes('© 2026 dmitriyrp_ru (Qsdec Browser). Все права защищены.'), 'LICENSE: копирайт');
ok(license.includes('Правообладатель: dmitriyrp_ru (псевдоним автора Qsdec Browser). Контактный e-mail: qsdec.ru@gmail.com.'), 'LICENSE: правообладатель');
for (let i = 1; i <= 8; i++) ok(new RegExp('(^|\\n)' + i + '\\. ').test(license), 'LICENSE: раздел ' + i);
for (const kw of ['Open Source', '1280', 'MPL-2.0', 'EULA.txt', 'PRIVACY.txt', 'THIRD-PARTY-NOTICES.txt', 'предварительного письменного разрешения', 'распространять', 'dmitriyrp_ru', 'qsdec.ru@gmail.com']) ok(license.toLowerCase().includes(kw.toLowerCase()), 'LICENSE: содержит «' + kw + '»');
ok(license.includes('2.4. Бесплатное использование Программы физическими лицами допускается для личных некоммерческих целей в объёме EULA.txt.'), 'LICENSE: бесплатное использование');
ok(license.includes('Коммерческое использование, в том числе перепродажа, включение в другие продукты, использование компаниями и в предпринимательской деятельности, в платных услугах и SaaS, допускается только на основании отдельного письменного разрешения'), 'LICENSE: коммерческое использование');
ok(license.includes('тема «Коммерческая лицензия»'), 'LICENSE: тема коммерческой лицензии');
ok(license.includes('5.6. Исходный код проекта, размещённый в публичном репозитории и архивах исходников, предоставляется всем пользователям для просмотра, ознакомления и аудита.'), 'LICENSE: п. 5.6 о просмотре исходного кода');
ok(license.includes('запрещены без отдельного письменного разрешения Правообладателя; условия — SOURCE-CODE-LICENSE.txt. Положения п. 2 применяются к репозиторию и архивам исходников с учётом настоящего пункта.'), 'LICENSE: п. 5.6 о запретах и отсылке');
eq(rootLicense, license, 'корневой LICENSE совпадает с legal/LICENSE.txt');
ok(!rootLicense.includes('PRISM BROWSER') && !rootLicense.includes('Prism Browser'), 'корневой LICENSE без старого бренда');
ok(!license.includes(OLD_MAIL) && !license.includes('Редакция от 24.12.2026') && !license.includes('[заполняется') && !license.includes('[ссылка]'), 'LICENSE: нет старых данных/заглушек');

// --- THIRD-PARTY ---
ok(third.includes('Редакция от 25.12.2026 (ред. 8)'), 'THIRD-PARTY: редакция 8');
ok(third.includes('Применяется к выпуску QSDEC Browser 1.5.0.'), 'THIRD-PARTY: выпуск 1.5.0');
ok(third.includes('© 2026 dmitriyrp_ru (Qsdec Browser). Все права защищены.'), 'THIRD-PARTY: копирайт');
for (const kw of ['Electron 45.8.2', 'Chromium', '@ghostery/adblocker', '@remusao', 'qrcode-generator 2.0.4', 'tldts-core', 'EasyList', 'EasyPrivacy', 'RU AdList', 'EasyList Cookie', '@electron/packager', '@electron/fuses', '1.5.0', 'Node.js', 'MPL-2.0', 'qsdec.ru@gmail.com', 'GPL-3.0.txt', 'CC-BY-SA-3.0.txt', 'CC-BY-3.0.txt', 'FILTERS-LICENSES.txt', 'в составе сборки 1.5.0', 'undici может включаться как необязательная зависимость']) ok(third.includes(kw), 'THIRD-PARTY: содержит «' + kw + '»');
ok(third.includes('в коде проекта не изменялись'), 'THIRD-PARTY: MPL-файлы не изменялись');
ok(third.includes('архивом исходников в GitHub Release'), 'THIRD-PARTY: исходники MPL в GitHub Release');
ok(third.includes('2.6. tldts-core 7.6.10 и tldts-experimental 7.6.10 — MIT; автор — Rémi Berson (remusao, https://github.com/remusao/tldts); Thomas Parisot указан в npm-метаданных среди участников (contributors).'), 'THIRD-PARTY: фактическая атрибуция tldts');
ok(third.includes('Просмотр исходного кода проекта в репозитории разрешён; копирование, модификация, распространение и иное использование оригинальных материалов проекта ограничены LICENSE.txt и SOURCE-CODE-LICENSE.txt.'), 'THIRD-PARTY: п. 3.3 о просмотре исходного кода');
ok(third.includes('GPL-3.0.txt (GNU GPL v3 — одна из двух лицензий в рамках двойного лицензирования EasyList, наряду с CC BY-SA 3.0)'), 'THIRD-PARTY: п. 2.9 о GPL-3.0 и двойном лицензировании EasyList');
ok(third.includes('CC BY-SA 3.0') && third.includes('https://easylist.to/easylist/easylist.txt') && third.includes('https://easylist.to/easylist/easyprivacy.txt'), 'THIRD-PARTY: EasyList CC BY-SA и источники');
ok(third.includes('не входит в поставляемый установщик') && third.includes('только после согласия Пользователя на обновление фильтр-списков'), 'THIRD-PARTY: EasyList Cookie не входит в установщик');
ok(third.includes('LICENSES.chromium.html в корне сборки и файлов legal/third-party в resources/legal подтверждено при проверке сборки 1.5.0'), 'THIRD-PARTY: подтверждение файлов сборки');
ok(!third.includes(OLD_MAIL) && !third.includes('[заполняется') && !third.includes('[ссылка]'), 'THIRD-PARTY: нет старых данных/заглушек');
const tpDir = path.join(legalDir, 'third-party');
const tpRequired = ['GPL-3.0.txt', 'CC-BY-SA-3.0.txt', 'CC-BY-3.0.txt', 'Apache-2.0-sumchecker.txt', 'BlueOak-1.0.0-graceful-fs.txt', 'ISC-semver.txt', 'MIT-electron-get.txt', 'MIT-extract-zip.txt', 'MIT-types-node.txt', 'MIT-debug.txt', 'MIT-env-paths.txt', 'MIT-ms.txt', 'MIT-progress.txt', 'MIT-undici.txt', 'MIT-undici-types.txt', 'MIT-electron-fuses.txt', 'BSD-2-Clause-electron-packager.txt', 'MIT-Electron.txt', 'MIT-qrcode-generator.txt', 'MIT-tldts.txt', 'MPL-2.0.txt', 'FILTERS-LICENSES.txt'];
for (const f of tpRequired) ok(fs.existsSync(path.join(tpDir, f)), 'legal/third-party: есть ' + f);
const filtersLic = rd(path.join(tpDir, 'FILTERS-LICENSES.txt'));
ok(filtersLic.includes('Creative Commons Attribution-ShareAlike 3.0') && filtersLic.includes('https://easylist.to/easylist/easylist.txt') && filtersLic.includes('https://easylist.to/easylist/easyprivacy.txt'), 'FILTERS-LICENSES: CC BY-SA и источники EasyList');
ok(filtersLic.includes('EasyList Cookie') && filtersLic.includes('Not included in the QSDEC Browser installer'), 'FILTERS-LICENSES: EasyList Cookie не входит');
ok(filtersLic.includes('CC-BY-3.0.txt') && filtersLic.includes('GPL-3.0.txt'), 'FILTERS-LICENSES: ссылки на полные тексты');

// --- SOURCE-CODE-LICENSE ---
ok(sourceCode.includes('Редакция от 25.12.2026 (ред. 2)'), 'SOURCE-CODE: редакция 2 от 25.12.2026');
ok(sourceCode.includes('Исходный код проекта QSDEC Browser'), 'SOURCE-CODE: предмет — QSDEC Browser');
ok(sourceCode.includes('github.com/qsdec-browser/qsdec-browser'), 'SOURCE-CODE: предмет — публичный репозиторий');
for (const kw of ['архивах исходников', 'Просмотр, ознакомление и аудит исходного кода разрешены всем пользователям без ограничений', 'копирование кода и его частей', 'изменение', 'создание производных работ', 'распространение', 'публикация', 'создание форков', 'коммерческое использование', 'заявление авторства на оригинальные материалы проекта', 'означает согласие с настоящим документом', 'EULA.txt', 'LICENSE.txt', 'THIRD-PARTY-NOTICES.txt', 'dmitriyrp_ru', 'qsdec.ru@gmail.com', 'ФИО, адрес, телефон, ИНН, ОГРН/ОГРНИП']) ok(sourceCode.includes(kw), 'SOURCE-CODE: содержит «' + kw + '»');

// --- Интеграция ---
const legalManifest = JSON.parse(rd(path.join(legalDir, 'manifest.json')));
eq(legalManifest.version, '2026-12-25.5', 'manifest.json: version 2026-12-25.5');
ok(legalManifest.revisions && legalManifest.revisions.eula === 8 && legalManifest.revisions.privacy === 6 && legalManifest.revisions.license === 6 && legalManifest.revisions.sourceCodeLicense === 2 && legalManifest.revisions.thirdParty === 8, 'manifest.json: редакции 8/6/6/2/8');
ok(main.includes("LEGAL_VERSION_FALLBACK = '2026-12-25.5'") && main.includes('loadLegalMeta') && main.includes('manifest.json'), 'main.js: manifest и fallback LEGAL_VERSION');
ok(main.includes("read(f.privacy || 'PRIVACY.txt')") && main.includes('privacy: read('), 'main.js: app:legalInfo читает PRIVACY.txt');
ok(main.includes("read(f.sourceCodeLicense || 'SOURCE-CODE-LICENSE.txt')") && main.includes('sourceCode: read('), 'main.js: app:legalInfo читает SOURCE-CODE-LICENSE.txt');
ok(main.includes("manifest.json") && main.includes('revisions: LEGAL_MANIFEST.revisions'), 'main.js: версия и редакции берутся из legal/manifest.json');
ok(main.includes('Copyright (c) 2026 dmitriyrp_ru (Qsdec Browser)'), 'main.js: копирайт автора');
ok(legalJs.includes("id: 'privacy'") && legalJs.includes("id: 'license'") && legalJs.includes("id: 'sourceCode'") && legalJs.includes("id: 'thirdParty'") && legalJs.includes("id: 'eula'"), 'legal.js: 5 вкладок документов');
ok(legalJs.includes('2026-12-25.5') && legalJs.includes('25.12.2026') && legalJs.includes('© 2026 dmitriyrp_ru (Qsdec Browser)'), 'legal.js: версия, дата и копирайт');
ok(pack.includes('PRIVACY.txt') && pack.includes('SOURCE-CODE-LICENSE.txt') && pack.includes('Copyright (C) 2026 dmitriyrp_ru (Qsdec Browser). All rights reserved.'), 'pack.js: PRIVACY, SOURCE-CODE-LICENSE и копирайт');
ok(readme.includes('PRIVACY.txt') && readme.includes('SOURCE-CODE-LICENSE.txt') && readme.includes('2026-12-25.5'), 'README: PRIVACY, SOURCE-CODE-LICENSE и LEGAL_VERSION');
ok(readme.includes('EULA ред. 8, PRIVACY ред. 6, LICENSE ред. 6, SOURCE-CODE-LICENSE ред. 2, THIRD-PARTY NOTICES ред. 8'), 'README: актуальные редакции');
ok(readme.includes('просмотр исходного кода разрешён; копирование, изменение, распространение, форки, коммерческое использование и заявление авторства запрещены — условия в SOURCE-CODE-LICENSE.txt'), 'README: политика по исходному коду у упоминания репозитория');
ok(readme.includes('25.12.2026') && readme.includes('dmitriyrp_ru') && readme.includes('qsdec.ru@gmail.com'), 'README: дата, автор и e-mail');
ok(readme.includes('распространение Программы запрещено для всех') || readme.includes('Распространение Программы запрещено для всех'), 'README: запрет распространения');
ok(readme.includes('Коммерческая лицензия') && readme.includes('Объём обработки персональных данных Автором минимален'), 'README: коммерческие права и 152-ФЗ');
ok(!readme.includes(OLD_MAIL), 'README: старого e-mail нет');
ok(i18n.includes('QSDEC Browser 1.5.0') && i18n.includes('© 2026 dmitriyrp_ru (Qsdec Browser)'), 'i18n: версия 1.5.0 и копирайт');
ok(v11tools.includes('2026-12-25.5') && v11tools.includes('dmitriyrp_ru') && v11tools.includes('Коммерческая лицензия'), 'v11tools «Что нового»: правовые данные 1.5.0');
ok(changelog.includes('## 1.5.0 — текущая версия') && changelog.includes('2026-12-25.5'), 'CHANGELOG: раздел 1.5.0 и версия 2026-12-25.5');
const allLegalTexts = [eula, privacy, license, third, sourceCode, readme].join('\n');
ok(!/не является оператором персональных данных/i.test(allLegalTexts), 'нет утверждения «не является оператором персональных данных»');
ok(!/уведомление в Роскомнадзор не подавалось/i.test(allLegalTexts), 'нет утверждения об отсутствии уведомления в Роскомнадзор');
const pkg = JSON.parse(rd(path.join(root, 'package.json')));
eq(pkg.version, '1.5.0', 'package.json: версия 1.5.0');
eq(pkg.author, 'dmitriyrp_ru', 'package.json: автор dmitriyrp_ru');
ok(pkg.copyright.includes('dmitriyrp_ru (Qsdec Browser)'), 'package.json: copyright');
const lock = JSON.parse(rd(path.join(root, 'package-lock.json')));
eq(lock.version, '1.5.0', 'package-lock.json: версия 1.5.0');
eq(lock.packages && lock.packages[''] && lock.packages[''].version, '1.5.0', 'package-lock.json: корневой пакет 1.5.0');
ok(store.includes('showWeather: false') && store.includes('autoUpdate: false'), 'store.js: автозапросы выключены');
ok(store.includes("networkConsentVersion: '1.5.0'"), 'store.js: отметка согласия 1.5.0');
ok(adblock.includes('store.settings.adblock.autoUpdate !== true') && adblock.includes("QSDECBrowser/1.5.0"), 'adblock.js: согласие и UA');
ok(updates.includes("QSDECBrowser/1.5.0"), 'updates.js: UA 1.5.0');
ok(v13.includes('s.updates.auto !== true') && pages.includes("sw('updates.auto', upd.auto === true)") && pages.includes("sw('adblock.autoUpdate'"), 'обновления и фильтры только по согласию');
if (fs.existsSync(installerPath)) {
  const inst = rd(installerPath);
  ok(inst.includes('public const string Version = "1.5.0";'), 'установщик: Version = 1.5.0');
  ok(inst.includes('QSDEC Browser 1.5.0'), 'установщик: строки версии 1.5.0');
  ok(!inst.includes('1.4.0') && !inst.includes('1.4.1'), 'установщик: старых версий нет');
} else {
  console.log('  (установщик QSDECInstaller.cs не найден — проверки установщика пропущены)');
}

console.log('S-1.5.0 legal docs tests: ' + n + ' assertions OK');
