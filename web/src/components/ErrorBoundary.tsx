import { tr } from '../../../domain/i18n.ts';
import { Component, type ReactNode } from 'react';
import { ErrorBox } from './ui.tsx';

/** Bitta sahifadagi kutilmagan xato butun saytni oq ekran qilib qo'ymasin. `resetKey` o'zgarsa (boshqa sahifa), qaytadan chiziladi. */
export class ErrorBoundary extends Component<{ resetKey?: string; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error(error);
  }

  override componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return <ErrorBox error={new Error(tr`Sahifani ochib bo'lmadi. Ma'lumotlaringiz joyida.`)} onRetry={() => window.location.reload()} />;
  }
}
