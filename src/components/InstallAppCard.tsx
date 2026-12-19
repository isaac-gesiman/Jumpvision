import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Smartphone } from 'lucide-react';
import { Capacitor } from '@capacitor/core';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  );
}

export function InstallAppCard() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandalone());
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowInstructions(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (installed) {
    return (
      <div className="panel flex items-center justify-between gap-4 p-5 sm:p-6">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-lime/20 bg-lime/10 text-lime">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div>
            <p className="font-display text-base font-semibold text-white">
              JumpVision instalado
            </p>
            <p className="text-xs text-mist">
              Pronto para abrir direto da sua tela inicial.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowInstructions((current) => !current);
  };

  return (
    <section
      aria-label="Baixar o app JumpVision"
      className="panel overflow-hidden border-lime/20 bg-[linear-gradient(145deg,rgba(198,255,61,0.07),rgba(10,16,25,0.92)_52%)] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-lime/25 bg-lime/10 text-lime">
            <Smartphone className="h-5 w-5" />
          </span>
          <div>
            <p className="eyebrow mb-1 text-lime/80">APP NO DISPOSITIVO</p>
            <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
              Instale o JumpVision
            </h2>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-mist">
              Use em tela cheia direto do celular ou computador, com acesso rápido e processamento 100% local.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleInstallClick}
          className="btn-primary w-full shrink-0 sm:w-auto sm:min-w-[180px]"
        >
          <Download className="h-4 w-4" />
          Baixar app
        </button>
      </div>

      {showInstructions && (
        <div className="mt-4 rounded-2xl border border-white/[0.07] bg-ink-900/65 p-4 text-xs leading-relaxed text-mist">
          <p className="font-medium text-white">Como instalar neste navegador:</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            <li>
              <strong className="text-white/90">Android (Chrome):</strong> toque no menu (⋮) e selecione{' '}
              <span className="text-white/90">Instalar app</span> ou{' '}
              <span className="text-white/90">Adicionar à tela inicial</span>.
            </li>
            <li>
              <strong className="text-white/90">iPhone / iPad (Safari):</strong> toque em{' '}
              <span className="text-white/90">Compartilhar</span> e depois em{' '}
              <span className="text-white/90">Adicionar à Tela de Início</span>.
            </li>
            <li>
              <strong className="text-white/90">Computador (Chrome / Edge):</strong> clique no ícone de instalação na barra de endereços.
            </li>
          </ul>
        </div>
      )}
    </section>
  );
}
