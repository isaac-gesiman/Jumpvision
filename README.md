# JumpVision

**Cada salto, confirmado.**

Aplicativo fitness completo (PWA + Android via Capacitor) para **Pula Corda** (corda física) e **Pula Chinelo** (simulação sem corda), com contagem de saltos por visão computacional **100% local no dispositivo**, cronômetros independentes de tempo ativo/total, estimativa de calorias baseada em MET, histórico local e interface em português.

> Sem cadastro, sem login, sem backend, sem anúncios e sem envio de imagens ou estatísticas para servidores. Modelos, WebAssembly, OpenCV.js e fontes são empacotados no próprio app.

---

## Sumário

1. [Funcionalidades](#funcionalidades)
2. [Como a contagem funciona (e o que é real)](#como-a-contagem-funciona-e-o-que-é-real)
3. [Stack e estrutura](#stack-e-estrutura)
4. [Requisitos](#requisitos)
5. [Instalação e execução (web)](#instalação-e-execução-web)
6. [Modelos e assets locais](#modelos-e-assets-locais)
7. [Testes e build](#testes-e-build)
8. [Teste com câmera](#teste-com-câmera)
9. [Android: preparação e build](#android-preparação-e-build)
10. [Gerar o AAB e assinar para a Play Store](#gerar-o-aab-e-assinar-para-a-play-store)
11. [Versionamento](#versionamento)
12. [Testes em dispositivo físico](#testes-em-dispositivo-físico)
13. [Publicação na Google Play](#publicação-na-google-play)
14. [Privacidade e hospedagem da política](#privacidade-e-hospedagem-da-política)
15. [Limitações conhecidas](#limitações-conhecidas)
16. [Solução de problemas](#solução-de-problemas)

---

## Funcionalidades

- **Duas modalidades**
  - **Pula Corda** (`jump-rope`): mede a **elevação dos ombros em relação à postura real em pé** (folga do corpo em relação ao chão, normalizada pela escala do tronco) e a regularidade dos ciclos; a flexão dos joelhos **não** é usada como critério, e os pés não precisam sair do chão nem aparecer por completo — a evidência visual da corda é complementar e opcional.
  - **Pula Chinelo** (`shadow-rope`): exige **salto + movimento dos braços** (círculo 2D dos pulsos/braços ou abertura lateral dos braços) **+ movimento de abrir/fechar as pernas** no mesmo ciclo. Cada ciclo completo (abrir e fechar as pernas) conta **uma única vez**, no pouso com as pernas abertas; o voo de fechamento é ignorado em silêncio. Subir/descer o braço linearmente, pular sem abrir as pernas ou só mexer braços/pernas não gera repetição (e, se as pernas nunca abrem, o app sinaliza erro após 2 tentativas).
- **Calibração guiada** com consentimento explícito de câmera antes de pedir permissão, checagem de enquadramento (corpo inteiro, pés visíveis, iluminação, estabilidade) e linha de base individual em pé. Ao concluir a calibração, o treino **começa automaticamente** (a pessoa já está longe do celular). Também é possível **pular a calibração e começar agora**: o treino captura a linha de base sozinho assim que a pessoa fica parada por um instante.
- **Treino em tela cheia** com vídeo, overlay de esqueleto opcional, contador de saltos, sequência atual, tempo ativo, tempo total, kcal estimadas, cadência, estados de reconhecimento em tempo real, pausa manual, troca de câmera sem zerar dados, retomada e encerramento com confirmação. **Nenhum frame é gravado, salvo ou enviado:** a câmera serve só para reconhecer o corpo na memória e o stream é encerrado ao sair.
- **Cronômetros independentes baseados em timestamps** (nunca em `setInterval`):
  - **Total**: sempre avança até o encerramento, incluindo descanso, pausa manual, perda de rastreamento e erros.
  - **Ativo**: começa no **primeiro salto válido confirmado**, avança apenas em estado `ACTIVE`, pausa após 1,5 s sem saltos válidos (`RESTING`) e para em pausa manual/erro/perda de rastreamento.
- **Calorias somente pelo tempo ativo**:
  - `kcal/min = MET × 3,5 × kg ÷ 200`
  - `jump-rope`: 8,8–12,3 MET (Ainsworth et al., 2011 Compendium of Physical Activities — rope skipping, moderate/vigorous).
  - `shadow-rope`: 6,5–9,5 MET, **estimativa conservadora aproximada** (não existe categoria validada específica para pula chinelo).
  - O MET aplicado varia com a intensidade observada (cadência/regularidade) dentro da faixa da modalidade; o peso é obrigatório para estimar calorias.
- **Máquina de estados de reconhecimento** (`JUMPING`, `PREPARING`, `AIRBORNE`, `LANDING`, `STANDING`, `RESTING`, `INSUFFICIENT_ROPE_EVIDENCE`, `POSSIBLE_ERROR`, `IRREGULAR_MOVEMENT`, `OUT_OF_FRAME`) e **máquina de estados do treino** (`IDLE`, `READY`, `ACTIVE`, `RESTING`, `ERROR`, `TRACKING_LOST`, `MANUAL_PAUSE`, `FINISHED`).
- **Resultado detalhado**: saltos, tempo ativo/total, distribuição do tempo (ativo, descanso, pausa, preparação/rastreio), calorias, cadência média, maior sequência, qualidade do rastreamento e da calibração, exportação JSON.
- **Histórico local (IndexedDB)**: gráfico de minutos ativos por dia (Recharts, separando Pula Corda e Pula Chinelo), filtros por modalidade e período (7/30/90 dias/tudo), agregados reais, exclusão individual, limpeza total e exportação JSON.
- **Perfil (localStorage)**: nome/apelido, peso (obrigatório para calorias), idade e altura opcionais; estatísticas agregadas; exportação e exclusão.
- **Ajustes**: câmera frontal/traseira, qualidade (padrão Desempenho 640×480 a 30 fps), FPS de análise (padrão 30 fps), esqueleto, espelhamento, detecção de mãos opcional (desligada por padrão), vibração, detalhes técnicos, movimento reduzido, OpenCV.js opcional, status honesto das tecnologias, revogação de consentimento, reset.
- **Privacidade**: página no app (`/privacy`) e página pública estática (`public/privacy.html`) em português, com direitos LGPD, retenção, exclusão e contato.
- **Acessibilidade e UX**: mobile-first, tema escuro navy/graphite + lime, fontes Space Grotesk / Inter / JetBrains Mono empacotadas, respeito a `prefers-reduced-motion`, rótulos ARIA, áreas seguras (safe-area) para notch e barras do sistema.
- **Capacitor Android**: status bar, splash screen, vibração nativa, botão voltar interceptado durante treino, permissão de câmera declarada e solicitada apenas em tempo de execução no primeiro `getUserMedia`.

---

## Como a contagem funciona (e o que é real)

O JumpVision **não usa um modelo de IA treinado para contar saltos**. A contagem é feita por um **motor biomecânico temporal transparente e testável**, alimentado por landmarks reais:

1. **MediaPipe Pose Landmarker (lite, float16)** estima 33 pontos corporais por frame (GPU com fallback para CPU), processando o frame mais recente via `requestVideoFrameCallback` a até 30 fps.
2. **MediaPipe Hand Landmarker** é **opcional** (Ajustes → "Detectar mãos", desligado por padrão, só no Pula Chinelo). O rastreio dos braços/pulsos usa os próprios pontos do Pose, então o app fica bem mais leve sem ele.
3. **`src/vision/features.ts`** extrai características normalizadas pela escala corporal e aplica um **filtro adaptativo de baixa latência** (~0,78–0,98 de resposta por frame, em vez do antigo ~0,29 que adicionava 2–3 frames de atraso): parado suaviza, em movimento rápido acompanha o corpo quase sem atraso.
4. **`src/engine/jump-counter.ts`** (`JumpCycleDetector`) identifica ciclos de salto com linha de base calibrada, confirmação de decolagem, tempo mínimo/máximo no ar, retorno ao solo e bloqueio de re-disparo após saltos anormais (`awaitingGround`). A decisão usa a **subida dos ombros em relação à postura real em pé** (aprendida de forma robusta, ignorando agachamentos e aterrissagens), normalizada pela escala do tronco da calibração; o ângulo dos joelhos não entra na contagem nem na qualidade, e os pés podem ficar fora do quadro. Antes do primeiro salto, a linha de base é capturada automaticamente ao ficar parado por ~0,5 s (janela de 650 ms com pouca variação de ombros, quadril, pés e escala). A confirmação ocorre no primeiro frame de chão após o pouso (~33 ms a 30 fps) e os limiares aceitam pulos rápidos/baixos, além de um frame perdido sem zerar o ciclo. Andar em direção à câmera (escala do tronco crescendo > 35%) e voos longos não são contados.
5. **`src/engine/arm-analyzer.ts`** mede circularidade real do punho/braço em janela curta (~1 s, mínimo 180 ms), com exigência de variação em **dois eixos** para o gesto de corda, e também mede a **abertura lateral dos braços** (mãos afastando/aproximando do tronco). **`src/engine/leg-analyzer.ts`** mede a distância entre os pés (abrir/fechar as pernas) suavizada na mesma janela curta, informando a amplitude (`range`) e a **posição** atual dentro da janela (fechada ↔ aberta). No Pula Chinelo o classificador confere, nesta ordem: amplitude das pernas (se nunca abrem → erro `leg-evidence`), posição aberta no pouso (posição baixa = metade de fechamento, ignorada em silêncio) e evidência dos braços (se falhar → erro `arm-evidence`).
6. **`src/engine/state-machine.ts`** aplica regras de sequência (saltos consecutivos plausíveis, tempo de permanência, recuperação) e produz os estados internos de reconhecimento.
7. **`src/engine/workout-session.ts`** orquestra timeline, estados do treino, contagem, calorias e snapshot imutável para a UI. O contador é publicado no mesmo frame em que o salto é confirmado.

> **Privacidade da câmera:** o app não usa `MediaRecorder`, não tira fotos/prints, não grava arquivos e não envia frames. O vídeo é só a pré-visualização ao vivo do stream; os pixels são analisados em memória (Pose/OpenCV opcional) e descartados no frame seguinte. O histórico salvo contém apenas números do treino (saltos, tempos, calorias estimadas).

**Componentes opcionais / scaffolds — status honesto:**

| Componente | Arquivo | Status real |
|---|---|---|
| Classificador temporal TF.js (GRU) | `src/vision/classification/temporal-model.ts` | **Scaffold não treinado.** Exige ≥20 sequências válidas e ≥20 inválidas para treinar; não é chamado automaticamente e **não influencia a contagem**. `getTemporalModelInfo()` reporta "Não treinado" até existir modelo/metadados. |
| OpenCV.js 4.10.0 | `src/vision/opencv/opencv-motion.ts` | Análise complementar de movimento por diferença de quadros; **desativado por padrão**, carregado sob demanda (~10 MB) quando ativado em Ajustes. Não altera a contagem. |
| Detecção de corda (YOLO/ONNX) | `src/vision/detection/rope-detector.ts` | Interface `RopeEvidenceProvider` com `UnavailableRopeDetector` como padrão. **Nenhum modelo YOLO/ONNX está embutido.** |
| Dataset de sequências | `src/vision/classification/sequence-dataset.ts` | Armazenamento local opcional para futura coleta explícita de vetores (sem imagens). |

Essa separação é intencional: o que conta saltos é determinístico, auditável e coberto por testes; os scaffolds ficam prontos para evolução futura sem simular recursos que ainda não existem.

---

## Stack e estrutura

- **React 19 + Vite 8 + TypeScript 5.9**
- **Tailwind CSS 3** (tema customizado em `tailwind.config.js` e `src/index.css`)
- **Framer Motion**, **Recharts**, **Lucide React**, **React Router 7**, **clsx**
- **MediaPipe Tasks Vision** (`@mediapipe/tasks-vision`), **TensorFlow.js**, **OpenCV.js** (vendorizado)
- **idb** (IndexedDB), **localStorage** (perfil/ajustes)
- **Capacitor 9** (`@capacitor/core`, `android`, `app`, `haptics`, `splash-screen`, `status-bar`)
- **Vitest 5** (65 testes unitários do motor)

```
JumpVision/
├─ public/
│  ├─ models/                  # pose_landmarker_lite.task, hand_landmarker.task
│  ├─ wasm/                    # runtime MediaPipe local
│  ├─ vendor/opencv.js         # OpenCV.js 4.10.0 local (lazy)
│  ├─ icons/                   # PNGs gerados (PWA/Android)
│  ├─ privacy.html             # Política de Privacidade estática (pública)
│  ├─ _redirects               # Fallback SPA (Netlify/Cloudflare Pages)
│  ├─ manifest.webmanifest
│  └─ favicon.svg
├─ scripts/
│  ├─ fetch-models.mjs         # (re)baixa modelos oficiais do MediaPipe
│  ├─ copy-mediapipe.mjs       # copia WASM do node_modules para public/wasm
│  └─ generate-icons.mjs       # gera ícones PNG e splash sem dependências
├─ src/
│  ├─ engine/                  # timeline, calorias, contador, braços, classificador, sessão, estatísticas
│  │  └─ __tests__/            # 8 arquivos, 65 testes
│  ├─ vision/                  # features, calibração, pose, mãos, OpenCV, classificador temporal, corda
│  ├─ services/                # câmera (ciclo de vida/erros), casca nativa
│  ├─ hooks/                   # useCamera, useCalibration, useVisionEngine, useWorkout, useWakeLock
│  ├─ storage/                 # perfil, ajustes, repositório IndexedDB
│  ├─ state/AppProviders.tsx   # contexto global
│  ├─ pages/                   # Home, Setup, Workout, Result, History, Profile, Settings, Privacy, NotFound
│  ├─ components/              # AppLayout, Brand, ExerciseArt, ui
│  ├─ constants/app.ts         # metadados, MET, contato/data da política
│  └─ types/
├─ android/                    # projeto Android gerado pelo Capacitor e configurado
├─ capacitor.config.ts
├─ package.json
└─ README.md
```

Rotas: `/`, `/setup/:mode`, `/workout/:mode`, `/result/:id`, `/history`, `/profile`, `/settings`, `/privacy`, `*` (404).

---

## Requisitos

- **Node.js 20+** (desenvolvido/testado com Node 26) e npm.
- Navegador moderno com WebGL/WebAssembly (Chrome/Edge recomendados; Safari iOS 16+).
- Para Android:
  - **Android Studio** recente (compatível com AGP 9.4 / Gradle 9.8 / compileSdk 37) **ou** Android SDK Command-line Tools + Gradle wrapper.
  - **JDK 21** (exigido pelo Capacitor 9 / AGP 9).
  - `ANDROID_HOME` ou `android/local.properties` apontando para o SDK.
  - Para publicar: conta de desenvolvedor Google Play (US$ 25, uma vez) e Play Console.

> **Estado deste ambiente de desenvolvimento:** o projeto web, os testes e o scaffold Android foram gerados e verificados; **JDK, Android SDK e Android Studio não estavam instalados**, portanto o build Gradle/APK/AAB **não foi executado aqui**. O projeto Android já está configurado (manifest, permissões, ícones, splash, tema, assinatura condicional) e pronto para `cap sync` + build em uma máquina com as ferramentas.

---

## Instalação e execução (web)

```powershell
cd JumpVision
npm install          # instala dependências e copia o WASM do MediaPipe (postinstall)
npm run dev          # http://localhost:5173
```

Scripts disponíveis:

| Script | O que faz |
|---|---|
| `npm run dev` | Servidor Vite em `0.0.0.0:5173` (acessível por celular na mesma rede). |
| `npm run build` | `tsc -b` + build de produção em `dist/`. |
| `npm run preview` | Serve `dist/` localmente. |
| `npm run typecheck` | Checagem TypeScript sem emitir. |
| `npm run test` / `npm run test:run` | Vitest em modo watch / execução única. |
| `npm run fetch:models` | Baixa os modelos oficiais do MediaPipe para `public/models` (se ausentes). |
| `npm run copy:wasm` | Copia o runtime WASM do `node_modules` para `public/wasm`. |
| `npm run icons` | Gera ícones PNG/splash em `public/icons` e, se `android/` existir, nos mipmaps. |
| `npm run cap:sync` | `build` + `cap sync android`. |
| `npm run cap:open` | Abre o projeto Android no Android Studio. |
| `npm run android:debug` | `cap:sync` + `gradlew assembleDebug` (gera APK de debug). |
| `npm run android:bundle` | `cap:sync` + `gradlew bundleRelease` (gera AAB de release). |

> No Windows, se o PowerShell bloquear `npm.ps1`, use `npm.cmd` / `npx.cmd`.

---

## Modelos e assets locais

Todos os assets de visão computacional são servidos pelo próprio app (sem CDN):

| Asset | Origem | Tamanho aprox. |
|---|---|---|
| `public/models/pose_landmarker_lite.task` | MediaPipe Pose Landmarker Lite float16 | 5,8 MB |
| `public/models/hand_landmarker.task` | MediaPipe Hand Landmarker float16 | 7,8 MB |
| `public/wasm/vision_wasm_*` | `@mediapipe/tasks-vision/wasm` | 2 × ~15 MB + JS |
| `public/vendor/opencv.js` | OpenCV.js 4.10.0 | ~10 MB (lazy) |

- Para rebaixar/reparar os modelos: `npm run fetch:models` (verifica tamanho mínimo e baixa apenas o que faltar das URLs oficiais do Google Storage).
- O carregamento usa `import.meta.env.BASE_URL` (`src/vision/model-assets.ts`), funcionando tanto na raiz quanto em subcaminhos.
- **No Android**, `cap sync` copia `dist/` (incluindo `models`, `wasm`, `vendor`, `icons`, `privacy.html`) para `android/app/src/main/assets/public/`. O primeiro carregamento dos modelos é local, sem rede.
- **OpenCV.js**: só é baixado do pacote quando o usuário ativa "OpenCV.js – análise de movimento" nos Ajustes; usa `public/vendor/opencv.js` e é complementar (não entra na contagem).

---

## Testes e build

```powershell
npm run typecheck
npm run test:run     # 8 arquivos, 65 testes
npm run build        # gera dist/
```

Cobertura atual do motor (`src/engine/__tests__/`):

- `timeline.test.ts` — tempo total vs. ativo, limites de passo ativo (1200 ms), pausas, descanso, rastreio perdido, encerramento.
- `calories.test.ts` — fórmula MET, kcal somente em tempo ativo, faixas por modalidade, intensidade.
- `jump-counter.test.ts` — confirmação de saltos, rejeição de saltos longos/curtos, bloqueio `awaitingGround`, linha de base.
- `arm-analyzer.test.ts` — circularidade 2D do punho, rejeição de movimento linear, escala por `axisRatio`.
- `classifier.test.ts` — estados de reconhecimento, out-of-frame, movimento irregular, evidência de corda.
- `state-machine.test.ts` — transições válidas/inválidas dos estados do treino.
- `workout-session.test.ts` — integração timeline + estados + contador + calorias + snapshot/salvamento.
- `statistics.test.ts` — agregados, filtros, série diária, dias ativos, quebra por modalidade.

---

## Teste com câmera

### No navegador (desktop)

1. `npm run dev` e abra `http://localhost:5173`.
2. Escolha **Pula Corda** ou **Pula Chinelo** → preencha o peso → marque o consentimento e toque em **Permitir câmera e calibrar**.
3. Permita o acesso à câmera quando o navegador pedir.
4. **Enquadramento**: corpo inteiro visível, pés dentro do quadro, câmera na altura do quadril/peito a ~2–3 m, boa iluminação frontal e espaço vertical para pular.
5. Fique parado até a barra de calibração completar (linha de base em pé). O treino inicia sozinho após ~1 s (ou toque em **Iniciar treino** para começar na hora).
6. Alternativa: toque em **Pular calibração e começar agora** (no Setup ou durante a calibração). O treino abre na hora e mostra "Fique em pé por um instante para calibrar"; a linha de base é capturada automaticamente em ~0,5 s parado. O tempo ativo só começa após o **primeiro salto confirmado**.
7. Teste pausa/retomada, troca de câmera (frontal/traseira), alternância do esqueleto, encerramento e o resultado.

### No celular pela rede local

`getUserMedia` exige **contexto seguro** (HTTPS ou `localhost`). Em `http://192.168.x.x:5173` o navegador móvel tende a bloquear a câmera. Opções:

- Use um túnel HTTPS (ex.: `cloudflared tunnel --url http://localhost:5173` ou `ngrok http 5173`) e abra a URL HTTPS no celular; ou
- Instale o APK de debug no aparelho (`npm run android:debug`), onde o WebView do Capacitor serve os arquivos em `https://localhost` (origem segura).

### Sem câmera disponível

- A tela de Setup mostra erro tratado ("Não foi possível acessar a câmera") com opções de tentar novamente ou voltar; nenhum dado é perdido.
- No treino, erros de câmera são refletidos em `ERROR` (cronômetro total continua, ativo para) e recuperados automaticamente ao voltar do segundo plano.
- Para desenvolver sem câmera física no Chrome, você pode usar um dispositivo de vídeo virtual (OBS Virtual Camera, ManyCam) ou o seletor de dispositivo do próprio sistema.

### Dicas de reconhecimento

- **Pula Corda**: saltos baixos e regulares; a corda não precisa ser detectada (não há modelo de corda embutido).
- **Pula Chinelo**: mova os braços (girando punhos/braços como corda ou abrindo/fechando lateralmente) e **abra e feche as pernas** junto com os saltos. Apenas subir e descer o braço linearmente, pular sem mexer os braços, pular com as pernas paradas ou só mexer braços/pernas sem saltar são rejeitados.
- Se o corpo sair do quadro, o treino entra em `TRACKING_LOST`/`OUT_OF_FRAME` e o tempo ativo para; o total continua.
- Use roupas que contrastem com o fundo e evite contraluz.

---

## Android: preparação e build

O projeto Android já foi adicionado em `android/` e configurado:

- `applicationId` / `namespace`: `app.jumpvision.mobile`
- `versionCode 1`, `versionName "1.0.0"` em `android/app/build.gradle`
- `minSdk 26` (Android 8.0), `compileSdk 37`, `targetSdk 37` (Android 15+) — veja `android/variables.gradle`
- `AndroidManifest.xml`:
  - `CAMERA` (única permissão sensível; solicitada em runtime pelo `BridgeWebChromeClient` do Capacitor apenas quando o WebView chama `getUserMedia`, ou seja, depois do consentimento na tela de Setup).
  - `INTERNET` (herdada do template Capacitor; o app não faz requisições de rede).
  - Câmera declarada como **não obrigatória** (`android.hardware.camera.any required=false`), permitindo instalação em aparelhos sem câmera (histórico/perfil continuam funcionando).
  - `allowBackup=false` + `data_extraction_rules.xml` excluindo backups em nuvem/transferência (dados de saúde/fitness ficam só no aparelho).
  - `usesCleartextTraffic=false`, `screenOrientation="fullSensor"` (retrato e paisagem suportados pelo layout).
- Tema escuro (`styles.xml`, `colors.xml`), splash `#040609` com símbolo do app, ícones adaptativos e mipmaps gerados por `npm run icons`.
- Sem `RECORD_AUDIO`, localização, contatos, armazenamento externo ou SDKs de anúncios/analytics.

Fluxo típico em uma máquina com Android Studio/JDK 21:

```powershell
npm install
npm run cap:sync        # build web + copia para android/
npm run cap:open        # abre no Android Studio (Sync Gradle → Run ▶)
# ou, direto pelo Gradle:
npm run android:debug   # gera android/app/build/outputs/apk/debug/app-debug.apk
```

Se o Gradle reclamar de `ANDROID_HOME`, crie `android/local.properties`:

```properties
sdk.dir=C\:\\Users\\SEU_USUARIO\\AppData\\Local\\Android\\Sdk
```

(ou defina a variável de ambiente `ANDROID_HOME`).

Ao alterar código web, rode `npm run cap:sync` antes de gerar o APK/AAB. Ao alterar ícones, rode `npm run icons` (ele atualiza `public/icons` e, com `android/` presente, os mipmaps e `drawable/splash.png`).

---

## Gerar o AAB e assinar para a Play Store

A Play Store exige um **Android App Bundle (.aab) assinado** com sua **upload key**. O Gradle deste projeto já lê a assinatura de `android/keystore.properties` quando o arquivo existe.

### 1. Criar a chave de upload (uma única vez, guarde com muito cuidado)

```powershell
keytool -genkeypair -v -keystore jumpvision-upload.jks -alias jumpvision-upload -keyalg RSA -keysize 2048 -validity 10000
```

- `keytool` vem com o JDK 21. Escolha uma senha forte e **não perca** o `.jks` nem as senhas: sem a upload key você não consegue publicar atualizações (a não ser que use o fluxo de redefinição de chave do Play Console, que leva dias).
- Guarde o `.jks` fora do repositório/backup comum e **nunca** faça commit dele nem de `android/keystore.properties` (ambos já estão no `.gitignore`).

### 2. Configurar a assinatura

```powershell
Copy-Item android/keystore.properties.example android/keystore.properties
notepad android/keystore.properties
```

```properties
storeFile=../../jumpvision-upload.jks
storePassword=SUA_SENHA
keyAlias=jumpvision-upload
keyPassword=SUA_SENHA
```

`storeFile` é relativo a `android/app` (ou use caminho absoluto).

### 3. Gerar o bundle

```powershell
npm run android:bundle
# equivalente a: npm run cap:sync && cd android && gradlew.bat bundleRelease
```

Saída: `android/app/build/outputs/bundle/release/app-release.aab`.

Sem `keystore.properties`, o Gradle gera um AAB **não assinado** — útil para inspeção, mas **não aceito** pela Play Store (o Play Console também aceita upload de `.aab` assinado por chave própria e gerencia a assinatura do app via Play App Signing, que é o padrão recomendado).

O `build.gradle` de release já habilita `minifyEnabled` + `shrinkResources` com as regras padrão do Android (`proguard-android-optimize.txt`); o app é 100% WebView/Capacitor e não usa reflection própria.

### 4. Verificar o AAB

```powershell
keytool -printcert -jarfile android/app/build/outputs/bundle/release/app-release.aab
# ou
jarsigner -verify -verbose -certs android/app/build/outputs/bundle/release/app-release.aab
```

### 5. Play App Signing

- No primeiro upload, aceite o **Play App Signing** (recomendado): o Google gerencia a chave de assinatura do app e você usa a upload key acima para assinar envios.
- Guarde impressão digital SHA-256 da upload key e senhas em local seguro.

---

## Versionamento

Ao publicar uma nova versão, atualize de forma consistente:

1. `android/app/build.gradle` → `versionCode` (inteiro **sempre crescente**, ex.: 2, 3, 4...) e `versionName` (ex.: `"1.0.1"`).
2. `package.json` → `"version"`.
3. `src/constants/app.ts` → `APP_VERSION` (usado no rodapé/ajustes e gravado nos registros do histórico).
4. `README.md` (opcional: changelog).
5. Rode `npm run test:run`, `npm run cap:sync`, `npm run icons` (se ícones mudarem) e gere o novo AAB.

---

## Testes em dispositivo físico

Checklist mínimo antes de enviar para a Play Store (teste em pelo menos um Android 8–10 e um Android 13+):

**Permissão e câmera**
- [ ] Primeiro acesso: consentimento aparece antes do prompt do sistema; negar permissão mostra erro tratado e permite tentar de novo.
- [ ] Conceder permissão após negativa (ou liberar nos ajustes do sistema) e calibrar.
- [ ] Ao completar a calibração, o treino inicia automaticamente sem precisar tocar no celular; o botão "Iniciar treino" continua funcionando.
- [ ] "Pular calibração e começar agora" (no Setup e durante a calibração) abre o treino, calibra sozinho ao ficar parado e passa a contar saltos.
- [ ] Trocar câmera frontal/traseira durante calibração e durante o treino **sem zerar** saltos/tempos/calorias (a calibração automática recaptura a linha de base).
- [ ] Câmera traseira vs. frontal: orientação, espelhamento e overlay de esqueleto alinhados.
- [ ] Girar o aparelho (retrato/paisagem) durante treino: layout se adapta, dados preservados.
- [ ] Home/back/recente (app em segundo plano) durante treino: câmera é interrompida, estado vira `ERROR`, total continua; ao voltar, câmera é retomada e o treino recupera.
- [ ] Sair do treino (encerrar ou descartar): notificação/indicador de câmera do sistema some (stream encerrado).

**Contagem e tempos**
- [ ] Pula Corda: 20 saltos reais contam de forma próxima; ficar parado não conta; sair do quadro para o tempo ativo (`TRACKING_LOST`) e o total continua.
- [ ] Pula Chinelo: girar/abrir braços + abrir e fechar as pernas + saltar conta uma vez por ciclo (no pouso com as pernas abertas), ignorando em silêncio o voo de fechamento; só subir/descer braços, pular sem abrir as pernas ou só mexer braços/pernas não conta.
- [ ] Pula Corda: agachar/estender os joelhos sem sair do chão não conta; pulos baixos (mesmo com os pés na borda ou fora do quadro) contam pela subida dos ombros.
- [ ] Pausa manual: ativo e kcal param, total continua; retomar volta ao estado pronto.
- [ ] Descanso: após ~1,5 s sem saltos o ativo para e volta ao reiniciar.
- [ ] Calorias só mudam quando o tempo ativo aumenta e usam o peso do perfil.
- [ ] Encerrar com 0 saltos mostra aviso; descartar não salva; encerrar e salvar gera resultado e registro no histórico.

**Persistência e navegação**
- [ ] Fechar e reabrir o app: perfil, ajustes e histórico persistem.
- [ ] Histórico: gráfico, filtros, exclusão individual, limpar tudo, exportar JSON.
- [ ] Perfil: validação de peso (20–400 kg), exportar, apagar perfil/histórico.
- [ ] Ajustes: todas as opções persistem; OpenCV ligado não trava em aparelho modesto; "Revogar consentimento" volta a pedir consentimento.
- [ ] Links da Política de Privacidade abrem a página interna e a pública.
- [ ] Botão físico "Voltar" no Android durante o treino abre o diálogo de encerramento (não descarta sem confirmação).
- [ ] Vibração (haptics) ocorre a cada salto confirmado quando ativada.

**Desempenho e estabilidade**
- [ ] FPS razoável em aparelho intermediário (padrão 30 fps; se o aparelho aquecer ou cair abaixo de ~20 fps, use qualidade "Desempenho" e 24 fps; "Detectar mãos" fica desligado por padrão).
- [ ] Esqueleto acompanha o movimento sem atraso perceptível e o contador sobe logo após o pouso em pulos rápidos.
- [ ] Nenhum vídeo/arquivo é criado pelo app durante a câmera (só a pré-visualização ao vivo; verifique o armazenamento do aparelho).
- [ ] Sessão de 10–15 minutos sem travamentos, vazamento de memória aparente ou superaquecimento excessivo.
- [ ] Sem crashes no Android vitals após uso típico.

---

## Publicação na Google Play

1. **Criar o app no Play Console** (nome JumpVision, idioma padrão Português (Brasil), categoria Saúde e fitness / Exercício, grátis).
2. **Ficha da loja**:
   - Ícone de alta resolução **512×512 PNG** → use `public/icons/icon-512.png`.
   - Gráfico de destaque **1024×500** (crie a partir da identidade navy + lime).
   - Pelo menos 2 capturas de tela de telefone (recomendado 4–8): Home, Setup/calibração, Treino em andamento, Resultado, Histórico.
   - Descrição curta (até 80 caracteres): ex. *"Pule corda e pula chinelo com contagem por visão computacional no seu aparelho."*
   - Descrição completa: destaque que o processamento é 100% local, sem cadastro, com tempo ativo separado do total, calorias estimadas por MET e avisos de saúde.
3. **Política de Privacidade**: informe a URL HTTPS pública onde `public/privacy.html` estiver hospedado (veja abaixo).
4. **Segurança dos dados (Data Safety)** — respostas coerentes com o app:
   - Coleta ou compartilha dados? **Não** (não há servidor; nada sai do dispositivo).
   - Dados armazenados localmente e não coletados: perfil (peso/idade/altura/nome), histórico de treinos, ajustes, câmera processada apenas em tempo real.
   - Dados criptografados em trânsito: não se aplica (não há trânsito).
   - Forma de exclusão: o usuário apaga tudo dentro do app (Perfil/Ajustes/Histórico) ou desinstalando.
5. **Classificação de conteúdo**: responda o questionário (app de fitness, sem conteúdo sensível; provavelmente Livre).
6. **Público-alvo**: maiores de 13 anos (o app não é direcionado a crianças; ver política).
7. **Anúncios**: não contém anúncios.
8. **App de saúde**: o app é bem-estar/fitness, **não** dispositivo médico. Na ficha e no app deixe claro que as calorias são estimativas e que o app não diagnostica/trata. Verifique as políticas vigentes do Play para "Health apps" — se declarar recursos de saúde, mantenha as declarações honestas (o app não faz medições clínicas).
9. **Teste interno/fechado** (recomendado; obrigatório para contas pessoais novas: 12 testadores por 14 dias contínuos antes de produção, conforme regra vigente do Google).
10. **Enviar o AAB** em Produção (ou teste fechado) → revisão → lançamento.

Documentos úteis: [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469), [Política de Privacidade obrigatória](https://support.google.com/googleplay/android-developer/answer/9859455), [App bundles](https://developer.android.com/guide/app-bundle).

---

## Privacidade e hospedagem da política

- **No app**: rota `/privacy` (`src/pages/PrivacyPage.tsx`), em português, com o mesmo conteúdo da versão pública.
- **Página pública estática**: `public/privacy.html` (HTML/CSS autocontido, sem dependências externas). Após `npm run build`, ela é copiada para `dist/privacy.html` e empacotada no APK/AAB.
- **Hospedagem HTTPS** (escolha uma):
  - **Firebase Hosting — já publicado e configurado**:
    - Projeto Firebase: **`jumpvision-app`** (arquivo `.firebaserc` com alias `default`).
    - App (PWA): **https://jumpvision-app.web.app** (e `https://jumpvision-app.firebaseapp.com`).
    - Política de Privacidade pública (URL para o Play Console): **https://jumpvision-app.web.app/privacy.html**.
    - O `firebase.json` publica `dist/`, faz o fallback de SPA (`** → /index.html`) e mantém `/privacy.html` como arquivo estático (arquivos existentes têm prioridade sobre rewrites), com cache longo para `/assets`, `/models`, `/wasm`, `/vendor` e cabeçalhos de segurança (`Permissions-Policy` libera apenas a câmera na própria origem).
    - Para republicar após qualquer alteração: `npm run hosting:deploy` (executa `npm run build` + `firebase deploy --only hosting`).
    - **Use apenas o Hosting.** Não ative Firestore, Authentication, Functions, Analytics ou App Check no projeto: o JumpVision não tem backend e essas ferramentas adicionariam SDKs/coleta incompatíveis com a promessa de privacidade (e com as respostas do Data Safety).
    - Domínio próprio pode ser adicionado em Hosting → Add custom domain (o certificado HTTPS é automático). Se mudar de domínio, atualize `PRIVACY_PUBLIC_URL` em `src/constants/app.ts` e republique.
    - Pré-visualização sem afetar produção: `firebase hosting:channel:deploy preview` (canal temporário com URL própria).
    - Se for recriar o projeto do zero: `firebase projects:create <id> --display-name "JumpVision"`, `firebase use --add` e `npm run hosting:deploy`.
    - Limites do plano Spark (gratuito) são folgados para este app: os maiores arquivos são os WASM do MediaPipe (~15 MB cada) e o OpenCV.js (~10 MB), bem abaixo do limite por arquivo do Firebase Hosting.
  - **Netlify / Cloudflare Pages**: publique a pasta `dist/` (o arquivo `public/_redirects` com `/* /index.html 200` garante o fallback de SPA; `/privacy.html` é servido como arquivo estático).
  - **Vercel / GitHub Pages**: publique `dist/`; configure fallback de SPA para `/index.html` e acesse `/privacy.html`.
  - Qualquer servidor estático com HTTPS.
- **Configuração atual**:
  - Contato do encarregado (DPO): **`isaac.rodmed@gmail.com`** (em `src/constants/app.ts` → `PRIVACY_CONTACT` e em `public/privacy.html`).
  - URL pública: **`https://jumpvision-app.web.app/privacy.html`** (`PRIVACY_PUBLIC_URL` em `src/constants/app.ts`). O botão "Abrir versão pública (HTTPS)" abre essa URL em nova aba/navegador externo.
- **Se mudar o e-mail, o domínio ou o texto**:
  1. Atualize `PRIVACY_CONTACT` / `PRIVACY_PUBLIC_URL` em `src/constants/app.ts` e o e-mail correspondente em `public/privacy.html`.
  2. Atualize a data de revisão em `PRIVACY_UPDATED_AT` e em `public/privacy.html`.
  3. Rode `npm run hosting:deploy` (web) e `npm run cap:sync` (Android) para republicar.
- No Play Console, informe a URL pública `https://jumpvision-app.web.app/privacy.html`.
- O app **não** faz chamadas de rede em produção (fontes, modelos, WASM, OpenCV e ícones são locais). A única requisição possível é o carregamento dos arquivos do próprio pacote.

---

## Limitações conhecidas

- **Contagem não é um modelo de ML treinado**: é um motor biomecânico temporal. Pode subcontar em saltos muito baixos, roupas largas, oclusão corporal, contraluz, câmera muito distante ou FPS muito baixo; e pode não reconhecer variações atípicas de estilo.
- **Detecção de corda** não está ativa (interface `RopeEvidenceProvider` disponível, sem modelo embutido). O estado `INSUFFICIENT_ROPE_EVIDENCE` existe na máquina de estados e é usado quando faltam evidências mínimas de movimento.
- **Classificador temporal TF.js** é scaffold não treinado e não altera a contagem.
- **OpenCV.js** é complementar e opcional; não influencia os saltos confirmados.
- **Calorias** são estimativas populacionais por MET × peso × tempo ativo; não substituem avaliação individual. Pula Chinelo usa faixa conservadora aproximada por falta de compêndio específico.
- **Sem câmera/reconhecimento**, o app continua funcional para perfil, histórico, ajustes e privacidade; não há modo "contagem manual".
- **Build Android** não foi compilado neste ambiente (sem JDK/SDK). O código Java é apenas o template do Capacitor (`MainActivity` com EdgeToEdge) e as configurações Gradle foram revisadas para AGP 9.4 / Gradle 9.8 / JDK 21.
- **Navegadores**: recursos de câmera e WebGL variam; recomendados Chrome/Edge no desktop e Chrome no Android. Em iOS, o suporte a WebGL/MediaPipe no WebView depende da versão do sistema (não é alvo desta entrega).

---

## Solução de problemas

- **"Permissão de câmera negada"**: libere a câmera nas configurações do navegador/app (ícone de cadeado → Câmera → Permitir) e toque em "Tentar novamente".
- **Câmera abre em preto/2×2**: outro app pode estar usando a câmera; feche-o. Em WebViews de teste, dispositivos virtuais podem reportar resolução 2×2.
- **Modelos não carregam**: rode `npm run fetch:models` e `npm run copy:wasm`, depois `npm run build`/`cap sync`. Verifique se `dist/models`, `dist/wasm` existem.
- **OpenCV não carrega**: confirme `public/vendor/opencv.js` (≈10 MB); o carregamento é lazy e pode falhar em aparelhos muito modestos — desative a opção nos Ajustes.
- **Gradle falha ao achar Java/SDK**: instale JDK 21, defina `JAVA_HOME` e `ANDROID_HOME` (ou `android/local.properties`). Rode `java -version` e `gradlew.bat --version` dentro de `android/`.
- **AAB rejeitado por assinatura**: verifique se `android/keystore.properties` existe, se os caminhos/senhas estão corretos e se `jarsigner -verify` confirma o bundle.
- **Fontes/ícones estranhos após mudanças**: rode `npm run icons` e `npm run cap:sync`.

---

© 2026 JumpVision. Aplicativo de acompanhamento fitness — não é dispositivo médico. Interrompa o exercício em caso de dor, tontura ou mal-estar.
