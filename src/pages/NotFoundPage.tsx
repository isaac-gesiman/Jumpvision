import { Link } from 'react-router-dom';
import { House } from 'lucide-react';
import { PageHeader } from '../components/ui';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <p className="eyebrow mb-3">ERRO 404</p>
      <PageHeader
        title="Página não encontrada"
        subtitle="O endereço que você tentou abrir não existe no JumpVision. Volte ao início para escolher um treino ou consultar seu histórico."
      />
      <Link to="/" className="btn-primary">
        <House className="h-4 w-4" />
        Voltar ao início
      </Link>
    </div>
  );
}
