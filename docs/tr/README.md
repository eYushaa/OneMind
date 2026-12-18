<div align="center">

<img src="../../src-tauri/icons/128x128.png" width="78" alt="OneMind">

# OneMind

Bir yapay zekâ ekibiyle kod yazmak için masaüstü çalışma alanı.

[English](../../README.md) · **Türkçe** · [Deutsch](../../docs/de/README.md) · [Français](../../docs/fr/README.md) · [Русский](../../docs/ru/README.md) · [العربية](../../docs/ar/README.md) · [简体中文](../../docs/zh-CN/README.md) · [עברית](../../docs/he/README.md) · [日本語](../../docs/ja/README.md)

**Windows**　 /　 Tauri 2　 ·　 Rust　 ·　 SolidJS

[![36 saniyelik filmi izle](../../brag-output/brag.jpg)](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)

[**▶ 36 saniyelik filmi izle**](https://github.com/eYushaa/OneMind/raw/refs/heads/main/brag-output/brag.mp4)　 ·　 [MP4 · 1080p](../../brag-output/brag.mp4)

</div>

## Bir fikirden çalışan bir sayaca

Ana model, aynı sağlayıcıdaki ajanlara görev dağıtır. Agent modunda her ajan kendi dosyasını yazabilir. Birbirlerine soru sorabilir, fonksiyon adlarını paylaşabilir ve işi devredebilirler. Sağ paneldeki **Crew** sekmesinden konuşmalarını izleyebilirsin.

Filmde yerel yapay zekâların ürettiği sohbet yeniden oynatılıyor. Dört ajanın paralel kod yazdığı sahne, son koddan kesitlerle canlandırıldı. Sayacı açarken CSS ve JavaScript dosyalarını aynı klasörde tut → [Still](../../film/index.html)

![OneMind](../../brag-output/composition/assets/run34.png)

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
2. Aynı sağlayıcının altına yardımcılar ekle ve her birine bir model ata. Ana ajandan projeyi bağımsız görevlere bölmesini iste. İhtiyacın kadar ajan ekleyebilirsin. Aynı anda en fazla 16 model çağrısı yapılır. Her tur ek kullanım ücreti doğurabilir. Dosya işlemlerinde çalışma alanının izinleri geçerlidir.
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
