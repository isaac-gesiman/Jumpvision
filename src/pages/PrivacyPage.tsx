import {
  Baby,
  Camera,
  Check,
  Database,
  ExternalLink,
  FileText,
  HeartPulse,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  PageHeader,
  PrivacyBadge,
  PublicPrivacyLink,
} from '../components/ui';
import {
  APP_NAME,
  PRIVACY_CONTACT,
  PRIVACY_UPDATED_AT,
} from '../constants/app';

const DISCLOSURE_ITEMS = [
  {
    icon: Camera,
    title: 'Imagens da câmera',
    body: 'Os frames são processados em tempo real, na memória do aparelho, para estimar pontos do corpo e das mãos com MediaPipe. Nenhuma imagem ou vídeo é gravado, armazenado ou enviado. O stream é encerrado ao sair da calibração ou do treino.',
  },
  {
    icon: Smartphone,
    title: 'Perfil (localStorage)',
    body: 'Nome ou apelido, peso corporal (obrigatório para estimar calorias), idade e altura (opcionais). Ficam apenas neste dispositivo e são usados para saudação e cálculo de calorias.',
  },
  {
    icon: Database,
    title: 'Histórico de treinos (IndexedDB)',
    body: 'Modalidade, data de início e fim, pulos confirmados, tempos ativo/total/descanso/pausas, calorias estimadas, cadência, sequência máxima, MET médio e indicadores de qualidade. Usados para exibir resultados, histórico e gráficos.',
  },
  {
    icon: FileText,
    title: 'Ajustes (localStorage)',
    body: 'Preferências de câmera, esqueleto, vibração, taxa de análise, detalhes técnicos, OpenCV e a data do consentimento de câmera registrado no app.',
  },
  {
    icon: ShieldCheck,
    title: 'Dados opcionais de treinamento de modelo',
    body: 'Caso um recurso de calibração de modelo seja usado de forma explícita no futuro, apenas vetores numéricos de características (sem imagens) poderiam ser guardados localmente. Nada é coletado automaticamente hoje.',
  },
];

const RIGHTS = [
  'Acessar seus dados: use “Exportar dados” em Ajustes ou Perfil para baixar um JSON com perfil, ajustes e histórico.',
  'Corrigir dados: edite nome, peso, idade e altura na página Perfil.',
  'Excluir dados: apague treinos individualmente ou todo o histórico; apague o perfil em Perfil ou Ajustes; desinstalar o app remove tudo.',
  'Revogar a câmera: cancele a permissão nas configurações do sistema operacional ou do navegador. O app continua utilizável sem a câmera para histórico e perfil.',
  'Informações: fale com o encarregado pelo e-mail indicado abaixo.',
];

export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="PRIVACIDADE"
        title="Política de Privacidade"
        subtitle={`${APP_NAME} · Atualizada em ${PRIVACY_UPDATED_AT}`}
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <PrivacyBadge />
        <span className="chip">Sem cadastro</span>
        <span className="chip">Sem anúncios</span>
        <span className="chip">Sem envio de imagens</span>
      </div>

      <section className="relative mb-5 overflow-hidden rounded-[28px] border border-lime/20 bg-[linear-gradient(145deg,rgba(198,255,61,0.09),rgba(8,13,20,0.94)_52%)] p-5 sm:p-7">
        <div className="mb-3 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-lime/25 bg-lime/10 text-lime">
            <Lock className="h-4 w-4" />
          </span>
          <h2 className="font-display text-lg font-semibold text-white">
            Em resumo
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-white/80">
          O {APP_NAME} funciona inteiramente no seu dispositivo. A câmera é
          usada apenas para contar saltos em tempo real; as imagens não saem do
          aparelho, não são gravadas e não existe backend, login ou serviço
          externo obrigatório. Perfil, ajustes e histórico ficam armazenados
          localmente até que você os apague.
        </p>
      </section>

      <div className="space-y-4">
        <PolicySection
          icon={<Camera className="h-4 w-4" />}
          title="1. Dados tratados no dispositivo"
        >
          <p className="mb-4 text-sm leading-relaxed text-mist">
            Esta política descreve quais informações o aplicativo trata e onde
            elas permanecem. Todo o tratamento ocorre localmente, no próprio
            aparelho, sem transmissão para o desenvolvedor ou terceiros.
          </p>
          <div className="space-y-2.5">
            {DISCLOSURE_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-white/[0.06] bg-ink-900/55 p-4"
                >
                  <p className="mb-1.5 flex items-center gap-2 text-sm font-medium text-white">
                    <Icon className="h-4 w-4 text-lime" />
                    {item.title}
                  </p>
                  <p className="text-xs leading-relaxed text-mist">{item.body}</p>
                </div>
              );
            })}
          </div>
        </PolicySection>

        <PolicySection
          icon={<X className="h-4 w-4" />}
          title="2. O que não fazemos"
        >
          <ul className="space-y-2.5">
            {[
              'Não enviamos imagens, vídeos, áudio ou dados de treino para servidores nossos ou de terceiros.',
              'Não vendemos, alugamos nem compartilhamos dados pessoais.',
              'Não usamos cookies de rastreamento, anúncios, SDKs de analytics ou criadores de perfil.',
              'Não exigimos criação de conta, e-mail, telefone ou login social.',
              'Não acessamos microfone (o áudio da câmera é desativado), localização, contatos ou arquivos pessoais.',
            ].map((item) => (
              <li key={item} className="flex gap-3 text-sm leading-relaxed text-mist">
                <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-300">
                  <X className="h-2.5 w-2.5" strokeWidth={3} />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </PolicySection>

        <PolicySection
          icon={<ShieldCheck className="h-4 w-4" />}
          title="3. Permissão de câmera e consentimento"
        >
          <p className="text-sm leading-relaxed text-mist">
            A câmera é solicitada somente depois que você lê e confirma a tela de
            consentimento antes de calibrar um treino. Ela é usada apenas
            durante a calibração e o treino, para estimar a pose corporal e a
            posição das mãos localmente. No Android, o aplicativo declara apenas
            a permissão de câmera (CAMERA). Você pode negar a permissão: o
            histórico, o perfil e os ajustes continuam funcionando. A qualquer
            momento é possível alternar entre câmera frontal e traseira, e o
            stream de vídeo é encerrado e todas as faixas são liberadas ao sair
            ou encerrar o treino.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-mist">
            Os modelos de visão computacional (MediaPipe Pose e Hand Landmarker,
            WebAssembly e OpenCV.js quando ativado) são servidos junto com o
            próprio aplicativo, sem download de CDNs ou envio de quadros.
          </p>
        </PolicySection>

        <PolicySection
          icon={<Trash2 className="h-4 w-4" />}
          title="4. Retenção e exclusão"
        >
          <p className="text-sm leading-relaxed text-mist">
            Perfil, ajustes e histórico permanecem no dispositivo até você
            excluí-los. Treinos podem ser apagados individualmente em
            Histórico; todo o histórico pode ser apagado em Histórico, Perfil ou
            Ajustes. Dados do perfil podem ser apagados em Perfil. Desinstalar o
            aplicativo ou limpar os dados do site/app remove todo o
            armazenamento local. Não mantemos cópias fora do dispositivo, pois
            não há servidor.
          </p>
        </PolicySection>

        <PolicySection
          icon={<Database className="h-4 w-4" />}
          title="5. Seus direitos (LGPD)"
        >
          <p className="mb-3 text-sm leading-relaxed text-mist">
            A Lei Geral de Proteção de Dados (Lei nº 13.709/2018) garante
            direitos sobre dados pessoais. Como o tratamento é local e
            controlado por você, o próprio aplicativo oferece os mecanismos
            abaixo:
          </p>
          <ul className="space-y-2.5">
            {RIGHTS.map((item) => (
              <li key={item} className="flex gap-3 text-sm leading-relaxed text-mist">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-lime/15 text-lime">
                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </PolicySection>

        <PolicySection
          icon={<Lock className="h-4 w-4" />}
          title="6. Segurança"
        >
          <p className="text-sm leading-relaxed text-mist">
            Como os dados não deixam o dispositivo, o principal risco é o acesso
            físico a ele. Recomendamos manter bloqueio de tela e proteger o
            aparelho. Nenhum sistema é totalmente imune a falhas; o aplicativo
            não grava imagens da câmera justamente para reduzir a exposição de
            dados sensíveis.
          </p>
        </PolicySection>

        <PolicySection
          icon={<Baby className="h-4 w-4" />}
          title="7. Crianças e adolescentes"
        >
          <p className="text-sm leading-relaxed text-mist">
            O aplicativo não é direcionado a crianças menores de 13 anos e não
            coleta intencionalmente dados de crianças. Menores devem usar o app
            com supervisão de pais ou responsáveis, especialmente durante
            exercícios físicos.
          </p>
        </PolicySection>

        <PolicySection
          icon={<HeartPulse className="h-4 w-4" />}
          title="8. Saúde e natureza das estimativas"
        >
          <p className="text-sm leading-relaxed text-mist">
            O {APP_NAME} é um aplicativo de acompanhamento fitness e não é um
            dispositivo médico. A contagem de saltos depende da qualidade do
            rastreamento e da iluminação. As calorias são estimativas baseadas
            em equivalentes metabólicos (MET), no peso informado e no tempo
            ativo, e podem variar conforme características individuais. Nada
            aqui diagnostica, trata, cura ou previne doenças, nem substitui
            avaliação profissional. Interrompa o exercício em caso de dor,
            tontura ou mal-estar.
          </p>
        </PolicySection>

        <PolicySection
          icon={<RefreshCw className="h-4 w-4" />}
          title="9. Alterações nesta política"
        >
          <p className="text-sm leading-relaxed text-mist">
            Se o aplicativo passar a tratar dados de forma diferente (por
            exemplo, com um recurso opcional que use internet), esta política
            será atualizada e a nova data de revisão aparecerá no topo. Mudanças
            relevantes serão comunicadas dentro do aplicativo antes de passarem
            a valer. A versão vigente também fica disponível na página pública
            do aplicativo.
          </p>
        </PolicySection>

        <PolicySection
          icon={<Mail className="h-4 w-4" />}
          title="10. Contato"
        >
          <p className="text-sm leading-relaxed text-mist">
            Dúvidas sobre privacidade ou solicitações relacionadas aos seus
            dados podem ser enviadas para:
          </p>
          <a
            href={`mailto:${PRIVACY_CONTACT}`}
            className="mt-3 inline-flex items-center gap-2 rounded-2xl border border-lime/25 bg-lime/10 px-4 py-3 font-mono text-sm font-medium text-lime transition hover:bg-lime/15"
          >
            <Mail className="h-4 w-4" />
            {PRIVACY_CONTACT}
          </a>
          <p className="mt-3 text-xs leading-relaxed text-mist/70">
            Este endereço de e-mail é o canal indicado para o encarregado de
            proteção de dados (DPO) do aplicativo. Antes de publicar o app nas
            lojas, confirme se o endereço está ativo e atualizado.
          </p>
        </PolicySection>
      </div>

      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        <PublicPrivacyLink className="btn-secondary">
          <ExternalLink className="h-4 w-4" />
          Abrir versão pública (HTTPS)
        </PublicPrivacyLink>
        <Link to="/settings" className="btn-ghost">
          Ir para Ajustes
        </Link>
      </div>
    </div>
  );
}

function PolicySection({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-lime">
          {icon}
        </span>
        <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-white sm:text-xl">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}
