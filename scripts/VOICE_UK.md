# Локальна генерація українського голосу

Скрипт створює MP3 з поточного `public/audio/uk/manifest.json`. Для
користувачів застосунку платних API немає. Потрібен локальний Python 3.9+
(рекомендовано окреме середовище), Git, FFmpeg в PATH та інтернет для
першого завантаження моделі й бібліотек. Після завантаження моделі можна
вказати локальний шлях через `--model`.

Виконуйте з кореня репозиторію (Windows PowerShell):

```powershell
python -m venv .venv-voice
.\.venv-voice\Scripts\python.exe -m pip install holos-tts-onnx numpy
.\.venv-voice\Scripts\python.exe -m pip install git+https://github.com/patriotyk/ukrainian-word-stress.git git+https://github.com/patriotyk/ipa-uk.git
ffmpeg -version
.\.venv-voice\Scripts\python.exe scripts/generate_voice_uk.py --dry-run
.\.venv-voice\Scripts\python.exe scripts/generate_voice_uk.py --list-voices
```

Виберіть один із фактично надрукованих голосів. Для тесту згенеруйте три
файли в окрему папку (замінивши VOICE на точну назву голосу):

```powershell
.\.venv-voice\Scripts\python.exe scripts/generate_voice_uk.py --voice "VOICE" --output voice-preview --only common_intro_morning num_78 tech_diag_flash_not_ready_fact
```

Прослухайте всі три MP3. Після затвердження голосу створіть повну бібліотеку:

```powershell
.\.venv-voice\Scripts\python.exe scripts/generate_voice_uk.py --voice "VOICE"
```

Скрипт використовує ONNX INT8 на CPU, один темп мовлення, моно MP3 64
кбіт/с. На помилці синтезу не створює фіктивного аудіо і завершується
ненульовим кодом, якщо є пропуски. Повторний запуск із тим самим голосом,
моделлю й темпом продовжить генерацію, а змінені фрази будуть оновлені.
Для повної повторної генерації додайте `--force`. Не комітьте
`.voice-build-state.json`, `.venv-voice`, тимчасову папку voice-preview
чи ваги моделі. Комітьте лише перевірені MP3 в `public/audio/uk`.

Для офлайн-роботи браузера необхідно, щоб потрібні MP3 вже були
завантажені в кеш. Якщо бібліотеки або українського системного голосу
немає, програма продовжить показувати текстовий звіт.

Документація: https://github.com/patriotyk/HolosTTS і
https://pypi.org/project/holos-tts-onnx/. Модель та пакет позначено
ліцензією MIT. Перед поширенням перевірте також ліцензії встановлених
компонентів і використаного голосу. Код генератора перевірено на
валідації словника; фактичний синтез і якість вимови необхідно перевірити
на комп'ютері з установленою моделлю.
