import { PanelRoute } from '@/components/panels/PanelRoute';

/**
 * Aba "Usuários": não tem tela própria. A barra de abas abre o painel dela por cima do mapa, no Início; esta rota
 * só existe para a aba aparecer na barra (e, se for aberta por um link, leva ao Início com o painel aberto).
 */
export default function UsersTab() {
  return <PanelRoute panel={{ kind: 'users' }} />;
}
