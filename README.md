# PRIME RP Launcher
Electron для Windows x64. При запуске лаунчер проверяет обновления, затем принимает игровые учетные данные и после серверной проверки открывает главный экран Oregon. Разделы главного экрана и запуск игры входят в следующий этап.

Для разработки: Node.js 22, `npm install` и `npm start`. На Windows команда `npm run dist` собирает установщик NSIS. Workflow Windows installer публикует установщик, blockmap и latest.yml в GitHub Releases при изменении версии в package.json. Переменная LAUNCHER_API_URL позволяет переопределить HTTPS-адрес сервиса при сборке. В дистрибутив входят только каталог app и зависимости клиента.
