# الحارس (Guard)

يفحص المستودع تلقائياً ويمنع دمج ما يكسر الصفحات.

## ماذا يفحص
- صياغة JavaScript داخل كل صفحة HTML وملفات JS وTS (سبب الصفحة الفارغة).
- المراجع إلى ملفات غير موجودة.
- الأسرار (مفاتيح Anthropic وGoogle وGitHub وservice_role).
- عزل iframe: يمنع `allow-same-origin`.
- تشغيل تجريبي للصفحات (تنبيه فقط ما لم تستعمل `--strict-boot`).
- المناطق المحمية (SQL، دوال Edge، الدفع، الإدارة، المتاجر، سير العمل): يُبلَّغ بها للمراجعة.

## تجربته
`npm install --no-save esbuild jsdom` ثم `node scripts/guard/check.js`

## الإيقاف عند الطوارئ
احذف ملف `.github/workflows/pr-guard.yml` فقط. لا شيء آخر يتأثر.

## ليصبح المنع حقيقياً (خطوة للمالك بعد الدمج)
GitHub ← Settings ← Branches ← Add rule للفرع `main`:
تفعيل «Require status checks to pass» واختيار `guard`، وتفعيل «Require review from Code Owners».
