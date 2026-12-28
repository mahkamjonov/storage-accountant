// Birinchi ekran ma'lumoti index.html'dagi skriptda, dastur yuklanmasdan oldin bitta so'rov bilan olinadi (`/api/boot`).
// Bu yerda javob egasiga topshiriladi. Do'kon yoki hisob boshqa bo'lib chiqsa yoki javob kelmasa — oddiy so'rov ketadi.
interface Boot {
  shop: string | null;
  account: string | null;
  parts: Promise<{ parts: [path: string, status: number, body: unknown][] } | null>;
  paths: string[];
}
declare global {
  interface Window {
    __boot?: Boot;
  }
}

/** Shuncha vaqtdan keyin javob eskirgan hisoblanadi. */
const FRESH_MS = 15_000;
/** Kirgan odamda belgi turadi: kirmaganga bekorga so'rov ketmasin. */
const SIGNED_KEY = 'ombor.in';

/** Shu brauzerda oxirgi marta kirilganmi: yangi mehmonga bosh sahifa server javobini kutmay ochiladi. */
export function wasSigned(): boolean {
  try {
    return localStorage.getItem(SIGNED_KEY) !== null;
  } catch {
    return false;
  }
}

export async function takeBoot(path: string, shop: string | null, account: string | null): Promise<Response | null> {
  const boot = typeof window === 'undefined' ? undefined : window.__boot;
  const i = boot?.paths.indexOf(path) ?? -1;
  if (!boot || i < 0) return null;
  // Har javob bir marta: keyingi yuklash doim serverdan.
  boot.paths.splice(i, 1);
  if (performance.now() > FRESH_MS) return null;
  const parts = (await boot.parts)?.parts;
  if (path !== '/auth/me' && !(boot.shop === shop && boot.account === account)) {
    // Do'kon hali tanlanmagan yoki eskirgan bo'lsa, serverning o'zi tanlagan — `/shops` javobida qaysi biri ekani bor.
    const shops = parts?.find(([p, status]) => p === '/shops' && status === 200)?.[2] as { current: string; account: { id: string } } | undefined;
    if (shops?.current !== shop || shops?.account.id !== (account ?? shops?.account.id)) return null;
  }
  const part = parts?.find(([p]) => p === path);
  return part ? new Response(JSON.stringify(part[2]), { status: part[1] }) : null;
}

export function markSigned(on: boolean): void {
  try {
    if (on) localStorage.setItem(SIGNED_KEY, '1');
    else localStorage.removeItem(SIGNED_KEY);
  } catch {
    // xotira yopiq: oddiy tartibda ochiladi
  }
}
