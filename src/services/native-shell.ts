import { Capacitor } from '@capacitor/core';

/**
 * Ajustes leves da casca nativa (Android/iOS). Executado apenas quando o app
 * roda dentro do Capacitor; no navegador é um no-op.
 */
export async function initNativeShell(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    const [{ StatusBar, Style }, { SplashScreen }] = await Promise.all([
      import('@capacitor/status-bar'),
      import('@capacitor/splash-screen'),
    ]);

    // O layout do app já reserva safe areas; a status bar fica transparente
    // com ícones claros sobre o fundo escuro.
    await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => undefined);
    await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
    await StatusBar.setBackgroundColor({ color: '#040609' }).catch(() => undefined);
    await SplashScreen.hide().catch(() => undefined);
  } catch (error) {
    console.warn('[JumpVision] Casca nativa parcialmente indisponível.', error);
  }
}
