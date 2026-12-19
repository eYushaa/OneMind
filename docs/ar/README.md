<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**مساحة عمل تنبض بالحياة لوكلاء الذكاء الاصطناعي.**

صف لفريقك ما تريد بناءه، وتابع من سطح المكتب كيف يتبادل الوكلاء الأفكار والشيفرة وينجزون المشروع معًا.

[English](../../README.md) · [Türkçe](../../docs/tr/README.md) · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · **العربية** · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

</div>

https://github.com/user-attachments/assets/fa4bbba7-80ad-48be-90c1-e008e92f0da9

<div dir="rtl">

## من فكرة إلى موقع لحجز تذاكر الحفلات

يوزّع النموذج الرئيسي المهام بين مساعدين من المزوّد نفسه. في وضع Agent يمكن لكل مساعد كتابة ملفه الخاص. تابع أسئلتهم وتبادل المعلومات في تبويب **Crew** على اليمين.

يعرض الفيديو أربعة وكلاء يبنون موقعًا لاختيار المقاعد وحساب سعر التذاكر ويعيد تشغيل حوار ولّده نموذج محلي. مشهد الكتابة المتزامنة تحريك لمقتطفات من الشيفرة النهائية. احتفظ بملفات CSS وJavaScript في المجلد نفسه → [Echo](../../film/index.html)

</div>

![OneMind](../../brag-output/composition/assets/room4.png)

<div dir="rtl">

## التثبيت على Windows

ثبّت Git وNode.js مع npm والإصدار المستقر من Rust وأدوات Visual Studio C++ Build Tools وWebView2.

</div>

```powershell
git clone https://github.com/eYushaa/OneMind.git
cd OneMind
npm ci
npm run tauri:dev
```

<div dir="rtl">

### إنشاء الملف التنفيذي

</div>

```powershell
npm run build:windows
.\src-tauri\target\release\onemind.exe
```

<div dir="rtl">

## جلستك الأولى

1. افتح مجلد المشروع. اربط مزوّدًا من <b dir="ltr">Settings → Providers</b> وحدّث قائمة النماذج، ثم اختر نموذجًا في المحادثة.
2. أضف مساعدين إلى المزوّد نفسه واختر نموذجًا لكل منهم. اطلب من الوكيل الرئيسي تقسيم المشروع إلى مهام مستقلة. أضف ما تحتاجه من الوكلاء. يمكن تنفيذ 16 طلبًا بالتوازي وقد تُحتسب رسوم لكل جولة. تخضع الملفات لأذونات مساحة العمل.
3. استخدم `/web` للبحث. اختر <b dir="ltr">Settings → Permissions → Web access → Ask</b> لمراجعة الاستعلام قبل إرساله.

## البيانات والأذونات

تُحفظ المحادثات محليًا في SQLite ومفاتيح API في مخزن بيانات اعتماد النظام. تتلقى النماذج السحابية طلباتك والسياق المرفق بها. تُرسل استعلامات البحث إلى خدمات خارجية. لتشغيل نموذج محلي اربط Ollama أو LM Studio.

## التطوير

واجهة التطبيق بالإنجليزية. يعرض `npm run dev` الواجهة فقط. لتشغيل أدوات سطح المكتب استخدم `npm run tauri:dev`.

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
