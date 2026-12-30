// Avatar catalog. Each avatar is an independent file under public/avatars/
// so a portrait can be replaced later without touching any component.
export interface AvatarOption {
  id: string;
  name: string;
  group: 'ایرانی' | 'خارجی';
  file: string;
}

export const AVATARS: AvatarOption[] = [
  { id: 'ir-tajan-jari', name: 'مجید تجن جاری', group: 'ایرانی', file: 'ir-tajan-jari.jpg' },
  { id: 'ir-shamqadari', name: 'سعید شمقدری', group: 'ایرانی', file: 'ir-shamqadari.jpg' },
  { id: 'ir-chamran', name: 'مصطفی چمران', group: 'ایرانی', file: 'ir-chamran.jpg' },
  { id: 'ir-faqihi', name: 'سید امیرحسین فقیهی', group: 'ایرانی', file: 'ir-faqihi.jpg' },
  { id: 'ir-poursharifi', name: 'بهروز پورشریفی', group: 'ایرانی', file: 'ir-poursharifi.jpg' },
  { id: 'ir-moztarzadeh', name: 'فتح‌الله مضطرزاده', group: 'ایرانی', file: 'ir-moztarzadeh.jpg' },
  { id: 'ir-yaqoubi', name: 'محمود یعقوبی', group: 'ایرانی', file: 'ir-yaqoubi.jpg' },
  { id: 'ir-badakhshan', name: 'سید امیر بدخشان', group: 'ایرانی', file: 'ir-badakhshan.jpg' },
  { id: 'ir-araqian', name: 'لیلا عراقیان', group: 'ایرانی', file: 'ir-araqian.jpg' },
  { id: 'ir-tehrani-moqaddam', name: 'حسن طهرانی مقدم', group: 'ایرانی', file: 'ir-tehrani-moqaddam.jpg' },
  { id: 'ir-khosravi-nikoo', name: 'محمدرضا خسروی نیکو', group: 'ایرانی', file: 'ir-khosravi-nikoo.jpg' },
  { id: 'ir-salimi-namin', name: 'محمدحسن سلیمی نمین', group: 'ایرانی', file: 'ir-salimi-namin.jpg' },
  { id: 'ir-hosseinpour', name: 'اردشیر حسین‌پور', group: 'ایرانی', file: 'ir-hosseinpour.jpg' },
  { id: 'tesla', name: 'نیکولا تسلا', group: 'خارجی', file: 'tesla.jpg' },
  { id: 'einstein', name: 'آلبرت اینشتین', group: 'خارجی', file: 'einstein.jpg' },
  { id: 'godel', name: 'کورت گودل', group: 'خارجی', file: 'godel.jpg' },
  { id: 'cantor', name: 'گئورگ کانتور', group: 'خارجی', file: 'cantor.jpg' },
  { id: 'oppenheimer', name: 'اوپنهایمر', group: 'خارجی', file: 'oppenheimer.jpg' },
  { id: 'curie', name: 'پیر کوری', group: 'خارجی', file: 'curie.jpg' },
  { id: 'heisenberg', name: 'هایزنبرگ', group: 'خارجی', file: 'heisenberg.jpg' },
  { id: 'schrodinger', name: 'شرودینگر', group: 'خارجی', file: 'schrodinger.jpg' },
  { id: 'bohr', name: 'نیلز بور', group: 'خارجی', file: 'bohr.jpg' },
  { id: 'planck', name: 'ماکس پلانک', group: 'خارجی', file: 'planck.jpg' },
];

export function findAvatar(id: string | null | undefined): AvatarOption | null {
  if (!id) return null;
  return AVATARS.find((avatar) => avatar.id === id) ?? null;
}

export function avatarUrl(avatar: AvatarOption): string {
  return `${import.meta.env.BASE_URL}avatars/${avatar.file}?v=2`;
}
