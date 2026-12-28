/* The Arabic of the page. It has not been checked by a native professional.

   WORDS is keyed by the English text. HEARD reads the sentences the engine
   writes in English and says them in Arabic; a sentence it does not know gives
   null, so the page shows the English instead of a wrong translation. Counts
   often follow a colon, because an Arabic noun changes with its number.

   Nothing is imported, so the tests can load this file in Node. */

/* Terms the review already words in both languages. */
export function shared(T) {
  const found = new Map();
  for (const table of [T.SEVERITIES, T.STATUS_TEXT, T.DECISION_TEXT, T.VERDICTS, T.TABLE, T.FACTS, T.HEADINGS]) {
    for (const { en, ar } of Object.values(table)) if (!found.has(en)) found.set(en, ar);
  }
  return found;
}

/* Latin text inside an Arabic sentence keeps its own direction. */
const iso = value => typeof value === 'string' && /[A-Za-z]/.test(value) ? `\u2068${value}\u2069` : value;
export const fill = (text, values, arabic) => !values ? text : text.replace(/\{(\w+)\}/g, (all, key) => {
  if (!(key in values)) return all;
  const value = typeof values[key] === 'function' ? values[key]() : values[key];
  return String((arabic ? iso(value) : value) ?? '');
});

/* One, two, a few (3 to 10), many (11 to 99), and round hundreds. */
const NOUNS = {
  revision: ['إصدار واحد', 'إصداران', 'إصدارات', 'إصدارًا', 'إصدار'],
  finding: ['حالة مرصودة واحدة', 'حالتان مرصودتان', 'حالات مرصودة', 'حالة مرصودة', 'حالة مرصودة'],
  view: ['طريقة عرض واحدة', 'طريقتا عرض', 'طرق عرض', 'طريقة عرض', 'طريقة عرض'],
  activity: ['نشاط واحد', 'نشاطان', 'أنشطة', 'نشاطًا', 'نشاط'],
  day: ['يوم واحد', 'يومان', 'أيام', 'يومًا', 'يوم'],
  decision: ['قرار واحد', 'قراران', 'قرارات', 'قرارًا', 'قرار'],
  change: ['تغيير واحد', 'تغييران', 'تغييرات', 'تغييرًا', 'تغيير'],
  check: ['فحص واحد', 'فحصان', 'فحوص', 'فحصًا', 'فحص'],
  'more check': ['فحص آخر', 'فحصان آخران', 'فحوص أخرى', 'فحصًا آخر', 'فحص آخر'],
  'more area': ['منطقة أخرى', 'منطقتان أخريان', 'مناطق أخرى', 'منطقة أخرى', 'منطقة أخرى'],
  comment: ['ملاحظة واحدة', 'ملاحظتان', 'ملاحظات', 'ملاحظة', 'ملاحظة'],
  'draft comment': ['مسودة ملاحظة واحدة', 'مسودتا ملاحظات', 'مسودات ملاحظات', 'مسودة ملاحظة', 'مسودة ملاحظة'],
  'rejected comment': ['ملاحظة مستبعدة واحدة', 'ملاحظتان مستبعدتان', 'ملاحظات مستبعدة', 'ملاحظة مستبعدة', 'ملاحظة مستبعدة'],
  row: ['صف واحد', 'صفان', 'صفوف', 'صفًا', 'صف'],
  project: ['مشروع واحد', 'مشروعان', 'مشاريع', 'مشروعًا', 'مشروع'],
  hour: ['ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة', 'ساعة'],
  'calendar day': ['يوم تقويمي واحد', 'يومان تقويميان', 'أيام تقويمية', 'يومًا تقويميًا', 'يوم تقويمي']
};
export const hasNoun = one => one in NOUNS;
export function plural(n, one) {
  const forms = NOUNS[one];
  if (n === 1) return forms[0];
  if (n === 2) return forms[1];
  const tail = Math.abs(n) % 100;
  const form = !Number.isInteger(n) ? 4 : tail >= 3 && tail <= 10 ? 2 : tail >= 11 ? 3 : 4;
  return `${n.toLocaleString('en')} ${forms[form]}`;
}
export function moved(n, unit, signed) {
  if (n === null || n === undefined) return '';
  if (unit === 'd') return `${signed} يوم`;
  const tail = Math.abs(n) % 100;
  const few = Number.isInteger(n) && tail >= 3 && tail <= 10;
  return `${signed} ${few ? 'أيام' : 'يوم'}${unit === 'working days' ? ' عمل' : ''}`;
}

export const WORDS = {
  /* Shell */
  Overview: 'نظرة عامة', Checks: 'الفحوص', Activities: 'الأنشطة', Timeline: 'المخطط الزمني', Compare: 'المقارنة', Review: 'المراجعة', Replay: 'إعادة العرض',
  'This screen could not be drawn. Your files and comments are still open. Choose another screen, or save your review first.': 'تعذر عرض هذه الشاشة. ملفاتك وملاحظاتك ما زالت مفتوحة. اختر شاشة أخرى، أو احفظ المراجعة أولًا.',
  'Close every schedule and delete the review comments? Save the review first if you need it.': 'هل تريد إغلاق جميع البرامج الزمنية وحذف ملاحظات المراجعة؟ احفظ المراجعة أولًا إن كنت تحتاج إليها.',
  'Building the demo': 'جارٍ تجهيز المثال', 'Schedule tools': 'أدوات البرنامج الزمني', Revisions: 'الإصدارات', '{date}, baseline': '{date}، خط الأساس', 'No data date': 'دون تاريخ بيانات',
  'Close {name}': 'إغلاق {name}', 'Add a revision': 'إضافة إصدار', 'Close everything': 'إغلاق الكل', 'Nothing here is uploaded or saved. Closing the tab deletes it.': 'لا يُرفع شيء من هنا ولا يُحفظ. إغلاق علامة التبويب يحذف كل شيء.',
  '{name}, made-up project': '{name}، مشروع افتراضي', '{name}': '{name}', 'Checking again': 'جارٍ إعادة الفحص', 'Schedule health check': 'فحص سلامة البرنامج الزمني', 'Download results (Excel)': 'تنزيل النتائج (Excel)', Dismiss: 'إخفاء',
  '{n} in {name}': '{name}: {n}', 'Skip to the guide': 'الانتقال إلى الدليل', 'Schedule health checker': 'فاحص سلامة البرنامج الزمني',
  /* Start */
  'Open a Primavera P6 or Microsoft Project schedule. See which activities break the logic, the float or the dates, and what to ask the contractor to fix.': 'افتح برنامجًا زمنيًا من Primavera P6 أو Microsoft Project، واعرف الأنشطة التي فيها خلل في الروابط أو الفائض أو التواريخ، وما الذي تطلب من المقاول تصحيحه.',
  'Choose a schedule': 'اختيار برنامج زمني', 'Or drop it here. P6 (.xer or .xml), Microsoft Project (.xml), Excel (.xlsx) or CSV. Choose several to compare revisions.': 'أو اسحب الملف إلى هنا. الأنواع المقبولة: P6 (‎.xer أو ‎.xml) وMicrosoft Project (‎.xml) وExcel (‎.xlsx) وCSV. اختر أكثر من ملف لمقارنة الإصدارات.',
  'Your schedule is read in this browser tab. It is never uploaded.': 'يُقرأ برنامجك الزمني داخل علامة التبويب هذه، ولا يُرفع إلى أي مكان.',
  'Try the demo': 'جرّب المثال', 'Four made-up projects with faults planted in them.': 'أربعة مشاريع افتراضية وُضعت فيها أخطاء عمدًا.', 'Download as .xer': 'تنزيل بصيغة ‎.xer',
  '{name} is larger than {size} MB. Export one project at a time.': 'حجم {name} أكبر من {size} ميغابايت. صدّر كل مشروع على حدة.',
  'Reading {name} ({n} of {total})': 'جارٍ قراءة {name} ({n} من {total})', 'Reading {name}': 'جارٍ قراءة {name}', 'Running the checks': 'جارٍ إجراء الفحوص', Stop: 'إيقاف',
  'Enter the data date: the day the progress was last updated.': 'أدخل تاريخ البيانات، وهو آخر يوم حُدّث فيه التقدم.', 'Check the columns in {name}': 'تحقق من أعمدة {name}',
  '{n} on sheet “{sheet}”.': '{n} في الورقة «{sheet}».', '{n}.': '{n}.', 'A check without its column is marked “Not checked”.': 'أي فحص لا يوجد عموده يظهر بعبارة «لم يُفحص».',
  'The day the progress was last updated. A spreadsheet does not say.': 'آخر يوم حُدّث فيه التقدم. لا يذكره ملف الجدول.', 'Date order': 'ترتيب التاريخ', 'Work it out from the file': 'استنتاجه من الملف',
  'Day first ({date})': 'اليوم أولًا ({date})', 'Month first ({date})': 'الشهر أولًا ({date})', 'Working hours per day': 'ساعات العمل في اليوم', 'Not in this file': 'غير موجود في الملف', 'Column {n} (no name)': 'العمود {n} (دون اسم)',
  'First rows of the file': 'الصفوف الأولى من الملف', 'Run the checks': 'بدء الفحص', Cancel: 'إلغاء', 'Choose what to open from {name}': 'اختر ما تريد فتحه من {name}', 'This file holds {n}.': 'محتوى الملف: {n}.',
  Projects: 'المشاريع', 'Project {n}': 'المشروع {n}', '{n}, data date {date}': '{n}، تاريخ البيانات {date}', 'Open {n}': 'فتح ({n})',
  /* Overview */
  'No score': 'لا توجد درجة', 'Health score {n} out of 100': 'درجة السلامة {n} من 100', 'n/a': '-', 'below {n}': 'أقل من {n}', 'over {n}': 'أكثر من {n}', '{from} to {to}': 'من {from} إلى {to}', '{n} days': '{n} يوم',
  '{n} over {limit} working days.': 'أطول من {limit} يوم عمل: {n}.', 'Schedule health': 'سلامة البرنامج الزمني', 'How it is worked out': 'طريقة الاحتساب', 'Too few checks could run to give a score.': 'عدد الفحوص المنفذة لا يكفي لاحتساب درجة.',
  'This site’s own score out of 100. It is not an official DCMA or GAO result.': 'درجة من 100 خاصة بهذا الموقع، وليست نتيجة رسمية من DCMA أو GAO.', 'Checks covered': 'الفحوص المنفذة', 'by weight': 'حسب الوزن', Confidence: 'مستوى الثقة', 'Not checked': 'لم يُفحص',
  'What to look at first': 'ابدأ بهذه النقاط', 'Result: {value}.': 'النتيجة: {value}.', '{n} of {total} {of}.': '{n} من {total} ({of}).', 'Show the activity': 'عرض النشاط', 'Show {n}': 'عرض ({n})',
  'No check went over its limit.': 'لم يتجاوز أي فحص حده.', '{n} could not run, so this is not a full result.': 'فحوص تعذر إجراؤها: {n}، ولذلك فالنتيجة غير كاملة.', '{n} over the limit': 'فوق الحد: {n}',
  Project: 'المشروع', 'Data date': 'تاريخ البيانات', 'Not stated': 'غير مذكور', 'Forecast finish': 'الانتهاء المتوقع', 'Baseline finish': 'الانتهاء في خط الأساس', '{share} finish-to-start': 'نهاية-بداية: {share}', '{n} late': 'تأخر: {n}', '{n} early': 'تبكير: {n}', 'on the baseline': 'مطابق لخط الأساس',
  'Must finish by': 'يجب الانتهاء قبل', '{done} finished, {active} in progress': 'منتهية: {done}، قيد التنفيذ: {active}', Unfinished: 'غير المكتملة', Critical: 'حرجة', 'float of 0 or less': 'فائض صفر أو أقل', Links: 'الروابط',
  'Take baseline dates from': 'أخذ تواريخ خط الأساس من', 'No baseline': 'دون خط أساس', 'Findings by check': 'الحالات حسب الفحص', 'Scored checks with at least one finding. Choose one to list its activities.': 'الفحوص المحتسبة في الدرجة وفيها حالة واحدة على الأقل. اختر فحصًا لعرض أنشطته.',
  'Nothing found.': 'لا توجد حالات.', '{n} with findings': 'فيها حالات: {n}', 'Float in unfinished work': 'الفائض في الأعمال غير المكتملة', 'Length of unfinished work': 'مدد الأعمال غير المكتملة',
  'Working days of total float, as stated in the file. {n} below zero.': 'أيام عمل من الفائض الكلي كما وردت في الملف. تحت الصفر: {n}.', 'Planned working days.': 'أيام العمل المخططة.', Show: 'عرض', Float: 'الفائض', Duration: 'المدة', 'Total float': 'الفائض الكلي',
  'This file does not state total float.': 'لا يذكر هذا الملف الفائض الكلي.', 'This file does not state durations.': 'لا يذكر هذا الملف مدد الأنشطة.', 'By area': 'حسب المنطقة', 'Share of activities with at least one scored finding.': 'نسبة الأنشطة التي فيها حالة محتسبة واحدة على الأقل.',
  'No WBS': 'دون هيكل تجزئة', '{n} of {total}': '{n} من {total}', '{n} of {total}, lowest float {float}': '{n} من {total}، أقل فائض {float}', '{n} in Activities.': 'في شاشة الأنشطة: {n}.', 'How this file was read': 'كيف قُرئ هذا الملف',
  'The page calculated its own critical path to test the network. It ends {date}; the file says {other}. All float shown is the file’s own.': 'حسبت الصفحة مسارًا حرجًا خاصًا بها لاختبار الشبكة. ينتهي في {date}، والمذكور في الملف: {other}. كل فائض معروض مأخوذ من الملف نفسه.',
  nothing: 'لا شيء', 'The page could not calculate its own critical path.': 'تعذر على الصفحة حساب مسار حرج خاص بها.',
  /* Checks */
  'Each mark is an activity with a finding, placed in file order. Open a check to see what it means.': 'كل علامة تمثل نشاطًا فيه حالة مرصودة، بترتيب الملف. افتح الفحص لمعرفة معناه.', '{share}, limit {limit}%': '{share}، الحد {limit}%',
  'Why it matters': 'سبب الأهمية', 'What to do': 'المطلوب', 'Counted against': 'يُحتسب من', Severity: 'درجة الأهمية', Source: 'المصدر',
  '{n} without this value in the file was left out of the count.': 'استُبعد من العدد لعدم وجود هذه القيمة في الملف: {n}.', '{n} without this value in the file were left out of the count.': 'استُبعدت من العدد لعدم وجود هذه القيمة في الملف: {n}.',
  'Limit (%)': 'الحد (%)', 'Standard: {n}': 'القيمة المعتمدة: {n}', 'Weight in the score': 'الوزن في الدرجة', Limits: 'الحدود', 'Changing one runs the checks again on every open revision.': 'تغيير أي حد يعيد الفحوص على جميع الإصدارات المفتوحة.', 'Checks that count in the score': 'الفحوص المحتسبة في الدرجة', 'All checks': 'جميع الفحوص', 'DCMA points only': 'نقاط DCMA فقط', 'Your own weights': 'أوزان من اختيارك', 'Every check still runs.': 'تُنفّذ جميع الفحوص في كل الأحوال.', 'Use the standard limits': 'استخدام الحدود المعتمدة',
  'Data date of this revision': 'تاريخ بيانات هذا الإصدار', 'Taken from the file.': 'مأخوذ من الملف.', 'The file does not state one.': 'لا يذكره الملف.', 'You entered it.': 'أدخلته بنفسك.',
  'Long activity (working days)': 'نشاط طويل (أيام عمل)', 'DCMA uses 44.': 'تستخدم DCMA القيمة 44.', 'High float (working days)': 'فائض مرتفع (أيام عمل)', 'Nearly critical (working days)': 'شبه حرج (أيام عمل)', 'Your own choice.': 'القيمة من اختيارك.', 'Very long lag (working days)': 'فترة تأخير طويلة جدًا (أيام عمل)',
  'Count “no later than” dates as fixed dates': 'احتساب قيود «موعد لا يتجاوز» ضمن التواريخ المقيدة', 'How the score is worked out': 'طريقة احتساب الدرجة',
  'Each check that ran starts with its full weight. A check inside its limit keeps all of it. A check over its limit loses half at once, and the rest as the share climbs {n} percentage points past the limit. Tests of the whole schedule keep all or nothing. The score is the weight kept, divided by the weight of the checks that ran.': 'يبدأ كل فحص نُفّذ بوزنه الكامل. الفحص الذي بقي ضمن حده يحتفظ بوزنه كله. والفحص الذي تجاوز حده يفقد نصف وزنه مباشرة، ثم يفقد الباقي تدريجيًا كلما زادت النسبة حتى {n} نقطة مئوية فوق الحد. أما اختبارات البرنامج الزمني ككل فتحتفظ بوزنها كله أو تفقده كله. والدرجة هي الوزن المحتفظ به مقسومًا على وزن الفحوص المنفذة.',
  'Here {kept} of {total} points were kept. Under half of the checks ran, so no score is shown.': 'النقاط المحتفظ بها هنا: {kept} من {total}. نُفّذ أقل من نصف الفحوص، ولذلك لا تظهر درجة.', 'Here {kept} of {total} points were kept, which gives {score}.': 'النقاط المحتفظ بها هنا: {kept} من {total}، والدرجة الناتجة {score}.',
  'Checks that could not run earn nothing and cost nothing, but lower the coverage to {share}.': 'الفحوص التي تعذر إجراؤها لا تزيد الدرجة ولا تنقصها، لكنها تخفض نسبة التغطية إلى {share}.', 'You have changed some limits or weights, so this score cannot be compared with one that uses the standard set.': 'غيّرت بعض الحدود أو الأوزان، ولذلك لا يمكن مقارنة هذه الدرجة بدرجة تستخدم القيم المعتمدة.',
  'Points by check': 'النقاط حسب الفحص', Check: 'الفحص', Weight: 'الوزن', Kept: 'المحتفظ به', Lost: 'المفقود',
  /* Activities */
  'Not started': 'لم يبدأ', 'In progress': 'قيد التنفيذ', Finished: 'منتهٍ', Activity: 'النشاط', 'Start milestone': 'معلم بداية', Milestone: 'معلم رئيسي', 'Level of effort': 'مستوى الجهد (LOE)', Summary: 'صف تجميعي',
  'All activities': 'جميع الأنشطة', 'With findings': 'فيها حالات', 'Negative float': 'فائض سالب', Milestones: 'المعالم الرئيسية', Find: 'بحث', 'ID, name or WBS': 'الرمز أو الاسم أو هيكل التجزئة', 'Any check': 'أي فحص', WBS: 'هيكل تجزئة العمل', 'Every area': 'كل المناطق', 'Clear filters': 'مسح عوامل التصفية',
  Findings: 'الحالات المرصودة', Start: 'البداية', Finish: 'الانتهاء', Status: 'الحالة', 'Baseline start': 'البداية في خط الأساس', Remaining: 'المتبقي', 'Free float': 'الفائض الحر', Constraint: 'القيد', Calendar: 'التقويم', Columns: 'الأعمدة', 'Download list (Excel)': 'تنزيل القائمة (Excel)',
  'No activity matches these filters.': 'لا يوجد نشاط يطابق عوامل التصفية.', 'Close activity': 'إغلاق النشاط', 'No check flagged this activity.': 'لم يرصد أي فحص حالة في هذا النشاط.', Details: 'التفاصيل', Type: 'النوع', '{n}% complete': 'نسبة الإنجاز {n}%', actual: 'فعلي', None: 'لا يوجد', Resources: 'الموارد',
  'Row in the file': 'رقم الصف في الملف', 'Waits for': 'يعتمد على', 'An activity outside this file.': 'نشاط خارج هذا الملف.', 'Nothing.': 'لا شيء.', 'Holds up': 'يعتمد عليه', 'In each revision': 'في كل إصدار', Revision: 'الإصدار', 'Not in it': 'غير موجود فيه', 'Review comments': 'ملاحظات المراجعة', 'Show on the timeline': 'عرض على المخطط الزمني',
  'Nothing to show.': 'لا يوجد ما يُعرض.', 'Select all': 'تحديد الكل', 'Select {name}': 'تحديد {name}', 'Enter a number from {min} to {max}.': 'أدخل رقمًا من {min} إلى {max}.',
  'Group by WBS': 'التجميع حسب WBS', 'Open all': 'فتح الكل', 'Close all': 'طي الكل', 'In {n}': 'في {n}', 'A heading shows the lowest float of unfinished work, the first start and the last finish below it.': 'يعرض كل عنوان أقل فائض للأعمال غير المكتملة تحته، وأول بداية وآخر انتهاء.',
  /* Saved views */
  Views: 'طرق العرض', 'Saved: {name}': 'حُفظ: {name}', 'Deleted: {name}': 'حُذف: {name}', 'There is no room for another view. Delete one first.': 'لا يوجد مكان لطريقة عرض أخرى. احذف واحدة أولًا.', 'There is no room for these views. Delete some first.': 'لا يوجد مكان لطرق العرض هذه. احذف بعضها أولًا.', 'Give the view a name.': 'اكتب اسمًا لطريقة العرض.',
  'This file does not hold saved views.': 'لا يحتوي هذا الملف على طرق عرض محفوظة.', 'Delete {name}': 'حذف {name}', 'Name this view': 'اسم طريقة العرض', 'Save view': 'حفظ العرض', 'Open views file': 'فتح ملف طرق العرض', 'Save to a file': 'حفظ في ملف',
  'A view keeps the columns, order, grouping and filters. Closing the tab deletes it, so save your views to a file to use them again.': 'تحفظ طريقة العرض الأعمدة والترتيب والتجميع وعوامل التصفية. إغلاق التبويب يحذفها، لذلك احفظها في ملف لاستخدامها مرة أخرى.',
  /* Waterfall */
  'How each revision moved the date': 'كيف غيّر كل إصدار التاريخ', 'Calendar days. A bar shows how far one revision moved the date. It does not show who or what caused it.': 'بالأيام التقويمية. يعرض كل شريط مقدار تغير التاريخ في إصدار واحد، ولا يبيّن من تسبب في ذلك أو سببه.', 'Latest finish in the file': 'آخر تاريخ انتهاء في الملف', Date: 'التاريخ', 'Whole move': 'التغير الكلي',
  'Fewer than two revisions state this date.': 'أقل من إصدارين يذكران هذا التاريخ.', 'starts at {date}': 'يبدأ من {date}', '{move}, from {from} to {to}': '{move}، من {from} إلى {to}',
  /* Chart images */
  'Files that look like another project are open too. They are left out here.': 'توجد ملفات مفتوحة أخرى يبدو أنها لمشروع آخر، وهي غير مشمولة هنا.', 'This picture is at {name}': 'الصورة عند {name}', 'From left to right: {names}': 'من اليسار إلى اليمين: {names}', 'The first {n} of {total} by date.': 'أول {n} من {total} حسب التاريخ.',
  'Save image': 'حفظ كصورة', 'This browser could not make the image.': 'تعذر على هذا المتصفح إنشاء الصورة.', 'Shows only the part that was on screen.': 'تعرض الصورة الجزء الظاهر على الشاشة فقط.', 'Compared with {name}': 'مقارنة مع {name}',
  /* Timeline */
  'This file has no dates to draw.': 'لا يحتوي هذا الملف على تواريخ لرسمها.', Planned: 'مخطط', 'Critical (thick outline)': 'حرج (إطار سميك)', Baseline: 'خط الأساس', 'Zoom out': 'تصغير', 'Zoom in': 'تكبير', Fit: 'ملاءمة', 'no start': 'دون بداية', 'no finish': 'دون نهاية',
  '{name}: {from} to {to}': '{name}: من {from} إلى {to}', '{name}: {from} to {to}, float {float}': '{name}: من {from} إلى {to}، الفائض {float}', 'Dates and float come from the file.': 'التواريخ والفائض مأخوذة من الملف.', 'Choose an activity to see its links.': 'اختر نشاطًا لعرض روابطه.', 'Sort by start date': 'الترتيب حسب البداية',
  /* Network */
  Network: 'الشبكة', 'Network of critical work': 'شبكة الأعمال الحرجة', 'Longest path only': 'أطول مسار فقط', 'Longest path (thick outline)': 'أطول مسار (إطار سميك)', 'Other critical activity': 'نشاط حرج آخر', 'Float {n}': 'الفائض {n}', 'No dates': 'دون تواريخ',
  '{n} with float of 0 or less in the file.': 'الأنشطة التي فائضها في الملف 0 أو أقل: {n}.', 'The longest path is the one this page calculates.': 'أطول مسار هو ما تحسبه هذه الصفحة.', 'On the longest path': 'على أطول مسار', 'The path goes through work that is not drawn': 'يمر المسار بأعمال غير معروضة',
  'The longest path also has {n} not drawn here. A dotted line marks a break in it. “Longest path only” shows all of it.': 'أنشطة أخرى على أطول مسار غير معروضة هنا: {n}. والخط المنقط يدل على انقطاع فيه. اختر «أطول مسار فقط» لعرضه كاملًا.',
  '{n} on the longest path to the finish, as this page calculates it. Dates and float come from the file.': 'أطول مسار إلى تاريخ الانتهاء كما تحسبه هذه الصفحة: {n}. التواريخ والفائض مأخوذة من الملف.',
  'A line is finish-to-start unless it says otherwise. A number after the type is the lag in working days.': 'كل خط علاقة نهاية-بداية (FS) ما لم يُكتب عليه غير ذلك. والرقم بعد النوع هو فترة التأخير (Lag) بأيام العمل.', 'Choose an activity to see its details.': 'اختر نشاطًا لعرض تفاصيله.',
  'Only {n} are drawn: the longest path first, then the work that starts soonest.': 'المعروض في الرسم: {n}. الأولوية لأطول مسار، ثم للأعمال الأقرب بداية.',
  '{n} at the bottom with no link to the others drawn here.': 'أنشطة في الأسفل لا يربطها رابط ببقية الأنشطة المعروضة: {n}.', 'A dashed line closes a loop.': 'الخط المتقطع يغلق حلقة.',
  'No unfinished activity has float of 0 or less.': 'لا يوجد نشاط غير مكتمل فائضه 0 أو أقل.', 'There is no longest path to draw.': 'لا يوجد أطول مسار لرسمه.',
  /* Compare */
  'No milestone with a date appears in both revisions.': 'لا يوجد معلم رئيسي له تاريخ في الإصدارين معًا.', Before: 'قبل', Now: 'الآن', 'Add a revision to compare': 'أضف إصدارًا للمقارنة',
  'Open an earlier baseline or update of this project with “Add a revision”. The page then lists what was added, deleted, moved or relinked.': 'افتح خط أساس أو تحديثًا سابقًا لهذا المشروع من «إضافة إصدار». ستعرض الصفحة ما أُضيف وما حُذف وما تغير موعده أو روابطه.',
  'Compare {name} with': 'مقارنة {name} مع', Comparing: 'جارٍ المقارنة', 'Matching activities': 'جارٍ مطابقة الأنشطة', 'What changed': 'ما الذي تغير', 'The finish moved {n} later': 'تأخر تاريخ الانتهاء: {n}', 'The finish moved {n} earlier': 'تقدم تاريخ الانتهاء: {n}', 'The finish did not move': 'لم يتغير تاريخ الانتهاء',
  'A later date shows that work moved. It does not show who or what caused it.': 'التاريخ المتأخر يدل على أن العمل تأخر، ولا يدل على من تسبب في ذلك أو ما سببه.', 'Schedule changes': 'تغييرات البرنامج الزمني', 'Download changes (Excel)': 'تنزيل التغييرات (Excel)', 'was {value}': 'كان {value}', 'Critical activities': 'الأنشطة الحرجة', 'Matched activities': 'الأنشطة المتطابقة',
  Added: 'مضاف', Deleted: 'محذوف', 'Possible recovery or acceleration': 'احتمال تعويض تأخير أو تسريع', 'Decide these matches': 'قرر هذه المطابقات', 'These could be the same work under a new ID. They count as added and deleted until you decide.': 'قد تكون هذه الأعمال نفسها برمز جديد. تُحتسب مضافة ومحذوفة إلى أن تقرر.', 'Same as': 'هو نفسه', Choose: 'اختر', 'None of these. It is new.': 'ليس أيًا منها. هو نشاط جديد.',
  '{n} more after these.': 'يوجد بعدها أيضًا: {n}.', 'Undo my {n}': 'التراجع عن ({n})', 'Calendar days between the two revisions.': 'أيام تقويمية بين الإصدارين.', 'Kind of change': 'نوع التغيير', 'All {n}': 'الكل {n}', 'Any severity': 'أي درجة', Changes: 'التغييرات', 'No change matches these filters.': 'لا يوجد تغيير يطابق عوامل التصفية.', deleted: 'محذوف',
  Change: 'التغيير', Difference: 'الفرق', 'What to check': 'ما يجب التحقق منه', 'Moved activities on the timeline': 'الأنشطة التي تغير موعدها على المخطط الزمني', 'Thin bars show {name}.': 'الأشرطة الرفيعة تمثل {name}.', '{first}, {second} and {third}': '{first} و{second} و{third}', 'Finish dates side by side.': 'تواريخ الانتهاء جنبًا إلى جنب.',
  'Three revisions': 'ثلاثة إصدارات', 'Since the first': 'منذ الأول', 'Since the last': 'منذ السابق', days: 'أيام', 'working days': 'أيام عمل',
  /* Replay */
  'not stated': 'غير مذكور', '{name}: {value}': '{name}: {value}', 'Add a revision to replay the project': 'أضف إصدارًا لإعادة عرض المشروع', 'Open two or more updates of the same project. The page steps through them and shows when each problem appeared.': 'افتح تحديثين أو أكثر للمشروع نفسه. تنتقل الصفحة بينها وتوضح متى ظهرت كل مشكلة.',
  'Lining up the revisions': 'جارٍ ترتيب الإصدارات', 'Each step is a real revision. Nothing between two revisions is estimated.': 'كل خطوة إصدار فعلي، ولا يُقدَّر شيء بين إصدارين.', 'Leave presentation': 'إنهاء العرض', Present: 'عرض تقديمي', 'Previous revision': 'الإصدار السابق', Pause: 'إيقاف مؤقت', Play: 'تشغيل', 'Next revision': 'الإصدار التالي',
  'Finish moved': 'تغير تاريخ الانتهاء', 'No change': 'لم يتغير', 'since {name}': 'منذ {name}', 'Open findings': 'الحالات القائمة', '{n} new here': 'الجديدة هنا: {n}', 'Health score': 'درجة السلامة', 'Lowest float': 'أقل فائض', 'Work remaining': 'الأعمال المتبقية', '{n} activity days': '{n} يوم نشاط',
  'What changed since {name}': 'ما تغير منذ {name}', 'The starting point': 'نقطة البداية', 'No major change.': 'لا يوجد تغيير كبير.', 'Later revisions are compared with this one.': 'تُقارن الإصدارات اللاحقة بهذا الإصدار.', 'Critical path in this revision': 'المسار الحرج في هذا الإصدار', '{n} with no float left.': 'لم يبقَ لها فائض: {n}.',
  'Milestone dates by revision': 'تواريخ المعالم الرئيسية حسب الإصدار', 'Calendar days moved since the first revision that has the milestone.': 'الأيام التقويمية التي تغيرت منذ أول إصدار يحتوي على المعلم الرئيسي.', 'Slip by area': 'التأخر حسب المنطقة', 'Average calendar days the finish moved since the first revision. Darker means a larger move.': 'متوسط الأيام التقويمية التي تغير بها الانتهاء منذ الإصدار الأول. اللون الأغمق يعني تغيرًا أكبر.',
  Area: 'المنطقة', 'History of one activity': 'تاريخ نشاط واحد', 'Activity ID': 'رمز النشاط', 'Activity history': 'تاريخ النشاط', 'No revision has an activity {id}.': 'لا يوجد نشاط بالرمز {id} في أي إصدار.', Speed: 'السرعة', Slow: 'بطيء', Normal: 'عادي', Fast: 'سريع',
  /* Review */
  'No longer found': 'لم تعد موجودة', 'Not found in this revision. Confirm and close.': 'لم تظهر في هذا الإصدار. تأكد ثم أغلقها.', 'Check could not run': 'تعذر إجراء الفحص', 'Its check could not run on this revision.': 'تعذر إجراء فحصها على هذا الإصدار.', 'Evidence changed': 'تغير الدليل', 'The evidence changed after you edited the text.': 'تغير الدليل بعد أن عدّلت النص.',
  'Executive summary': 'الملخص التنفيذي', 'Technical report': 'التقرير الفني', 'Comment register': 'سجل الملاحظات', 'Corrective actions': 'الإجراءات التصحيحية', 'Resubmission checklist': 'قائمة التحقق قبل إعادة التقديم', 'Review letter': 'خطاب المراجعة', Table: 'جدول', 'Taken from the schedule, so it cannot be edited.': 'مأخوذ من البرنامج الزمني، ولذلك لا يمكن تعديله.',
  'Close comment': 'إغلاق الملاحظة', 'Language of the text': 'لغة النص', 'Possible effect': 'الأثر المحتمل', 'Action needed': 'الإجراء المطلوب', 'Reviewer notes': 'ملاحظات المراجع الداخلية', 'Not printed in any report to the contractor.': 'لا تظهر في أي تقرير يُرسل إلى المقاول.', 'Reason, if you reject it': 'السبب عند الاستبعاد',
  'Accept comment': 'قبول الملاحظة', 'Reject comment': 'استبعاد الملاحظة', 'Save changes': 'حفظ التعديلات', History: 'السجل', 'Updated for {name}. {n} no longer found.': 'حُدّثت الملاحظات وفق {name}. لم تعد موجودة: {n}.', '{n} written from the findings.': 'كُتبت من الحالات المرصودة: {n}.', '{n} updated.': 'حُدّثت: {n}.', '{n} opened.': 'فُتحت: {n}.',
  'Contractor review': 'مراجعة برنامج المقاول', 'Comments are written from the findings by fixed templates. No AI is used. You decide which ones go out.': 'تُكتب الملاحظات من الحالات المرصودة بقوالب ثابتة ودون ذكاء اصطناعي. وأنت من يقرر ما يُرسل منها.', 'Reply needed by': 'موعد الرد المطلوب', 'Write one comment for': 'كتابة ملاحظة لكل', 'Whichever suits the count': 'ما يناسب العدد', 'Each finding': 'حالة مرصودة', 'Each check': 'فحص',
  'These comments were written for another revision. Update them to carry your edits across.': 'كُتبت هذه الملاحظات لإصدار آخر. حدّثها لنقل تعديلاتك.', 'Update comments': 'تحديث الملاحظات', 'Write comments': 'كتابة الملاحظات', 'Open a saved review': 'فتح مراجعة محفوظة', 'Save review': 'حفظ المراجعة',
  'The register and the CSV hold accepted comments only. Your full copy also has drafts, rejected comments, reasons and your notes.': 'يحتوي السجل وملف CSV على الملاحظات المقبولة فقط. أما نسختك الكاملة ففيها أيضًا المسودات والملاحظات المستبعدة والأسباب وملاحظاتك الداخلية.', 'Download register (Excel)': 'تنزيل السجل (Excel)', 'Download CSV': 'تنزيل CSV', 'Download my full copy (Excel)': 'تنزيل نسختي الكاملة (Excel)',
  'All comments': 'جميع الملاحظات', '{n} selected': 'المحدد: {n}', Accept: 'قبول', 'Why are these comments rejected?': 'ما سبب استبعاد هذه الملاحظات؟', Reject: 'استبعاد', 'Who is responsible?': 'من الجهة المسؤولة؟', Assign: 'إسناد', Close: 'إغلاق', Comments: 'الملاحظات', 'Look at': 'تحتاج نظرًا', Responsible: 'المسؤول', Due: 'الموعد',
  Reports: 'التقارير', 'Print or save as PDF': 'طباعة أو حفظ بصيغة PDF', Report: 'التقرير', Language: 'اللغة', 'Your decision. The page never picks one.': 'القرار لك، ولا تختار الصفحة رمزًا.', 'Not decided': 'لم يُقرر', 'Change the review codes': 'تعديل رموز المراجعة', 'Code {code}': 'الرمز {code}', 'Code {code} in Arabic': 'الرمز {code} بالعربية',
  'Left out: {draft} and {rejected}. Accept a comment to include it.': 'غير مدرج: {draft}، {rejected}. اقبل الملاحظة لإدراجها.',
  /* Excel files */
  'Health score (this site’s own)': 'درجة السلامة (خاصة بهذا الموقع)', 'Not enough data': 'البيانات غير كافية', 'Weight of checks that ran (%)': 'وزن الفحوص المنفذة (%)', Found: 'العدد', 'Out of': 'من أصل', 'Share (%)': 'النسبة (%)', 'Whole schedule': 'البرنامج الزمني كاملًا', 'How the file was read': 'كيف قُرئ الملف', 'Schedule check': 'فحص البرنامج الزمني'
};

/* What each check looks for. */
export const ABOUT = {
  logic: 'أنشطة غير مكتملة ليس قبلها نشاط أو ليس بعدها نشاط. يُسمح ببداية واحدة ونهاية واحدة للمشروع إذا كان يمثل كلًا منهما نشاط واحد أو معلم رئيسي.',
  dangling: 'أنشطة لها روابط، لكن لا شيء يحدد بدايتها أو لا شيء يعتمد على نهايتها.',
  loops: 'أنشطة ينتظر بعضها بعضًا في حلقة مغلقة.',
  duplicates: 'رابطان أو أكثر من النوع نفسه بين النشاطين نفسيهما.',
  redundant: 'رابط نهاية-بداية دون فترة تأخير، مع وجود سلسلة أطول من النوع نفسه تربط النشاطين.',
  leads: 'روابط إلى أنشطة غير مكتملة بفترة تأخير أقل من الصفر.',
  lags: 'روابط إلى أنشطة غير مكتملة بفترة تأخير أكبر من الصفر.',
  longLags: 'فترات تأخير أطول من الحد المحدد في الإعدادات.',
  types: 'روابط بداية-بداية ونهاية-نهاية وبداية-نهاية إلى أنشطة غير مكتملة.',
  negative: 'أنشطة غير مكتملة فائضها الكلي أقل من الصفر، كما حسبه البرنامج الذي أنشأ الملف.',
  high: 'أنشطة غير مكتملة فائضها الكلي أكبر من الحد المحدد في الإعدادات.',
  near: 'أنشطة غير مكتملة فائضها أكبر من الصفر ولا يتجاوز حد «شبه الحرج» في الإعدادات.',
  long: 'أنشطة غير مكتملة أطول من الحد المحدد في الإعدادات، دون احتساب المعالم الرئيسية. تستخدم DCMA مدة خط الأساس، وتستخدم هذه الصفحة المدة الأصلية في الملف.',
  zero: 'مدة أقل من الصفر، أو نشاط عادي دون مدة، أو معلم رئيسي له مدة.',
  future: 'بداية فعلية أو نهاية فعلية بعد تاريخ البيانات.',
  past: 'أعمال غير مكتملة لها بداية أو نهاية قبل تاريخ البيانات دون تاريخ فعلي يقابلها.',
  progress: 'نهاية قبل البداية، أو عمل منتهٍ بقي له وقت، أو إنجاز 100% دون نهاية فعلية، أو تقدم دون بداية فعلية.',
  sequence: 'أعمال بدأت قبل أن ينتهي أو يبدأ النشاط المرتبطة به.',
  hard: 'قيود تثبّت التاريخ: البدء أو الانتهاء الإلزامي، والبدء في تاريخ محدد، والانتهاء في تاريخ محدد. تحتسب DCMA أيضًا قيود «موعد لا يتجاوز»، ويمكنك إضافتها من الإعدادات.',
  path: 'تضيف هذه الصفحة 600 يوم عمل إلى نشاط حرج واحد ثم تعيد الحساب. ينبغي أن يتأخر الانتهاء بالمقدار نفسه. يُقبل فرق حتى 2% لاختلاف التقاويم.',
  resources: 'أنشطة غير مكتملة لها مدة ولم يُسند إليها أحد. لا يضع التقييم حدًا لهذا الفحص.',
  missed: 'أنشطة كان مقررًا انتهاؤها حتى تاريخ البيانات، وانتهت بعد تاريخ خط الأساس أو لم تنتهِ بعد.',
  cpli: 'طول المسار الحرج المتبقي مضافًا إليه الفائض الكلي، مقسومًا على الطول. القيمة الأقل من 0.95 دون المستوى الإرشادي.',
  bei: 'الأنشطة المنتهية مقسومة على مجموع الأنشطة المقرر انتهاؤها حتى تاريخ البيانات والأنشطة التي ليس لها تاريخ في خط الأساس. القيمة الأقل من 0.95 دون المستوى الإرشادي.'
};
export const OF = { 'unfinished activities': 'الأنشطة غير المكتملة', activities: 'الأنشطة', links: 'الروابط', schedule: 'البرنامج الزمني', 'activities due by the data date': 'الأنشطة المقرر انتهاؤها حتى تاريخ البيانات' };
export const source = text => text
  .replace('This page, following ', 'هذه الصفحة، استنادًا إلى ').replace('This page', 'هذه الصفحة')
  .replace('DCMA 14-point assessment, point ', 'تقييم DCMA ذو النقاط الأربع عشرة، النقطة ')
  .replace('GAO Schedule Assessment Guide (GAO-16-89G), best practice ', 'دليل GAO لتقييم البرامج الزمنية (\u2068GAO-16-89G\u2069)، الممارسة ');

export const FIELDS = {
  id: 'رمز النشاط', name: 'اسم النشاط', wbs: 'هيكل تجزئة العمل', type: 'نوع النشاط', duration: 'المدة', remaining: 'المدة المتبقية', start: 'البداية', finish: 'الانتهاء', actualStart: 'البداية الفعلية', actualFinish: 'الانتهاء الفعلي',
  baseStart: 'البداية في خط الأساس', baseFinish: 'الانتهاء في خط الأساس', predecessors: 'الأنشطة السابقة', successors: 'الأنشطة اللاحقة', totalFloat: 'الفائض الكلي', freeFloat: 'الفائض الحر', constraint: 'نوع القيد', constraintDate: 'تاريخ القيد',
  percent: 'نسبة الإنجاز', status: 'الحالة', resources: 'الموارد', calendar: 'التقويم', summary: 'صف تجميعي', milestone: 'معلم رئيسي', outline: 'مستوى التدرج'
};
export const DEMOS = {
  water: 'مبنى ترشيح جديد وخزان مياه ومحطة ضخ بجوار محطة يجب أن تستمر في العمل. بدأ المقاول في مارس 2025، وأرسل تحديثات شهرية من يوليو بعد اعتماد خط الأساس.',
  road: 'إعادة إنشاء تسعة كيلومترات من الطريق على مرحلتين، مع جسر جديد من ستة بحور فوق النهر. التحديث بعد تسعة أشهر من عقد مدته ستة عشر شهرًا.',
  mine: 'كسارة وسير ناقل وطاحونة وسد مخلفات جديدة لمنجم نحاس مكشوف. التحديث بعد تسعة أشهر من عقد مدته تسعة عشر شهرًا، والطاحونة لا تزال في المصنع.',
  airport: 'رصيف بثماني بوابات متصل بصالة تبقى مفتوحة. التحديث بعد اثني عشر شهرًا من عقد مدته ثلاثة وعشرون شهرًا، مع اكتمال الهيكل الفولاذي.'
};

export const constraint = ([bare, dated], date) => date ? `${dated} ${date}` : bare;
export const link = (type, lag, T) => `${T.LINK_AR[type]}${lag === null ? '، فترة التأخير غير مقروءة' : lag ? `، فترة التأخير ${T.arDays(lag)}` : ''}`;

/* ── sentences from the engine ───────────────────────────────────── */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_NAMES = { Mon: 'الاثنين', Tue: 'الثلاثاء', Wed: 'الأربعاء', Thu: 'الخميس', Fri: 'الجمعة', Sat: 'السبت', Sun: 'الأحد' };
const n = text => Number(String(text).replace(/,/g, ''));
const date = (text, T) => {
  const m = /^(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (\d{4})$/.exec(text);
  return m && MONTHS.includes(m[2]) ? T.dayText(Date.UTC(Number(m[3]), MONTHS.indexOf(m[2]), Number(m[1])) / 86400000, 'ar') : text;
};
const time = (text, T) => { const m = /^(-?[\d,.]+) working days?$/.exec(text); return m ? T.arDays(n(m[1])) : text; };
const NAMES = {
  'Responsible party': 'الجهة المسؤولة', 'Contractor response': 'رد المقاول', 'Internal notes': 'الملاحظات الداخلية', Reason: 'السبب', Observation: 'الملاحظة', 'The observation': 'الملاحظة', Impact: 'الأثر', Action: 'الإجراء',
  observation: 'الملاحظة', impact: 'الأثر', action: 'الإجراء', evidence: 'الدليل'
};
const named = text => NAMES[text] ?? iso(text);

const EXACT = {
  High: 'مرتفع', Medium: 'متوسط', Low: 'منخفض',
  /* Opening a file */
  'This file is empty.': 'هذا الملف فارغ.',
  'A browser cannot read .mpp files. In Microsoft Project, choose File, Save As, then XML Format.': 'لا يستطيع المتصفح قراءة ملفات ‎.mpp. من Microsoft Project اختر File ثم Save As ثم XML Format.',
  'This is an .xls, .mpp or password-protected file. Save it as an unprotected .xlsx, or export XML from Microsoft Project.': 'هذا ملف ‎.xls أو ‎.mpp أو ملف محمي بكلمة مرور. احفظه بصيغة ‎.xlsx دون حماية، أو صدّر ملف XML من Microsoft Project.',
  'This XML file is not a Primavera P6 or Microsoft Project export.': 'ملف XML هذا ليس مُصدّرًا من Primavera P6 أو Microsoft Project.',
  'This file type is not supported. Use .xer, .xml, .xlsx or .csv.': 'هذا النوع من الملفات غير مدعوم. استخدم ‎.xer أو ‎.xml أو ‎.xlsx أو ‎.csv.',
  'A quote mark is opened and never closed in this CSV. Save the file as CSV again, or use .xlsx.': 'في ملف CSV هذا علامة اقتباس مفتوحة لم تُغلق. احفظ الملف بصيغة CSV مرة أخرى، أو استخدم ‎.xlsx.',
  'This Excel file is damaged or incomplete. Open it in Excel, save it again and retry.': 'ملف Excel هذا تالف أو غير مكتمل. افتحه في Excel واحفظه مرة أخرى ثم أعد المحاولة.',
  'This Excel file is password-protected. Save a copy without a password and retry.': 'ملف Excel هذا محمي بكلمة مرور. احفظ نسخة دون كلمة مرور ثم أعد المحاولة.',
  'This Excel file unpacks to more data than a browser tab should hold. Export only the columns the checks need.': 'بيانات ملف Excel هذا بعد فك ضغطها أكبر مما ينبغي لعلامة تبويب واحدة. صدّر الأعمدة التي تحتاجها الفحوص فقط.',
  'This file is not an Excel workbook. Save the schedule as .xlsx or .csv.': 'هذا الملف ليس مصنف Excel. احفظ البرنامج الزمني بصيغة ‎.xlsx أو ‎.csv.',
  'No worksheet was found in this Excel file.': 'لا توجد ورقة عمل في ملف Excel هذا.',
  'Choose the column that holds the activity ID or the activity name.': 'اختر العمود الذي يحتوي على رمز النشاط أو اسمه.',
  'No activities were found under the column names. Check which columns are selected.': 'لم يُعثر على أنشطة تحت أسماء الأعمدة. تحقق من الأعمدة المختارة.',
  'This XML file is damaged or cut short. Export it again and retry.': 'ملف XML هذا تالف أو مقطوع. صدّره مرة أخرى ثم أعد المحاولة.',
  'This XML file has a DOCTYPE, which schedule exports do not use. It was not read.': 'يحتوي ملف XML هذا على DOCTYPE، ولا تستخدمه ملفات البرامج الزمنية المُصدّرة. لم يُقرأ الملف.',
  'No project was found in this .xer file.': 'لا يوجد مشروع في ملف ‎.xer هذا.',
  'This .xer file has a project but no activities.': 'في ملف ‎.xer هذا مشروع دون أنشطة.',
  'This .xer file has no task_code column in its TASK table. Export it with the standard XER layout that includes task_code as the activity ID.': 'لا يحتوي جدول TASK في ملف ‎.xer هذا على العمود task_code. صدّره بالتخطيط القياسي الذي يتضمن task_code كرمز للنشاط.',
  'No activities were found in this .xer file.': 'لا توجد أنشطة في ملف ‎.xer هذا.',
  'Some dates are before 1970, too early to calculate with.': 'بعض التواريخ تسبق عام 1970، ولا يمكن الحساب بها.',
  'Some links have no readable lag.': 'بعض الروابط ليس لها فارق زمني قابل للقراءة.',
  'No activities were found in this P6 XML file.': 'لا توجد أنشطة في ملف P6 XML هذا.',
  'No tasks were found in this Microsoft Project XML file.': 'لا توجد مهام في ملف Microsoft Project XML هذا.',
  'This file could not be read. Export it again, or try .xlsx.': 'تعذرت قراءة هذا الملف. صدّره مرة أخرى، أو جرّب ‎.xlsx.',
  'The check stopped before it finished. The file may be too large for this device.': 'توقف الفحص قبل أن يكتمل. قد يكون الملف أكبر مما يحتمله هذا الجهاز.',
  'Stopped.': 'أُوقف.',
  /* How a file was read */
  'Dates such as 03/04/2026 were read as day first. Change “Date order” if your file puts the month first.': 'قُرئت التواريخ مثل 03/04/2026 على أن اليوم أولًا. غيّر «ترتيب التاريخ» إذا كان ملفك يضع الشهر أولًا.',
  'Some dates put the day first and others the month first. Check the dates in your file.': 'بعض التواريخ تضع اليوم أولًا وبعضها يضع الشهر أولًا. تحقق من التواريخ في ملفك.',
  'There is no Summary, Outline level or Activity type column, so any summary rows were checked as activities.': 'لا يوجد عمود للصف التجميعي أو مستوى التدرج أو نوع النشاط، ولذلك فُحصت الصفوف التجميعية كأنها أنشطة.',
  'Links need an Activity ID column, so no link was checked.': 'تحتاج الروابط إلى عمود رمز النشاط، ولذلك لم يُفحص أي رابط.',
  'A spreadsheet carries no calendar. Working days were counted as Monday to Friday where the page calculates its own path.': 'لا يحتوي ملف الجدول على تقويم. عند حساب الصفحة لمسارها الخاص، احتُسبت أيام العمل من الاثنين إلى الجمعة.',
  'Milestones are counted with the unfinished activities. The DCMA assessment leaves them out.': 'تُحتسب المعالم الرئيسية ضمن الأنشطة غير المكتملة، بينما يستبعدها تقييم DCMA.',
  'This schedule was run with progress override or actual dates. The page’s own path calculation uses retained logic, so its float can differ.': 'حُسب هذا البرنامج الزمني بطريقة تجاوز المنطق (Progress Override) أو بالتواريخ الفعلية. تحسب الصفحة مسارها بالمنطق المحتفظ به (Retained Logic)، ولذلك قد يختلف الفائض.',
  'Nothing has started and the data date is before the planned start, so the page’s own path calculation begins at the planned start.': 'لم يبدأ أي عمل، وتاريخ البيانات قبل تاريخ البدء المخطط، ولذلك تبدأ الصفحة حساب مسارها من تاريخ البدء المخطط.',
  'Suspended work: the page’s own path calculation ignores suspend and resume dates, so its path can differ from P6.': 'أعمال معلّقة: يتجاهل حساب الصفحة لمسارها تاريخي التعليق والاستئناف، ولذلك قد يختلف مسارها عن P6.',
  'As Late As Possible constraints: the page’s own path calculation schedules that work as early as it can, so its path can differ from P6.': 'قيود «في أبعد وقت ممكن» (As Late As Possible): تجدول الصفحة هذه الأعمال في أبكر وقت ممكن، ولذلك قد يختلف مسارها عن P6.',
  'Resource-dependent activities: the page’s own path calculation uses the activity calendar, not the resource calendar, so its path can differ from P6.': 'أنشطة تعتمد على الموارد: تستخدم الصفحة تقويم النشاط لا تقويم المورد، ولذلك قد يختلف مسارها عن P6.',
  'Expected finish dates: the page’s own path calculation ignores them, so its path can differ from P6.': 'تواريخ الانتهاء المتوقعة: يتجاهلها حساب الصفحة لمسارها، ولذلك قد يختلف مسارها عن P6.',
  /* Comparing */
  'Name or ID changed': 'تغير الاسم أو الرمز', 'Remaining duration': 'المدة المتبقية', 'Milestone date': 'تاريخ معلم رئيسي', 'Link added': 'رابط مضاف', 'Link removed': 'رابط محذوف', 'Link type or lag': 'نوع الرابط أو فترة التأخير', 'Total float fell': 'انخفض الفائض الكلي', 'Critical work': 'أعمال حرجة',
  'An earlier activity has the same name, but nothing else identifies it.': 'يوجد نشاط سابق بالاسم نفسه، لكن لا شيء آخر يؤكد أنه هو.',
  'Confirm that this work belongs in the scope and is linked to the work around it.': 'تأكد من أن هذا العمل ضمن النطاق ومرتبط بالأعمال المحيطة به.',
  'Ask why the activity was removed, and check that the work around it is still linked.': 'اسأل عن سبب حذف النشاط، وتأكد من أن الأعمال المحيطة به لا تزال مرتبطة.',
  'Confirm that the activity still describes the same work.': 'تأكد من أن النشاط لا يزال يصف العمل نفسه.',
  'Ask for the basis of the new duration, such as quantities and crew output.': 'اطلب أساس المدة الجديدة، مثل الكميات وإنتاجية فرق العمل.',
  'Compare the remaining duration with progress on site.': 'قارن المدة المتبقية بالتقدم في الموقع.',
  'Check what now sets the start date.': 'تحقق مما يحدد تاريخ البداية الآن.',
  'Check what now sets the finish date, and whether later work can absorb it.': 'تحقق مما يحدد تاريخ الانتهاء الآن، وهل تستوعبه الأعمال اللاحقة.',
  'Compare the new date with the contract date, and trace the path that leads to it.': 'قارن التاريخ الجديد بتاريخ العقد، وتتبع المسار المؤدي إليه.',
  'Confirm that the new link matches how the work will be done.': 'تأكد من أن الرابط الجديد يطابق طريقة تنفيذ العمل.',
  'Ask why the link was removed, and check that both activities still have the links they need.': 'اسأل عن سبب حذف الرابط، وتأكد من أن للنشاطين ما يلزمهما من الروابط.',
  'Ask for the reason for the new link type or lag.': 'اطلب سبب تغيير نوع الرابط أو فترة التأخير.',
  'Ask for the source of the constraint, such as a contract clause or an access date.': 'اطلب مصدر القيد، مثل بند في العقد أو تاريخ تسليم الموقع.',
  'Confirm the working days and hours with the team doing the work.': 'تأكد من أيام العمل وساعاته مع الفريق المنفذ.',
  'Confirm that reports by area still count this activity in the right place.': 'تأكد من أن التقارير حسب المنطقة لا تزال تضع هذا النشاط في مكانه الصحيح.',
  'Check which later activity now limits this one.': 'تحقق من النشاط اللاحق الذي يقيّد هذا النشاط الآن.',
  'Review the critical path before accepting this version.': 'راجع المسار الحرج قبل قبول هذا الإصدار.',
  'Ask why a date that was already reported as actual has changed.': 'اسأل عن سبب تغير تاريخ سبق الإبلاغ عنه على أنه فعلي.',
  'Baseline or previous value': 'قيمة خط الأساس أو الإصدار السابق', 'Current value': 'القيمة الحالية', Variance: 'الفرق', Unit: 'الوحدة', 'Review action': 'إجراء المراجعة',
  /* Review */
  'The review date is not a whole day.': 'تاريخ المراجعة ليس يومًا صحيحًا.', 'These findings belong to another schedule. Run the checks again.': 'هذه الحالات تخص برنامجًا زمنيًا آخر. أعد الفحوص.', 'There is nothing to change.': 'لا يوجد ما يُغيَّر.',
  'The wording of a comment must be given by language.': 'يجب تحديد لغة صياغة الملاحظة.', 'The wording of a comment can be in English or Arabic.': 'يمكن أن تكون صياغة الملاحظة بالإنجليزية أو العربية.',
  'The evidence comes from the schedule and cannot be edited. Use the observation or the notes.': 'الدليل مأخوذ من البرنامج الزمني ولا يمكن تعديله. استخدم حقل الملاحظة أو الملاحظات الداخلية.',
  'Give the due date as year-month-day, such as 2026-05-31.': 'أدخل الموعد بترتيب السنة ثم الشهر ثم اليوم، مثل 2026-05-31.', 'A comment can be a draft, accepted or rejected.': 'تكون الملاحظة مسودة أو مقبولة أو مستبعدة.', 'A comment can be open, answered, closed or reopened.': 'تكون حالة الملاحظة مفتوحة أو تم الرد أو مغلقة أو أعيد فتحها.',
  'Give a reason before you reject this comment.': 'اكتب السبب قبل استبعاد هذه الملاحظة.', 'Reopen this comment before you change its decision.': 'أعد فتح هذه الملاحظة قبل تغيير قرارها.', 'Only an accepted comment can be closed.': 'لا يمكن إغلاق ملاحظة لم تُقبل.',
  'There is no report of that kind.': 'لا يوجد تقرير من هذا النوع.', 'Run the checks before you make a check list.': 'أجرِ الفحوص قبل إعداد قائمة التحقق.',
  'Raised in this review': 'سُجلت في هذه المراجعة', 'Responsible party cleared': 'حُذفت الجهة المسؤولة', 'Due date cleared': 'حُذف الموعد', Accepted: 'قُبلت', 'Returned to draft': 'أعيدت إلى مسودة', 'Reason changed': 'تغير السبب', 'Not found in this revision.': 'لم تظهر في هذا الإصدار.',
  'Not found in this revision. Confirm and close.': 'لم تظهر في هذا الإصدار. تأكد ثم أغلقها.', 'This check could not run on this revision.': 'تعذر إجراء هذا الفحص على هذا الإصدار.', 'Found again in this revision': 'ظهرت مرة أخرى في هذا الإصدار'
};
const STATE = { open: 'مفتوحة', answered: 'تم الرد', closed: 'مغلقة', reopened: 'أعيد فتحها' };
const count = String.raw`(-?[\d,.]+)`;

/* Longest and strictest first. Each pattern matches the whole sentence. */
const PATTERNS = [
  [`${count} of ${count} days`, m => `${m[1]} من ${m[2]} يوم`],
  [String.raw`This file is larger than ${count} MB\. Export one project at a time\.`, m => `هذا الملف أكبر من ${m[1]} ميغابايت. صدّر كل مشروع على حدة.`],
  [String.raw`This file has more than ${count} columns\. Export only the columns the checks need\.`, m => `عدد أعمدة هذا الملف أكثر من ${m[1]}. صدّر الأعمدة التي تحتاجها الفحوص فقط.`],
  [String.raw`This file has more than ${count} rows\. Split it by phase or area and check each part\.`, m => `عدد صفوف هذا الملف أكثر من ${m[1]}. قسّمه حسب المرحلة أو المنطقة وافحص كل جزء.`],
  [String.raw`Row ${count} has text after a closing quote mark\. Save the file as CSV again, or use \.xlsx\.`, m => `في الصف ${m[1]} نص بعد علامة اقتباس مغلقة. احفظ الملف بصيغة CSV مرة أخرى، أو استخدم ‎.xlsx.`],
  [String.raw`${count} rows? without an activity name (?:was|were) skipped\.`, m => `صفوف تُجووزت لعدم وجود اسم نشاط فيها: ${m[1]}.`],
  [String.raw`${count} activity IDs? used more than once \((.+)\)\. Links to a repeated ID may be matched wrongly\.`, m => `رموز أنشطة مستخدمة أكثر من مرة: ${m[1]} (${iso(m[2])}). قد تُطابق الروابط إلى رمز مكرر بشكل خاطئ.`],
  [String.raw`${count} links? to an activity that is not in this file \((.+)\)\.`, m => `روابط إلى نشاط غير موجود في هذا الملف: ${m[1]} (${iso(m[2])}).`],
  [String.raw`${count} links? to a task that is not in this file\.`, m => `روابط إلى مهمة غير موجودة في هذا الملف: ${m[1]}.`],
  [String.raw`${count} lags? could not be read \(rows? (.+)\) and (?:was|were) left out of the lag checks\.`, m => `فترات تأخير تعذرت قراءتها واستُبعدت من فحوصها: ${m[1]} (الصفوف: ${m[2]}).`],
  [String.raw`${count} dates? could not be read \(rows? (.+)\), so not checked\.`, m => `تواريخ تعذرت قراءتها فلم تُفحص: ${m[1]} (الصفوف: ${m[2]}).`],
  [String.raw`${count} duration or float values? could not be read \(rows? (.+)\), so not checked\.`, m => `قيم مدة أو فائض تعذرت قراءتها فلم تُفحص: ${m[1]} (الصفوف: ${m[2]}).`],
  [String.raw`${count} constraint types? not recognised \((.+)\), so not checked\.`, m => `أنواع قيود غير معروفة فلم تُفحص: ${m[1]} (${iso(m[2])}).`],
  [String.raw`${count} links? to another project\. (?:It counts|They count) as a link, but the other activity is not in this file\.`, m => `روابط إلى مشروع آخر: ${m[1]}. تُحتسب روابط، لكن النشاط الآخر غير موجود في هذا الملف.`],
  [String.raw`${count} links? to another project\.`, m => `روابط إلى مشروع آخر: ${m[1]}.`],
  [String.raw`This file holds ${count} projects?\.`, m => `عدد المشاريع في هذا الملف: ${m[1]}.`],
  [String.raw`${count} repeating calendar exceptions? not read\. The page’s own path calculation may count (?:that day|those days) as working days\.`, m => `استثناءات متكررة في التقويم لم تُقرأ: ${m[1]}. قد تحتسب الصفحة هذه الأيام أيام عمل في مسارها الخاص.`],
  [String.raw`${count} inactive tasks? left out\.`, m => `مهام غير نشطة استُبعدت: ${m[1]}.`],
  [String.raw`${count} tasks? scheduled manually in Microsoft Project\. (?:Its|Their) dates do not follow the links\.`, m => `مهام مجدولة يدويًا في Microsoft Project: ${m[1]}. تواريخها لا تتبع الروابط.`],
  [String.raw`${count} percentage lags? left out of the lag checks\.`, m => `فترات تأخير بالنسبة المئوية استُبعدت من فحوص فترات التأخير: ${m[1]}.`],
  [String.raw`${count} elapsed lags? converted to working days at five days a week\.`, m => `فترات تأخير بالأيام المتصلة حُولت إلى أيام عمل بواقع خمسة أيام في الأسبوع: ${m[1]}.`],
  [String.raw`(.+) was taken as the project (start|finish), so it needs nothing (?:before|after) it\.`, m => m[2] === 'start' ? `اعتُبر ${iso(m[1])} بداية المشروع، ولذلك لا يلزم وجود نشاط قبله.` : `اعتُبر ${iso(m[1])} نهاية المشروع، ولذلك لا يلزم وجود نشاط بعده.`],
  [String.raw`${count} of ${count} activit(?:y|ies) matched by ID (?:has|have) a different name\. Check that the ID column holds activity IDs and not row numbers\.`, m => `أنشطة تطابق رمزها واختلف اسمها: ${m[1]} من ${m[2]}. تأكد من أن عمود الرمز يحتوي على رموز الأنشطة لا أرقام الصفوف.`],
  /* Comparing */
  [String.raw`The ID (.+) is used more than once, so it does not identify one activity\.`, m => `الرمز ${iso(m[1])} مستخدم أكثر من مرة، ولذلك لا يحدد نشاطًا واحدًا.`],
  [String.raw`(At least )?${count} earlier activities have this name\.`, m => `أنشطة سابقة بهذا الاسم: ${m[1] ? 'على الأقل ' : ''}${m[2]}.`],
  [String.raw`Remaining duration was cut on ${count} activit(?:y|ies) with no progress reported\. This is worth checking\.`, m => `خُفضت المدة المتبقية دون تسجيل تقدم في: ${plural(n(m[1]), 'activity')}. يستحق ذلك التحقق.`],
  [String.raw`${count} links? to or from critical work (?:was|were) removed\. This is worth checking\.`, m => `روابط محذوفة من أعمال حرجة أو إليها: ${m[1]}. يستحق ذلك التحقق.`],
  [String.raw`Total float rose on ${count} unfinished activit(?:y|ies)\. This is worth checking\.`, m => `زاد الفائض الكلي لأنشطة غير مكتملة، وعددها ${m[1]}. يستحق ذلك التحقق.`],
  [String.raw`(.+) compared with (.+)`, m => `مقارنة ${iso(m[2])} مع ${iso(m[1])}`],
  [String.raw`${count} activit(?:y|ies) matched, ${count} added, ${count} deleted\.`, m => `متطابقة: ${m[1]}، مضافة: ${m[2]}، محذوفة: ${m[3]}.`],
  [String.raw`${count} activit(?:y|ies) could not be matched with certainty and (?:is|are) listed as added\.`, m => `أنشطة تعذرت مطابقتها بيقين فأُدرجت على أنها مضافة: ${m[1]}.`],
  [String.raw`Excel holds ${count} rows, so ${count} minor changes at the end are left out\.`, m => `يتسع Excel لعدد ${m[1]} صف، ولذلك حُذف من النهاية تغييرات ثانوية عددها ${m[2]}.`],
  /* Replay */
  [String.raw`The latest finish moved ${count} calendar days? (later|earlier), from (.+) to (.+)\.`, (m, T) => `${m[2] === 'later' ? 'تأخر' : 'تقدم'} آخر تاريخ انتهاء من ${date(m[3], T)} إلى ${date(m[4], T)}: ${plural(n(m[1]), 'calendar day')}.`],
  [String.raw`${count} milestones? moved more than ${count} calendar days later\. The largest move is ${count} calendar days?\.`, m => `معالم رئيسية تأخرت أكثر من ${m[2]} أيام تقويمية: ${m[1]}. أكبر تأخر: ${plural(n(m[3]), 'calendar day')}.`],
  [String.raw`(.+) moved ${count} calendar days? later, from (.+) to (.+)\.`, (m, T) => `تأخر ${iso(m[1])} من ${date(m[3], T)} إلى ${date(m[4], T)}: ${plural(n(m[2]), 'calendar day')}.`],
  [String.raw`${count} activit(?:y|ies) became critical\.`, m => `أنشطة أصبحت حرجة: ${m[1]}.`],
  [String.raw`(.+) became critical\.`, m => `أصبح ${iso(m[1])} حرجًا.`],
  [String.raw`Float went below zero on ${count} activit(?:y|ies)\.`, m => `أنشطة نزل فائضها تحت الصفر: ${m[1]}.`],
  [String.raw`Float on (.+) went below zero, to (${count} working days?)\.`, (m, T) => `نزل فائض ${iso(m[1])} تحت الصفر، إلى ${time(m[2], T)}.`],
  [String.raw`${count} activit(?:y|ies) added\.(?: ${count} added activit(?:y|ies) may match earlier work\. Check (?:it|them) in the comparison\.)?`, m => `أنشطة مضافة: ${m[1]}.${m[2] ? ` قد يطابق بعضها أعمالًا سابقة، وعددها ${m[2]}. تحقق منها في المقارنة.` : ''}`],
  [String.raw`${count} activit(?:y|ies) deleted\.`, m => `أنشطة محذوفة: ${m[1]}.`],
  [String.raw`The health score (rose|fell) from ${count} to ${count}\.`, m => `${m[1] === 'rose' ? 'ارتفعت' : 'انخفضت'} درجة السلامة من ${m[2]} إلى ${m[3]}.`],
  [String.raw`${count}% of the critical activities \(${count} of ${count}\) were not critical in the previous revision\.`, m => `${m[1]}% من الأنشطة الحرجة (${m[2]} من ${m[3]}) لم تكن حرجة في الإصدار السابق.`],
  /* Review */
  [String.raw`There are ${count} findings, and a review holds ${count} comments\. Make one comment for each check instead\.`, m => `عدد الحالات المرصودة ${m[1]}، وتتسع المراجعة لعدد ${m[2]} ملاحظة. اكتب ملاحظة لكل فحص بدلًا من ذلك.`],
  [String.raw`This review would hold more than ${count} comments\. Make one comment for each check instead\.`, m => `ستحتوي هذه المراجعة على أكثر من ${m[1]} ملاحظة. اكتب ملاحظة لكل فحص بدلًا من ذلك.`],
  [String.raw`The last review has one comment for each (activity|check|finding)\. Make this one the same way before you carry the comments over\.`, m => `في المراجعة السابقة ملاحظة لكل ${m[1] === 'check' ? 'فحص' : 'نشاط'}. أعدّ هذه المراجعة بالطريقة نفسها قبل نقل الملاحظات.`],
  [String.raw`There is no comment (.+)\.`, m => `لا توجد ملاحظة برقم ${iso(m[1])}.`],
  [String.raw`Review code (.+) is not in your list of codes\.`, m => `رمز المراجعة ${iso(m[1])} غير موجود في قائمة الرموز.`],
  [String.raw`“(.+)” cannot be changed on a comment\.`, m => `لا يمكن تغيير «${named(m[1])}» في الملاحظة.`],
  [String.raw`(.+) must be text\.`, m => `يجب أن يكون حقل «${named(m[1])}» نصًا.`],
  [String.raw`(.+) is longer than ${count} characters\.`, m => `حقل «${named(m[1])}» أطول من ${m[2]} حرف.`],
  [String.raw`This review (file cannot be opened|cannot be saved): (.+)\.`, m => m[1] === 'cannot be saved' ? `تعذر حفظ هذه المراجعة. التفاصيل: ${iso(m[2])}.` : m[2] === 'it is not a saved review' ? 'تعذر فتح الملف، فهو ليس مراجعة محفوظة.' : m[2] === 'it was saved by a different version of this page' ? 'تعذر فتح الملف، فقد حُفظ من إصدار مختلف من هذه الصفحة.' : `تعذر فتح ملف المراجعة. التفاصيل: ${iso(m[2])}.`],
  [String.raw`(.+) cannot be empty\.`, m => `لا يمكن ترك حقل «${named(m[1])}» فارغًا.`],
  ['Raised in revision (.+)', m => `سُجلت في الإصدار ${iso(m[1])}`],
  [String.raw`(Observation|Impact|Action) edited \((English|Arabic)\)`, m => `عُدّل حقل «${NAMES[m[1]]}» (${m[2] === 'English' ? 'بالإنجليزية' : 'بالعربية'})`],
  ['Responsible party set to (.+)', m => `حُددت الجهة المسؤولة: ${iso(m[1])}`],
  ['(Contractor response|Internal notes) changed', m => `تغير حقل «${NAMES[m[1]]}»`],
  ['Due date set to (.+)', m => `حُدد الموعد: ${m[1]}`],
  ['Reopened: found again in (?:revision (.+)|this revision)', m => m[1] ? `أعيد فتحها: ظهرت مرة أخرى في الإصدار ${iso(m[1])}` : 'أعيد فتحها: ظهرت مرة أخرى في هذا الإصدار'],
  ['Rejected: (.+)', m => `استُبعدت: ${iso(m[1])}`],
  ['Status changed to (open|answered|closed|reopened)', m => `تغيرت الحالة إلى: ${STATE[m[1]]}`],
  ['Evidence changed from (.+) to (.+)', m => `تغير الدليل من ${iso(m[1])} إلى ${iso(m[2])}`]
].map(([pattern, say]) => [new RegExp(`^${pattern}$`, 's'), say]);

/* Null when there is no Arabic for this sentence. */
export function hear(text, T) {
  if (text === null || text === undefined) return text;
  const said = String(text);
  if (!/[A-Za-z]/.test(said)) return text;
  if (Object.hasOwn(EXACT, said)) return EXACT[said];
  if (Object.hasOwn(WORDS, said)) return WORDS[said];
  const known = T.reason(said, 'ar');
  if (known !== said) return known;
  /* An error on one comment starts with its reference. */
  const on = /^((?:SCH-)?[A-Z]{3}-\d+): (.+)$/s.exec(said);
  if (on) { const rest = hear(on[2], T); return rest === null ? null : `\u2068${on[1]}\u2069: ${rest}`; }
  for (const [pattern, say] of PATTERNS) { const m = pattern.exec(said); if (m) return say(m, T); }
  return null;
}

/* One side of a change. Names from the file stay as they are. */
export function changed(kind, text, T, constraints) {
  if (!text) return text;
  if (kind === 'duration' || kind === 'remaining' || kind === 'float') return time(text, T);
  if (kind === 'start' || kind === 'finish' || kind === 'milestone') return date(text, T);
  if (kind === 'critical') return text === 'Critical' ? 'حرج' : 'غير حرج';
  if (text === 'No name') return 'دون اسم';
  if (text === 'No WBS') return WORDS['No WBS'];
  if (text === 'Activity with no ID or name') return 'نشاط دون رمز أو اسم';
  if (kind === 'constraint') {
    if (text === 'None') return WORDS.None;
    return text.split('. ').map(part => {
      const hit = Object.entries(constraints).find(([, name]) => part === name || part.startsWith(name + ' '));
      return hit ? constraint(T.CONSTRAINT_AR[hit[0]], part === hit[1] ? '' : date(part.slice(hit[1].length + 1), T)) : part;
    }).join('، ');
  }
  if (kind === 'linkAdded' || kind === 'linkRemoved' || kind === 'linkChanged') {
    const m = /^(From|To) (.*): (FS|SS|FF|SF), (no lag|lag not readable|lag (.+))$/s.exec(text);
    if (!m) return text;
    const lag = m[4] === 'no lag' ? 'دون فترة تأخير' : m[4] === 'lag not readable' ? 'فترة التأخير غير مقروءة' : `فترة التأخير ${time(m[5], T)}`;
    return `${m[1] === 'From' ? 'من' : 'إلى'} ${iso(m[2])}: ${T.LINK_AR[m[3]]}، ${lag}`;
  }
  if (kind === 'calendar') {
    const m = /^(.*): ([A-Za-z, ]*), ([\d.,]+) hours? a day$/s.exec(text);
    return m ? `${iso(m[1])}: ${m[2].split(', ').map(day => DAY_NAMES[day.slice(0, 3)] ?? day).join('، ')}، ${plural(n(m[3]), 'hour')} في اليوم` : text;
  }
  return text;
}
