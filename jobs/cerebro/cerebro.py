#!/usr/bin/env python3
"""Cérebro de licitações da PRODUCERIA.

Varre o PNCP (API pública de consulta), classifica cada contratação pelas frentes
do hub, pontua de 0 a 100 com peso maior para o trabalho de estúdio (craft) e grava
documentos prontos para o radar B2G do PRODUCER.IA Studio.

Só usa a biblioteca padrão. Uso típico:
  python3 cerebro.py --perfil perfil.json --saida out --abertas --dias 3 --existentes ids.txt
  python3 cerebro.py --perfil perfil.json --saida out --repontuar docs_existentes/   (atualiza notas)
  python3 cerebro.py --perfil perfil.json --saida out_prazos --prazos docs_existentes/   (confere prazos prorrogados)
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone

API = "https://pncp.gov.br/api/consulta/v1"
BRT = timezone(timedelta(hours=-3))


def casa(term: str, t: str) -> bool:
    """termo no texto com início de palavra; termos curtos (até 6 letras) também com fim de palavra"""
    fim = r"(?![a-z0-9])" if len(term) <= 6 else ""
    return re.search(r"(?<![a-z0-9])" + re.escape(term) + fim, t) is not None


def norm(s: str) -> str:
    """minúsculas sem acento, para casar termos com e sem acentuação"""
    s = unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s.lower())


# ---------------------------------------------------------------- PNCP
def get(path: str, params: dict, tentativas: int = 3) -> dict:
    url = f"{API}{path}?{urllib.parse.urlencode(params)}"
    erro = None
    for n in range(tentativas):
        try:
            req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "producer-ia-cerebro/1.0"})
            with urllib.request.urlopen(req, timeout=40) as r:
                if r.status == 204:
                    return {"data": [], "totalPaginas": 0}
                return json.loads(r.read().decode("utf-8") or "{}")
        except urllib.error.HTTPError as e:
            if e.code == 204:
                return {"data": [], "totalPaginas": 0}
            erro = f"HTTP {e.code} em {url}"
            if e.code in (400, 404, 422):
                break
        except Exception as e:  # rede, timeout, JSON
            erro = f"{type(e).__name__}: {e}"
        time.sleep(2 * (n + 1))
    raise RuntimeError(erro or "falha desconhecida")


def varrer(path: str, base: dict, modalidades: list[str], max_paginas: int, log, paralelo: int = 6) -> list[dict]:
    """Lê a página 1 de cada modalidade para saber o total e busca as demais em paralelo."""
    from concurrent.futures import ThreadPoolExecutor
    itens: list[dict] = []

    def pagina(m, n):
        try:
            return n, get(path, {**base, "codigoModalidadeContratacao": m, "pagina": n, "tamanhoPagina": 50})  # limite real do PNCP
        except RuntimeError as e:
            log(f"  modalidade {m} página {n}: {e}")
            return n, None

    for m in modalidades:
        _, r = pagina(m, 1)
        if not r:
            continue
        itens.extend(r.get("data") or [])
        total = min(r.get("totalPaginas") or 0, max_paginas)
        log(f"  modalidade {m}: {r.get('totalRegistros', '?')} registros em {r.get('totalPaginas', 0)} páginas (lendo {total})")
        if total > 1:
            falhas = 0
            with ThreadPoolExecutor(max_workers=paralelo) as ex:
                for n, rr in ex.map(lambda n: pagina(m, n), range(2, total + 1)):
                    if rr is None:
                        falhas += 1
                    else:
                        itens.extend(rr.get("data") or [])
            if falhas:
                log(f"  modalidade {m}: {falhas} página(s) falharam")
    return itens


# ---------------------------------------------------------------- classificação e nota
SEM_CNAE = "nenhuma das três empresas tem CNAE para esta atividade"
DECIDIDA = "já decidida: a contratação direta foi autorizada e não recebe mais proposta"
SEM_DISPUTA = "já decidida: contratação com fornecedor escolhido, sem disputa"


def aceita_proposta(modalidade: str, fim, objeto: str = "", instrumento: str = "") -> str:
    """'' quando ainda dá para participar; senão o motivo.
    No PNCP, dispensa e inexigibilidade sem data de encerramento são 'Ato que autoriza a Contratação Direta':
    o fornecedor já foi escolhido. Só 'Aviso de Contratação Direta' e 'Edital' abrem proposta.
    Conferido em 01/12/2026 numa amostra de 400 publicações: as 338 sem data eram todas 'Ato que autoriza'."""
    if "ato que autoriza" in norm(instrumento):
        return DECIDIDA
    m, t = norm(modalidade), norm(objeto)
    if "inexigib" in m and not (fim and re.search(r"credenciamento|chamamento", t)):
        return SEM_DISPUTA
    if "dispensa" in m and not fim:
        return DECIDIDA
    return ""


class Cerebro:
    """Critério do perfil:
    1. porta: o OBJETO precisa citar trabalho do hub (o texto complementar do PNCP não abre a porta);
    2. exclusões rígidas (curso, software, compra, obra, eventos, fora do ramo) valem sempre, mas só no
       assunto principal (início do objeto), para não derrubar um bom objeto por palavra incidental;
    3. exclusões brandas (shows, decoração, locação de estrutura, agência, gráfica) cedem a uma porta forte
       (audiovisual, fotografia, transmissão) só
       quando aparece antes dela no objeto, isto é, quando o serviço é o assunto principal;
    4. habilitação: frente sem CNAE em nenhuma das três empresas fica fora; contratação direta já autorizada ou com
       fornecedor escolhido também, porque não recebe proposta;
    5. nota: craft, aderência pelo CNAE das empresas do hub, faixa de valor, prazo e recorrência, com redutores
       para objeto misto (serviço + item excluído), serviço presencial pequeno longe de São Paulo, valor abaixo
       de R$ 5 mil e contrato acima de R$ 10 mi."""

    def __init__(self, perfil: dict):
        self.p = perfil
        ents = perfil.get("entidades", {})
        self.frentes = []
        for f in perfil["frentes"]:
            cn = set(f.get("cnaes", []))
            quem = [k for k, e in ents.items() if cn & set(e.get("cnaes", []))]
            self.frentes.append({**f, "entidades": quem, "_rx": [re.compile(x) for x in f["porta"]]})
        self.exc = []
        for x in perfil.get("exclusoes", []):
            ex = x.get("exceto") or {}
            self.exc.append({**x, "_rx": re.compile("|".join(f"(?:{p})" for p in x["padroes"])),
                             "_exf": set(ex.get("frentes", [])), "_alerta": set(ex.get("alerta") or []), "_exse": re.compile(ex["se"]) if ex.get("se") else None})
        self.w = perfil["pesos"]
        self.assunto = perfil.get("assunto_chars", 200)

    def classificar(self, objeto: str):
        """devolve (frente, outras frentes, motivo de exclusão, alerta brando)"""
        t = norm(objeto)
        achados, fortes = [], []
        for f in self.frentes:
            ms = [m for m in (rx.search(t) for rx in f["_rx"]) if m]
            if ms:
                # quanto mais padrões casam, mais a frente é o assunto; a posição da primeira citação desempata o condicionado
                achados.append((f["craft"] * (1 + 0.15 * min(len(ms) - 1, 3)) * (1.0 if f["entidades"] else 0.8), f, min(m.start() for m in ms)))
                if f.get("forte"):
                    fortes.append((min(m.start() for m in ms), f["nome"]))
        if not achados:
            return None, [], "o objeto não cita trabalho do hub", ""
        achados.sort(key=lambda x: x[0], reverse=True)
        # sem CNAE em nenhuma das três empresas não há como habilitar: só segue o que uma delas pode assinar
        com_cnae = [a for a in achados if a[1]["entidades"]]
        if not com_cnae:
            return achados[0][1], [a[1]["nome"] for a in achados[1:3]], SEM_CNAE, ""
        achados = com_cnae
        # o serviço citado primeiro é o assunto principal: se ele só tem CNAE próximo, o objeto inteiro é condicionado
        primeiro = min(achados, key=lambda a: a[2])
        if primeiro[1].get("condicionada"):
            achados = [primeiro] + [a for a in achados if a is not primeiro]
        frente, outras = achados[0][1], [a[1]["nome"] for a in achados[1:3]]
        principal = t[: self.assunto]
        for x in self.exc:
            if x["tipo"] == "rigida" and x["_rx"].search(principal):
                return frente, outras, x["nome"], ""
        # exclusão branda: cede só quando um serviço forte aparece ANTES dela no objeto (é o assunto principal)
        nomes = {a[1]["nome"] for a in achados}
        brandas = [(m.start(), x) for x in self.exc if x["tipo"] == "branda" and not self._exceto(x, nomes, t)
                   for m in [x["_rx"].search(t)] if m]
        if brandas:
            brandas.sort(key=lambda b: b[0])
            for pos, x in brandas:  # a exclusão pode não ceder a certas frentes (ex.: arte + confecção de placa é venda da placa)
                if pos <= min((p for p, n in fortes if n not in x.get("nao_cede", [])), default=len(t)):
                    return frente, outras, x["nome"], ""
            return frente, outras, "", brandas[0][1]["nome"]
        # exceção com alerta: a frente segura o objeto no radar, mas a mistura pesa na nota (ex.: gráfica + comunicação visual)
        alertas = [x["nome"] for x in self.exc if x["tipo"] == "branda" and frente["nome"] in x["_alerta"] and self._exceto(x, nomes, t) and x["_rx"].search(t)]
        if alertas:
            return frente, outras, "", alertas[0]
        return frente, outras, "", ""

    @staticmethod
    def _exceto(x, nomes, t):
        """a exclusão não vale para estas frentes (ex.: placa e adesivo são o próprio trabalho de comunicação visual)"""
        return bool(x["_exf"] & nomes) and (x["_exse"] is None or bool(x["_exse"].search(t)))

    def banda_valor(self, v):
        """(banda 0–1, alerta). Ideal entre ~R$ 20 mil e R$ 1,5 mi: as empresas do hub são ME."""
        pt = self.p.get("porte", {})
        peq, imin, imax, teto = pt.get("pequena", 5e3), pt.get("ideal_min", 2e4), pt.get("ideal_max", 1.5e6), pt.get("teto", 1e7)
        if not v or v <= 0:
            return 0.5, ""
        if v < peq:
            return 0.2, "valor pequeno (abaixo de R$ %s mil)" % int(peq / 1000)
        if v < imin:
            return 0.2 + 0.8 * (math.log10(v) - math.log10(peq)) / (math.log10(imin) - math.log10(peq)), ""
        if v <= imax:
            return 1.0, ""
        if v <= teto:
            return 0.6, "acima do porte do hub: confira capacidade técnica e atestados"
        return 0.3, "muito acima do porte do hub: só com consórcio ou parceiro"

    @staticmethod
    def banda_prazo(fim: str | None, hoje: date):
        if not fim:
            return 0.5, None
        try:
            d = datetime.fromisoformat(fim[:19]).date()
        except ValueError:
            return 0.5, None
        dias = (d - hoje).days
        if dias < 0:
            return 0.0, dias
        if dias < 3:
            return 0.2, dias
        if dias < 7:
            return 0.6, dias
        return 1.0, dias

    def fator_logistica(self, frente: dict, uf: str, valor):
        """redutor para serviço presencial pequeno longe de São Paulo (deslocamento come a margem)"""
        if not frente.get("presencial") or not uf or uf == self.p.get("sede", "SP"):
            return 1.0, ""
        perto = uf in self.p.get("vizinhas", [])
        if valor and valor >= 100000:
            return 1.0, ""
        if perto:
            return (0.9, f"serviço presencial em {uf}: some o deslocamento") if (not valor or valor < 30000) else (1.0, "")
        return (0.75 if valor else 0.85), f"serviço presencial em {uf}, longe de SP: deslocamento pesa num contrato pequeno"

    def pontuar(self, objeto: str, valor, fim, modalidade: str, srp: bool, hoje: date, uf: str = "", instrumento: str = ""):
        """None = sem porta; {"score": 0, "fora": motivo} = excluído; senão a nota completa"""
        frente, outras, fora, branda = self.classificar(objeto)
        if not frente:
            return None
        fora = fora or aceita_proposta(modalidade, fim, objeto, instrumento)
        if fora:
            return {"score": 0, "craft": 0, "frente": frente["nome"], "outrasFrentes": outras, "entidades": frente["entidades"],
                    "aderencia": "fora", "fora": fora, "motivo": f"fora do radar: {fora}"}
        prazo_b, dias = self.banda_prazo(fim, hoje)
        valor_b, alerta_valor = self.banda_valor(valor)
        fator, alerta_log = self.fator_logistica(frente, uf, valor)
        if branda:
            fator *= 0.85
        pt = self.p.get("porte", {})
        if valor and valor < pt.get("pequena", 5e3):
            fator *= 0.7  # serviço muito pequeno: fica no radar, mas abaixo da linha de triagem
        if valor and valor > pt.get("teto", 1e7):
            fator *= 0.7  # contrato muito acima do porte de uma ME
        mod = norm(modalidade)
        rec = 1.0 if (srp or any(k in mod for k in ("credenciamento", "chamada publica"))) else 0.3
        ader = 0.4 if frente.get("condicionada") else 1.0
        w = self.w
        bruto = (w["craft"] * frente["craft"] + w["aderencia"] * ader + w["valor"] * valor_b
                 + w["prazo"] * prazo_b + w["recorrencia"] * rec)
        # prioridade da casa: sobe no ranking, sem esconder os redutores de valor, prazo e mistura
        nota = round(bruto * fator) + (self.p.get("bonus_prioridade", 0) if frente.get("prioritaria") else 0)
        motivos = [f"frente {frente['nome']} (craft {int(frente['craft'] * 100)})"]
        if frente.get("prioritaria"):
            motivos.append("prioridade da casa")
        motivos.append(("CNAE próximo, confira a habilitação no edital: " if frente.get("condicionada") else "CNAE compatível: ") + ", ".join(frente["entidades"]))
        if branda:
            motivos.append(f"atenção: o objeto também envolve {branda}")
        if srp:
            motivos.append("registro de preços: demanda recorrente por 12 meses")
        if rec == 1.0 and not srp:
            motivos.append(f"{modalidade.lower()}: preço definido em edital")
        if dias is not None:
            motivos.append("prazo vencido" if dias < 0 else f"{dias} dia(s) para enviar proposta")
        motivos += [m for m in (alerta_valor, alerta_log) if m]
        return {
            "score": max(0, min(100, nota)), "craft": frente["craft"], "frente": frente["nome"],
            "outrasFrentes": outras, "entidades": frente["entidades"], "fora": "", "prioridade": bool(frente.get("prioritaria")),
            "aderencia": "direta" if not frente.get("condicionada") and not branda else "condicionada",
            "motivo": "; ".join(motivos),
        }


def doc_id(controle: str) -> str:
    return "pncp-" + re.sub(r"[^A-Za-z0-9_\-.~:@+]", "_", controle)[:180]


def para_doc(item: dict, nota: dict, hoje: date) -> tuple[str, dict]:
    org = item.get("orgaoEntidade") or {}
    uni = item.get("unidadeOrgao") or {}
    cnpj, ano, seq = org.get("cnpj", ""), item.get("anoCompra"), item.get("sequencialCompra")
    controle = item.get("numeroControlePNCP") or f"{cnpj}-{ano}-{seq}"
    url = f"https://pncp.gov.br/app/editais/{cnpj}/{ano}/{seq}" if cnpj and ano and seq else (item.get("linkSistemaOrigem") or "")
    fim = item.get("dataEncerramentoProposta")
    return doc_id(controle), {
        "objeto": (item.get("objetoCompra") or "").strip()[:900],
        "orgao": (org.get("razaoSocial") or "").title()[:200],
        "unidade": (uni.get("nomeUnidade") or "")[:200],
        "modalidade": item.get("modalidadeNome") or "",
        "uf": uni.get("ufSigla") or "",
        "municipio": uni.get("municipioNome") or "",
        "valor": item.get("valorTotalEstimado") or None,
        "prazo": fim[:10] if fim else None,
        "abertura": (item.get("dataAberturaProposta") or "")[:10] or None,
        "publicado": (item.get("dataPublicacaoPncp") or "")[:10] or None,
        "srp": bool(item.get("srp")),
        "instrumento": item.get("tipoInstrumentoConvocatorioNome") or "",
        "frente": nota["frente"], "aderencia": nota["aderencia"], "entidades": nota["entidades"],
        "score": nota["score"], "craft": nota["craft"], "motivo": nota["motivo"], "prioridade": nota.get("prioridade", False),
        "ref": controle, "url": url, "nota": "", "fonte": f"Cérebro · PNCP · {hoje.strftime('%d/%m/%Y')}",
        "carteira": False,
    }


# ---------------------------------------------------------------- prazos prorrogados
APAGA = {"__delete__": True}  # marca do ArtifactData para remover o campo
REF = re.compile(r"^(\d{14})-1-(\d+)/(\d{4})$")


def tocada(d: dict) -> bool:
    """a equipe já decidiu ou anotou algo; o descarte automático por prazo não conta"""
    auto = d.get("triagem") == "Descartar" and d.get("motivoDescarte") == "Prazo vencido"
    return bool(d.get("carteira") or d.get("etapa") or d.get("decisao") or d.get("analise") or d.get("nota") or (d.get("triagem") and not auto))


def conferir_prazo(cb: "Cerebro", d: dict, hoje: date, janela: int = 45, minimo: int = 45) -> bool:
    """vale consultar no PNCP: do cérebro, no escopo, com prazo em aberto ou vencido há pouco"""
    if not str(d.get("fonte", "")).startswith("Cérebro") or not REF.match(d.get("ref") or "") or not d.get("prazo"):
        return False
    if d["prazo"] < (hoje - timedelta(days=janela)).isoformat():
        return False
    if d.get("triagem") == "Descartar" and d.get("motivoDescarte") != "Prazo vencido":
        return False  # descarte decidido pela equipe
    if tocada(d):
        return True
    n = cb.pontuar(d.get("objeto", ""), d.get("valor"), (hoje + timedelta(days=10)).isoformat(), d.get("modalidade", ""), d.get("srp", False), hoje, d.get("uf", ""), d.get("instrumento", ""))
    return bool(n and n["score"] >= minimo)


def novo_prazo(cb: "Cerebro", d: dict, item: dict, hoje: date) -> dict | None:
    """campos a gravar quando o PNCP mostra outro prazo, ou None. No que a equipe tocou, só o prazo muda."""
    fim = (item.get("dataEncerramentoProposta") or "")[:10]
    if not fim or fim == d.get("prazo") or str(item.get("situacaoCompraId") or "1") != "1":
        return None
    novo = {"prazo": fim, "prazoAnterior": d["prazo"], "prazoEm": hoje.isoformat()}
    if tocada(d):
        return novo
    n = cb.pontuar(item.get("objetoCompra") or d.get("objeto", ""), item.get("valorTotalEstimado") or d.get("valor"), fim, d.get("modalidade", ""), d.get("srp", False), hoje, d.get("uf", ""),
                   item.get("tipoInstrumentoConvocatorioNome") or d.get("instrumento", ""))
    if n:
        novo.update(score=n["score"], craft=n["craft"], motivo=n["motivo"], frenteCerebro=n["frente"])
        if n["score"] > 0:
            novo.update(aderencia=n["aderencia"], entidades=n["entidades"], prioridade=n["prioridade"])
    if fim >= hoje.isoformat() and d.get("triagem"):
        novo.update(triagem=APAGA, motivoDescarte=APAGA, triadoEm=APAGA)  # descarte automático: reabre
    return novo


def atualizar_prazos(cb: "Cerebro", pasta: str, saida: str, hoje: date, log, buscar=None) -> dict:
    from concurrent.futures import ThreadPoolExecutor
    buscar = buscar or (lambda c, a, s: get(f"/orgaos/{c}/compras/{a}/{s}", {}))
    alvo = {}
    for nome in sorted(os.listdir(pasta)):
        if nome.startswith("pncp-") and nome.endswith(".json"):
            d = json.load(open(os.path.join(pasta, nome), encoding="utf-8"))
            if conferir_prazo(cb, d, hoje):
                alvo[nome[:-5]] = d
    log(f"Prazos: {len(alvo)} licitações a conferir")

    def um(k):
        c, s, a = REF.match(alvo[k]["ref"]).groups()
        try:
            return k, buscar(c, a, int(s))
        except RuntimeError as e:
            log(f"  {k}: {e}")
            return k, None

    docs, falhas, reabertas = {}, 0, 0
    with ThreadPoolExecutor(max_workers=4) as ex:
        for k, it in ex.map(um, sorted(alvo, key=lambda x: alvo[x]["prazo"], reverse=True)):
            if it is None:
                falhas += 1
                continue
            n = novo_prazo(cb, alvo[k], it, hoje)
            if n:
                docs[k] = n
                reabertas += "triagem" in n
    nl = gravar_lotes(saida, docs, op="update")
    return {"conferidas": len(alvo), "prazosMudados": len(docs), "reabertas": reabertas, "falhas": falhas, "lotes": nl,
            "mudancas": [{"id": k, "de": v["prazoAnterior"], "para": v["prazo"], "orgao": alvo[k].get("orgao", "")} for k, v in docs.items()]}


# ---------------------------------------------------------------- saída
def gravar_lotes(saida: str, docs: dict[str, dict], op: str = "set"):
    os.makedirs(os.path.join(saida, "docs"), exist_ok=True)
    writes = []
    for i, (k, v) in enumerate(sorted(docs.items(), key=lambda kv: -kv[1].get("score", 0))):
        p = os.path.abspath(os.path.join(saida, "docs", f"{k}.json"))
        with open(p, "w", encoding="utf-8") as f:
            json.dump(v, f, ensure_ascii=False)
        writes.append({"op": op, "collection": "b2g", "doc_id": k, "file_path": p})
    lotes = [writes[i:i + 50] for i in range(0, len(writes), 50)]
    for n, lote in enumerate(lotes, 1):
        with open(os.path.join(saida, f"lote_{n:02d}.json"), "w", encoding="utf-8") as f:
            json.dump(lote, f, ensure_ascii=False)
    return len(lotes)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--perfil", required=True)
    ap.add_argument("--saida", required=True)
    ap.add_argument("--abertas", action="store_true", help="contratações com proposta aberta (endpoint /proposta)")
    ap.add_argument("--dias", type=int, default=0, help="também varrer publicações dos últimos N dias")
    ap.add_argument("--horizonte", type=int, default=60, help="propostas que encerram em até N dias")
    ap.add_argument("--max-paginas", type=int, default=40)
    ap.add_argument("--min", type=int, default=45, help="nota mínima para entrar no radar")
    ap.add_argument("--existentes", help="arquivo com ids já presentes no radar, um por linha")
    ap.add_argument("--entrada", help="JSON local com itens no formato do PNCP (teste offline)")
    ap.add_argument("--repontuar", help="pasta com documentos do radar (<id>.json) para recalcular a nota")
    ap.add_argument("--prazos", help="pasta com documentos do radar (<id>.json) para conferir no PNCP se o prazo mudou")
    a = ap.parse_args()

    perfil = json.load(open(a.perfil, encoding="utf-8"))
    cb = Cerebro(perfil)
    hoje = datetime.now(BRT).date()
    log = lambda m: print(m, file=sys.stderr)
    os.makedirs(a.saida, exist_ok=True)

    if a.prazos:
        print(json.dumps(atualizar_prazos(cb, a.prazos, a.saida, hoje, log), ensure_ascii=False))
        return

    if a.repontuar:
        docs = {}
        for nome in sorted(os.listdir(a.repontuar)):
            if not nome.endswith(".json"):
                continue
            d = json.load(open(os.path.join(a.repontuar, nome), encoding="utf-8"))
            if not str(d.get("fonte", "")).startswith("Cérebro"):
                continue  # registros da equipe ou do Atlas ficam como estão
            n = cb.pontuar(d.get("objeto", ""), d.get("valor"), d.get("prazo"), d.get("modalidade", ""), d.get("srp", False), hoje, d.get("uf", ""), d.get("instrumento", ""))
            if not n or n["score"] == 0:
                if d.get("carteira") or d.get("etapa") or d.get("decisao"):
                    continue  # a equipe já mexeu nesta licitação: não some do radar por mudança de critério
                if not n:
                    n = {"score": 0, "craft": 0, "frente": d.get("frenteCerebro") or d.get("frente", ""),
                         "motivo": "fora do radar: o objeto não cita trabalho do hub"}
            novo = {"score": n["score"], "craft": n["craft"], "motivo": n["motivo"], "frenteCerebro": n["frente"]}
            if n["score"] > 0:
                novo.update(aderencia=n["aderencia"], entidades=n["entidades"])
                if n["prioridade"] or d.get("prioridade"):
                    novo["prioridade"] = n["prioridade"]
            if all(d.get(k) == v for k, v in novo.items()):
                continue
            docs[nome[:-5]] = novo
        nl = gravar_lotes(a.saida, docs, op="update")
        print(json.dumps({"repontuados": len(docs), "lotes": nl}, ensure_ascii=False))
        return

    existentes = set()
    if a.existentes and os.path.exists(a.existentes):
        existentes = {l.strip() for l in open(a.existentes, encoding="utf-8") if l.strip()}

    brutos: list[dict] = []
    mods = list(perfil["modalidades"].keys())
    if a.entrada:
        brutos = json.load(open(a.entrada, encoding="utf-8"))
    else:
        if a.abertas:
            log("Propostas abertas:")
            brutos += varrer("/contratacoes/proposta", {"dataFinal": (hoje + timedelta(days=a.horizonte)).strftime("%Y%m%d")}, mods, a.max_paginas, log)
        if a.dias:
            log(f"Publicações dos últimos {a.dias} dia(s):")
            ini = (hoje - timedelta(days=a.dias)).strftime("%Y%m%d")
            brutos += varrer("/contratacoes/publicacao", {"dataInicial": ini, "dataFinal": hoje.strftime("%Y%m%d")}, mods, a.max_paginas, log)

    vistos, docs, descartes = set(), {}, {"sem frente": 0, "abaixo da nota": 0, "já no radar": 0, "prazo vencido": 0}
    for it in brutos:
        nota = cb.pontuar(it.get("objetoCompra", ""), it.get("valorTotalEstimado"), it.get("dataEncerramentoProposta"),
                          it.get("modalidadeNome", ""), bool(it.get("srp")), hoje, (it.get("unidadeOrgao") or {}).get("ufSigla", ""), it.get("tipoInstrumentoConvocatorioNome") or "")
        if not nota:
            descartes["sem frente"] += 1
            continue
        if nota["fora"]:
            descartes["excluídas"] = descartes.get("excluídas", 0) + 1
            continue
        k, d = para_doc(it, nota, hoje)
        if k in vistos:
            continue
        vistos.add(k)
        if k in existentes:
            descartes["já no radar"] += 1
            continue
        if d["prazo"] and d["prazo"] < hoje.isoformat():
            descartes["prazo vencido"] += 1
            continue
        if d["score"] < a.min:
            descartes["abaixo da nota"] += 1
            continue
        docs[k] = d

    nl = gravar_lotes(a.saida, docs)
    top = sorted(docs.values(), key=lambda d: -d["score"])[:10]
    with open(os.path.join(a.saida, "resumo.md"), "w", encoding="utf-8") as f:
        f.write(f"# Cérebro de licitações · {hoje.strftime('%d/%m/%Y')}\n\n")
        f.write(f"{len(brutos)} registros lidos · {len(docs)} entram no radar · descartes: " + ", ".join(f"{k} {v}" for k, v in descartes.items()) + "\n\n")
        for d in top:
            f.write(f"- **{d['score']}** · {d['frente']} · {d['orgao']} ({d['uf']}) · {d['objeto'][:140]} · {d['url']}\n")
    print(json.dumps({"lidos": len(brutos), "novos": len(docs), "lotes": nl, "descartes": descartes}, ensure_ascii=False))


if __name__ == "__main__":
    main()
