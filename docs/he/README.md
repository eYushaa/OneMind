<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

סביבת עבודה שולחנית לתכנות עם צוות של סוכני בינה מלאכותית.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · **עברית** · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

[![צפייה בהדגמה של 36 שניות](../../brag-output/brag.jpg)](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)

[**▶ צפייה בהדגמה של 36 שניות**](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)　 ·　 [MP4 · 1080p](../../brag-output/brag.mp4)

</div>

<div dir="rtl">

## מרעיון לטיימר עובד

המודל הראשי מחלק תפקידים לעוזרים מאותו ספק. במצב Agent כל עוזר יכול לכתוב קובץ משלו, לשאול שאלות ולשתף מידע עם האחרים. השיחה מוצגת בלשונית **Crew** בצד ימין.

בהדגמה ארבעה סוכנים בונים טיימר. הסרטון משחזר שיחה שנוצרה במודל מקומי וממחיש הקלדה מקבילה באמצעות קטעי קוד מהתוצר הסופי. יש לשמור את קובצי CSS ו־JavaScript באותה תיקייה → [Still](../../film/index.html)

</div>

![OneMind](../../brag-output/composition/assets/run34.png)

<div dir="rtl">

## התקנה ב־Windows

יש להתקין Git, גרסת Node.js עם npm, גרסה יציבה של Rust, את Visual Studio C++ Build Tools ואת WebView2.

</div>

```powershell
git clone https://github.com/eYushaa/OneMind.git
cd OneMind
npm ci
npm run tauri:dev
```

<div dir="rtl">

### בניית קובץ EXE

</div>

```powershell
npm run build:windows
.\src-tauri\target\release\onemind.exe
```

<div dir="rtl">

## הפעלה ראשונה

1. פותחים תיקיית פרויקט. מחברים ספק דרך <b dir="ltr">Settings → Providers</b>, מרעננים את רשימת המודלים ובוחרים מודל בצ׳אט.
2. מוסיפים עוזרים לאותו ספק ובוחרים מודל לכל עוזר. מבקשים מהסוכן הראשי לחלק את הפרויקט למשימות עצמאיות. אפשר להוסיף סוכנים לפי הצורך. עד 16 קריאות למודל יכולות להתבצע במקביל, וכל סבב עשוי לעלות כסף. הרשאות סביבת העבודה חלות על פעולות בקבצים.
3. לחיפוש משתמשים בפקודה `/web`. כדי לבדוק את השאילתה לפני השליחה בוחרים <b dir="ltr">Settings → Permissions → Web access → Ask</b>.

## נתונים והרשאות

השיחות נשמרות במסד SQLite מקומי ומפתחות API במאגר האישורים של מערכת ההפעלה. מודלים בענן מקבלים את הבקשות ואת ההקשר המצורף להן. שאילתות חיפוש נשלחות לשירותים חיצוניים. להפעלה מקומית אפשר לחבר את Ollama או LM Studio.

## פיתוח

הממשק באנגלית. הפקודה `npm run dev` מפעילה את הממשק בלבד. להפעלת כלי שולחן העבודה משתמשים בפקודה `npm run tauri:dev`.

</div>

```powershell
npm run build
npm test
cd src-tauri
cargo check --all-targets
cargo clippy --all-targets -- -D warnings
cargo test --lib
cargo test --test provider_discovery
```

---

[SolidJS](../../src/)　 ·　 [Rust](../../src-tauri/src/)　 ·　 [Brag](../../film/PRODUCTION.md)　 ·　 [Lobe Icons](../../src/assets/providers/LICENSE)
