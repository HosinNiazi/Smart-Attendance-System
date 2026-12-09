# راهنمای استقرار تولید (Production Deployment)

> وضعیت: **به‌روزرسانی‌شده و مطابق کد فعلی** · آخرین بازبینی: ۱۴۰۵/۰۹/۰۹
>
> این سند برای بالا آوردن نسخهٔ واقعی روی VPS/سرور دانشگاه است. برای اجرای محلی به بخش «راه‌اندازی محلی» در [`README.md`](../README.md) مراجعه کنید.

---

## ۱) پیش‌نیازها

| مورد | حداقل پیشنهاد |
|---|---|
| سرور | ۲ vCPU، ۲ تا ۴ GB RAM، ۴۰ GB SSD |
| سیستم‌عامل | Ubuntu 24.04 LTS (یا Debian 12) |
| دامنه | یک دامنه با رکورد `A` به IP سرور (و `AAAA` در صورت IPv6) |
| وب‌سرور | Nginx |
| گواهی | Let's Encrypt / Certbot با تمدید خودکار |
| Runtime | Docker + Docker Compose (پیشنهاد) یا Node.js 22 |
| دیتابیس | PostgreSQL 16 |

> **HTTPS اجباری است.** دوربین، میکروفون و WebAuthn فقط روی `https://` یا `localhost` کار می‌کنند. بدون TLS، ثبت حضور با چهره/صدا و اثر انگشت در مرورگر بلاک می‌شود.

---

## ۲) ساختار پیشنهادی روی سرور

```text
/opt/hozorban/            # مخزن پروژه (API + Docker Compose)
/var/www/hozorban/        # خروجی build فرانت‌اند (dist)
/etc/nginx/sites-available/hozorban.conf
```

فرانت‌اند یک SPA استاتیک است و API جداگانه روی `127.0.0.1:8080` گوش می‌دهد؛ Nginx هر دو را روی یک دامنه سرو می‌کند تا CORS و کوکی‌ها ساده بمانند.

---

## ۳) آماده‌سازی متغیرهای محیطی

```bash
git clone https://github.com/HosinNiazi/Smart-Attendance-System.git /opt/hozorban
cd /opt/hozorban
cp server/.env.example server/.env
```

`server/.env` را ویرایش کنید:

```env
NODE_ENV=production
PORT=8080
DATABASE_URL=postgres://hozorban:رمز-قوی-دیتابیس@db:5432/hozorban
JWT_SECRET=یک-رشته-تصادفی-حداقل-۳۲-کاراکتری
CORS_ORIGIN=https://attendance.example.com
TRUST_PROXY=1
APP_BASE_URL=https://attendance.example.com
AUTH_TOKEN_TTL=8h
MFA_ISSUER=Hozorban

# فقط برای اولین اجرا؛ بعد از ساخت حساب حذف کنید
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=یک-رمز-قوی-و-یکتا

# فقط اگر پنل مدیر سامانه می‌خواهید؛ بعد از اولین مایگریشن حذف کنید
PLATFORM_ADMIN_EMAIL=platform@example.com
PLATFORM_ADMIN_PASSWORD=یک-رمز-قوی-دیگر

# ایمیل تولید؛ بدون آن رمز موقت و لینک بازیابی ارسال نمی‌شود
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=no-reply@example.com
SMTP_PASSWORD=...
SMTP_FROM=no-reply@example.com
```

نکات مهم:

- `JWT_SECRET` را با `openssl rand -base64 48` بسازید و **گم نکنید**؛ تغییر آن همهٔ نشست‌ها و لینک‌های امضاشدهٔ فایل را باطل می‌کند.
- `CORS_ORIGIN` باید دقیقاً دامنهٔ فرانت‌اند باشد (بدون `/` انتهایی). چند دامنه را با کاما جدا کنید.
- `TRUST_PROXY=1` فقط وقتی Nginx/CDN جلوی API است درست است. مقدار بزرگ‌تر اجازهٔ جعل `X-Forwarded-For` می‌دهد.
- **`SEED_ADMIN_*` فقط در اولین مایگریشن استفاده می‌شود.** مایگریشن با این مقادیر حساب مدیر را می‌سازد یا رمزش را بازنویسی می‌کند؛ بعد از ساخت حساب، این دو خط را از `.env` حذف کنید.
- **`seed` را روی production اجرا نکنید**؛ داده و حساب‌های نمایشی می‌سازد.

فرانت‌اند:

```env
# .env در ریشه؛ اگر API روی همان دامنه و زیر /api است، خالی بگذارید
VITE_API_URL=/api
```

`VITE_API_URL` در **زمان build** داخل فایل‌ها قرار می‌گیرد؛ بعد از هر تغییر باید دوباره build کنید.

---

## ۴) بالا آوردن API و دیتابیس

```bash
cd /opt/hozorban
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:8080/health
```

پاسخ سالم: `{"status":"ok"}`. کانتینر API قبل از شروع، مایگریشن‌ها را اجرا می‌کند.

### حجم پایدار برای uploads (الزامی)

`docker-compose.yml` فعلی برای `server/uploads` volume ندارد؛ با recreate شدن کانتینر عکس‌ها و فایل‌های آپلودی حذف می‌شوند. یک فایل `docker-compose.override.yml` کنار compose بسازید:

```yaml
services:
  api:
    volumes:
      - uploads_data:/app/uploads

volumes:
  uploads_data:
```

سپس:

```bash
docker compose up -d
docker compose exec api ls -la /app/uploads
```

> مسیر `/app/uploads` است چون `WORKDIR` کانتینر `/app` است و API پوشهٔ uploads را نسبت به `process.cwd()` می‌سازد.

---

## ۵) ساخت و انتشار فرانت‌اند

```bash
cd /opt/hozorban
npm ci
npm run build
sudo mkdir -p /var/www/hozorban
sudo rsync -a --delete dist/ /var/www/hozorban/
```

مالکیت فایل‌ها را به کاربر Nginx بدهید (در Ubuntu معمولاً `www-data`):

```bash
sudo chown -R www-data:www-data /var/www/hozorban
```

---

## ۶) پیکربندی Nginx

`/etc/nginx/sites-available/hozorban.conf`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name attendance.example.com;

    # Certbot را قبل از فعال‌سازی HTTPS اجرا کنید
    location /.well-known/acme-challenge/ { root /var/www/html; }
    location / { return 301 https://$host$request_uri; }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name attendance.example.com;

    ssl_certificate     /etc/letsencrypt/live/attendance.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/attendance.example.com/privkey.pem;

    root /var/www/hozorban;
    index index.html;

    client_max_body_size 15m;

    # SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API
    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # فایل‌های آپلودی با لینک امضاشده
    location /uploads/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location = /health {
        proxy_pass http://127.0.0.1:8080/health;
    }

    # مدل‌های face-api
    location ~* ^/models/.*\.(weights|bin|json)$ {
        add_header Content-Disposition inline always;
        add_header X-Content-Type-Options nosniff always;
        add_header Cache-Control "public, max-age=3600" always;
        types { application/x-face-weights weights; application/json json; }
        try_files $uri =404;
    }

    # دارایی‌های هش‌دار
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }
}
```

فعال‌سازی و TLS:

```bash
sudo ln -s /etc/nginx/sites-available/hozorban.conf /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d attendance.example.com
```

> اگر از Netlify/Cloudflare Pages استفاده می‌کنید، هدرهای `public/_headers` به‌کار می‌آیند. روی Nginx باید همان هدرهای امنیتی/CSP را دستی تنظیم کنید؛ CSP سخت‌گیرانهٔ API در خود سرور اعمال می‌شود.

---

## ۷) اولین ورود و ساخت حساب‌ها

1. با `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` وارد `https://attendance.example.com/#/login` شوید.
2. رمز را از پنل تغییر دهید و سپس `SEED_ADMIN_*` را از `.env` حذف و کانتینر را restart کنید.
3. اگر `PLATFORM_ADMIN_*` تنظیم کرده‌اید، از `/#/platform` وارد شوید؛ بعد از اولین مایگریشن آن را هم حذف کنید.
4. دانشکده‌ها/مدیران بعدی را از پنل مدیر سامانه بسازید.

---

## ۸) بکاپ و بازیابی

بدون `uploads`، بکاپ دیتابیس کامل نیست؛ مسیر فایل‌ها در دیتابیس ذخیره شده و فایل‌ها باید برگردند.

نمونهٔ اسکریپت روزانه:

```bash
#!/usr/bin/env bash
set -euo pipefail
STAMP=$(date +%F-%H%M)
DEST=/var/backups/hozorban
mkdir -p "$DEST"

cd /opt/hozorban
docker compose exec -T db pg_dump -U hozorban hozorban | gzip > "$DEST/db-$STAMP.sql.gz"
docker compose exec -T api tar czf - -C /app uploads > "$DEST/uploads-$STAMP.tar.gz"

# نگهداری ۱۴ روز
find "$DEST" -type f -mtime +14 -delete
```

- یک نسخه را خارج از سرور نگه دارید.
- بکاپ‌ها را رمزنگاری و دسترسی‌شان را محدود کنید (دادهٔ چهره/حضور حساس است).
- **حداقل یک‌بار restore را واقعاً تست کنید.**

بازیابی:

```bash
gunzip -c db-YYYY-MM-DD-HHMM.sql.gz | docker compose exec -T db psql -U hozorban hozorban
docker compose exec -T api tar xzf - -C /app < uploads-YYYY-MM-DD-HHMM.tar.gz
```

---

## ۹) امنیت و بهره‌برداری

- فایروال: فقط `22`، `80` و `443` باز باشد؛ پورت `8080` از بیرون بسته است.
- SSH فقط با کلید، ورود root غیرفعال، `fail2ban` فعال.
- PostgreSQL از بیرون قابل دسترسی نباشد.
- `TRUST_PROXY` را دقیق تنظیم کنید تا محدودیت نرخ و IP واقعی درست کار کند.
- لاگ‌ها را با rotation نگه دارید (Docker logs یا journald).
- مانیتورینگ uptime روی `/health` + هشدار پر شدن دیسک.
- به‌روزرسانی امنیتی منظم سیستم و ایمیج‌ها.
- SMTP معتبر و در صورت نیاز SPF/DKIM/DMARC برای جلوگیری از اسپم.
- رضایت/اطلاع‌رسانی دانشجویان برای دادهٔ بیومتریک، سیاست نگهداری/حذف داده و دسترسی محدود را مستند کنید.

---

## ۱۰) چک‌لیست نهایی لانچ

- [ ] دامنه به سرور وصل و HTTPS فعال است.
- [ ] `JWT_SECRET` تصادفی و پایدار است.
- [ ] `CORS_ORIGIN` و `APP_BASE_URL` دقیقاً دامنهٔ production هستند.
- [ ] `TRUST_PROXY=1` تنظیم شده و `8080` از بیرون بسته است.
- [ ] `/health` پاسخ `ok` می‌دهد.
- [ ] حجم پایدار `uploads` فعال و تست شده است.
- [ ] بکاپ دیتابیس + uploads کار می‌کند و restore تست شده است.
- [ ] SMTP تست شده و بازیابی رمز ایمیل دریافت می‌شود.
- [ ] `SEED_ADMIN_*` و `PLATFORM_ADMIN_*` بعد از ساخت حساب حذف شده‌اند.
- [ ] `seed` روی production اجرا نشده است.
- [ ] ورود، MFA، ثبت حضور، آپلود عکس و آزمون روی موبایل و دسکتاپ تست شده‌اند.
- [ ] مانیتورینگ و هشدار دیسک/uptime فعال است.
