<div align="center">

# حضوربان | HOZORBAN

### سامانه هوشمند مدیریت حضور و غیاب · Smart Attendance Management System

رابط کاربری فارسی، راست‌چین و واکنش‌گرا با تم روشن/تیره · Persian RTL UI with light/dark theme

![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-7-646cff?logo=vite&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)
![Node](https://img.shields.io/badge/Node-22%2B-339933?logo=node.js&logoColor=white)
![CI](https://github.com/HosinNiazi/Smart-Attendance-System/actions/workflows/security.yml/badge.svg)

> [فارسی](#فارسی) · [English](#english)

</div>

---

## فارسی

### معرفی پروژه

**حضوربان (Hozorban)** یک سامانهٔ فول‌استک برای مدیریت حضور و غیاب در محیط‌های آموزشی است: از ثبت‌نام و احراز هویت دانشجو تا ثبت حضور با چندین روش (دستی، تشخیص چهره با بررسی زنده بودن، تشخیص صدا، اثر انگشت واقعی با WebAuthn)، گزارش‌گیری واقعی، مرخصی و اعتراض، و پنل زندهٔ کلاس.

- **منبع حقیقت داده:** PostgreSQL (از طریق REST API؛ توکن JWT در `sessionStorage`)
- **رابط کاربری:** فارسی، RTL، واکنش‌گرا، تم روشن/تیره، تقویم کاملاً شمسی
- **دو لایهٔ مدیریت:** پنل دانشکده (`/#/login`) و پنل مدیر سامانه (`/#/platform`)
- **امنیت:** ورود دو مرحله‌ای TOTP برای مدیران، مدیریت نشست، حسابرسی عملیات و محدودیت نرخ مشترک
- **استقرار:** localhost، سرور داخلی دانشگاه یا VPS با HTTPS — راهنمای کامل در [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

### امکانات

#### پنل مدیر

| بخش | توضیح |
|---|---|
| داشبورد | آمار کلی: دانشجویان، جلسات، نرخ حضور امروز، نمودارها |
| دانشجویان | افزودن/ویرایش/حذف، جست‌وجو، آپلود عکس (پیش‌نمایش فوری)، ورود گروهی از Excel/CSV |
| دروس و کلاس‌ها | مدیریت درس‌ها، روز/ساعت برگزاری، ظرفیت، استاد |
| جلسات کلاس | تقویم شمسی ماهانهٔ جلسات، ساخت/ویرایش/نهایی‌سازی جلسه |
| ثبت دستی حضور | ثبت سریع حاضر/غایب/تأخیر برای هر دانشجو |
| تشخیص چهره AI | اسکن خودکار چهره با `face-api`؛ بررسی زنده بودن (پلک زدن با نسبت جنبهٔ چشم)؛ اسکن هر ۷۰ میلی‌ثانیه |
| دوربین کلاس | دوربین ثابت کلاس؛ اسکن پیوسته و ثبت خودکار حضور بدون نیاز به تعامل دانشجو |
| تشخیص صدا | عبارت ثابت ۱۰ واژه‌ای؛ ذخیرهٔ ویژگی‌های FFT (۲۴ bin) و مقایسهٔ آن‌ها |
| اثر انگشت | WebAuthn (اعتبارنامهٔ کلید-عمومی روی دستگاه؛ دادهٔ بیومتریک از دستگاه خارج نمی‌شود) |
| پنل زندهٔ کلاس | شروع/پایان جلسه، مشاهدهٔ وضعیت زنده و ثبت از همان‌جا، نوار زنده برای دانشجو |
| آزمون آنلاین | ساخت آزمون چهارگزینه‌ای، زمان‌بندی، نمره‌دهی خودکار، محدودیت تلاش و محافظت‌های ضدتقلب (واترمارک، شمارش تغییر تب/فوکوس، مسدودسازی کپی و پرینت) — جزئیات در [`docs/EXAM_INTEGRITY.md`](docs/EXAM_INTEGRITY.md) |
| تحلیل روند | نرخ حضور/غیبت/تأخیر در بازه‌های ۷/۳۰/۹۰ روزه یا بازهٔ دلخواه شمسی + تفکیک به درس |
| گزارش‌ها | فیلتر از/تا، خروجی **Excel واقعی (.xlsx)** با استایل، چاپ/PDF، پاک‌کردن فیلتر |
| مرخصی و توجیه | بررسی درخواست‌های مرخصی (تکی و **گروهی**) و اعتراض‌های حضور؛ تأیید/رد با ثبت اعلان |
| پذیرش درخواست‌ها | بررسی درخواست‌های ثبت‌نام دانشجویان |
| تیکت‌ها | پاسخ به تیکت‌های پشتیبانی دانشجو (پذیرش/رد/بستن) |
| اساتید | افزودن استاد جدید، اتصال استاد موجود از دانشکده دیگر، غیرفعال‌سازی/فعال‌سازی، **بازنشانی رمز عبور**؛ ستون «افزودن‌کننده» مشخص می‌کند چه کسی این استاد را به این دانشکده اضافه کرده |
| گزارش فعالیت مدیران | «چه کسی چه کاری کرد»: خوراک فعالیت مدیران از `audit_logs` (درس، جلسه، حضور، استاد، ثبت‌نام) با فیلتر نوع موجودیت، فقط برای همین دانشکده |
| تنظیمات | تنظیمات سامانه در سطح سازمان |

#### پورتال دانشجو

- نمای کلی حضور و آخرین وضعیت
- **تقویم من:** تقویم شمسی با جلسات و وضعیت حضور هر روز
- **مرخصی و توجیه:** ثبت درخواست مرخصی/توجیه غیبت (تاریخ شروع/پایان شمسی، پیوست)
- **اعتراض به حضور:** ثبت اعتراض دربارهٔ ثبت اشتباه (مثلاً «حاضر بودم ولی غایب ثبت شد»)
- **تیکت‌ها:** ارسال و پیگیری پاسخ پشتیبانی
- **آزمون آنلاین:** شرکت در آزمون‌های زمان‌بندی‌شده با ذخیرهٔ خودکار پاسخ‌ها و محافظت‌های ضدتقلب
- **ثبت اثر انگشت (خودثبت‌نامی):** فعال‌سازی WebAuthn روی دستگاه خود دانشجو
- **نمونهٔ صوتی:** ضبط نمونهٔ صدا برای تشخیص صدا
- **پروفایل:** آپلود/تغییر عکس پروفایل
- **کمک و ارتباط با ما:** دستیار راهنمای آفلاین (rule-based) + فرم تیکت

#### پنل مدیر سامانه

| بخش | توضیح |
|---|---|
| دانشکده‌ها | ساخت، ویرایش، آرشیو (به‌جای حذف)، مشاهدهٔ وضعیت و آمار |
| مدیران دانشکده | ساخت مدیر با سطح `owner`/`manager`/`operator`/`viewer`، بازنشانی رمز و فعال/غیرفعال‌سازی |
| مدیران سامانه | سطوح `owner`/`operator`/`auditor` با محدودیت «آخرین مالک» |
| ورود به دانشکده | impersonation با دلیل الزامی و توکن کوتاه‌عمر ۶۰ دقیقه‌ای؛ ثبت کامل در `audit_logs` |
| گزارش فعالیت | مشاهدهٔ رخدادهای سامانه و دانشکده‌ها |

#### امکانات مشترک

- احراز هویت JWT با کنترل دسترسی مبتنی بر نقش (`admin` / `teacher` / `student`) و سطوح مدیریتی دانشکده/سامانه
- **ورود دو مرحله‌ای (TOTP):** فعال‌سازی با QR یا کلید دستی، کد ۶ رقمی، ۱۰ کد بازیابی یک‌بارمصرف و غیرفعال‌سازی با رمز + کد
- **مدیریت نشست:** «خروج از همهٔ دستگاه‌های دیگر» با افزایش `token_version` و بستن نشست هنگام بازگشت با دکمهٔ Back مرورگر
- **حسابرسی:** ثبت اقدام‌های مهم در `audit_logs` و نمایش «چه کسی چه کاری کرد»
- **امنیت حساب استاد:** رمز موقت یک‌بارمصرف هنگام ساخت حساب؛ اجبار به تعیین رمز جدید در نخستین ورود (دیالوگ غیرقابل بستن)؛ رمز جدید حداقل ۸ کاراکتر، متفاوت از رمز فعلی و غیرقابل تکرار از ۵ رمز اخیر؛ قفل خودکار حساب پس از ۵ تلاش ناموفق ورود (به مدت ۵ دقیقه)؛ تاریخچهٔ ورود (IP، زمان، دستگاه) در صفحهٔ پروفایل
- **بازنشانی رمز استاد توسط مدیر:** تولید رمز موقت جدید، اجبار به تغییر در ورود بعدی و ارسال خودکار رمز موقت از طریق ایمیل (SMTP)؛ در محیط توسعه اگر SMTP تنظیم نشده باشد، رمز در لاگ سرور و پاسخ API نمایش داده می‌شود، اما در تولید فقط ایمیل تحویل می‌شود
- **بازیابی رمز توسط کاربر:** پیوند یک‌بارمصرف «رمز را فراموش کرده‌ام» با توکن هش‌شده و انقضای محدود؛ پاسخ درخواست برای حساب موجود و ناموجود یکسان است
- **شفافیت مدیریتی (فاز ۳):** نمایش «چه کسی این استاد را اضافه کرده» از `user_faculties.added_by` در صفحهٔ اساتید؛ **گزارش فعالیت مدیران** در صفحهٔ «گزارش فعالیت مدیران» (زمان، مدیر، عملیات، موجودیت، جزئیات + فیلتر نوع موجودیت)؛ **اعلان به استاد هنگام افزوده‌شدن به دانشکدهٔ جدید** (اعلان نوع `membership` در زنگ اعلان)؛ همهٔ این‌ها روی همان جدول حسابرسی `audit_logs` و بدون مایگریشن جدید انجام می‌شود؛ ماتریس نقش/دسترسی در [`docs/PERMISSIONS.md`](docs/PERMISSIONS.md)
- **تقویم کاملاً شمسی:** تمام تاریخ‌ها شمسی نمایش داده می‌شوند؛ مقادیر داخلی ISO میلادی هستند
- نوتیفیکیشن واقعی (ذخیره در دیتابیس + شمارندهٔ خوانده‌نشده)
- تم روشن/تیره، RTL کامل، فونت Vazirmatn

### فناوری‌ها

| لایه | فناوری | نقش |
|---|---|---|
| Frontend | React 19, Vite 7, React Router 7 | رابط کاربری کامپوننتی |
| استایل | Bootstrap 5 + Bootstrap RTL + CSS سفارشی | طراحی واکنش‌گرا و راست‌چین |
| تشخیص چهره | `@vladmandic/face-api` (TinyFaceDetector + FaceLandmark68 + FaceRecognition) | اجرا در مرورگر؛ مدل‌ها در `public/models` |
| صدا | Web Audio API (تحلیل FFT) | استخراج ۲۴ ویژگی فرکانسی از عبارت ثابت |
| اثر انگشت | WebAuthn (`@simplewebauthn/browser`) | احراز هویت پلتفرمی (Windows Hello و …) |
| خروجی Excel | `xlsx-js-style` | فایل .xlsx واقعی و استایل‌دار |
| Backend | Node.js 22, Express 4, `pg`, `zod 4`, `helmet`, `express-rate-limit`, `multer`, `bcryptjs`, `jsonwebtoken`, `qrcode` | REST API امن |
| Database | PostgreSQL 16 | منبع حقیقت؛ ۲۴ مایگریشن نسخه‌بندی‌شده |
| تست | `node:test` (۱۰۲ تست واحد) + E2E پنل سامانه | اعتبارسنجی منطق و مسیرهای حساس |
| DevOps | Docker + docker-compose، GitHub Actions | دیتابیس + API، بررسی امنیت/build |

### معماری

```
┌─────────────────────────┐        /api (JWT)         ┌──────────────────────────┐
│  Frontend (Vite :5173)  │ ───────────────────────▶  │  Express API (:8080)      │
│  React 19 + RTL + PWA-  │   /uploads (عکس‌ها)       │  zod · helmet · rate-limit│
│  like SPA               │ ───────────────────────▶  │  JWT (bcrypt) · RBAC      │
└─────────────────────────┘                           └───────────┬──────────────┘
        │                                                        │ SQL
        │ face-api (client-side)                                 ▼
        ▼                                              ┌──────────────────────────┐
 public/models (local)                                 │  PostgreSQL 16           │
                                                       │  organizations · users ·  │
                                                       │  students · courses ·     │
                                                       │  sessions · attendance ·  │
                                                       │  leave_requests · …       │
                                                       └──────────────────────────┘
```

در محیط توسعه، Vite مسیرهای `/api` و `/uploads` را به `http://localhost:8080` پراکسی می‌کند (`vite.config.js`).
### پیش‌نیازها

- **Node.js 22+** و npm
- **PostgreSQL 16** (یا Docker برای اجرای دیتابیس در کانتینر)
- مرورگر به‌روز (Chrome / Edge) با دسترسی به دوربین و میکروفون
- برای دوربین، میکروفون و WebAuthn: اجرا روی `localhost` یا **HTTPS** الزامی است

### راه‌اندازی محلی

#### ۱) دریافت پروژه

```bash
git clone https://github.com/HosinNiazi/Smart-Attendance-System.git
cd Smart-Attendance-System
```

#### ۲) نصب وابستگی‌ها

```bash
npm install
npm --prefix server install
```

#### ۳) پیکربندی محیطی

```bash
cp .env.example .env               # ویندوز: copy .env.example .env
cp server/.env.example server/.env
```

فایل `server/.env` را ویرایش کنید: `DATABASE_URL`، `JWT_SECRET` (حداقل ۳۲ کاراکتر)، `CORS_ORIGIN` و در محیط تولید `APP_BASE_URL` را درست تنظیم کنید.

نمونهٔ `server/.env` برای محیط توسعه:

```env
NODE_ENV=development
PORT=8080
DATABASE_URL=postgres://postgres:password@localhost:5432/hozorban
JWT_SECRET=replace_with_a_long_random_secret_of_at_least_32_characters
CORS_ORIGIN=http://localhost:5173

# تعداد پراکسی‌های جلوی API؛ اگر API مستقیم در دسترس است خالی بماند و پشت یک nginx/CDN مقدار 1 بگذارید.
TRUST_PROXY=
# نشانی عمومی فرانت‌اند برای ساخت پیوند بازیابی رمز (بدون / انتهایی)
APP_BASE_URL=http://localhost:5173
PASSWORD_RESET_TTL_MINUTES=30
# عمر توکن ورود؛ مقدار کوتاه‌تر امنیت بیشتر و ورود مجدد زودتر
AUTH_TOKEN_TTL=8h
# نام نمایشی حساب در برنامهٔ احراز هویت
MFA_ISSUER=Hozorban

# در تولید الزامی است: رمزهای موقت و پیوند بازیابی فقط با ایمیل تحویل می‌شوند.
# در توسعه بدون SMTP، محتوای ایمیل در لاگ سرور چاپ می‌شود.
# SMTP_HOST=smtp.example.com
# SMTP_PORT=587
# SMTP_SECURE=false
# SMTP_USER=no-reply@example.com
# SMTP_PASSWORD=...
# SMTP_FROM=no-reply@example.com
```

#### ۴) مایگریشن و دادهٔ نمونه

```bash
npm run api:migrate          # ساخت/به‌روزرسانی جداول (۲۴ مایگریشن)
npm --prefix server run seed # دادهٔ نمونه: مدیر، دانشجو، درس‌ها
```

اگر می‌خواهید **پنل مدیر سامانه** (`/#/platform`) فعال شود، پیش از مایگریشن این دو متغیر را در `server/.env` تنظیم کنید:

```env
PLATFORM_ADMIN_EMAIL=platform@example.com
PLATFORM_ADMIN_PASSWORD=یک-رمز-قوی
```

مایگریشن ۰۱۷ سازمان مخفی سامانه را می‌سازد و این حساب را به‌عنوان مالک سامانه ثبت/همگام می‌کند. بدون این متغیرها، پنل سامانه خالی می‌ماند و فقط ورود دانشکده‌ها کار می‌کند. مدیر سامانه از پنل جداگانهٔ `/#/platform` وارد می‌شود و می‌تواند دانشکده بسازد، مدیران دانشکده را تعیین کند، با دلیل وارد یک دانشکده شود و گزارش فعالیت را ببیند.

#### ۵) اجرا (دو ترمینال)

```bash
npm run api:dev   # بک‌اند روی :8080 (node --watch)
npm run dev       # فرانت‌اند روی :5173
```

سپس مرورگر را روی `http://localhost:5173` باز کنید.

#### حساب‌های دمو (بعد از seed)

| نقش | ایمیل | رمز |
|---|---|---|
| مدیر | `admin@hozorban.local` | `Admin@123456` |
| دانشجو | `student@hozorban.local` | `Student@123456` |

دادهٔ نمونه: ۶ دانشجو (`40123001` تا `40123006`) و ۴ درس (`CS301`, `CS204`, `CS210`, `MA205`).

### ساخت نسخهٔ نهایی

```bash
npm run build     # خروجی در dist/
npm run preview   # پیش‌نمایش محلی build
```

### اجرا با Docker

```bash
docker compose up -d --build
```

این دستور PostgreSQL 16 (با healthcheck) و API (روی `127.0.0.1:8080`) را بالا می‌آورد؛ کانتینر API قبل از اجرا مایگریشن‌ها را اعمال می‌کند. فرانت‌اند را جداگانه build و روی یک static host یا reverse proxy سرو کنید.

> **هشدار مهم برای production:** در `docker-compose.yml` فعلی برای `server/uploads` حجم پایدار (volume) تعریف نشده است. با `docker compose down`/recreate، عکس‌های دانشجویان و فایل‌های آپلودی حذف می‌شوند. پیش از لانچ یک volume پایدار برای uploads اضافه کنید و هم‌زمان از دیتابیس و uploads بکاپ بگیرید؛ جزئیات در [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### اسکریپت‌ها

| محل | دستور | کار |
|---|---|---|
| ریشه | `npm run dev` | سرور توسعه Vite (:5173) |
| ریشه | `npm run build` | build نهایی |
| ریشه | `npm run preview` | پیش‌نمایش build |
| ریشه | `npm run api:dev` | بک‌اند با watch |
| ریشه | `npm run api:migrate` | اجرای مایگریشن‌ها |
| server | `npm run dev` / `start` | اجرای API (با node) |
| server | `npm run migrate` / `seed` | مایگریشن / دادهٔ نمونه |
### ساختار پروژه

```
├── index.html                 # نقطهٔ ورود SPA
├── vite.config.js             # پراکسی /api و /uploads به :8080 + هدرهای مدل‌ها
├── .env.example               # VITE_API_URL
├── docker-compose.yml         # PostgreSQL 16 + API (مایگریشن خودکار)
├── .github/workflows/         # CI امنیت، تست و build
├── scripts/audit-check.mjs    # دروازهٔ audit (فقط high/critical واقعی)
├── docs/                      # استقرار، دسترسی‌ها، چهره، آزمون، پنل سامانه
├── public/
│   ├── models/                # مدل‌های face-api (TinyFaceDetector…)
│   ├── _headers               # هدرهای امنیتی/کش static host
│   └── sw.js · offline.html   # service worker و صفحهٔ آفلاین
├── src/
│   ├── main.jsx · App.jsx     # bootstrap، مسیریابی نقش‌محور و پنل سامانه
│   ├── api/                   # client (JWT) + adapter (نگاشت به شکل فرانت)
│   ├── calendar/jalali.js     # تقویم شمسی (ساخت ماه، toJalali، …)
│   ├── components/            # pages.jsx، phase2.jsx، Sessions.jsx
│   │   ├── JalaliDateInput.jsx# ورودی تاریخ شمسی مدرن (پاپ‌اور پورتالی)
│   │   └── shared.jsx         # Badge/Icon/Skeleton/…
│   ├── face/liveness.js       # کشف پلک/چشم باز برای liveness
│   ├── voice/                 # ضبط، FFT و نمونهٔ صوتی
│   ├── reports/               # خروجی Excel استایل‌دار
│   ├── help/                  # دستیار راهنمای آفلاین + چت
│   └── styles.css             # استایل کلی + تم روشن/تیره
└── server/
    ├── migrations/            # ۲۴ مایگریشن (۰۰۱ تا ۰۲۴)
    ├── src/server.js          # ۱۳۰ مسیر REST + /health
    ├── src/db.js · migrate.js · seed.js
    ├── tests/                 # ۱۰۲ تست واحد + E2E پنل سامانه
    ├── uploads/students/      # عکس‌های پروفایل (نیازمند volume و بکاپ)
    ├── .env.example           # مرجع متغیرهای محیطی API
    └── Dockerfile             # node:22-alpine؛ migrate + start
```

### مایگریشن‌های دیتابیس

`001_initial` (سازمان‌ها، کاربران، دانشجویان، درس‌ها، جلسات، حضور) → `002_biometrics_enhancements` → `003_consolidate_organizations` → `004_registration_requests` → `005_fingerprint` (WebAuthn) → `006_support_tickets` → `007_leave_objections_notifications` → `008_phase2` (مرخصی گروهی، پنل زنده، ایندکس‌های تحلیل روند) → `009_faculties` → `010_teacher_management` → `011_teacher_password_change` → `012_course_ownership` → `013_password_recovery` (تاریخچهٔ ورود، جلوگیری از تکرار رمز) → `014_add_user_security_columns` (قفل حساب و تلاش‌های ناموفق) → `015_exams` → `016_exam_resilience` → `017_platform_admin` → `018_face_enrollment` → `019_face_phase2` → `020_drop_camera_health` → `021_token_version` (ابطال نشست‌ها) → `022_password_reset_tokens` (بازیابی رمز با توکن یک‌بارمصرف) → `023_rate_limit_hits` → `024_mfa_totp`

### خلاصهٔ API (۱۳۰ مسیر)

| گروه | نمونه مسیرها |
|---|---|
| سلامت | `GET /health` (بررسی اتصال دیتابیس برای مانیتورینگ) |
| احراز هویت | `POST /api/auth/login` · `POST /api/auth/mfa/verify` · `GET /api/me` · `GET /api/bootstrap` · `POST /api/auth/logout-all` |
| بازیابی و امنیت حساب | `POST /api/auth/forgot-password` · `POST /api/auth/reset-password` · `GET /api/auth/login-history` · `POST /api/platform/users/:userId/unlock` |
| MFA | `GET /api/auth/mfa` · `POST /api/auth/mfa/setup` · `POST /api/auth/mfa/enable` · `POST /api/auth/mfa/disable` · `POST /api/auth/mfa/recovery-codes` |
| دانشجویان | `GET/POST /api/students` · `PATCH /api/students/:id` · `POST …/photos` · `POST /api/import/students` |
| دروس و جلسات | `POST/PATCH/DELETE /api/courses` · `POST/PATCH /api/sessions` · `POST …/finalize` |
| حضور | `PUT /api/attendance` · `PATCH /api/attendance/:id` |
| حضور زنده | `GET /api/sessions/live` · `GET /api/sessions/:id/live` · `POST …/live/start` · `POST …/live/end` |
| آزمون آنلاین | `GET/POST /api/exams` · `PATCH /api/exams/:id` · `POST /api/exams/:id/start` · `PATCH /api/exams/attempts/:attemptId/answers` · `POST /api/exams/attempts/:attemptId/submit` |
| تحلیل | `GET /api/analytics/trend` · `GET /api/analytics/courses` |
| مرخصی و اعتراض | `POST/GET /api/leave-requests` · `POST /api/leave-requests/bulk` · `POST …/:id/review` · `POST/GET /api/attendance-objections` |
| نوتیفیکیشن | `GET /api/notifications` · `GET …/unread-count` · `POST …/read` · `POST …/read-all` |
| اثر انگشت | `POST/GET/DELETE /api/fingerprint/credentials` · `POST …/self/options` · `POST …/authenticate/verify` |
| چهره | ثبت دسکریپتور همراه `POST /api/students/:studentId/photos` · `GET/POST /api/face-recognition/events` |
| پنل مدیر سامانه | `GET/POST /api/platform/faculties` · `POST /api/platform/faculties/:id/enter` · `GET/POST /api/platform/impersonations` · `GET /api/platform/audit` · `GET/POST /api/platform/admins` |
| سایر | تیکت‌ها · درخواست‌های ثبت‌نام · تنظیمات · نمونهٔ صدا · آپلود عکس |

### امنیت و حریم خصوصی

- گذرواژه‌ها با **bcrypt (cost=12)** هش می‌شوند؛ توکن JWT با نقش و شناسهٔ سازمان صادر می‌شود.
- helmet با CSP سخت‌گیرانه، HSTS در تولید، `X-Frame-Options: DENY` و `Referrer-Policy: no-referrer`؛ هدرهای امنیتی فرانت‌اند در `public/_headers`.
- محدودسازی نرخ درخواست (express-rate-limit) برای ورود، بازیابی رمز، ثبت‌نام و CAPTCHA؛ شمارنده‌ها در جدول `rate_limit_hits` نگهداری می‌شوند، بنابراین با ریاستارت صفر نمی‌شوند و بین چند نمونهٔ API مشترک‌اند.
- `Cache-Control: no-store` روی پاسخ‌های API تا توکن‌ها و دادهٔ شخصی در کش مرورگر/پراکسی نمانند.
- **مدیریت نشست:** توکن قابل تنظیم با `AUTH_TOKEN_TTL`؛ دکمهٔ «خروج از همهٔ دستگاه‌های دیگر» با افزایش `token_version` همهٔ نشست‌های قبلی را باطل می‌کند.
- **ورود دو مرحله‌ای (TOTP):** برای حساب‌های مدیر؛ فعال‌سازی با بارکد QR، تأیید با کد ۶ رقمی و ۱۰ کد بازیابی یک‌بارمصرف (فقط هش ذخیره می‌شود). کلید TOTP رمزنگاری‌شده در دیتابیس نگهداری می‌شود، چالش ورود ۵ دقیقه اعتبار دارد و به‌عنوان توکن دسترسی پذیرفته نمی‌شود.
- در تولید اگر SMTP تنظیم نشده باشد، هیچ رمز موقت یا پیوند بازیابی در لاگ سرور چاپ نمی‌شود (fail-closed).
- `TRUST_PROXY` به‌صورت صریح تنظیم می‌شود؛ مقدار نامناسب باعث جعل `X-Forwarded-For` و دور زدن محدودیت نرخ می‌شود.
- **بازیابی رمز:** پیوند یک‌بارمصرف با توکن هش‌شده و انقضای محدود؛ پاسخ درخواست بازیابی برای حساب موجود و ناموجود یکسان است و مقایسهٔ رمز برای حساب ناموجود زمان‌بندی مشابهی دارد.
- **قفل حساب:** پس از ۵ تلاش ناموفق، قفل ۵ دقیقه‌ای خودکار آزاد می‌شود؛ مدیر دانشکده یا مدیر سامانه می‌تواند قفل را دستی باز کند.
- در تولید، رمزهای موقت در پاسخ API برگردانده نمی‌شوند و فقط با ایمیل تحویل می‌شوند؛ SMTP الزامی است.
- **دادهٔ بیومتریک:** اثر انگشت فقط به‌شکل اعتبارنامهٔ WebAuthn (کلید عمومی) ذخیره می‌شود؛ چهره و صدا بیشتر در مرورگر پردازش می‌شوند و فقط ارجاع/ویژگی ذخیره می‌گردد.
- برای داده‌های هویتی، رضایت آگاهانه و امکان بازبینی انسانی نتیجهٔ تشخیص الزامی است؛ لاگ عملیات مهم نگهداری کنید.
- در تولید حتماً JWT_SECRET قوی، HTTPS و محدودسازی دسترسی دیتابیس اعمال شود.

### تست و CI

```bash
npm run build              # build تولیدی فرانت‌اند
npm --prefix server test   # ۱۰۲ تست واحد API
npm --prefix server run test:platform   # E2E پنل مدیر سامانه (نیازمند دیتابیس تست)
```

گردش‌کار `.github/workflows/security.yml` روی هر push/PR اجرا می‌شود و سه کار انجام می‌دهد: audit وابستگی‌ها با `scripts/audit-check.mjs` (فقط آسیب‌پذیری واقعی high/critical باعث شکست می‌شود؛ خطای موقت رجیستری فقط هشدار است)، تست واحد API و build تولیدی.

### استقرار روی سرور

برای لانچ واقعی به VPS (حداقل ۲ vCPU / ۲GB RAM)، دامنه با رکورد DNS، Nginx، گواهی HTTPS و PostgreSQL نیاز دارید. **دوربین، میکروفون و WebAuthn روی HTTPS یا localhost کار می‌کنند**؛ بدون HTTPS این قابلیت‌ها در مرورگر بلاک می‌شوند.

خلاصهٔ کارهای الزامی:

1. `VITE_API_URL` را روی `/api` (وقتی API زیر همان دامنه است) یا دامنهٔ کامل production تنظیم و **دوباره build** کنید (مقدار در زمان build ثابت می‌شود).
2. `NODE_ENV=production`، `JWT_SECRET` تصادفی ≥ ۳۲ کاراکتر، `CORS_ORIGIN` دقیقاً دامنه، `APP_BASE_URL` و `TRUST_PROXY=1` را در `server/.env` بگذارید.
3. SMTP را کامل تنظیم کنید؛ در production بدون SMTP رمز موقت و لینک بازیابی ارسال نمی‌شود.
4. مایگریشن‌ها را اجرا کنید و **`seed` را روی production اجرا نکنید**.
5. برای `server/uploads` volume پایدار و بکاپ روزانه (همراه با `pg_dump`) داشته باشید.

راهنمای گام‌به‌گام Nginx، Docker، بکاپ و چک‌لیست امنیتی در [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) آمده است.

### وضعیت پروژه

هستهٔ سامانه **پیاده‌سازی و اجراشده** است: احراز هویت و MFA، مدیریت دانشکده/استاد/دانشجو، ثبت حضور چندروشه (دستی، چهره، صدا، اثر انگشت، دوربین)، آزمون آنلاین، گزارش و تحلیل، مرخصی/اعتراض/اعلان، پنل زنده، تقویم شمسی، پنل مدیر سامانه، مدیریت نشست و حسابرسی. بخش‌های در حال تکامل: دقت مدل چهره در نور کم و پوشش بیشتر تست خودکار.

### توسعه‌دهنده

**محمد حسین نیازی ایوری** — دانشجوی نرم‌افزار، دانشگاه شهید شمسی‌پور تهران

Repository: [github.com/HosinNiazi/Smart-Attendance-System](https://github.com/HosinNiazi/Smart-Attendance-System)

---

## English

### Overview

**Hozorban** is a full-stack smart attendance platform for educational environments. It covers the whole lifecycle: student enrollment & authentication, multi-method attendance capture (manual, AI face recognition with liveness, fixed-phrase voice check, real fingerprint via WebAuthn), real reporting, leave requests & objections, notifications, and a live classroom panel.

- **Source of truth:** PostgreSQL via a REST API (JWT in `sessionStorage`)
- **UI:** Persian, RTL, responsive, light/dark theme, fully Jalali (Persian) calendar
- **Two administration layers:** faculty panel (`/#/login`) and system-operator panel (`/#/platform`)
- **Security:** TOTP two-factor authentication for admins, session control, audit trail, shared rate limiting
- **Deployment:** localhost, campus server or VPS with HTTPS — see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

### Features

#### Admin panel

| Module | Description |
|---|---|
| Dashboard | Global stats: students, sessions, today's attendance rate, charts |
| Students | Add/edit/delete, search, photo upload (instant preview), bulk Excel/CSV import |
| Courses | Manage courses, schedule, capacity, instructor |
| Sessions | Jalali month calendar of sessions; create/edit/finalize sessions |
| Manual attendance | Quick present/absent/late marking |
| Face AI attendance | Auto face scanning with face-api; liveness via eye-aspect-ratio blink detection; 70 ms scan interval |
| Classroom camera | Fixed classroom camera; continuous silent scanning and automatic check-in |
| Voice attendance | Fixed 10-word Persian phrase; FFT feature vectors (24 bins) stored & compared |
| Fingerprint | WebAuthn (public-key credentials; biometrics never leave the device) |
| Live class panel | Start/end session, watch live status, mark from the same screen; students see a live banner |
| Online exams | MCQ authoring, scheduling, auto-grading, attempt limits and anti-cheat guards (watermark, tab/focus counters, copy/print blocking) — see [`docs/EXAM_INTEGRITY.md`](docs/EXAM_INTEGRITY.md) |
| Trend analytics | Present/absent/late rates over 7/30/90-day or custom Jalali ranges, per-course breakdown |
| Reports | From/to filters, real styled **.xlsx export**, print/PDF, one-click filter reset |
| Leave & objections | Review (individual & **group**) leave requests and attendance objections; approve/reject with notifications |
| Teachers | Add new teacher, attach existing teacher from another faculty, activate/deactivate, **reset password**; the "added by" column shows which admin added each membership |
| Admin activity | "Who did what" feed built on `audit_logs` (course, session, attendance, teacher, registration) with an entity-type filter, scoped to the faculty |
| Registration requests | Approve/reject incoming student registration requests |
| Support tickets | Respond/accept/reject/close student tickets |
| Settings | Organization-level configuration |

#### System-operator panel

| Area | Description |
|---|---|
| Faculties | Create, edit, archive (instead of destructive delete), view status and statistics |
| Faculty admins | Create admins with `owner`/`manager`/`operator`/`viewer` levels, reset passwords, activate/deactivate |
| Platform admins | `owner`/`operator`/`auditor` levels with a "last owner" safeguard |
| Faculty entry | Impersonation with a required reason and a 60-minute short-lived token; fully written to `audit_logs` |
| Audit | System-wide and per-faculty activity feed |

#### Student portal

- Personal attendance overview and latest status
- **My calendar:** Jalali calendar with per-day sessions and attendance state
- **Leave & excuse:** request leave/absence excuse with Jalali start/end dates and attachment
- **Attendance objections:** dispute an incorrect record (e.g. marked absent while present)
- **Support tickets:** submit and track responses
- **Fingerprint self-enrollment:** register the device authenticator yourself
- **Online exams:** take timed MCQ exams with auto-save, progress, and anti-cheat protections
- **Voice sample:** record a voice sample for voice attendance
- **Profile:** upload/change profile photo
- **Help:** offline rule-based assistant chat + support contact form

#### Shared platform

- JWT authentication with role-based access control (`admin` / `teacher` / `student`) and faculty/platform admin levels
- **TOTP two-factor authentication:** QR or manual-key enrollment, 6-digit verification, ten single-use recovery codes, and password+code disable
- **Session control:** “sign out of all other devices” bumps `token_version`; returning to the login screen with the browser Back button ends the session cleanly
- **Audit trail:** important actions are stored in `audit_logs` and shown as a “who did what” feed
- **Full Jalali calendar:** all dates display in Persian; values are stored as ISO internally
- Real database-backed notifications with unread counter
- **Administrative transparency (Phase 3):** the Teachers page shows who added each membership (`user_faculties.added_by`); an **Admin Activity** page renders "who did what" from the existing `audit_logs` with an entity-type filter, scoped to the faculty; a teacher is notified when added to a new faculty; no new migration required; role/access matrix documented in [`docs/PERMISSIONS.md`](docs/PERMISSIONS.md)
- Light/dark theme, full RTL, Vazirmatn font

### Tech stack

| Layer | Technology | Role |
|---|---|---|
| Frontend | React 19, Vite 7, React Router 7 | Component-based SPA |
| Styling | Bootstrap 5 + RTL + custom CSS | Responsive RTL design |
| Face recognition | `@vladmandic/face-api` (TinyFaceDetector + 68-point landmarks + recognition) | Runs in the browser; models in `public/models` |
| Voice | Web Audio API (FFT analysis) | 24-bin frequency features from the fixed phrase |
| Fingerprint | WebAuthn (`@simplewebauthn/browser`) | Platform authenticator (Windows Hello, etc.) |
| Excel export | `xlsx-js-style` | Real, styled `.xlsx` files |
| Backend | Node.js 22, Express 4, `pg`, `zod 4`, `helmet`, `express-rate-limit`, `multer`, `bcryptjs`, `jsonwebtoken`, `qrcode` | Secure REST API |
| Database | PostgreSQL 16 | Source of truth; 24 versioned migrations |
| Testing | `node:test` (102 unit tests) + platform E2E | Validates core logic and sensitive flows |
| DevOps | Docker + docker-compose, GitHub Actions | Database + API, security and build checks |

### Architecture

```
┌─────────────────────────┐        /api (JWT)         ┌──────────────────────────┐
│  Frontend (Vite :5173)  │ ───────────────────────▶  │  Express API (:8080)     │
│  React 19 + RTL SPA     │   /uploads (photos)       │  zod · helmet · rate-limit│
└─────────────────────────┘ ───────────────────────▶  │  JWT (bcrypt) · RBAC     │
        │                                             └───────────┬──────────────┘
        │ face-api in the browser                                 │ SQL
        ▼                                                         ▼
 public/models (local)                                ┌──────────────────────────┐
                                                      │  PostgreSQL 16           │
                                                      │  organizations · users · │
                                                      │  students · sessions ·   │
                                                      │  attendance · leave_req… │
                                                      └──────────────────────────┘
```

In development, Vite proxies `/api` and `/uploads` to `http://localhost:8080` (see `vite.config.js`).

### Prerequisites

- **Node.js 22+** and npm
- **PostgreSQL 16** (or Docker)
- A modern browser (Chrome / Edge) with camera & microphone access
- Camera, microphone and WebAuthn require **localhost or HTTPS**

### Getting started

```bash
git clone https://github.com/HosinNiazi/Smart-Attendance-System.git
cd Smart-Attendance-System

# 1) Install dependencies
npm install
npm --prefix server install

# 2) Configure environment
cp .env.example .env                 # Windows: copy .env.example .env
cp server/.env.example server/.env
# edit server/.env: DATABASE_URL, JWT_SECRET (>= 32 chars), CORS_ORIGIN

# 3) Migrate + seed demo data
npm run api:migrate
npm --prefix server run seed

# 4) Run (two terminals)
npm run api:dev    # backend on :8080 (node --watch)
npm run dev        # frontend on :5173
```

Open `http://localhost:5173`.

#### Demo accounts (after seeding)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@hozorban.local` | `Admin@123456` |
| Student | `student@hozorban.local` | `Student@123456` |

Seed data: 6 students (`40123001`–`40123006`) and 4 courses (`CS301`, `CS204`, `CS210`, `MA205`).

Example `server/.env` for local development:

```env
NODE_ENV=development
PORT=8080
DATABASE_URL=postgres://postgres:password@localhost:5432/hozorban
JWT_SECRET=replace_with_a_long_random_secret_of_at_least_32_characters
CORS_ORIGIN=http://localhost:5173

# Number of proxy hops in front of the API (empty = direct, 1 = one nginx/CDN).
TRUST_PROXY=
# Public frontend URL used in password-reset emails (no trailing slash).
APP_BASE_URL=http://localhost:5173
PASSWORD_RESET_TTL_MINUTES=30
# Access-token lifetime; shorter is safer but forces earlier re-login.
AUTH_TOKEN_TTL=8h
# Display name shown inside authenticator apps for the TOTP account.
MFA_ISSUER=Hozorban

# Required in production: temporary passwords and reset links are email-only.
# Without SMTP in development the email body is logged to the server console.
# SMTP_HOST=smtp.example.com
# SMTP_PORT=587
# SMTP_SECURE=false
# SMTP_USER=no-reply@example.com
# SMTP_PASSWORD=...
# SMTP_FROM=no-reply@example.com
```

### Production build

```bash
npm run build     # outputs to dist/
npm run preview   # local preview of the build
```

### Docker

```bash
docker compose up -d --build
```

Starts PostgreSQL 16 (with healthcheck) and the API on `127.0.0.1:8080`; the API container applies migrations before boot. Serve the frontend build separately (static host or reverse proxy).

> **Production warning:** the current `docker-compose.yml` has no persistent volume for `server/uploads`. A `docker compose down`/recreate deletes student photos and uploaded files. Add a stable uploads volume before launch and back up both the database and uploads — see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### Scripts

| Location | Command | Purpose |
|---|---|---|
| root | `npm run dev` / `build` / `preview` | Vite dev server / production build / preview |
| root | `npm run api:dev` / `api:migrate` | Backend with watch / run migrations |
| server | `npm run dev` / `start` | Run the API |
| server | `npm run migrate` / `seed` | Migrations / demo seed |

### Project structure

```
├── index.html                 # SPA entry
├── vite.config.js             # proxies /api and /uploads to :8080 + model headers
├── .env.example               # VITE_API_URL
├── docker-compose.yml         # PostgreSQL 16 + API (auto migration)
├── .github/workflows/         # CI: security audit, tests, build
├── scripts/audit-check.mjs    # audit gate (real high/critical only)
├── docs/                      # deployment, permissions, face, exams, platform
├── public/
│   ├── models/                # face-api models (TinyFaceDetector, landmarks, recognition)
│   ├── _headers               # static-host security/cache headers
│   └── sw.js · offline.html   # service worker and offline page
├── src/
│   ├── main.jsx · App.jsx     # bootstrap, role-based routing, platform panel
│   ├── api/                   # client (JWT) + adapter (API → UI shape)
│   ├── calendar/jalali.js     # Jalali calendar helpers (buildJalaliMonth, toJalali, …)
│   ├── components/
│   │   ├── JalaliDateInput.jsx# modern Persian date picker (portal popover)
│   │   ├── pages.jsx · phase2.jsx · Sessions.jsx · shared.jsx
│   ├── face/liveness.js       # blink / eye-open liveness detection
│   ├── voice/                 # recording, FFT feature store
│   ├── reports/               # styled Excel export
│   ├── help/                  # offline rule-based assistant + chat
│   └── styles.css             # global styles + light/dark theme
└── server/
    ├── migrations/            # 24 migrations (001 → 024)
    ├── src/server.js          # 130 REST routes + /health
    ├── src/db.js · migrate.js · seed.js
    ├── tests/                 # 102 unit tests + platform E2E
    ├── uploads/students/      # profile photos (needs volume + backup)
    ├── .env.example           # API environment reference
    └── Dockerfile             # node:22-alpine; migrate + start
```

### Database migrations

`001_initial` (organizations, users, students, courses, sessions, attendance) → `002_biometrics_enhancements` → `003_consolidate_organizations` → `004_registration_requests` → `005_fingerprint` (WebAuthn) → `006_support_tickets` → `007_leave_objections_notifications` → `008_phase2` (group leave, live sessions, trend-analytics indexes) → `009_faculties` → `010_teacher_management` → `011_teacher_password_change` → `012_course_ownership` → `013_password_recovery` (login history, password reuse prevention) → `014_add_user_security_columns` (account lockout, failed attempts) → `015_exams` → `016_exam_resilience` → `017_platform_admin` → `018_face_enrollment` → `019_face_phase2` → `020_drop_camera_health` → `021_token_version` (session revocation) → `022_password_reset_tokens` (single-use reset tokens) → `023_rate_limit_hits` (shared rate-limit counters) → `024_mfa_totp` (two-factor authentication)

### API overview (130 routes)

| Group | Examples |
|---|---|
| Health | `GET /health` (database connectivity probe for monitoring) |
| Auth | `POST /api/auth/login` · `POST /api/auth/mfa/verify` · `GET /api/me` · `GET /api/bootstrap` · `POST /api/auth/logout-all` |
| Account recovery | `POST /api/auth/forgot-password` · `POST /api/auth/reset-password` · `GET /api/auth/login-history` · `POST /api/platform/users/:userId/unlock` |
| MFA | `GET /api/auth/mfa` · `POST /api/auth/mfa/setup` · `POST /api/auth/mfa/enable` · `POST /api/auth/mfa/disable` · `POST /api/auth/mfa/recovery-codes` |
| Students | `GET/POST /api/students` · `PATCH /api/students/:id` · `POST …/photos` · `POST /api/import/students` |
| Courses & sessions | `POST/PATCH/DELETE /api/courses` · `POST/PATCH /api/sessions` · `POST …/finalize` |
| Attendance | `PUT /api/attendance` · `PATCH /api/attendance/:id` |
| Live attendance | `GET /api/sessions/live` · `GET /api/sessions/:id/live` · `POST …/live/start` · `POST …/live/end` |
| Online exams | `GET/POST /api/exams` · `PATCH /api/exams/:id` · `POST /api/exams/:id/start` · `PATCH /api/exams/attempts/:attemptId/answers` · `POST /api/exams/attempts/:attemptId/submit` |
| Analytics | `GET /api/analytics/trend` · `GET /api/analytics/courses` |
| Leave & objections | `POST/GET /api/leave-requests` · `POST /api/leave-requests/bulk` · `POST …/:id/review` · `POST/GET /api/attendance-objections` |
| Notifications | `GET /api/notifications` · `GET …/unread-count` · `POST …/read` · `POST …/read-all` |
| Fingerprint | `POST/GET/DELETE /api/fingerprint/credentials` · `POST …/self/options` · `POST …/authenticate/verify` |
| Face | descriptor submitted with `POST /api/students/:studentId/photos` · `GET/POST /api/face-recognition/events` |
| Platform admin | `GET/POST /api/platform/faculties` · `POST /api/platform/faculties/:id/enter` · `GET/POST /api/platform/impersonations` · `GET /api/platform/audit` · `GET/POST /api/platform/admins` |
| Misc | tickets · registration requests · settings · voice samples · photo upload |

### Security & privacy

- Passwords hashed with **bcrypt (cost 12)**; JWT carries role + organization id.
- `helmet` with a strict CSP, production HSTS, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`; frontend static headers live in `public/_headers`.
- `express-rate-limit` on login, password recovery, registration and CAPTCHA; counters live in the `rate_limit_hits` table so they survive restarts and are shared across API instances.
- API responses send `Cache-Control: no-store` so tokens and personal data never sit in a browser or proxy cache.
- **Session control:** configurable token lifetime via `AUTH_TOKEN_TTL`; the “sign out of all other devices” action bumps `token_version` and revokes every earlier session.
- **Two-factor authentication (TOTP):** available to admin accounts; QR enrollment, 6-digit verification and ten single-use recovery codes (hash-only at rest). The TOTP secret is encrypted in the database, the login challenge expires after 5 minutes, and a challenge is never accepted as an access token.
- In production, if SMTP is not configured no temporary password or reset link is ever written to the server log (fail-closed).
- **zod**-validated inputs; CORS locked to `CORS_ORIGIN`; the frontend CSP also sets `script-src-attr 'none'`.
- CI (`.github/workflows/security.yml`) runs `scripts/audit-check.mjs` (only real high/critical advisories fail; a transient registry error is a warning), API unit tests and the production build on every push and pull request.
- `TRUST_PROXY` must be set explicitly; a wrong value lets clients spoof `X-Forwarded-For` and bypass rate limits.
- **Password recovery:** single-use links backed by hashed tokens with a short TTL; the request response is identical for existing and missing accounts, and missing accounts spend the same bcrypt time.
- **Account lockout:** after 5 failed logins the account unlocks automatically after 5 minutes; a faculty or platform admin can also unlock it manually.
- In production temporary passwords are never returned by the API and are delivered by email only, so SMTP is required.
- **Biometric data:** fingerprints are stored only as WebAuthn public-key credentials; face and voice are processed in-browser and only references/features are persisted.
- For identity data: informed consent and human review of uncertain recognitions are mandatory; keep audit logs of important actions.
- In production always set a strong `JWT_SECRET`, enforce HTTPS, and restrict database access.

### Testing & CI

```bash
npm run build                              # production frontend build
npm --prefix server test                   # 102 API unit tests
npm --prefix server run test:platform      # platform E2E (needs a test database)
```

The `.github/workflows/security.yml` workflow runs on every push/PR: a dependency audit through `scripts/audit-check.mjs` (only real high/critical advisories block; transient registry errors are warnings), API unit tests and the production build.

### Deployment

A real launch needs a VPS (at least 2 vCPU / 2 GB RAM), a domain with DNS, Nginx, a TLS certificate and PostgreSQL. **Camera, microphone and WebAuthn only work over HTTPS or localhost**; without HTTPS those features are blocked by the browser.

Minimum checklist:

1. Set `VITE_API_URL` to `/api` (when the API is on the same domain) or the full production API URL, then **rebuild** (the value is baked in at build time).
2. In `server/.env`: `NODE_ENV=production`, a random `JWT_SECRET` of 32+ characters, the exact `CORS_ORIGIN`, `APP_BASE_URL` and `TRUST_PROXY=1`.
3. Configure SMTP fully; without it production will not deliver temporary passwords or reset links.
4. Run migrations and **never run `seed` in production**.
5. Give `server/uploads` a persistent volume and take daily backups of both uploads and `pg_dump` output.

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for step-by-step Nginx, Docker, backup and security guidance.

### Project status

The core platform is **implemented and running**: authentication and MFA, faculty/teacher/student management, multi-method attendance (manual, face, voice, fingerprint, classroom camera), online exams, analytics and reports, leave/objections/notifications, live classroom panel, Jalali calendar, system-operator panel, session control and auditing. Evolving areas: face-model accuracy in low light and broader automated test coverage.

### Developer

**Mohammad Hossein Niazi Ivri** — Software Engineering student, Shahid Shamsipour University of Tehran

Repository: [github.com/HosinNiazi/Smart-Attendance-System](https://github.com/HosinNiazi/Smart-Attendance-System)

---

<div align="center">

**HOZORBAN — Smart Attendance Management System**

هوشمندسازی مدیریت حضور و غیاب در محیط‌های آموزشی

</div>
