# 🌱 Meu Plantio

App para gestão de plantios por núcleo: cadastro de plantas com foto e localização, controle de adubamento, QR Code em cada planta e gestão de usuários. O design vem do [Figma do MeuPlantio](https://www.figma.com/design/DFUdGj6ZWjz0LrckE1zqZP/MeuPlantio) (página **V2.0**), com a interface reinterpretada no estilo **Liquid Glass** da Apple.

> Para entender a arquitetura, as regras de negócio e os fluxos internos, veja [COMO_FUNCIONA.md](COMO_FUNCIONA.md).

```
meuplantio/
├── backend/            API REST · Node 22 + Express 5 + Drizzle ORM + PostgreSQL
├── mobile/             App · React Native 0.88 + Expo SDK 58 + Expo Router
└── docker-compose.yml  db (Postgres) · api · mobile (Metro bundler)
```

## Funcionalidades

| Área | O que faz | Tela no Figma |
|---|---|---|
| **Login / Criar conta** | Autenticação JWT; contas novas entram como *Monitor* | V1.0 · 1, 33 |
| **Home** | Total de espécies e % de plantas *adubadas*, *próximas do adubamento* e *não adubadas* | V2.0 · 1 |
| **Gerenciar Plantio** | Lista do núcleo com foto, status e data, e busca pelo nome | V2.0 · 2 |
| **Adicionar / Editar planta** | Espécie, plantador, monitor, data, foto (galeria/câmera), status de adubamento inicial, localização por GPS com mapa | V2.0 · 31, V1.0 · 18/20/29 |
| **Info da planta** | Dados, período de adubamento, mapa, histórico de adubamento | V1.0 · 14–17 |
| **Registrar adubamento** | Tipo do adubo + data (vazia = hoje) | V1.0 · 15 |
| **Finalizar planta** | Motivo + descrição opcional; sai da lista ativa e mantém o histórico | V1.0 · 16 |
| **QR Code** | Gera o QR da planta e o scanner abre a planta direto | V2.0 · 23 |
| **Gerenciar Usuários** | Busca por nome, cargo e núcleo; coordenador cria, edita e remove | V1.0 · 8–11, 21 |
| **Perfil** | Dados pessoais, edição e logout | V2.0 · 4 |
| **Preferências** | Definir período (3–6 meses, por núcleo), tema claro/escuro, reportar bug, sair | V2.0 · 5, 32–35 |

**Status de adubamento:** com base no último adubamento e no período do núcleo, a planta fica *Adubada*, *Próxima* (faltam ≤ 15 dias para vencer) ou *Não adubada* (venceu ou nunca foi adubada).

**Cargos:** *Coordenador Regional* gerencia usuários de qualquer núcleo; *Monitor* gerencia as plantas do seu núcleo e edita o próprio perfil.

## Design: Liquid Glass

Os componentes ficam em `mobile/src/components/glass/`:

- **`GlassSurface`**: base de tudo. No **iOS 26+** usa o material nativo da Apple (`GlassView` do `expo-glass-effect`). Em versões anteriores do iOS usa `BlurView` com reflexo especular e borda de luz. No **Android**, usa vidro translúcido com o mesmo reflexo.
- **`GlassButton`**: cápsula com gradiente verde da marca, encolhe com mola ao toque e dá feedback háptico.
- **`GlassModal`**: desfoca o fundo e o cartão entra com animação de mola (`dialog` ou `sheet`).
- **`GlassInput` / `GlassSelect` / `DateField`**: campos com rótulo no topo, como no Figma.
- **`GlassHeader`**: cartão com o gradiente cinza → lima do Figma.
- **`GlassTabBar`**: barra flutuante com o botão de QR Code em destaque no centro.

Os tokens (cores `#077E41`, `#23A763 → #026B35`, `#94BF9D`, `#EFA000`, `#FF6F6F`, a fonte Poppins e os raios) foram extraídos do Figma e estão em `mobile/src/theme/tokens.ts`.

## Rodando com Docker

Pré-requisitos: Docker + Docker Compose, e o app **Expo Go** no celular (na mesma rede Wi-Fi do computador).

```bash
cp .env.example .env
# edite HOST_IP com o IP da sua máquina na rede local (veja as dicas no .env.example)

docker compose up --build
```

| Serviço | Porta | Observação |
|---|---|---|
| `db` | 5432 | PostgreSQL 16, dados no volume `db-data` |
| `api` | 3333 | Aplica as migrações e o seed (dados de exemplo) ao subir |
| `mobile` | 8081 | Servidor do Expo; escaneie o QR Code que aparece no log (`docker compose logs -f mobile`) |

**Login de exemplo:** `felipe@meuplantio.app` / `123456` (Coordenador Regional). Monitores: `andre@`, `lucas@`, `julio@`, `julia@meuplantio.app`, todos com a senha `123456`.

> O app em si roda no celular ou no emulador; o container `mobile` só serve o JavaScript (Metro). Se o celular não estiver na mesma rede, troque `--lan` por `--tunnel` no `mobile/Dockerfile`.

## Rodando sem Docker

```bash
# Banco (ou use só: docker compose up db)
# API
cd backend
npm install
export DATABASE_URL=postgres://meuplantio:meuplantio@localhost:5432/meuplantio
npm run db:migrate && npm run seed
npm run dev                # http://localhost:3333

# App
cd ../mobile
npm install
EXPO_PUBLIC_API_URL=http://SEU_IP:3333 npx expo start
```

### Recursos nativos

Câmera (QR Code), mapa e o Liquid Glass nativo funcionam no Expo Go. Para publicar ou usar um *development build*:

- **Mapas no Android:** adicione uma chave do Google Maps em `app.json` → `android.config.googleMaps.apiKey`.
- **Build:** `npx eas-cli@latest build --profile development`.

## API

Todas as rotas, exceto `/auth/*`, `/nucleos` e `/health`, exigem `Authorization: Bearer <token>`.

| Método | Rota | Descrição |
|---|---|---|
| POST | `/auth/login` · `/auth/register` | Login / criar conta |
| GET | `/auth/me` | Usuário logado |
| GET | `/dashboard` | Estatísticas da home |
| GET/POST | `/plants` | Listar (`?q=`, `?fertilizationStatus=`, `?includeFinished=true`) / criar |
| GET/PATCH/DELETE | `/plants/:id` | Detalhe / editar / remover |
| POST | `/plants/:id/fertilizations` | Registrar adubamento |
| POST | `/plants/:id/finish` | Finalizar planta |
| GET/POST | `/users` | Listar (`?q=`) / criar (coordenador) |
| GET/PATCH/DELETE | `/users/:id` | Detalhe / editar / remover (coordenador) |
| GET | `/preferences` | Tema e período do núcleo |
| PUT | `/preferences/theme` · `/preferences/fertilization-period` | Atualizar |
| POST | `/bugs` | Reportar bug |
| POST | `/uploads` | Upload de imagem (`multipart`, campo `file`) |
| GET | `/nucleos` | Núcleos disponíveis |

### Testes

```bash
cd backend
npm test        # requer DATABASE_URL apontando para um banco com migrações + seed
```

## Scripts úteis

| Onde | Comando | O que faz |
|---|---|---|
| backend | `npm run db:generate` | Gera uma migração após mudar `src/db/schema.ts` |
| backend | `npm run db:migrate` | Aplica as migrações |
| mobile | `npm run typecheck` · `npm run lint` | Verificação de tipos e lint |
