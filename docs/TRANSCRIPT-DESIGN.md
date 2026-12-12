# کارنامه و ارزیابی تحصیلی

این سند مدل داده، گردش تأیید، API و محدودیت‌های امضای الکترونیکی «کارنامه» را
خلاصه می‌کند. طراحی برای هر دو نوع سازمان (مدرسه و دانشکده/دانشگاه) یکسان است و
تفاوت فقط در `academic_terms.level` و واحد درس است.

## مدل داده

مایگریشن: `server/migrations/026_grades_transcripts.sql` و
`server/migrations/027_grades_integrity.sql`

| جدول | نقش |
| --- | --- |
| `academic_terms` | ترم‌ها (کد، عنوان، سطح `school`/`faculty`، جاری/بسته) با ایندکس یکتای «یک ترم جاری در هر سازمان» |
| `courses.term_id / credits / passing_score / level` | اتصال درس به ترم، واحد، حد قبولی و سطح |
| `grade_items` | مؤلفه‌های وزن‌دار نمره (میان‌ترم، پایان‌ترم، پروژه، …) با `weight` و `max_score` |
| `student_grades` | یک ردیف نمره برای هر (مؤلفه × دانشجو)؛ نبود ردیف یعنی «تعیین‌نشده» |
| `grade_sheets` | برگهٔ نمرهٔ هر درس/ترم + وضعیت گردش کار + snapshot و امضای انتشار |
| `grade_score_history` | تاریخچهٔ هر تغییر/حذف/ورود نمره: مقدار قبلی و جدید، کاربر، زمان |
| `transcripts` | کارنامهٔ منتشرشده و امضاشده، نسخه‌دار (`version`/`status`) با snapshot تغییرناپذیر |

یکتایی قدیمی `courses(organization_id, code/title)` حذف شده و با ایندکس یکتا روی
`(organization_id, COALESCE(term_id, sentinel), code/title)` جایگزین شده است تا یک
درس بتواند در چند ترم ارائه شود.

مدیر آموزشکده ترم‌ها را در «مدیریت آموزشی ← ترم‌های تحصیلی» تعریف و جاری/بسته
می‌کند. تعیین ترم، واحد و حد قبولی هر درس هنگام ساخت یا ویرایش سریع همان درس در
«درس‌ها و کلاس‌ها» انجام می‌شود. درسی که استاد می‌سازد به‌طور خودکار به ترم جاری
وصل می‌شود و مدیر بعداً می‌تواند آن را تغییر دهد.

## محاسبات

`server/src/grades.js` کاملاً خالص و مستقل از DB است و همان قواعد در API، تست و
رابط کاربری استفاده می‌شود:

- نمرهٔ هر مؤلفه به مقیاس ۰..۲۰ نرمال می‌شود: `score / maxScore * 20`.
- نمرهٔ درس = جمع `نمره × وزن/۱۰۰`. تا وقتی همهٔ مؤلفه‌ها ثبت نشده باشند، نمرهٔ
  رسمی `null` («تعیین‌نشده») است و فقط `partialAverage` برای پیش‌نمایش استاد است.
- معدل = میانگین وزن‌دار بر اساس واحد درس؛ درس‌های تعیین‌نشده نادیده گرفته
  می‌شوند و در `ignored` گزارش می‌شوند.
- شاخص ریسک ۰..۱۰۰ با وزن ثابت: معدل ۴۰٪، حضور ۳۰٪، روند ۱۵٪، نمرات ثبت‌نشده
  ۱۵٪. هر فاکتور برای دانشجو قابل توضیح است (`risk.reasons`).
- تحلیل مؤلفه‌ها: سختی (p) و تمایز (D) به روش ۲۷٪ بالا/پایین.
- توصیه‌ها قاعده‌محور و شفاف‌اند (`recommendations`).

## گردش تأیید

```
draft ──submit──▶ submitted ──approve──▶ approved ──publish──▶ published
  ▲                   │                                            (تغییرناپذیر)
  │                   ├─reject (با دلیل)──▶ rejected
  └──acknowledge──────┴─request-change (با دلیل)──▶ rejected
```

- استاد فقط در `draft` و `rejected` نمره و مؤلفه‌ها را ویرایش می‌کند. با
  `submit` تا `publish`، نمرات، مؤلفه‌ها، فهرست دانشجویان و ترم/واحد/حد قبولی قفل
  می‌شوند تا چیزی که مدیر تأیید می‌کند همان چیزی باشد که منتشر می‌شود.
- استاد نمی‌تواند از طریق API ترم، واحد، حد قبولی یا فهرست دانشجویان را تغییر دهد؛
  درس ساخته‌شده توسط استاد همیشه به ترم جاری وصل می‌شود.
- ارسال فقط وقتی ممکن است که همهٔ نمرات ثبت و (برای نمرات آزمون) تأیید شده باشند.
- مدیر نمره را ویرایش نمی‌کند؛ فقط تأیید/رد/درخواست تغییر می‌دهد. درخواست تغییر
  توضیح اجباری دارد و استاد باید آن را مطالعه و تأیید (acknowledge) کند.
- انتشار snapshot تغییرناپذیر می‌سازد و به دانشجویان اطلاع می‌دهد. هر تغییر وضعیت
  با شرط وضعیت فعلی (`WHERE status = ...`) انجام می‌شود تا دو درخواست هم‌زمان
  گردش کار را رد نکنند.
- کارنامهٔ دانشجو فقط از snapshot برگه‌های `published` ساخته می‌شود، نه از
  `courses`/`course_students` زنده. تغییر نام/واحد/حد قبولی یا حذف دانشجو از درس،
  کارنامهٔ قبلی را عوض نمی‌کند.
- کارنامه نسخه‌دار است: نسخهٔ فعال قبلی با `status='superseded'` آرشیو و نسخهٔ
  جدید با `version + 1` و کد اعتبارسنجی مستقل صادر می‌شود. اگر payload تغییری
  نکرده باشد، همان نسخهٔ فعال برگردانده می‌شود (idempotent).

## API (خلاصه)

| متد و مسیر | دسترسی |
| --- | --- |
| `GET/POST /api/academic-terms`, `PATCH /api/academic-terms/:id` | مدیر (مشاهده برای همه) |
| `GET /api/grades/sheets/by-course/:courseId` | مدیر/استاد درس |
| `PUT /api/grades/items` | مدیر/استاد درس |
| `GET /api/grades/sheets`, `GET /api/grades/pending` | مدیر/استاد |
| `PUT /api/grades/sheets/:id/scores` | استاد درس (draft/rejected) |
| `DELETE /api/grades/sheets/:id/scores/:studentId/:itemId` | استاد درس (draft/rejected) |
| `GET /api/grades/sheets/:id/history` | مدیر/استاد درس |
| `POST /api/grades/sheets/:id/submit` | استاد درس |
| `POST /api/grades/sheets/:id/approve|reject|request-change` | مدیر |
| `POST /api/grades/sheets/:id/publish` | مدیر |
| `POST /api/grades/sheets/:id/import-exam|confirm-exam` | استاد درس |
| `GET /api/grades/analytics` | مدیر (استاد: فقط درس‌های خودش) |
| `GET /api/transcripts/mine`, `GET /api/transcripts/mine/:termId` | دانشجو |
| `GET /api/transcripts/me/analysis` | دانشجو |
| `GET /api/transcripts/student/:studentId?termId=` | مدیر |
| `GET /api/transcripts/verify/:code` | عمومی (بدون احراز هویت) |
| `GET /api/transcripts/qr/:code` | عمومی (تصویر QR) |

مجوزها: `grades.view`, `grades.manage`, `grades.approve`, `grades.publish`,
`transcripts.view`, `analytics.grades.view`. نقش‌های `owner`/`manager` همه را
دارند؛ `operator`/`viewer` هیچ‌کدام را ندارند.

## امضا و اعتبارسنجی

`server/src/transcriptSignature.js`

- payload با کلیدهای مرتب‌شده (canonical JSON) و HMAC-SHA256 امضا می‌شود.
- کلید از `TRANSCRIPT_SIGNING_SECRET` یا به‌صورت مشتق‌شده از `JWT_SECRET` ساخته
  می‌شود؛ هرگز با کلید JWT یا آپلود یکی نیست.
- `verification_code` نمایشی و غیرحساس از هش امضا ساخته می‌شود (مثل `AB12-CD34-EF56`).
  در کارنامه‌ها شمارهٔ نسخه هم به ورودی هش اضافه می‌شود تا نسخه‌های مختلف حتی با
  payload یکسان کد یکتا داشته باشند.
- `GET /api/transcripts/verify/:code` فقط اصالت، نام دانشجو، ترم و تاریخ صدور را
  برمی‌گرداند و هیچ نمره‌ای افشا نمی‌کند.
- QR چاپی به همین endpoint اشاره می‌کند و به‌صورت تصویر PNG سمت سرور تولید می‌شود.

**محدودیت:** این «امضای الکترونیکی سطح ۱» است؛ سند را دستکاری‌ناپذیر و قابل
استعلام می‌کند، اما امضای دیجیتال رسمی با گواهی PKI نیست. برای مهاجرت به PKI فقط
`signPayload`/`verifyPayload` و تولید QR باید تغییر کنند.

## چاپ / PDF

- استایل A4 عمودی در `src/styles-grades.css` (`@media print`, `.transcript-print-root`).
- دکمهٔ «چاپ / PDF» از `window.print()` مرورگر استفاده می‌کند؛ هدر/ناوبار/دکمه‌ها در
  چاپ حذف می‌شوند.
- PDF سمت سرور (مثلاً Puppeteer) در فاز بعدی اضافه می‌شود.
