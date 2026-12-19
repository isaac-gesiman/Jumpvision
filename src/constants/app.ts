import type { ExerciseMode } from '../types';

export const APP_NAME = 'JumpVision';
export const APP_VERSION = '1.0.0';
export const APP_ID = 'app.jumpvision.mobile';
export const PRIVACY_CONTACT = 'isaac.rodmed@gmail.com';
export const PRIVACY_UPDATED_AT = '16 de dezembro de 2026';
/**
 * URL HTTPS pública da Política de Privacidade (arquivo `public/privacy.html` hospedado
 * no Firebase Hosting). Se ficar vazia, o app abre a cópia estática empacotada em `/privacy.html`.
 */
export const PRIVACY_PUBLIC_URL = 'https://jumpvision-app.web.app/privacy.html';

export interface ExerciseMeta {
  id: ExerciseMode;
  name: string;
  shortName: string;
  eyebrow: string;
  tagline: string;
  description: string;
  instructions: string[];
  accent: 'lime' | 'cyan';
  metRange: { min: number; max: number };
  metLabel: string;
}

export const EXERCISES: Record<ExerciseMode, ExerciseMeta> = {
  'jump-rope': {
    id: 'jump-rope',
    name: 'Pula Corda',
    shortName: 'Corda',
    eyebrow: 'CARDIO CLÁSSICO',
    tagline: 'Ritmo, coordenação e condicionamento.',
    description:
      'Use uma corda física. O JumpVision acompanha a elevação dos ombros em relação à sua postura em pé — sem depender dos pés nem dos joelhos — e a regularidade dos ciclos para confirmar cada salto.',
    instructions: [
      'Fique de corpo inteiro no enquadramento, com ombros e quadril bem visíveis.',
      'Segure a corda nas laterais do corpo e mantenha o ritmo constante.',
      'Pule baixo e mantenha o ritmo; agachar ou flexionar os joelhos sem sair do chão não conta.',
      'A presença visual da corda é uma evidência complementar, não uma exigência.',
    ],
    accent: 'lime',
    metRange: { min: 8.8, max: 12.3 },
    metLabel: '8,8–12,3 MET',
  },
  'shadow-rope': {
    id: 'shadow-rope',
    name: 'Polichinelo',
    shortName: 'Polichinelo',
    eyebrow: 'COORDENAÇÃO E CARDIO',
    tagline: 'Ciclo completo com braços e pernas.',
    description:
      'Faça o polichinelo completo: saia da posição neutra (pernas juntas, braços abaixo), abra as pernas com os braços acima dos ombros e retorne à posição inicial. Cada ciclo completo (Ponto 0 → 1 → 2 → 3 → 4) conta uma repetição.',
    instructions: [
      'Fique de corpo inteiro no enquadramento, com cabeça, ombros, quadril e pernas visíveis.',
      'Comece em pé com os pés juntos e os braços abaixados junto ao corpo (Ponto 0).',
      'Salte abrindo as pernas e elevando os braços acima da linha dos ombros (Ponto 2).',
      'Retorne à posição inicial com pés juntos e braços abaixados (Ponto 4) para confirmar +1 repetição.',
    ],
    accent: 'cyan',
    metRange: { min: 6.5, max: 9.5 },
    metLabel: '6,5–9,5 MET estimado',
  },
};

export const MET_REFERENCES = [
  'Ainsworth BE et al. 2011 Compendium of Physical Activities: rope skipping, moderate (8,8 MET) e vigorous (12,3 MET).',
  'Polichinelo: faixa conservadora baseada em estimativas metabólicas para exercícios calistênicos moderados a vigorosos, documentada como estimativa aproximada.',
];
