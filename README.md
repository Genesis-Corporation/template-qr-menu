# Template QR Menü

Müşteri QR menü repoları için merkezi **GitHub Template Repository**.

Arayüz güncellemeleri (ör. CSS düzeltmeleri, arama, alerjen filtresi, mobil iyileştirmeler) bu ana repoda yapılır; müşteri verileri (`src/menu.json`, `public/images/`) her müşterinin kendi reposunda izole kalır.

## Yeni Müşteri Reposu Oluşturma

1. GitHub'da **Use this template → Create a new repository** seçeneğini kullanın.
2. Oluşturulan repoda müşteri verilerini güncelleyin:
   - `src/menu.json` — restoran adı, kategoriler, ürünler ve fiyatlar
   - `public/images/` — ürün görselleri
3. `vite.config.ts`, GitHub Actions üzerinde `GITHUB_REPOSITORY` değişkeninden `base` yolunu otomatik algılar (`/repo-adi/`). `<title>` etiketi ve LCP görsel preload'ı ise derleme sırasında `src/menu.json` verisinden dinamik üretilir.

## Dosya Sahipliği

- **Template tarafından yönetilenler** ([scripts/sync-manifest.json](scripts/sync-manifest.json)): `src/App.tsx`, `src/components/`, `src/index.css`, `src/utils/`, `vite.config.ts`, `scripts/qr-menu-assets-plugin.*`, `.github/workflows/deploy.yml`, `index.html`, `package.json`, `bun.lock` vb.
- **Müşteriye özel (asla üzerine yazılmayanlar):** `src/menu.json`, `public/images/`, `README.md`.

## İleride Müşteri Repolarına Güncelleme / PR Gönderme

> Şu an `scripts/sync-targets.json` **bilerek boş bırakılmıştır** — hiçbir mevcut QR menü reposuna bağlı değildir.

İleride kullanmak istediğinizde:

1. Müşteri repolarını `owner/repo` formatında `scripts/sync-targets.json` içindeki `targets` dizisine ekleyin.
2. Yerelde önizleme (hiçbir repo değiştirmez):
   ```bash
   node scripts/sync-to-customers.mjs --dry-run
   ```
3. Tek bir repo için PR açma:
   ```bash
   node scripts/sync-to-customers.mjs --repo Genesis-Corporation/ornek-qr-menu
   ```
4. GitHub Actions üzerinden manuel çalıştırma:
   - Repo ayarlarına müşteri repolarına yazma yetkili bir `TEMPLATE_SYNC_TOKEN` secret ekleyin.
   - **Actions → Sync Template to Customer QR Menus → Run workflow** adımını çalıştırın (varsayılan `dry_run: true`).

## Yerel Geliştirme

```bash
bun install
bun run dev
bun run lint
bun run build
```
