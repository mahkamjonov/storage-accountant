// Birinchi kirish: Uzum API kalitisiz ko'rsatadigan ma'lumot yo'q, shuning uchun ilova o'rniga shu bitta qadam chiqadi (`NeedKey`, App.tsx).
import { tr } from '../../../domain/i18n.ts';
import { Link, useNavigate } from 'react-router-dom';
import { USER_TEXT, UZUM_KEY_TEXT } from '../../../domain/index.ts';
import { Brand } from '../components/Brand.tsx';
import { LangPicker } from '../components/LangPicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { useSession } from '../session.tsx';
import { openAccount, useShop } from '../shop.tsx';
import { useUzumSync } from '../uzumSync.ts';
import { ConnectForm } from './Profile.tsx';

export function FirstKeyPage() {
  const { logout } = useSession();
  const { accounts, account, supply } = useShop();
  const navigate = useNavigate();
  const toast = useToast();
  const { sync } = useUzumSync();
  const others = accounts.filter((a) => a.id !== account);
  return (
    <main className="invite first-key">
      <div className="invite__card">
        <div className="first-key__top"><Brand height={32} /><LangPicker compact /></div>
        <h1 className="invite__title">{tr`Uzum do'koningizni ulang`}</h1>
        <p className="invite__lead">{tr`Tovar qoldig'i, sotuv va foyda Uzumdan shu kalit orqali olinadi. Bir marta kiritasiz.`}</p>
        <ConnectForm
          invalid={false}
          replacing={false}
          onConnected={(count) => {
            toast.show({ tone: 'ok', message: UZUM_KEY_TEXT.connected(count) });
            navigate('/mahsulotlar', { replace: true });
            void sync();
          }}
        />
        {others.map((a) => <button key={a.id} type="button" className="btn btn--secondary btn--block" onClick={() => openAccount(a.id)}>{tr`${a.name} hisobiga o'tish`}</button>)}
        <div className="first-key__foot">
          {supply && <Link to="/boglanish" className="text-link">{tr`Yordam kerakmi?`}</Link>}
          <button type="button" className="text-link" onClick={() => void logout().then(() => navigate('/kirish'))}>{USER_TEXT.logout}</button>
        </div>
      </div>
    </main>
  );
}
