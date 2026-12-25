QSDEC Browser 1.5.0 — сборки для macOS и Linux (пересборка с полным описанием обновлений)

Файлы:
- QSDECBrowser-1.5.0-macos-arm64.zip — macOS, Apple Silicon (M1/M2/M3/M4)
- QSDECBrowser-1.5.0-macos-x64.zip — macOS, Intel
- QSDECBrowser-1.5.0-linux-x64.tar.gz — портативная сборка Linux x86_64
- qsdec-browser_1.5.0_amd64.deb — пакет Debian/Ubuntu x86_64
- QSDECBrowser-1.5.0-linux-arm64.tar.gz — портативная сборка Linux ARM64
- qsdec-browser_1.5.0_arm64.deb — пакет Debian/Ubuntu ARM64
- CHANGELOG.md, README.md — полное описание всех обновлений и возможностей
- SHA256SUMS-macOS-Linux.txt — контрольные суммы SHA-256

macOS:
1. Распакуйте архив и перетащите QSDEC Browser.app в «Программы» (Applications).
2. Для Apple Silicon выбирайте arm64, для Intel — x64.
3. Сборка не подписана и не нотаризована (собрана на Windows без сертификата Apple).
   При первом запуске macOS может заблокировать приложение: нажмите правой кнопкой по
   QSDEC Browser.app → «Открыть» → «Открыть». Если приложение всё равно блокируется:
   xattr -dr com.apple.quarantine "/Applications/QSDEC Browser.app"
4. Требуется macOS 13 или новее (указано в Info.plist Electron).

Linux (Debian/Ubuntu и совместимые):
  sudo apt install ./qsdec-browser_1.5.0_amd64.deb
или для ARM64:
  sudo apt install ./qsdec-browser_1.5.0_arm64.deb
Запуск: qsdec-browser или «QSDEC Browser» в меню приложений.
Удаление: sudo apt remove qsdec-browser

Портативная сборка Linux:
  tar -xzf QSDECBrowser-1.5.0-linux-x64.tar.gz
  cd QSDECBrowser-1.5.0-linux-x64
  chmod +x QSDECBrowser chrome_crashpad_handler chrome-sandbox 2>/dev/null || true
  ./QSDECBrowser
Если Electron сообщает об ошибке SUID sandbox:
  sudo chown root:root chrome-sandbox && sudo chmod 4755 chrome-sandbox

Что обновлено:
В сборку 1.5.0 включены 9 новых возможностей продуктивности (перевод страниц, отложенные
вкладки, сессии и группы, фокус-блокировка сайтов, правила для сайтов, монитор ресурсов,
пароли и автозаполнение, скриншот с разметкой, синхронизация устройств), ленивая загрузка
v17.js, исправление меню и подменю, кроссплатформенная адаптация и все предыдущие изменения
1.5.0. Полный список — в CHANGELOG.md, README.md и встроенном разделе «Что нового».

Ограничения:
- Пакеты собраны на Windows. Запуск и установка на реальных macOS/Linux не проверялись,
  так как в среде сборки не было macOS/Linux и WSL.
- Проверено структурно: архитектуры ELF (x86_64, aarch64) и Mach-O (x86_64, arm64),
  симлинки и POSIX-права в macOS ZIP, права chrome-sandbox/QSDECBrowser в Linux tar.gz и .deb,
  целостность контрольных сумм tar, структура ar/control/data в .deb, одинаковый app.asar.
- macOS-сборка не подписана и не нотаризована (нет сертификата Apple и codesign на Windows),
  .dmg не создавался — распространяется ZIP с .app.
- Для Linux собраны .tar.gz и .deb; AppImage и RPM не создавались.
- В .deb указаны зависимости GTK/NSS/GBM/ALSA/AT-SPI/Secret; в разных дистрибутивах
  имена пакетов могут отличаться.
