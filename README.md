# 🌱 Meu Plantio

App para gestão de plantios por núcleo: cadastro de plantas com foto e localização, controle de adubamento, QR Code em cada planta e gestão de usuários. O design vem do [Figma do MeuPlantio](https://www.figma.com/design/DFUdGj6ZWjz0LrckE1zqZP/MeuPlantio) (página **V2.0**), com a interface reinterpretada no estilo **Liquid Glass** da Apple.

> Para entender a arquitetura, as regras de negócio e os fluxos internos, veja [COMO_FUNCIONA.md](COMO_FUNCIONA.md).

```
meuplantio/
├── backend/            API REST · Node 22 + Express 5 + Drizzle ORM + PostgreSQL
├── mobile/             App · React Native 0.88 + Expo SDK 58 + Expo Router · dados no próprio celular (SQLite)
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

**Regiões e núcleos:** cada núcleo pertence a uma região (ex.: *2ª Região* = Amazonas, *3ª Região* = Porto Velho), que tem número, nome e um ou mais estados (UFs). Os estados aparecem no mapa das estatísticas.

**Áreas e plantios:** ao criar um núcleo, a área dele é desenhada no mapa (toques/cliques marcam os cantos). Cada núcleo pode ter vários **plantios**, cada um com nome e área própria, inclusive fora da área do núcleo. Cada planta entra sozinha no plantio cuja área contém o local dela; mudar ou remover um plantio recalcula as plantas. Os mapas do app e do dashboard mostram o núcleo em verde e os plantios em âmbar, e abrem nessa área quando ainda não há plantas.

**Cargos:** *Coordenador Geral* cria e edita regiões e núcleos e vê tudo; *Coordenador Regional* cuida dos núcleos e das pessoas da própria região (a região do núcleo dele) e cria núcleos nela; *Monitor* gerencia as plantas do seu núcleo e edita o próprio perfil.

## Design: Liquid Glass

Os componentes ficam em `mobile/src/components/glass/`:

- **`GlassSurface`**: base de tudo. No **iOS 26+** usa o material nativo da Apple (`GlassView` do `expo-glass-effect`). Em versões anteriores do iOS usa `BlurView` com reflexo especular e borda de luz. No **Android**, usa vidro translúcido com o mesmo reflexo.
- **`GlassButton`**: cápsula com gradiente verde da marca, encolhe com mola ao toque e dá feedback háptico.
- **`GlassModal`**: desfoca o fundo e o cartão entra com animação de mola (`dialog` ou `sheet`).
- **`GlassInput` / `GlassSelect` / `DateField`**: campos com rótulo no topo, como no Figma.
- **`GlassHeader`**: cartão com o gradiente cinza → lima do Figma.
- **`FrostGlass`**: o vidro fosco translúcido da barra de abas, usado também nos modais (`GlassModal`) e nos botões e cartões sobre o mapa. Desfoca o alvo do fundo mais próximo (`BackgroundBlurTarget`, por exemplo o mapa do Início ou dos seletores de local e de área); sem alvo no Android, fica denso para o texto continuar legível. Atrás dos modais, `FrostBackdrop` desfoca a tela inteira. No Android o desfoque vem do módulo nativo local `mobile/modules/glass-blur`: cada alvo é desfocado uma vez por quadro numa imagem bem reduzida, e cada vidro só desenha o seu pedaço dela, ampliado. Assim o custo não cresce com o número de botões e painéis de vidro (o `BlurView` do expo-blur desfocava a tela inteira, em resolução cheia, para cada um).
- **`GlassTabBar`**: barra flutuante de vidro fosco translúcido (o conteúdo da tela aparece desfocado através dela, como nos modais do painel web), com o botão de adicionar planta no centro. A aba ativa mostra o nome com um ponto verde embaixo; ao trocar de aba, o ponto estica até a nova aba e volta a ser um ponto.

Os tokens (cores `#077E41`, `#23A763 → #026B35`, `#94BF9D`, `#EFA000`, `#FF6F6F`, a fonte Poppins e os raios) foram extraídos do Figma e estão em `mobile/src/theme/tokens.ts`.

**Temas.** O app tem tema escuro (padrão) e claro, escolhidos em **Ajustes → Aparência** e guardados no aparelho. As paletas ficam em `tokens.ts` (`palette.dark` e `palette.light`); os componentes leem as cores com `useColors()` e os estilos com `useStyles(makeStyles)`, que refaz o `StyleSheet` uma vez por tema. Na troca, o tema novo se espalha num círculo a partir do toque, como no painel web: o app fotografa a janela (módulo nativo local `mobile/modules/screen-capture`, com `PixelCopy` no Android), põe a foto por cima e, quando o tema novo termina de desenhar por baixo, abre nela um furo de borda esfumada. A animação roda toda no nativo (a foto e o furo são desenhados na GPU), então não depende do JS e não trava. As telas de entrada (login, cadastro e a abertura) são sempre escuras.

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

**Login de exemplo:** `felipe@meuplantio.app` / `123456` (Coordenador Geral). Monitores: `andre@`, `lucas@`, `julio@`, `julia@meuplantio.app`, todos com a senha `123456`.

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

## App no celular: dados locais e APK

O app **não usa o servidor**: tudo fica no armazenamento interno do celular, num banco SQLite (`mobile/src/lib/local`), com as fotos na pasta do app. Funciona sem internet, exceto o fundo do mapa. As regras são as mesmas da API: cargos, permissões, status de adubamento e estatísticas. A API e a versão web continuam existindo para o computador, mas os dados do celular são separados dos dela.

Na primeira abertura, o app copia para o celular os dados que foram exportados do banco do computador. Para gerar o APK:

```bash
docker compose up -d db api          # o banco de onde os dados são copiados
cd mobile
npm run seed:export                  # gera src/lib/local/seedData.ts (dados pessoais: fora do git)
npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
adb install -r app/build/outputs/apk/release/app-release.apk
```

- O login é o mesmo do banco exportado. No primeiro login, a senha é convertida para o formato local.
- Os dados copiados entram **só na primeira abertura**. Reinstalar o APK por cima (`adb install -r`) mantém os dados do celular. Para começar de novo com uma cópia nova, desinstale o app antes.
- **Mapas:** MapLibre com o mapa do OpenFreeMap, sem chave nem conta, o mesmo da versão web. Ele usa código nativo, por isso o app **não roda mais no Expo Go**: use o APK ou um *development build* (`npx expo run:android`).
- O APK sai assinado com a chave de debug, o que basta para instalar no próprio celular. Para a Play Store, configure uma chave de release.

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
| GET | `/nucleos` | Núcleos disponíveis, com a região (público, usado em "Criar conta") |
| POST · PATCH/DELETE | `/nucleos` · `/nucleos/:id` | Criar / editar / remover núcleo (Geral: qualquer região; Regional: a própria; só remove núcleo vazio). Aceita `area` (obrigatória ao criar) e `plantios` (lista completa: sem `id` cria, os que faltam são removidos) |
| GET/POST | `/regions` | Regiões visíveis com os núcleos / criar região (Geral) |
| PATCH/DELETE | `/regions/:id` | Editar / remover região (Geral; só remove região sem núcleos) |
| GET | `/stats/overview` · `/stats/nucleos/:id` · `/stats/plants/:id` | Estatísticas do dashboard web (`?months=`, `?tz=`, `?region=`) |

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
