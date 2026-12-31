#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -e .env.prod ]; then
  echo "Arquivo .env.prod já existe. Credenciais preservadas." >&2
  exit 1
fi
printf 'E-mail do Coordenador Geral: '
read -r email
if ! printf '%s\n' "$email" | grep -Eq '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'; then
  echo "E-mail inválido." >&2
  exit 1
fi
admin=$(openssl rand -hex 16)
db=$(openssl rand -hex 32)
jwt=$(openssl rand -hex 64)
umask 077
set -C
sed -e "s/^ADMIN_EMAIL=.*/ADMIN_EMAIL=$email/" \
    -e "s/^ADMIN_PASSWORD=.*/ADMIN_PASSWORD=$admin/" \
    -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$db/" \
    -e "s/^JWT_SECRET=.*/JWT_SECRET=$jwt/" .env.prod.example > .env.prod
echo "Credenciais salvas em .env.prod. Guarde ADMIN_PASSWORD para o primeiro acesso."
