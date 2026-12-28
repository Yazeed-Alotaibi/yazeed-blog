/* The words of a schedule review, in English and Arabic. Nothing here decides
   anything: every sentence is filled from the schedule and the finding.

   The Arabic was written for this page and has not been checked by a native
   professional. */
'use strict';

const { HARD, CONSTRAINTS, isMilestone, clock, label, formatDay, formatNumber, days } = require('./model.js');
const { graph, loops, calculate, pathTest } = require('./cpm.js');
const { RULES, endPoint } = require('./checks.js');

const RULE = new Map(RULES.map(r => [r.key, r]));

/* ── fixed words ─────────────────────────────────────────────────── */

const SEVERITIES = {
  critical: { en: 'Critical', ar: 'حرجة' }, major: { en: 'Major', ar: 'رئيسية' }, minor: { en: 'Minor', ar: 'ثانوية' }
};
const STATUS_TEXT = {
  open: { en: 'Open', ar: 'مفتوحة' }, answered: { en: 'Answered', ar: 'تم الرد' },
  closed: { en: 'Closed', ar: 'مغلقة' }, reopened: { en: 'Reopened', ar: 'أعيد فتحها' }
};
const DECISION_TEXT = {
  draft: { en: 'Draft', ar: 'مسودة' }, accepted: { en: 'Accepted', ar: 'مقبولة' }, rejected: { en: 'Rejected', ar: 'مستبعدة' }
};
const VERDICTS = {
  pass: { en: 'Passed', ar: 'مستوفى' }, warning: { en: 'Within limit', ar: 'ضمن الحد' }, fail: { en: 'Over limit', ar: 'تجاوز الحد' },
  info: { en: 'For information', ar: 'للعلم' }, unavailable: { en: 'Not checked', ar: 'لم يُفحص' }
};
/* One category for each rule group. The code goes into the reference. */
const CATEGORIES = {
  Logic: { code: 'LOG', en: 'Logic', ar: 'المنطق والروابط' },
  Float: { code: 'FLT', en: 'Float', ar: 'الفائض الكلي' },
  Duration: { code: 'DUR', en: 'Duration', ar: 'مدد الأنشطة' },
  'Dates and progress': { code: 'DAT', en: 'Dates and progress', ar: 'التواريخ والتقدم' },
  'Constraints and path': { code: 'CON', en: 'Constraints and path', ar: 'القيود والمسار الحرج' },
  Resources: { code: 'RES', en: 'Resources', ar: 'الموارد' },
  'Against the baseline': { code: 'BSL', en: 'Against the baseline', ar: 'المقارنة بخط الأساس' }
};

/* English impact and action are the rule's own words, so the review and the
   checks page can never disagree. */
const ARABIC = {
  logic: ['روابط منطقية ناقصة', 'قد لا ينعكس تأخر هذا النشاط على تواريخ الأنشطة التي تعتمد عليه.', 'ربط النشاط بالأعمال التي تسبقه وبالأعمال التي تعتمد عليه.'],
  dangling: ['بدايات ونهايات غير مربوطة', 'يمكن أن تطول مدة النشاط دون أن يتأثر أي عمل آخر في البرنامج الزمني.', 'إضافة رابط نهاية-بداية أو بداية-بداية قبل النشاط، أو رابط من نهايته إلى نشاط لاحق.'],
  loops: ['روابط دائرية', 'لا يمكن حساب المسار الحرج ما لم تُكسر الحلقة.', 'حذف الرابط الذي يغلق الحلقة.'],
  duplicates: ['روابط مكررة', 'تصعب قراءة البرنامج الزمني، وتُهمل إحدى فترات التأخير (Lag).', 'الإبقاء على رابط واحد وحذف بقية الروابط المكررة.'],
  redundant: ['روابط زائدة', 'لا أثر لها على التواريخ، لكن كثرتها تصعّب مراجعة الشبكة المنطقية.', 'النظر في حذف الرابط الأقصر.'],
  leads: ['فترات تأخير سالبة (Lead)', 'يظهر في الخطة تداخل بين الأعمال لا تفسره الشبكة المنطقية، ويختل حساب الفائض الكلي.', 'تقسيم النشاط السابق، أو استخدام رابط بداية-بداية.'],
  lags: ['فترات تأخير موجبة (Lag)', 'فترة الانتظار مخفية داخل الرابط، ولا توجد جهة تتابعها.', 'إظهار فترة الانتظار في نشاط مستقل، مثل معالجة الخرسانة أو مراجعة المستندات.'],
  longLags: ['فترات تأخير طويلة جدًا', 'غالبًا ما تحل فترة التأخير الطويلة محل أعمال غير مدرجة في البرنامج الزمني.', 'استبدال فترة التأخير بالنشاط الذي تمثله.'],
  types: ['روابط من غير نوع نهاية-بداية', 'يصعب تتبع المسار الحرج عند استخدام روابط متداخلة.', 'التأكد من أن النشاطين يتداخلان فعليًا في التنفيذ.'],
  negative: ['فائض كلي سالب', 'العمل متأخر حاليًا عن تاريخ يجب أن يحققه البرنامج الزمني.', 'تعويض الوقت أو الاتفاق على تاريخ لاحق.'],
  high: ['فائض كلي مرتفع', 'غالبًا ما يدل الفائض الكلي المرتفع جدًا على رابط ناقص.', 'التحقق من الأعمال التي تعتمد على هذا النشاط.'],
  near: ['أنشطة شبه حرجة', 'يكفي تأخر قصير ليصبح هذا العمل حرجًا.', 'متابعة هذه الأنشطة في كل تحديث.'],
  long: ['أنشطة طويلة المدة', 'يصعب قياس تقدم الأعمال الطويلة حتى تقارب الانتهاء.', 'تقسيم النشاط إلى أنشطة أقصر يمكن قياسها.'],
  zero: ['مدد غير صحيحة', 'مدة هذا العمل غير موجودة في الخطة، أو محتسبة في غير موضعها.', 'تصحيح المدة أو نوع النشاط.'],
  future: ['تواريخ فعلية في المستقبل', 'سُجل تنفيذ العمل قبل أن يكون ذلك ممكنًا.', 'مراجعة التاريخ مع من أبلغ عنه وتصحيحه.'],
  past: ['تواريخ مخططة في الماضي', 'لم يُحدَّث البرنامج الزمني، ولذلك فإن التواريخ اللاحقة مبكرة أكثر مما ينبغي.', 'تسجيل التاريخ الفعلي، أو نقل العمل إلى ما بعد تاريخ البيانات.'],
  progress: ['بيانات تقدم غير متسقة', 'لا يمكن الاعتماد على التقدم المسجل.', 'تصحيح التواريخ أو نسبة الإنجاز أو المدة المتبقية.'],
  sequence: ['تنفيذ خارج التسلسل المنطقي', 'لم يعد الرابط يصف طريقة تنفيذ العمل.', 'تعديل الرابط ليطابق تسلسل التنفيذ الفعلي.'],
  hard: ['تواريخ مقيدة', 'يبقى التاريخ ثابتًا عندما تتحرك الأعمال السابقة له.', 'إزالة القيد ما لم يكن هذا التاريخ محددًا في العقد.'],
  path: ['اختبار المسار الحرج', 'المسار الحرج منقطع، ولذلك لا يمكن الاعتماد على تاريخ الانتهاء.', 'البحث عن رابط ناقص أو تاريخ مقيد بين هذا النشاط ونهاية المشروع.'],
  resources: ['أعمال دون موارد', 'لم يؤكد أحد أن المدة واقعية.', 'إسناد فريق العمل أو المعدات، أو توضيح سبب عدم الحاجة إليها.'],
  missed: ['انتهاء متأخر عن خط الأساس', 'تتأخر الأعمال عن الخطة المتفق عليها.', 'تسجيل السبب والإجراء التصحيحي لتعويض التأخير.'],
  cpli: ['مؤشر طول المسار الحرج (CPLI)', 'يجب تنفيذ الأعمال المتبقية أسرع من المخطط للانتهاء في الموعد.', 'الاتفاق على خطة لتعويض التأخير على المسار الحرج.'],
  bei: ['مؤشر تنفيذ خط الأساس (BEI)', 'عدد الأنشطة المنتهية أقل مما خُطط له في خط الأساس.', 'مقارنة الأعمال المنتهية بخط الأساس لكل منطقة عمل.']
};
const RULE_TEXT = new Map(RULES.map(r => {
  const [name, impact, action] = ARABIC[r.key];
  return [r.key, { en: { name: r.name, impact: r.impact, action: r.action }, ar: { name, impact, action } }];
}));

/* What each check needs before it can run, and the other reasons it gives. */
const REASONS = new Map([
  ['Needs links between activities.', 'يتطلب روابط بين الأنشطة.'],
  ['Needs total float.', 'يتطلب الفائض الكلي.'],
  ['Needs durations.', 'يتطلب مدد الأنشطة.'],
  ['Needs durations and activity types.', 'يتطلب مدد الأنشطة وأنواعها.'],
  ['Needs actual dates and a data date.', 'يتطلب التواريخ الفعلية وتاريخ البيانات.'],
  ['Needs start and finish dates and a data date.', 'يتطلب تواريخ البداية والنهاية وتاريخ البيانات.'],
  ['Needs actual dates or percent complete.', 'يتطلب التواريخ الفعلية أو نسبة الإنجاز.'],
  ['Needs links and actual dates.', 'يتطلب الروابط والتواريخ الفعلية.'],
  ['Needs constraint types.', 'يتطلب أنواع القيود.'],
  ['Needs links, durations and no circular links.', 'يتطلب روابط ومددًا وشبكة خالية من الروابط الدائرية.'],
  ['Needs resource assignments.', 'يتطلب إسناد الموارد.'],
  ['Needs baseline finish dates and a data date.', 'يتطلب تواريخ الانتهاء في خط الأساس وتاريخ البيانات.'],
  ['Needs total float, dates and a data date.', 'يتطلب الفائض الكلي والتواريخ وتاريخ البيانات.'],
  ['Needs a data date. Set one in the settings.', 'يتطلب تاريخ البيانات. حدده في الإعدادات.'],
  ['Needs a network without circular links.', 'يتطلب شبكة خالية من الروابط الدائرية.'],
  ['This network is too dense to test in a browser.', 'هذه الشبكة أكثف من أن تُفحص في المتصفح.'],
  ['Needs a duration on every unfinished activity.', 'يتطلب مدة لكل نشاط غير مكتمل.'],
  ['Nothing was due by the data date.', 'لا توجد أعمال كان مقررًا انتهاؤها حتى تاريخ البيانات.'],
  ['The finish is not after the data date.', 'تاريخ الانتهاء ليس بعد تاريخ البيانات.'],
  ['The network has circular links.', 'تحتوي الشبكة على روابط دائرية.'],
  ['This file has no links.', 'لا يحتوي هذا الملف على روابط.'],
  ['Some unfinished activities have no duration.', 'بعض الأنشطة غير المكتملة ليس لها مدة.'],
  ['There are no activities to calculate.', 'لا توجد أنشطة لحسابها.'],
  ['The network has a loop, so no order of work exists.', 'تحتوي الشبكة على حلقة، ولذلك لا يوجد تسلسل للأعمال.'],
  ['This file does not mark milestones, so rows with no duration were read as milestones.', 'لا يحدد هذا الملف المعالم الرئيسية، ولذلك عُدّت الصفوف التي ليس لها مدة معالم رئيسية.'],
  ['No unfinished work is left on the critical path.', 'لا توجد أعمال غير مكتملة على المسار الحرج.'],
  ['A duration or lag is too long to calculate with.', 'توجد مدة أو فترة تأخير أطول من أن تُحسب.'],
  ['The dates run too far into the future to calculate with.', 'تمتد التواريخ إلى مستقبل أبعد من أن يُحسب.'],
  ['Needs actual finish dates.', 'يتطلب تواريخ الانتهاء الفعلية.'],
  ['Nothing has started yet.', 'لم يبدأ أي عمل بعد.'],
  ['No links lead into unfinished work.', 'لا توجد روابط إلى أعمال غير مكتملة.'],
  ['No unfinished work is left to check.', 'لم تبقَ أعمال غير مكتملة لفحصها.']
]);
const reason = (text, lang) => lang === 'ar' ? REASONS.get(text) || text : text;

const HEADINGS = {
  executive: { en: 'Schedule review: executive summary', ar: 'مراجعة البرنامج الزمني: الملخص التنفيذي' },
  technical: { en: 'Schedule review: technical report', ar: 'مراجعة البرنامج الزمني: التقرير الفني' },
  register: { en: 'Comment register', ar: 'سجل الملاحظات' },
  actions: { en: 'Corrective actions', ar: 'الإجراءات التصحيحية' },
  checklist: { en: 'Resubmission checklist', ar: 'قائمة التحقق قبل إعادة التقديم' },
  letter: { en: 'Letter to the contractor', ar: 'خطاب إلى المقاول' },
  before: { en: 'Before you resubmit', ar: 'قبل إعادة التقديم' },
  results: { en: 'What the checks found', ar: 'نتائج الفحوص' },
  schedule: { en: 'The schedule', ar: 'البرنامج الزمني' },
  counts: { en: 'Comments by category', ar: 'الملاحظات حسب الفئة' },
  first: { en: 'Comments to deal with first', ar: 'ملاحظات ذات أولوية' },
  notChecked: { en: 'Not checked', ar: 'ما لم يُفحص' },
  full: { en: 'Every activity behind the grouped comments', ar: 'جميع الأنشطة الواردة في الملاحظات المجمّعة' }
};
const TABLE = {
  ref: { en: 'Reference', ar: 'المرجع' }, category: { en: 'Category', ar: 'الفئة' }, severity: { en: 'Severity', ar: 'درجة الأهمية' },
  activityId: { en: 'Activity ID', ar: 'رمز النشاط' }, activityName: { en: 'Activity name', ar: 'اسم النشاط' }, activity: { en: 'Activity', ar: 'النشاط' },
  wbs: { en: 'WBS', ar: 'هيكل تجزئة العمل' }, observation: { en: 'Observation', ar: 'الملاحظة' }, evidence: { en: 'Evidence', ar: 'الدليل' },
  impact: { en: 'Potential impact', ar: 'الأثر المحتمل' }, action: { en: 'Required action', ar: 'الإجراء المطلوب' },
  owner: { en: 'Responsible party', ar: 'الجهة المسؤولة' }, due: { en: 'Due date', ar: 'تاريخ الاستحقاق' },
  response: { en: 'Contractor response', ar: 'رد المقاول' }, status: { en: 'Status', ar: 'الحالة' },
  first: { en: 'First raised in', ar: 'أول ظهور في' }, revision: { en: 'Last found in', ar: 'آخر ظهور في' },
  decision: { en: 'Decision', ar: 'القرار' }, reason: { en: 'Reason', ar: 'السبب' }, notes: { en: 'Internal notes', ar: 'ملاحظات داخلية' },
  check: { en: 'Check', ar: 'الفحص' }, limit: { en: 'Limit', ar: 'الحد' }, result: { en: 'Result', ar: 'النتيجة' },
  found: { en: 'Found', ar: 'العدد' }, total: { en: 'Total', ar: 'الإجمالي' }, comments: { en: 'Comments', ar: 'الملاحظات' }
};
const FACTS = {
  project: { en: 'Project', ar: 'المشروع' }, contractor: { en: 'Contractor', ar: 'المقاول' }, revision: { en: 'Revision', ar: 'الإصدار' },
  reviewer: { en: 'Reviewer', ar: 'المراجع' }, date: { en: 'Review date', ar: 'تاريخ المراجعة' }, letterDate: { en: 'Date', ar: 'التاريخ' }, dueDate: { en: 'Response due', ar: 'موعد الرد' },
  code: { en: 'Review code', ar: 'رمز المراجعة' }, dataDate: { en: 'Data date', ar: 'تاريخ البيانات' }, activities: { en: 'Activities', ar: 'عدد الأنشطة' },
  open: { en: 'Unfinished activities', ar: 'الأنشطة غير المكتملة' }, links: { en: 'Links', ar: 'عدد الروابط' },
  finish: { en: 'Latest finish in the file', ar: 'آخر تاريخ انتهاء في الملف' }, baseline: { en: 'Latest baseline finish', ar: 'آخر تاريخ انتهاء في خط الأساس' },
  score: { en: 'Health score', ar: 'درجة سلامة البرنامج' }, coverage: { en: 'Checks covered, by weight', ar: 'نسبة الفحوص المنفذة حسب الوزن' },
  comments: { en: 'Comments', ar: 'عدد الملاحظات' }, reference: { en: 'Reference', ar: 'المرجع' }, to: { en: 'To', ar: 'إلى' }, subject: { en: 'Subject', ar: 'الموضوع' }
};
const PLACEHOLDERS = {
  project: { en: '[Project name]', ar: '[اسم المشروع]' }, contractor: { en: '[Contractor name]', ar: '[اسم المقاول]' },
  revision: { en: '[Revision]', ar: '[رقم الإصدار]' }, reviewer: { en: '[Reviewer name]', ar: '[اسم المراجع]' },
  today: { en: '[Letter date]', ar: '[تاريخ الخطاب]' }, dueDate: { en: '[Response due date]', ar: '[موعد الرد]' },
  reference: { en: '[Letter reference]', ar: '[مرجع الخطاب]' }, code: { en: '[Review code]', ar: '[رمز المراجعة]' }
};
const PHRASES = {
  notGiven: { en: 'Not given', ar: 'غير محدد' },
  noCode: { en: 'Not chosen', ar: 'لم يُحدد' },
  notScored: { en: 'Not scored, too few checks could run', ar: 'لم تُحتسب لقلة الفحوص المنفذة' },
  none: { en: 'There are no comments to show.', ar: 'لا توجد ملاحظات لعرضها.' },
  noActions: { en: 'There are no open actions.', ar: 'لا توجد إجراءات مفتوحة.' },
  gone: { en: 'Not found in this revision. Confirm and close.', ar: 'لم تظهر في هذا الإصدار. يُرجى التأكد ثم الإغلاق.' },
  unchecked: { en: 'This check could not run on this revision.', ar: 'تعذر إجراء هذا الفحص على هذا الإصدار.' },
  rawCounts: {
    en: 'This table shows what the checks found in the file. The comments column shows only the comments the reviewer accepted.',
    ar: 'يعرض هذا الجدول ما وجدته الفحوص في الملف. ويقتصر عمود الملاحظات على ما اختار المراجع إصداره.'
  },
  scope: {
    en: 'This review covers the schedule file only. It does not decide who is responsible for a delay.',
    ar: 'تقتصر هذه المراجعة على ملف البرنامج الزمني، ولا تحدد الجهة المسؤولة عن أي تأخير.'
  },
  draft: { en: 'Draft. Read it, complete the fields in brackets and change the wording before you send it.', ar: 'مسودة. يُرجى مراجعتها وتعبئة الحقول بين الأقواس وتعديل الصياغة قبل الإرسال.' }
};
const PER_SCHEDULE = { en: 'Whole schedule', ar: 'البرنامج الزمني كاملًا' };

/* ── numbers, dates and names in Arabic ──────────────────────────── */

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const LRM = '\u200e';
/* Inside Arabic text a minus sign jumps to the far side of its number, and the
   bracket after a Latin name does the same. The invisible left-to-right mark
   keeps each in place without changing the characters around it. */
const mark = text => text && !/[\u0590-\u08ff\ufb1d-\ufefc]/.test(text) ? LRM + text + LRM : text;
const arNumber = n => { const text = formatNumber(n); return n < 0 ? LRM + text : text; };
/* Three to ten take the plural, everything else the singular. */
const arCount = (n, one, few) => {
  const size = Math.abs(n) % 100;
  return Number.isInteger(n) && size >= 3 && size <= 10 ? few : one;
};
const arDays = n => { const value = Math.round(n * 10) / 10; return `${arNumber(value)} ${arCount(value, 'يوم عمل', 'أيام عمل')}`; };
const arDay = day => {
  if (!formatDay(day)) return '';
  const date = new Date(day * 86400000);
  return `${date.getUTCDate()} ${AR_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};
/* A date on its own starts with a digit, so a left-to-right cell would put the
   year before the month. The right-to-left mark keeps day, month, year. */
const dayText = (day, lang) => lang === 'ar' ? arDay(day) && `\u200f${arDay(day)}` : formatDay(day);
const and = list => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;

const LINK_AR = { FS: 'نهاية-بداية (FS)', SS: 'بداية-بداية (SS)', FF: 'نهاية-نهاية (FF)', SF: 'بداية-نهاية (SF)' };
/* Without a date, and with one after it. */
const CONSTRAINT_AR = {
  asap: ['في أقرب وقت ممكن', 'في أقرب وقت ممكن'], alap: ['في آخر وقت ممكن', 'في آخر وقت ممكن'],
  snet: ['البدء في تاريخ محدد أو بعده', 'البدء في موعد لا يسبق'], fnet: ['الانتهاء في تاريخ محدد أو بعده', 'الانتهاء في موعد لا يسبق'],
  snlt: ['البدء في تاريخ محدد أو قبله', 'البدء في موعد لا يتجاوز'], fnlt: ['الانتهاء في تاريخ محدد أو قبله', 'الانتهاء في موعد لا يتجاوز'],
  so: ['البدء في تاريخ محدد', 'البدء في'], fo: ['الانتهاء في تاريخ محدد', 'الانتهاء في'],
  ms: ['بدء إلزامي في تاريخ محدد', 'بدء إلزامي في'], mf: ['انتهاء إلزامي في تاريخ محدد', 'انتهاء إلزامي في']
};

const name = a => a.id ? a.name ? `${a.id} (${a.name})` : a.id : `“${a.name}”`;
const arName = a => a.id ? a.name ? mark(`${a.id} (${a.name})`) : mark(a.id) : `«${mark(a.name)}»`;
const who = (a, lang) => lang === 'ar' ? `النشاط ${arName(a)}` : `Activity ${name(a)}`;

/* ── evidence, rebuilt from the schedule ─────────────────────────── */

/* A finding carries one English sentence. To say the same in Arabic, the facts
   are read again from the schedule. Each form below writes both languages, and
   its English must match the finding exactly before its Arabic is used. A form
   that drifts from checks.js therefore falls back to English and can never
   state something the check did not find. */
const contexts = new WeakMap();
function contextOf(schedule, report) {
  const held = contexts.get(report);
  if (held && held.schedule === schedule) return held;
  const { activities, links } = schedule;
  const made = new Map();
  const once = (key, build) => { if (!made.has(key)) made.set(key, build()); return made.get(key); };
  const dataDate = report.dataDate ?? null;
  const work = { ...schedule, project: { ...schedule.project, dataDate } };
  const pool = activities.filter(a => a.type !== 'summary' && a.type !== 'loe');
  const net = () => once('net', () => graph(schedule));
  const linked = (list, side) => list.some(k => activities[links[k][side]].type !== 'summary');
  const noBefore = a => !a.before && !linked(net().before[a.i], 'from');
  const noAfter = a => !a.after && !linked(net().after[a.i], 'to');
  const context = {
    schedule, dataDate, pool, net, noBefore, noAfter, options: report.options || {},
    start: () => once('start', () => endPoint(pool.filter(noBefore), false)),
    finish: () => once('finish', () => endPoint(pool.filter(noAfter), true)),
    circles: () => once('circles', () => { const of = new Map(); for (const circle of loops(schedule, net())) for (const i of circle) of.set(i, circle); return of; }),
    pairs: () => once('pairs', () => {
      const counts = new Map();
      for (const l of links) { const key = `${l.from}>${l.to}:${l.type}`; counts.set(key, (counts.get(key) || 0) + 1); }
      return counts;
    }),
    /* The report loses its calculation when it leaves the worker, so run it again. */
    cpm: () => once('cpm', () => calculate(work)),
    test: () => once('test', () => pathTest(work, context.cpm())),
    value: key => { const check = (report.checks || []).find(c => c.key === key); return check && check.value || ''; }
  };
  contexts.set(report, context);
  return context;
}

const lower = text => text[0].toLowerCase() + text.slice(1);
/* Most sentences are "Activity X" and then a predicate. */
const form = (en, ar, sayEn, sayAr) => ({ en, ar, say: { en: w => `${w} ${sayEn}`, ar: w => `${w} ${sayAr}` } });

function lagForm(kind) {
  return (c, a, f, link) => {
    if (!link || link.lag === null) return null;
    const from = c.schedule.activities[link.from];
    const limit = c.options.longLag;
    const over = kind === 'long';
    const en = `${link.type} link from ${label(from)} with a lag of ${days(link.lag)}${over ? `, over the limit of ${formatNumber(limit)}` : ''}`;
    const ar = `رابط ${LINK_AR[link.type]} من ${who(from, 'ar')} بفترة تأخير (Lag) قدرها ${arDays(link.lag)}${over ? `، وتتجاوز الحد البالغ ${arNumber(limit)}` : ''}`;
    return form(en, ar, `has ${link.type === 'FS' ? 'a finish-to-start' : `an ${link.type}`} link from ${name(from)} with a lag of ${days(link.lag)}${over ? `, over the limit of ${formatNumber(limit)}` : ''}`, `مرتبط ب${ar}`);
  };
}
const floatForm = over => (c, a) => {
  if (a.totalFloat === null) return null;
  const limit = c.options.highFloat;
  const en = `${days(a.totalFloat)}${over ? `, over the limit of ${formatNumber(limit)}` : ''}`;
  const ar = `${arDays(a.totalFloat)}${over ? `، ويتجاوز الحد البالغ ${arNumber(limit)}` : ''}`;
  return form(`Float is ${en}`, `الفائض الكلي ${ar}`, `has total float of ${en}`, `فائضه الكلي ${ar}`);
};

const FORMS = {
  logic: (c, a) => {
    const b = c.noBefore(a) && a !== c.start();
    const f = c.noAfter(a) && a !== c.finish();
    if (!b && !f) return null;
    const en = b && f ? 'nothing before it and nothing after it' : b ? 'nothing before it' : 'nothing after it';
    const ar = b && f ? 'ليس له نشاط سابق ولا نشاط لاحق' : b ? 'ليس له نشاط سابق' : 'ليس له نشاط لاحق';
    return form(en[0].toUpperCase() + en.slice(1), ar, `has ${en}`, ar);
  },
  dangling: (c, a) => {
    const before = c.net().before[a.i].map(k => c.schedule.links[k].type);
    const after = c.net().after[a.i].map(k => c.schedule.links[k].type);
    const start = !c.noBefore(a) && !a.before && a.status === 'open' && before.every(t => t === 'FF' || t === 'SF');
    const finish = !c.noAfter(a) && !a.after && after.every(t => t === 'SS' || t === 'SF');
    if (!start && !finish) return null;
    const pick = (both, one, other) => start && finish ? both : start ? one : other;
    const ar = pick('لا يوجد رابط يحدد بدايته، ولا يعتمد أي نشاط على نهايته', 'لا يوجد رابط يحدد بدايته', 'لا يعتمد أي نشاط على نهايته');
    return form(pick('Nothing drives its start and nothing depends on its finish', 'Nothing drives its start', 'Nothing depends on its finish'), ar,
      pick('has links, but nothing drives its start and nothing depends on its finish', 'has links, but nothing drives its start', 'has links, but nothing depends on its finish'), `له روابط، لكن ${ar}`);
  },
  loops: (c, a) => {
    const circle = c.circles().get(a.i);
    if (!circle) return null;
    const names = circle.slice(0, 6).map(i => c.schedule.activities[i].id || c.schedule.activities[i].name);
    const more = circle.length > 6;
    const n = circle.length;
    const en = `circle of ${n.toLocaleString('en')} ${n === 1 ? 'activity' : 'activities'}: ${names.join(', ')}${more ? ', …' : ''}`;
    const ar = `ضمن حلقة مغلقة من الروابط، عدد أنشطتها ${arNumber(n)}: ${names.map(mark).join('، ')}${more ? '، …' : ''}`;
    return form(`In a ${en}`, ar, `is in a ${en}`, `يقع ${ar}`);
  },
  duplicates: (c, a, f, link) => {
    if (!link) return null;
    const from = c.schedule.activities[link.from];
    const n = c.pairs().get(`${link.from}>${link.to}:${link.type}`);
    return form(`${n} ${link.type} links from ${label(from)}`, `عدد الروابط من نوع ${LINK_AR[link.type]} من ${who(from, 'ar')} هو ${arNumber(n)}`,
      `has ${n} ${link.type} links from ${name(from)}`, `مرتبط مع ${who(from, 'ar')} بأكثر من رابط من نوع ${LINK_AR[link.type]}، وعددها ${arNumber(n)}`);
  },
  redundant: (c, a, f, link) => {
    if (!link) return null;
    const from = c.schedule.activities[link.from];
    return form(`The link from ${label(from)} is already covered by a longer chain`, `الرابط من ${who(from, 'ar')} مغطى بسلسلة أطول من الروابط`,
      `has a link from ${name(from)} that a longer chain already covers`, `له رابط من ${who(from, 'ar')} تغطيه سلسلة أطول من الروابط`);
  },
  leads: lagForm(), lags: lagForm(), longLags: lagForm('long'),
  types: (c, a, f, link) => {
    if (!link) return null;
    const from = c.schedule.activities[link.from];
    const ar = `رابط ${LINK_AR[link.type]} من ${who(from, 'ar')}`;
    return form(`${link.type} link from ${label(from)}`, ar, `has an ${link.type} link from ${name(from)}`, `مرتبط ب${ar}`);
  },
  negative: floatForm(false), high: floatForm(true), near: floatForm(false),
  long: (c, a) => {
    if (a.duration === null) return null;
    const limit = c.options.longTask;
    return form(`Lasts ${days(a.duration)}, over the limit of ${formatNumber(limit)}`, `المدة ${arDays(a.duration)}، وتتجاوز الحد البالغ ${arNumber(limit)}`,
      `lasts ${days(a.duration)}, over the limit of ${formatNumber(limit)}`, `مدته ${arDays(a.duration)}، وتتجاوز الحد البالغ ${arNumber(limit)}`);
  },
  zero: (c, a) => {
    if (a.duration === null) return null;
    if (a.duration < 0) return form(`Duration is ${days(a.duration)}`, `المدة ${arDays(a.duration)}`, `has a duration of ${days(a.duration)}`, `مدته ${arDays(a.duration)}`);
    if (isMilestone(a)) return form(`Milestone with a duration of ${days(a.duration)}`, `معلم رئيسي (Milestone) مدته ${arDays(a.duration)}`, `is a milestone with a duration of ${days(a.duration)}`, `معلم رئيسي (Milestone) ومدته ${arDays(a.duration)}`);
    return form('No duration, and not marked as a milestone', 'دون مدة وغير مصنف معلمًا رئيسيًا (Milestone)', 'has no duration and is not marked as a milestone', 'دون مدة وغير مصنف معلمًا رئيسيًا (Milestone)');
  },
  future: (c, a) => {
    const wrong = [['actualStart', 'Actual start', 'البداية الفعلية'], ['actualFinish', 'Actual finish', 'النهاية الفعلية']].filter(([key]) => a[key] !== null && a[key] > c.dataDate);
    if (!wrong.length) return null;
    const ar = `${wrong.map(([key, , word]) => `${word} ${arDay(a[key])}`).join(' و')}، بعد تاريخ البيانات ${arDay(c.dataDate)}`;
    return form(`${wrong.map(([key, word]) => `${word} ${formatDay(a[key])}`).join(' and ')}, after the data date ${formatDay(c.dataDate)}`, ar,
      `has an ${wrong.map(([key, word]) => `${lower(word)} of ${formatDay(a[key])}`).join(' and an ')}, after the data date ${formatDay(c.dataDate)}`, `سُجلت له ${ar}`);
  },
  past: (c, a) => {
    const wrong = [];
    if (a.actualStart === null && a.start !== null && a.start < c.dataDate) wrong.push([`start ${formatDay(a.start)}`, `بداية ${arDay(a.start)}`, `بدايته المخططة ${arDay(a.start)}`]);
    if (a.actualFinish === null && a.finish !== null && a.finish < c.dataDate) wrong.push([`finish ${formatDay(a.finish)}`, `نهاية ${arDay(a.finish)}`, `نهايته المخططة ${arDay(a.finish)}`]);
    if (!wrong.length) return null;
    const en = `nfinished, with a planned ${wrong.map(w => w[0]).join(' and ')} before the data date ${formatDay(c.dataDate)}`;
    const ar = `غير مكتمل، و${wrong.map(w => w[2]).join(' و')} قبل تاريخ البيانات ${arDay(c.dataDate)}`;
    return form(`U${en}`, ar, `is u${en}`, ar);
  },
  progress: (c, a) => {
    const { has } = c.schedule;
    const wrong = [];
    const pct = n => `${formatNumber(n)}%`;
    if (a.actualStart !== null && a.actualFinish !== null && a.actualFinish < a.actualStart) wrong.push([`Actual finish ${formatDay(a.actualFinish)} is before actual start ${formatDay(a.actualStart)}`, `النهاية الفعلية ${arDay(a.actualFinish)} تسبق البداية الفعلية ${arDay(a.actualStart)}`]);
    if (a.actualFinish !== null && a.remaining > 0) wrong.push([`Finished, with ${days(a.remaining)} remaining`, `منتهٍ مع مدة متبقية قدرها ${arDays(a.remaining)}`]);
    if (has.actuals && has.actualFinish !== false && a.percent === 100 && a.actualFinish === null) wrong.push(['100% complete without an actual finish', 'نسبة الإنجاز 100% دون تاريخ نهاية فعلية']);
    if (a.actualFinish !== null && a.percent !== null && a.percent < 100) wrong.push([`Finished, but ${pct(a.percent)} complete`, `منتهٍ ونسبة إنجازه ${pct(a.percent)}`]);
    if (has.actuals && has.actualStart !== false && a.percent > 0 && a.actualStart === null && !isMilestone(a)) wrong.push([`${pct(a.percent)} complete without an actual start`, `نسبة الإنجاز ${pct(a.percent)} دون تاريخ بداية فعلية`]);
    if (!wrong.length) return null;
    return form(wrong.map(w => w[0]).join('. '), wrong.map(w => w[1]).join('. '),
      `has progress that does not add up: ${wrong.map(w => lower(w[0])).join('; ')}`, `بيانات تقدمه غير متسقة: ${wrong.map(w => w[1]).join('؛ ')}`);
  },
  sequence: (c, a, f) => {
    /* The check stops at the first link that does not fit, in file order. */
    for (const k of c.net().before[a.i]) {
      const link = c.schedule.links[k];
      const p = c.schedule.activities[link.from];
      if (p.type === 'summary' || p.type === 'loe' || link.lag < 0) continue;
      const early = link.type === 'FS' ? p.status !== 'done' || (p.actualFinish !== null && p.actualFinish > a.actualStart)
        : link.type === 'SS' ? p.status === 'open' || (p.actualStart !== null && p.actualStart > a.actualStart) : false;
      if (!early) continue;
      const en = `tarted ${formatDay(a.actualStart)}, before ${label(p)} had ${link.type === 'FS' ? 'finished' : 'started'}`;
      const ar = `بدأ في ${arDay(a.actualStart)} قبل ${link.type === 'FS' ? 'انتهاء' : 'بدء'} ${who(p, 'ar')}`;
      return form(`S${en}`, ar, `started on ${formatDay(a.actualStart)}, before ${name(p)} had ${link.type === 'FS' ? 'finished' : 'started'}`, ar);
    }
    return null;
  },
  hard: (c, a) => {
    const fixed = a.constraints.filter(k => HARD.has(k.type) || (c.options.includeNoLater && (k.type === 'snlt' || k.type === 'fnlt')));
    if (!fixed.length) return null;
    const en = fixed.map(k => CONSTRAINTS[k.type] + (k.date === null ? '' : ` ${formatDay(k.date)}`));
    const ar = fixed.map(k => k.date === null ? CONSTRAINT_AR[k.type][0] : `${CONSTRAINT_AR[k.type][1]} ${arDay(k.date)}`);
    const dated = fixed.map(k => k.date !== null);
    return form(en.join('. '), ar.join('. '),
      `has a date constraint: ${en.map((text, k) => dated[k] ? lower(text) : `“${text}”, with no date in the file`).join('; ')}`,
      `عليه قيد تاريخ: ${ar.map((text, k) => dated[k] ? text : `${text} غير مذكور في الملف`).join('؛ ')}`);
  },
  path: (c, a) => {
    const test = c.test();
    if (!test.ok) return null;
    return {
      en: `Adding ${test.added} working days here moved the finish by ${days(test.moved)}`,
      ar: `إضافة ${arDays(test.added)} إلى هذا النشاط حركت تاريخ الانتهاء بمقدار ${arDays(test.moved)}`,
      say: {
        en: w => `Adding ${test.added} working days to ${lower(w)} moved the finish by ${days(test.moved)}`,
        ar: w => `إضافة ${arDays(test.added)} إلى ${w} حركت تاريخ الانتهاء بمقدار ${arDays(test.moved)}`
      }
    };
  },
  resources: () => form('No resource assigned', 'لا توجد موارد مسندة', 'has no resource assigned', 'لا توجد موارد مسندة إليه'),
  missed: (c, a) => {
    if (a.baseFinish === null) return null;
    const due = formatDay(a.baseFinish);
    const ended = a.actualFinish ?? (a.status === 'done' ? a.finish : null);
    const ar = `موعد انتهائه في خط الأساس ${arDay(a.baseFinish)}`;
    return ended === null
      ? form(`Due ${due}, not finished`, `${ar}، ولم ينتهِ بعد`, `was due to finish on ${due} in the baseline and is not finished`, `${ar}، ولم ينتهِ بعد`)
      : form(`Due ${due}, finished ${formatDay(ended)}`, `${ar}، وانتهى فعليًا في ${arDay(ended)}`,
        `was due to finish on ${due} in the baseline and finished on ${formatDay(ended)}`, `${ar}، وانتهى فعليًا في ${arDay(ended)}`);
  },
  cpli: (c, a) => {
    const cpm = c.cpm();
    if (a.finish === null || a.totalFloat === null || c.dataDate === null) return null;
    /* Circular links stop the calculation, not this index: count on the calendar, as the check does. */
    const calendar = c.schedule.calendars.get(a.calendar) || c.schedule.calendars.values().next().value;
    if (!cpm.ok && !calendar) return null;
    const left = (cpm.ok ? cpm.clockOf(a) : clock(calendar)).between(c.dataDate, a.finish + 1);
    const value = c.value('cpli');
    return {
      en: `${formatNumber(left)} working days left with float of ${days(a.totalFloat)}`,
      ar: `المتبقي ${arDays(left)} والفائض الكلي ${arDays(a.totalFloat)}`,
      say: {
        en: w => `${w} has ${formatNumber(left)} working days left to its finish and total float of ${days(a.totalFloat)}, which gives an index of ${value}`,
        ar: w => `${w} المتبقي حتى نهايته ${arDays(left)} وفائضه الكلي ${arDays(a.totalFloat)}، وقيمة المؤشر ${value}`
      }
    };
  },
  bei: c => {
    if (c.dataDate === null) return null;
    const scored = c.pool.filter(a => !isMilestone(a));
    const finished = scored.filter(a => a.status === 'done').length;
    const due = scored.filter(a => a.baseFinish === null || a.baseFinish <= c.dataDate).length;
    const value = c.value('bei');
    const ar = `عدد الأنشطة المنتهية ${finished} مقابل ${due} كان مقررًا انتهاؤها أو ليس لها تاريخ في خط الأساس`;
    return {
      en: `${finished} finished, against ${due} due or without a baseline date`, ar,
      say: {
        en: () => `${finished} activities are finished, against ${due} that were due or have no baseline date, which gives an index of ${value}`,
        ar: () => `${ar}، وقيمة المؤشر ${value}`
      }
    };
  }
};

function formOf(finding, schedule, report) {
  if (!RULE.has(finding.check)) return null;
  const a = finding.i === null || finding.i === undefined ? null : schedule.activities[finding.i];
  if (!a && finding.check !== 'bei') return null;
  const made = FORMS[finding.check](contextOf(schedule, report), a, finding, schedule.links[finding.link]);
  return made && made.en === finding.evidence ? made : null;
}

function evidence(finding, schedule, report, lang) {
  if (lang !== 'ar') return finding.evidence;
  const made = formOf(finding, schedule, report);
  return made ? made.ar : finding.evidence;
}

/* One sentence for one finding. */
function observation(finding, schedule, report, lang) {
  const side = lang === 'ar' ? 'ar' : 'en';
  const a = finding.i === null || finding.i === undefined ? null : schedule.activities[finding.i];
  const subject = a ? who(a, side) : PER_SCHEDULE[side];
  const made = formOf(finding, schedule, report);
  return `${made ? made.say[side](subject) : `${subject}: ${finding.evidence}`}.`;
}

/* One sentence for one check, naming the first activities it found. */
const SHOWN = 20;
function groupObservation(key, findings, schedule, lang) {
  const list = [...new Set(findings.map(f => f.i).filter(i => i !== null && i !== undefined))];
  const text = RULE_TEXT.get(key)[lang === 'ar' ? 'ar' : 'en'];
  const names = list.slice(0, SHOWN).map(i => schedule.activities[i].id || schedule.activities[i].name);
  const rest = list.length - names.length;
  if (lang === 'ar') {
    const tail = list.length ? `، وعدد الأنشطة ${arNumber(list.length)}: ${names.map(mark).join('، ')}${rest ? `، إضافة إلى ${arNumber(rest)} غيرها` : ''}` : '';
    return `${text.name}: عدد الحالات ${arNumber(findings.length)}${tail}.`;
  }
  const cases = `${findings.length.toLocaleString('en')} ${findings.length === 1 ? 'case' : 'cases'}`;
  if (!list.length) return `${text.name}: ${cases}.`;
  return `${text.name}: ${cases}, in ${list.length.toLocaleString('en')} ${list.length === 1 ? 'activity' : 'activities'}: ${rest ? `${names.join(', ')} and ${rest.toLocaleString('en')} more` : and(names)}.`;
}
function groupEvidence(findings, schedule, report, lang) {
  const lines = findings.slice(0, SHOWN).map(f => {
    const a = schedule.activities[f.i];
    const said = evidence(f, schedule, report, lang);
    const short = a ? a.id || a.name : '';
    return short ? `${lang === 'ar' ? mark(short) : short}: ${said}` : said;
  });
  const rest = findings.length - lines.length;
  if (rest) lines.push(lang === 'ar' ? `والعدد المتبقي ${arNumber(rest)}` : `And ${rest.toLocaleString('en')} more`);
  return lines.join('\n');
}

module.exports = {
  RULE_TEXT, SEVERITIES, STATUS_TEXT, DECISION_TEXT, VERDICTS, CATEGORIES, HEADINGS, TABLE, FACTS, PLACEHOLDERS, PHRASES, PER_SCHEDULE,
  LRM, SHOWN, LINK_AR, CONSTRAINT_AR, mark, arNumber, arDays, dayText, reason, evidence, observation, groupObservation, groupEvidence
};
