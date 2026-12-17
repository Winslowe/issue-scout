# IssueScout

Discover beginner-friendly GitHub Issues and find your next open-source contribution.

IssueScout (Katkı Pusulası) is a bilingual, dark-themed web app for exploring GitHub Issues and getting started with open source. The interface supports Turkish and English.

## Geliştirme

```sh
npm install
npm run dev
```

## Pterodactyl / Docker

Proje Docker imajı olarak çalıştırılabilir. Imaj Nginx ile derlenmiş Vite çıktısını sunar.

```sh
docker build -t issue-scout .
docker run --rm -p 8080:8080 -e PORT=8080 issue-scout
```

Pterodactyl'da Docker kullanıyorsan:

1. Bir Genel/Other sunucu veya Node.js yerine Docker Egg'i kullan.
2. Bu proje için önce Docker imajını Docker Hub veya GitHub Container Registry'e yükle.
3. Pterodactyl Docker Image alanına registry yolunu gir (örnek: `ghcr.io/winslowe/issue-scout:latest`).
4. Sunucuya bir port tahsis et ve **Environment > PORT** değişkenine aynı portu yaz.
5. Başlatma komutu olarak `nginx` veya özel komut kullanma; imajın kendi giriş noktası (`docker-entrypoint.sh`) çalışır.

Uygulama varsayılan olarak `8080` portunu dinler. Pterodactyl'da `PORT=25565` gibi bir port seçersen imajın aynı zamanda bu portta dinlemesini sağlar.

### Pterodactyl Node.js Egg: deploy and update from GitHub

To deploy without manually uploading files, set the Node.js 22 Egg's **Startup Command** to the following. On each start, it clones the public repository or fast-forwards its `main` branch, installs dependencies, builds the app, and serves it on the assigned port:

```sh
if [ -d source/.git ]; then git -C source pull --ff-only; else git clone --depth 1 --branch main https://github.com/Winslowe/issue-scout.git source; fi && cd source && npm ci && npm run build && npm run preview -- --host 0.0.0.0 --port $SERVER_PORT
```

Assign an allocation to the Pterodactyl server so `SERVER_PORT` matches the allocated port. The first clone requires internet access. Source code is stored in `source/`, leaving other files in the server's root directory untouched. Changes pushed to `main` are fetched the next time the server starts.

Allow enough memory for the initial build (at least 1 GiB recommended). The repository is public, so cloning does not require a GitHub token or password.

## Kullanım

- Sayfa açıldığında `is:issue is:open label:"good first issue"` araması otomatik yapılır.
- Header'daki `TR` / `EN` seçicisi arayüz dilini değiştirir.
- Arayüz, GitHub Dark renk paletini ve GitHub'ın durum/label renklerini kullanır.
- Search alanına bir title veya keyword yaz. Örneğin `accessibility`. Daha spesifik aramalar için Repository ve diğer filtreleri kullan.
- Repository, Language, Label, State, Sort ve Order filtrelerini birleştirerek aramayı daralt; **Filtreleri uygula / Apply filters** seçili filtreleri çalıştırır.
- Ek filtrelerle atanmamış Issue’ları bulabilir, 90 günden eski etkinlikleri gizleyebilir ve virgülle ayırarak label’ları hariç tutabilirsin. Bu tercihler paylaşılan ve kaydedilmiş aramalara dahildir.
- Deneyim seviyesi ve tercih edilen programlama dili tarayıcıda saklanır. **Best match / En iyi eşleşme**, açık Issue’ları bu tercihlere ve katkı sinyallerine göre yerel olarak sıralar; GitHub API’ye desteklenmeyen bir sıralama parametresi göndermez.
- Her Issue için Opened ve Updated zamanları göreli biçimde gösterilir; **Refresh / Yenile** güncel sonuçları yeniden yükler.
- Filtreler URL’de paylaşılabilir; **Arama bağlantısını kopyala** aynı sorguyu başkalarının açmasını sağlar.
- Aramaları ad vererek kaydedebilir, seçerek yeniden çalıştırabilir ve silebilirsin. Kaydedilmiş aramalar, tercihler ve Issue kayıtları yalnızca mevcut tarayıcının `localStorage` alanında tutulur.
- Sonuçlar GitHub Search Issues API'den alınır. **Load more Issues / Daha fazla Issue yükle** düğmesi sonraki sayfayı yükler.
- Issue’lar `localStorage` kullanılarak bu tarayıcıda kaydedilebilir ve daha sonra **Kaydedilenler** görünümünden açılabilir.
- Issue kartları, Issue'ı açan kişinin avatarını ve tıklanabilir GitHub profilini gösterir.
- Kartlardaki katkı sinyalleri `good first issue`, `help wanted`, atama, label ve güncellik bilgilerini gösterir; bunlar uygunluk garantisi veya otomatik puan değildir.
- **View details / Detayları gör** uygulama içindeki detay sayfasını açar. Orijinal Markdown açıklaması, açan kişinin profili, katkı adımları ve kopyalanabilir mesaj taslağı burada gösterilir.
- Detay sayfası aynı arama sonuçları ve kaydedilmiş Issue’lardan benzer işleri ek API isteği yapmadan önerir. Yönergeyi okuma, tartışmayı inceleme ve değişikliği test etme adımları Issue başına bu tarayıcıda takip edilebilir.
- Detay sayfasında yorumlar kronolojik sırada, yorum sahibinin GitHub profili, zaman bilgisi ve doğrudan yorum bağlantısıyla gösterilir. Repository sağlıyorsa atanan kişiler ve milestone bilgisi de görünür.
- Etkinlik özeti Issue’ın son güncellenme zamanını, yorum sayısını ve yüklenen yorumlar arasındaki en yenisini belirtir.
- Issue’ın reaction toplamı mevcutsa kartta ve detayda gösterilir. Detay sayfası Issue zaman çizelgesindeki bağlantılı Pull Request’leri listeler ve yalnızca GitHub’ın verdiği açık/kapalı durumunu gösterir.
- Repository paneli ana dili, star sayısını, son etkinliği, README’yi ve GitHub Community Profile API’nin bulduğu katkı rehberini gösterir.
- Kapalı Issue’lar, etiketsiz Issue’lar ve 90 gündür güncellenmeyen Issue’lar uyarıyla işaretlenir. Uygulama linked PR durumunu otomatik olarak çözüm kabul etmez.
- Yorumlar uygulamada salt okunurdur. Sohbete katılmak için **GitHub’da yanıtla** bağlantısını kullan; uygulama senin adına yorum göndermez.
- Detay sayfasındaki **Open on GitHub / GitHub'da aç** bağlantısı orijinal Issue'a gider. Taslak otomatik gönderilmez.
- Herhangi bir Issue'ı GitHub'da açıp repository'nin contribution guidelines dosyasını oku. Uygulama senin adına comment veya Pull Request göndermez.
- Sayfa geçişleri ve yükleme durumları animasyonludur; işletim sisteminin reduced-motion tercihi dikkate alınır.
- Klavye kullanıcıları için görünür odak stilleri ve ana içeriğe atlama bağlantısı bulunur; filtreler dar ekranlara uyum sağlayacak biçimde yeniden akar.

Kimlik doğrulaması olmadan GitHub API rate limitleri geçerlidir. İstekler sıraya alınır; başarılı GET yanıtları bellek ve sekme oturumu önbelleğinde tutulur. Kota dolduğunda yeni istekler durdurulur, varsa eski kayıtlı yanıtlar güncel olmayabileceği belirtilerek gösterilir ve yeniden deneme zamanı bildirilir. GitHub rate-limit başlıklarını tarayıcıya sunmazsa tam geri sayım bilgisi bulunmayabilir.
