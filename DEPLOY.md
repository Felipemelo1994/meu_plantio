# API em produção

Execute na raiz do projeto com Docker Compose, OpenSSL e acesso à rede Docker externa `traefik`. O Traefik existente redireciona HTTP para HTTPS e usa `websecure` e `letsencrypt`. Mantenha o DNS de `meu-plantio.saladotesouro.com.br` apontado para o servidor e as portas 80 e 443 acessíveis ao Traefik.

## Primeira instalação

```sh
sh configurar-prod.sh
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build --wait
curl -fsS https://meu-plantio.saladotesouro.com.br/health
```

O script solicita o e-mail e gera senhas e segredo JWT. Consulte `grep '^ADMIN_PASSWORD=' .env.prod` em terminal privado e guarde a senha. O administrador só é criado quando não há usuários. Preserve o arquivo para as próximas atualizações.

A resposta esperada é `{"status":"ok"}`. A primeira emissão do certificado pode levar alguns instantes. Em caso de erro, confira os logs.

```sh
docker compose --env-file .env.prod -f docker-compose.prod.yml logs --tail 80 api db
docker logs --tail 80 traefik
```

## Atualizações

O projeto `meuplantio-prod` tem volumes próprios de banco e uploads. Não importa dados do ambiente de desenvolvimento. Faça backup do PostgreSQL e dos uploads antes de atualizar. Evite `down -v`, que remove os volumes. Após atualizar o código, repita o comando de subida e o teste de saúde. A API aplica migrações na inicialização.
