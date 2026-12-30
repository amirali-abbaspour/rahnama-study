-- Full initial curriculum and achievement catalog. Safe to re-run.
insert into public.subjects (name, slug) values ('فیزیک', 'physics'), ('ریاضی', 'math') on conflict (slug) do update set name = excluded.name;

do $$
declare
  v_subject_id uuid;
  v_chapter_id uuid;
begin
  select id into v_subject_id from public.subjects where slug = 'physics';
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'اندازه‌گیری (Measurement)', 1)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱-۱ واحدهای استاندارد بین‌المللی (SI)', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱-۲ استانداردهای طول، جرم و زمان', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱-۳ دقت و عدم قطعیت در اندازه‌گیری', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱-۴ تحلیل ابعادی', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'حرکت در امتداد یک خط راست (Motion Along a Straight Line)', 2)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۲-۱ موقعیت، جابه‌جایی و سرعت متوسط', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۲-۲ سرعت و تندی لحظه‌ای', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۲-۳ شتاب متوسط و لحظه‌ای', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۲-۴ شتاب ثابت (حرکت با شتاب یکنواخت)', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۲-۵ سقوط آزاد', 5)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'بردارها (Vectors)', 3)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۳-۱ بردارها و اعمال برداری', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۳-۲ بردارهای یکه و جمع برداری با مؤلفه‌ها', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۳-۳ ضرب برداری', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'حرکت در دو و سه بعد (Motion in Two and Three Dimensions)', 4)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۴-۱ حرکت در دو بعد', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۴-۲ حرکت پرتابه‌ای', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۴-۳ حرکت یکنواخت دایره‌ای', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۴-۴ شتاب مماسی و شعاعی', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'نیرو و حرکت – ۱ (Force and Motion – I)', 5)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۵-۱ قانون اول و دوم نیوتن', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۵-۲ اصطکاک', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۵-۳ نیروی گرانشی و وزن', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'نیرو و حرکت – ۲ (Force and Motion – II)', 6)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۶-۱ اصطکاک و خواص آن', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۶-۲ نیروهای مقاومت محیطی (پسار)', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۶-۳ حرکت دایره‌ای یکنواخت', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'انرژی جنبشی و کار (Kinetic Energy and Work)', 7)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۷-۱ کار انجام‌شده توسط نیروی ثابت', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۷-۲ کار و انرژی جنبشی', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۷-۳ کار انجام‌شده توسط نیروی گرانشی', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۷-۴ کار انجام‌شده توسط نیروی فنر', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'انرژی پتانسیل و پایستگی انرژی (Potential Energy and Conservation of Energy)', 8)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۸-۱ انرژی پتانسیل گرانشی', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۸-۲ پایستگی انرژی مکانیکی', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۸-۳ خواندن نمودار انرژی پتانسیل', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۸-۴ پایستگی انرژی در سیستم‌های ذره‌ای', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'مرکز جرم و تکانه خطی (Center of Mass and Linear Momentum)', 9)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۹-۱ مرکز جرم', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۹-۲ قانون دوم نیوتن برای یک سیستم ذرات', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۹-۳ تکانه خطی یک سیستم ذرات', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۹-۴ برخوردها (کشسان و ناکشسان)', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'دوران (Rotation)', 10)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۰-۱ متغیرهای دورانی', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۰-۲ چرخش با شتاب زاویه‌ای ثابت', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۰-۳ انرژی جنبشی دورانی و ممان اینرسی', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۰-۴ گشتاور', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'غلتش، گشتاور و تکانه زاویه‌ای (Rolling, Torque, and Angular Momentum)', 11)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۱-۱ غلتش اجسام صلب', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۱-۲ گشتاور و قانون دوم نیوتن برای دوران', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۱-۳ تکانه زاویه‌ای یک جسم صلب', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۱-۴ پایستگی تکانه زاویه‌ای', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'تعادل و کشسانی (Equilibrium and Elasticity)', 12)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۲-۱ تعادل استاتیکی', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۲-۲ کشسانی و مدول‌های الاستیک', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'گرانش (Gravitation)', 13)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۳-۱ قانون گرانش نیوتن', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۳-۲ گرانش در نزدیکی سطح زمین', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۳-۳ انرژی پتانسیل گرانشی', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۳-۴ سیارات و ماهواره‌ها: قوانین کپلر', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۳-۵ گرانش درون زمین', 5)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۳-۶ نسبیت و گرانش (اینشتین)', 6)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'شاره‌ها (Fluids)', 14)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۴-۱ شاره‌ها، چگالی و فشار', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۴-۲ اصل برنولی', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۴-۳ اصل ارشمیدس', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'نوسان‌ها (Oscillations)', 15)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۵-۱ حرکت هماهنگ ساده (SHM)', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۵-۲ قانون نیرو برای حرکت هماهنگ ساده', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۵-۳ آونگ‌ها', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۵-۴ حرکت دایره‌ای و نوسان', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'موج‌ها – ۱ (Waves – I)', 16)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۶-۱ موج‌های عرضی و طولی', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۶-۲ طول موج و فرکانس', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۶-۳ سرعت موج روی یک رشته', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۶-۴ انرژی و توان موج', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۶-۵ اصل برهم‌نهی امواج', 5)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۶-۶ فازورها', 6)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۶-۷ امواج ایستاده و تشدید', 7)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'موج‌ها – ۲ (Waves – II)', 17)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۷-۱ صوت و سرعت آن', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۷-۲ شدت و تراز صوت', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۷-۳ منابع صوت', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۷-۴ ضربان‌ها (Beats)', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۷-۵ اثر دوپلر', 5)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'دما، گرما و قانون اول ترمودینامیک (Temperature, Heat, and the First Law of Thermodynamics)', 18)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۸-۱ دما و تعادل گرمایی', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۸-۲ مقیاس‌های دما', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۸-۳ انبساط گرمایی', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۸-۴ گرما و ظرفیت گرمایی', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۸-۵ قانون اول ترمودینامیک', 5)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'نظریه جنبشی گازها (The Kinetic Theory of Gases)', 19)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۹-۱ گاز ایده‌آل', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۹-۲ فشار و دمای گاز', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۹-۳ توزیع سرعت‌های مولکولی', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۱۹-۴ کار و انرژی در فرایندهای گاز ایده‌آل', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'آنتروپی و قانون دوم ترمودینامیک (Entropy and the Second Law of Thermodynamics)', 20)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۲۰-۱ فرایندهای برگشت‌ناپذیر و آنتروپی', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۲۰-۲ قانون دوم ترمودینامیک', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۲۰-۳ ماشین‌های گرمایی و یخچال‌ها', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, '۲۰-۴ آنتروپی و احتمال', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  select id into v_subject_id from public.subjects where slug = 'math';
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'اعداد مختلط', 1)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'نمایش هندسی اعداد مختلط', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'ریشه‌های اعداد مختلط', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'دنباله‌ها', 2)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'دنباله‌ها و همگرایی', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'حد و پیوستگی', 3)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'حدود توابع', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'حد در بی‌نهایت و حدود نامتناهی', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'پیوستگی', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'مشتق', 4)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'خطوط مماس و شیب آن‌ها', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'مشتق', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'قواعد مشتق‌گیری', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'قاعده زنجیره‌ای', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'مشتق‌های توابع مثلثاتی', 5)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'مشتق‌های مراتب بالاتر', 6)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'مشتق‌گیری ضمنی', 7)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'پادمشتق‌ها و مسائل مقدار اولیه', 8)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'کاربرد مشتق', 5)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'تقریب خطی و کاربردها', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'مقادیر اکسترمم', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'قضیه مقدار میانگین و یکنواختی', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'شکل نمودار', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'قاعده لوپیتال', 5)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'رسم نمودار و مجانب‌ها', 6)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'بهینه‌سازی کاربردی', 7)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'روش نیوتن', 8)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'انتگرال نامعین', 6)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'انتگرال نامعین', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'انتگرال معین', 7)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'انتگرال معین', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'قضیه اساسی حساب، بخش اول', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'قضیه اساسی حساب، بخش دوم', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'کاربرد انتگرال معین', 8)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'حجم با برش – اجسام دوار', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'حجم‌های بیشتر با برش', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'جرم، گشتاور و مرکز جرم', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'مرکزوارها', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'کاربردها در کسب‌وکار، مالی و بوم‌شناسی', 5)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'احتمال', 6)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'سری‌ها', 9)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'سری‌های نامتناهی', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'آزمون‌های همگرایی برای سری‌های مثبت', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'همگرایی مطلق و شرطی', 3)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'تخمین مجموع یک سری', 4)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'سری‌های توانی', 5)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.chapters (subject_id, title, order_index) values (v_subject_id, 'مختصات قطبی', 10)
  on conflict (subject_id, order_index) do update set title = excluded.title returning id into v_chapter_id;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'مختصات قطبی و منحنی‌های قطبی', 1)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
  insert into public.topics (chapter_id, title, order_index) values (v_chapter_id, 'شیب، مساحت و طول قوس برای منحنی‌های قطبی', 2)
  on conflict (chapter_id, order_index) do update set title = excluded.title;
end $$;

insert into public.achievements (code, title, description, icon) values
  ('first_log', 'شروع مسیر', 'اولین ثبت مطالعه‌ات را انجام دادی.', 'leaf'),
  ('streak_7', 'هفت قدم پیگیر', 'هفت روز مطالعه ثبت کردی؛ نشان و ۵۰ امتیاز جایزه گرفتی.', 'flame'),
  ('questions_100', 'صد قدم کوچک', 'مجموع سؤال‌های ثبت‌شده‌ات به ۱۰۰ رسید.', 'puzzle'),
  ('physics_done', 'فیزیک به پایان رسید', 'همه مباحث فیزیک را تمام‌شده علامت زدی.', 'atom'),
  ('math_done', 'ریاضی به پایان رسید', 'همه مباحث ریاضی را تمام‌شده علامت زدی.', 'sigma')
on conflict (code) do update set title = excluded.title, description = excluded.description, icon = excluded.icon;
