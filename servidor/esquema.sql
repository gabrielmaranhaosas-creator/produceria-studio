-- Banco do Studio próprio (Postgres). Fica no esquema "studio", separado das tabelas da cópia de consulta, que são
-- trocadas inteiras todo dia. Pode rodar quantas vezes for preciso: só cria o que falta.
create schema if not exists studio;
create table if not exists studio.docs (
  colecao text not null, id text not null, dados jsonb not null,
  alterado_em timestamptz not null default now(), alterado_por text,
  primary key (colecao, id));
create table if not exists studio.historico (
  n bigint generated always as identity primary key,
  em timestamptz not null default now(), quem text, op text not null, colecao text not null, id text not null,
  antes jsonb, depois jsonb);
create index if not exists historico_doc on studio.historico (colecao, id, n desc);
create table if not exists studio.pessoas (
  id text primary key, nome text not null, email text not null unique, papel text not null check (papel in ('admin', 'equipe', 'rotina')),
  senha text, ativa boolean not null default true, criada_em timestamptz not null default now());
create table if not exists studio.chaves (
  resumo text primary key, tipo text not null check (tipo in ('sessao', 'convite', 'rotina')),
  pessoa text not null references studio.pessoas (id), criada_em timestamptz not null default now(), vence timestamptz not null);
create table if not exists studio.arquivos (
  id text primary key, nome text not null, tipo text not null, tamanho integer not null, conteudo bytea not null,
  quem text, criado_em timestamptz not null default now());
create table if not exists studio.ia_uso (
  n bigint generated always as identity primary key, em timestamptz not null default now(), quem text not null,
  modelo text not null, entrada integer not null, saida integer not null);
create index if not exists ia_uso_dia on studio.ia_uso (quem, em);
