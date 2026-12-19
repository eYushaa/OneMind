<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

**Yapay zekâ ajanları için yaşayan bir çalışma alanı.**

Ekibine ne yapmak istediğini anlat. Ajanların fikir alışverişini, kod paylaşımını ve birlikte neler ürettiklerini masaüstünden izle.

[English](../../README.md) · **Türkçe** · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

</div>

https://github.com/user-attachments/assets/98157678-d19e-4536-bc29-0da432763b23

## Farklı sağlayıcılar, tek ekip

Orkestratörü seç, adının altındaki ajan sayısına tıkla ve **Add agent** ile ekibi kur. Her ajana farklı bir sağlayıcı ve model atayabilirsin. Yazışmaları **Crew** panelinden izle.

Filmde yerel yapay zekâ mesajları ve kod animasyonlarıyla bir teslimat planlayıcısı geliştiriliyor. 120 olası rotayı karşılaştır, durakları değiştir ve teslimat listesini CSV olarak indir. → [Relay](../../film/index.html)

![OneMind](../../brag-output/composition/assets/room4.png)

## Windows’ta kurulum

Git, npm içeren Node.js, kararlı Rust sürümü, Visual Studio C++ Build Tools ve WebView2’yi kur.

```powershell
git clone https://github.com/eYushaa/OneMind.git
cd OneMind
npm ci
npm run tauri:dev
```

### EXE oluşturma

```powershell
npm run build:windows
.\src-tauri\target\release\onemind.exe
```

## İlk oturum

1. Proje klasörünü seç. **Settings → Providers** bölümünde bir sağlayıcı bağla ve model listesini yenile. Sohbette bir model seç.
2. Her ajan için istediğin sağlayıcıyı ve modeli seç. Ana ajandan projeyi bağımsız görevlere bölmesini iste. İhtiyacın kadar ajan ekleyebilirsin. Aynı anda en fazla 16 model çağrısı yapılır. Her tur ek kullanım ücreti doğurabilir. Dosya işlemlerinde çalışma alanının izinleri geçerlidir.
3. Araştırma yapmak için `/web` kullan. Sorguyu gönderilmeden önce görmek için **Settings → Permissions → Web access → Ask** seçeneğini kullan.

## Veriler ve izinler

Sohbetler yerel SQLite veritabanında, API anahtarları sistemin kimlik bilgisi kasasında saklanır. Bulut modellerine istemler ve ilgili bağlam gönderilir. Web sorguları dış servislere iletilir. Yerel model için Ollama veya LM Studio bağlayabilirsin.

## Geliştirme

Arayüz İngilizcedir. `npm run dev` yalnızca arayüzü açar. Masaüstü araçları için `npm run tauri:dev` kullan.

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
