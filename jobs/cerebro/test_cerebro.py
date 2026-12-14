"""Casos reais do radar que fixam o critério do perfil (rode: python3 -m unittest discover jobs/cerebro)."""
import json
import os
import unittest
import tempfile
from datetime import date

from cerebro import APAGA, Cerebro, atualizar_prazos, conferir_prazo, novo_prazo

AQUI = os.path.dirname(os.path.abspath(__file__))
CB = Cerebro(json.load(open(os.path.join(AQUI, "perfil.json"), encoding="utf-8")))
HOJE = date(2026, 11, 10)


def nota(objeto, valor=100000, uf="SP", srp=False):
    return CB.pontuar(objeto, valor, "2026-11-30", "Pregão - Eletrônico", srp, HOJE, uf)


class Porta(unittest.TestCase):
    def test_objeto_sem_trabalho_do_hub_nao_entra(self):
        self.assertIsNone(nota("SERVIÇOS"))
        self.assertIsNone(nota("Contratação de banda musical para animação do baile da terceira idade"))
        n = nota("Seguro da caminhonete L200 Triton Outdoor")
        self.assertTrue(n is None or n["score"] == 0)

    def test_nucleo_entra_com_nota_alta(self):
        n = nota("Contratação de empresa especializada em produção audiovisual, para criação, captação, edição e finalização de vídeos")
        self.assertEqual(n["frente"], "Produção audiovisual e filmes")
        self.assertGreaterEqual(n["score"], 85)
        self.assertEqual(n["aderencia"], "direta")
        n = nota("Prestação de serviço contínuo de transmissão ao vivo das sessões ordinárias da Câmara")
        self.assertEqual(n["frente"], "Transmissão ao vivo")
        self.assertGreater(n["score"], 60)


class Exclusoes(unittest.TestCase):
    def fora(self, objeto, motivo):
        n = nota(objeto)
        self.assertIsNotNone(n, objeto)
        self.assertEqual(n["score"], 0, objeto)
        self.assertIn(motivo, n["fora"])

    def test_rigidas(self):
        self.fora("Contratação de assinatura da ferramenta de edição de vídeos (CAPCUT) por 12 meses", "software")
        self.fora("Inscrição de servidor no curso Redes Sociais Aplicadas ao Poder Público: produção de conteúdo, vídeos e fotos", "curso")
        self.fora("Contratação de agência de propaganda para serviços de publicidade e produção de vídeos", "agência")
        self.fora("Contratação de ferramentas gráficas e audiovisuais para otimizar a produção de conteúdo multimídia", "software")
        self.fora("Prestação de serviços de buffet, coffee break e serviços de fotografia profissional", "fora do ramo")

    def test_rigida_so_vale_no_assunto_principal(self):
        n = nota("Contratação de pessoa jurídica especializada para prestação de serviços continuados de transmissão ao vivo e "
                 "produção audiovisual, destinados ao atendimento das atividades legislativas e institucionais da câmara "
                 "municipal, compreendendo a captação de imagens, edição, operação de câmeras, mesa de corte, gerador de "
                 "caracteres e intérprete de Libras nas sessões")
        self.assertGreater(n["score"], 0)

    def test_branda_cai_sem_porta_forte(self):
        self.fora("Prestação de serviços de ornamentação natalina com trilha sonora", "decoração")
        self.fora("Montagem de estrutura com trilha sonora", "estrutura")

    def test_branda_cede_quando_o_servico_vem_antes(self):
        n = nota("Serviço de filmagem e transmissão ao vivo via YouTube da chegada do Papai Noel")
        self.assertGreater(n["score"], 0)
        self.assertIn("atenção", n["motivo"])
        self.fora("Serviços de painel de LED e filmagem aérea com veículo não tripulado", "LED")


class SemCnae(unittest.TestCase):
    """01/12/2026: nenhuma das três empresas tem CNAE de placa, fachada, outdoor, cenografia ou design; fica fora do radar."""

    def test_confeccao_instalacao_e_locacao_saem(self):
        for obj in ("Confecção e instalação de letreiros e totens de identificação em ACM para as unidades de saúde",
                    "Confecção e instalação de 02 (dois) outdoors",
                    "Fornecimento e instalação de piso modular esportivo outdoor para a quadra da Escola Básica",
                    "Implantação de solução de Data Center Modular Pré-Fabricado Outdoor",
                    "Locação de outdoors e minidoors para divulgação de campanhas institucionais",
                    "Registro de preços para serviços gráficos e de comunicação visual, compreendendo a confecção e impressão de materiais",
                    "Contratação de serviços de plotagem",
                    "Elaboração de Plano Museográfico para o Centro de Memória",
                    "Concepção artística e direção criativa da expografia do museu municipal"):
            n = nota(obj)
            self.assertIsNotNone(n, obj)
            self.assertEqual(n["score"], 0, obj)

    def test_servico_com_cnae_segura_o_objeto_misto(self):
        n = nota("Produção audiovisual de vídeos institucionais, com criação de identidade visual da série")
        self.assertEqual(n["frente"], "Produção audiovisual e filmes")
        self.assertGreater(n["score"], 60)

    def test_toda_frente_visivel_tem_cnae_de_alguma_empresa(self):
        for f in CB.frentes:
            if f["nome"] in ("Comunicação visual e sinalização", "Mídia exterior OOH/DOOH", "Direção de arte e cenografia"):
                self.assertEqual(f["entidades"], [], f["nome"])
            else:
                self.assertTrue(f["entidades"], f["nome"])

    def test_cnae_proximo_e_condicionada(self):
        for obj in ("Assessoria em marketing digital, compreendendo a gestão das redes sociais e a produção de conteúdo audiovisual",
                    "Prestação de serviços de gerenciamento das redes sociais institucionais da Câmara",
                    "Serviços de diagramação e tratamento de imagens do relatório anual"):
            n = nota(obj)
            self.assertEqual(n["aderencia"], "condicionada", obj)
            self.assertIn("confira a habilitação", n["motivo"])


class Prioridade(unittest.TestCase):
    """01/12/2026: arte-finalização e retoque são o maior foco da casa. CNAE conferido no IBGE: 1821-1/00 cobre tratamento de
    texto e imagem e pré-impressão (direta); diagramação e design são 7410-2/99, que nenhuma empresa tem (condicionada)."""

    def test_arte_e_retoque_sao_diretas_e_lideram(self):
        video = nota("Contratação de produção audiovisual para vídeos institucionais")
        for obj in ("Serviços de arte-finalização e fechamento de arquivos para impressão",
                    "Contratação de serviços de retoque digital e tratamento de imagens do acervo fotográfico",
                    "Tratamento de imagens, editoração eletrônica e provas de cor",
                    "Desdobramento de peças e adaptação de layout para campanhas institucionais"):
            n = nota(obj)
            self.assertTrue(n["prioridade"], obj)
            self.assertEqual(n["aderencia"], "direta", obj)
            self.assertGreaterEqual(n["score"], video["score"], obj)
            self.assertIn("prioridade da casa", n["motivo"])

    def test_diagramacao_e_design_prioritarios_condicionados(self):
        for obj in ("Serviços de diagramação de revista institucional", "Contratação de design gráfico e criação de artes digitais"):
            n = nota(obj)
            self.assertTrue(n["prioridade"], obj)
            self.assertEqual(n["aderencia"], "condicionada", obj)

    def test_arte_com_impressao_fica_com_alerta_e_com_confeccao_sai(self):
        n = nota("Criação, diagramação, arte-final e impressão de cartilhas")
        self.assertGreater(n["score"], 0)
        self.assertIn("gráfica em massa", n["motivo"])
        for obj in ("Impressão de cartilhas e folders, com arte final", "Criação de arte, confecção e instalação de placas e fachadas",
                    "Arte final e confecção de outdoor", "Criação de artes e confecção de camisetas e brindes"):
            self.assertEqual(nota(obj)["score"], 0, obj)

    def test_editoracao_e_sem_dedicacao_exclusiva(self):
        for obj in ("Serviços de editoração completa de publicações institucionais, sem dedicação exclusiva de mão de obra, com projeto gráfico, diagramação e revisão ortográfica",
                    "Serviços gráficos de diagramação, design gráfico, confecção e impressão de relatório de gestão"):
            self.assertTrue(nota(obj).get("prioridade"), obj)
        self.assertEqual(nota("Serviços de designer gráfico com regime de dedicação exclusiva de mão de obra")["score"], 0)

    def test_filmagem_de_inspecao_nao_e_filme(self):
        for obj in ("Regularização de poço artesiano, contemplando bombeamento, filmagem interna do poço tubular e outorga",
                    "Serviço de videoinspeção e filmagem de tubulações da rede de esgoto"):
            self.assertIsNone(CB.classificar(obj)[0], obj)
        self.assertEqual(CB.classificar("Serviços de filmagem interna e externa dos eventos da prefeitura")[0]["nome"], "Produção audiovisual e filmes")

    def test_falsos(self):
        for obj in ("Retoque de pintura das paredes da escola",
                    "Digitalização, tratamento de imagens e conversão de texto via OCR de publicações",
                    "Preparação das artes aprovadas, prova de cor, impressão e instalação de papéis de parede",
                    "Consultoria técnica especializada em relatórios corporativos, com diagramação do relatório de sustentabilidade", "Tratamento de imagens de satélite para georreferenciamento"):
            n = nota(obj)
            self.assertTrue(n is None or n["score"] == 0, obj)


class PrazoProrrogado(unittest.TestCase):
    """01/12/2026: edital descartado por prazo vencido tinha sido prorrogado no PNCP e ninguém via."""
    H = date(2026, 12, 1)

    def doc(self, **k):
        return {"fonte": "Cérebro · PNCP · 04/11/2026", "ref": "00000000000000-1-000071/2026", "prazo": "2026-11-06", "modalidade": "Pregão - Eletrônico",
                "objeto": "Serviços de diagramação, design gráfico e tratamento de imagens", "valor": 90000, "uf": "SP", "srp": True, "nota": "", "carteira": False, **k}

    def item(self, fim="2026-12-03T14:00:00", **k):
        return {"dataEncerramentoProposta": fim, "situacaoCompraId": 1, **k}

    def test_reabre_o_descarte_automatico(self):
        d = self.doc(triagem="Descartar", motivoDescarte="Prazo vencido", score=0)
        self.assertTrue(conferir_prazo(CB, d, self.H))
        n = novo_prazo(CB, d, self.item(), self.H)
        self.assertEqual((n["prazo"], n["prazoAnterior"], n["prazoEm"]), ("2026-12-03", "2026-11-06", "2026-12-01"))
        self.assertGreaterEqual(n["score"], 45)
        self.assertEqual([n["triagem"], n["motivoDescarte"], n["triadoEm"]], [APAGA] * 3)

    def test_o_que_a_equipe_tocou_so_muda_o_prazo(self):
        for k in ({"triagem": "Disputar"}, {"carteira": True}, {"etapa": "Proposta"}, {"nota": "ligar"}):
            self.assertEqual(set(novo_prazo(CB, self.doc(**k), self.item(), self.H)), {"prazo", "prazoAnterior", "prazoEm"})

    def test_descarte_da_equipe_nao_volta(self):
        self.assertFalse(conferir_prazo(CB, self.doc(triagem="Descartar", motivoDescarte="Fora do perfil"), self.H))

    def test_sem_mudanca_suspensa_ou_sem_data(self):
        for it in (self.item("2026-11-06T09:00:00"), self.item(None), self.item(situacaoCompraId=2), self.item(situacaoCompraId=4)):
            self.assertIsNone(novo_prazo(CB, self.doc(), it, self.H))

    def test_prazo_novo_tambem_vencido_nao_reabre(self):
        n = novo_prazo(CB, self.doc(triagem="Descartar", motivoDescarte="Prazo vencido"), self.item("2026-11-20T09:00:00"), self.H)
        self.assertEqual(n["prazo"], "2026-11-20")
        self.assertNotIn("triagem", n)

    def test_nao_confere_fora_do_escopo_antiga_ou_manual(self):
        for k in ({"objeto": "Confecção de outdoor"}, {"prazo": "2026-09-01"}, {"fonte": "Equipe"}, {"ref": "x"}, {"prazo": None}):
            self.assertFalse(conferir_prazo(CB, self.doc(**k), self.H), k)

    def test_lote_de_update_e_falha_do_pncp(self):
        with tempfile.TemporaryDirectory() as t:
            for i, r in enumerate(("000071", "000072")):
                json.dump(self.doc(ref=f"00000000000000-1-{r}/2026"), open(os.path.join(t, f"pncp-{i}.json"), "w"))

            def buscar(c, a, s):
                if s == 72:
                    raise RuntimeError("HTTP 500")
                return self.item()
            r = atualizar_prazos(CB, t, os.path.join(t, "out"), self.H, lambda m: None, buscar)
            self.assertEqual((r["conferidas"], r["prazosMudados"], r["falhas"], r["lotes"]), (2, 1, 1, 1))
            lote = json.load(open(os.path.join(t, "out", "lote_01.json")))
            self.assertEqual((lote[0]["op"], lote[0]["doc_id"]), ("update", "pncp-0"))


class JaDecidida(unittest.TestCase):
    """No PNCP, contratação direta sem data de encerramento é 'Ato que autoriza': não recebe proposta."""
    OBJ = "Contratação de empresa para prestação de serviços de produção audiovisual e filmagem"

    def vale(self, modalidade, fim, obj=None, instrumento=""):
        return CB.pontuar(obj or self.OBJ, 50000, fim, modalidade, False, HOJE, "SP", instrumento)

    def test_dispensa(self):
        self.assertGreater(self.vale("Dispensa", "2026-11-30")["score"], 0)
        self.assertIn("já decidida", self.vale("Dispensa", None)["fora"])
        self.assertIn("já decidida", self.vale("Dispensa", "2026-11-30", instrumento="Ato que autoriza a Contratação Direta")["fora"])
        self.assertGreater(self.vale("Dispensa", "2026-11-30", instrumento="Aviso de Contratação Direta")["score"], 0)

    def test_inexigibilidade_so_com_credenciamento_aberto(self):
        self.assertIn("já decidida", self.vale("Inexigibilidade", None)["fora"])
        self.assertIn("já decidida", self.vale("Inexigibilidade", "2026-11-30")["fora"])
        self.assertGreater(self.vale("Inexigibilidade", "2026-11-30", "Credenciamento de empresas de filmagem e produção de vídeos")["score"], 0)

    def test_credenciamento_e_pregao_sem_data_ficam(self):
        self.assertGreater(self.vale("Credenciamento", None)["score"], 0)
        self.assertGreater(self.vale("Pregão - Eletrônico", None)["score"], 0)

    def test_fornecedor_nomeado_e_carona_saem(self):
        for obj in ("Contratação da pessoa jurídica O ESTRANHO FILMES LTDA, inscrita no CNPJ sob nº 45, para produção audiovisual",
                    "Adesão à Ata de Registro de Preços para produção de vídeos institucionais",
                    "Patrocinio Documentário Rota da Mineração"):
            n = nota(obj)
            self.assertTrue(n is None or n["score"] == 0, obj)


class Ruido20261201(unittest.TestCase):
    """Casos reais que estavam no radar em 01/12/2026."""

    def test_saem(self):
        for obj in ("Prestação de Serviços de acesso à internet em fibra ótica e hotspots públicos",
                    "Serviço de microfilmagem e digitalização de documentos",
                    "Levantamento topográfico e sobrevoo de drone com filmagem e fotos",
                    "SISTEMA DE RADIOCOMUNICAÇÃO DIGITAL DO PADRÃO DMR, com comunicação digital",
                    "Solução de telefonia móvel corporativa com comunicação digital",
                    "Fornecimento, instalação e configuração de sistema de transmissão online (ao vivo) das sessões",
                    "Contratação de agência especializada em serviços de publicidade, campanhas publicitárias e produção de vídeos, Lei 12.232/2010",
                    "Veículo aéreo não tripulado de captação de imagens do tipo multirrotor",
                    "Contratação de empresa para organização integral da Feira Art's e Sabores, com cobertura fotográfica",
                    "Manutenção preventiva dos computadores e da rede interna, atualização do site e transmissão ao vivo das sessões",
                    "Contratação de leiloeiro oficial, com registros fotográficos dos bens"):
            n = nota(obj)
            self.assertTrue(n is None or n["score"] == 0, obj)

    def test_ficam(self):
        for obj in ("Contratação de empresa especializada em produção audiovisual, para criação, captação, edição e finalização de vídeos "
                    "com empreitada global de materiais, equipamentos, mão de obra e transporte",
                    "Credenciamento de pessoas jurídicas especializadas na prestação de serviços de fotografia e filmagem",
                    "Serviços de fotografia e de gravação e transmissão dos eventos camarários em áudio e vídeo",
                    "Serviços de filmagem e transmissão do 46° praiano de futebol de areia",
                    "SERVIÇOS FOTOGRÁFICOS PARA ATENDER AS NECESSIDADES DAS DIVERSAS SECRETARIAS",
                    "Serviço técnico para a transmissão de evento ao vivo via internet (live streaming), com gravação e edição de vídeo"):
            n = nota(obj)
            self.assertTrue(n and n["score"] > 0, obj)


class RuidoDePlaca(unittest.TestCase):
    def test_ruido_de_placa_e_impresso_sai(self):
        n = nota("Serviços de sinalização viária horizontal e vertical com placas de regulamentação")
        self.assertTrue(n is None or n["score"] == 0)
        self.assertIsNone(nota("Registro de preços para serviços gráficos: impressão de folders, cartilhas e banners"))
        n = nota("Locação de painel de LED, som e iluminação para o show de aniversário da cidade")
        self.assertTrue(n is None or n["score"] == 0)


class Nota(unittest.TestCase):
    OBJ = "Prestação de serviços de cobertura fotográfica e filmagem de eventos institucionais"

    def test_presencial_pequeno_longe_de_sp_perde_pontos(self):
        self.assertLess(nota(self.OBJ, 3000, "GO")["score"], nota(self.OBJ, 3000, "SP")["score"])
        self.assertEqual(nota(self.OBJ, 300000, "GO")["score"], nota(self.OBJ, 300000, "SP")["score"])

    def test_valor_acima_do_porte_alerta(self):
        n = nota(self.OBJ, 20000000)
        self.assertIn("acima do porte", n["motivo"])
        self.assertLess(n["score"], nota(self.OBJ, 300000)["score"])

    def test_extremos_de_valor_ficam_abaixo_da_triagem(self):
        self.assertLess(nota(self.OBJ, 1000)["score"], 60)
        self.assertLess(nota("Contratação de empresa de comunicação digital e produção de conteúdo", 80000000)["score"], 60)
        self.assertGreaterEqual(nota(self.OBJ, 300000)["score"], 60)


class FalsosPositivos(unittest.TestCase):
    """Casos reais de 12/11/2026 que entravam no radar sem ser trabalho do hub."""
    def zero(self, objeto):
        n = nota(objeto)
        self.assertTrue(n is None or n["score"] == 0, objeto)

    def test_saem(self):
        for obj in ("Televisão Smart 65 polegadas (TV) Televisão Smart com tela mínima de 65 polegadas, com conteúdos digitais",
                    "Prestação de serviços de ativação e disponibilização de plano de comunicação e rastreamento satelital para equipamentos SPOT X",
                    "Registro de preços visando à contratação de solução de comunicação digital, abrangendo plataforma de mensagens, atendimento multicanal ao cidadão",
                    "Fornecimento de solução integrada de implementação e monitoramento de sinal ISDB-Tb, incluindo controle de loudness, gravação e gestão de conteúdo audiovisual",
                    "Prestação de serviços de propaganda volante por meio de carro de som, destinados à divulgação de campanhas educativas",
                    "Contratação de empresas de Rádio FM e Emissoras de TV para prestação de serviços de comunicação, mediante transmissão ao vivo da Temporada de Verão",
                    "Implantação integral do espetáculo temporário na Lagoa do Parque, incluindo produção audiovisual",
                    "Preparação de originais (revisão e padronização) e revisão de provas diagramadas; elaboração de projeto gráfico",
                    "Locação de Painéis e Totens de LED (indoor e outdoor), incluindo infraestrutura de processamento de vídeo",
                    "Fornecimento e instalação de policarbonato, vidros, acm, brise e placa cimentícia nas unidades",
                    "Mapeamento georreferenciado, vetorização, cadastramento digital, fornecimento e instalação de placas de identificação",
                    "- KIT DE FOTOGRAFIA PROFISSIONAL",
                    "Credenciamento de prestadoras de serviços de comunicação institucional por meio da veiculação de spots de até 60 segundos em emissoras de rádio AM e/ou FM",
                    "Contratação de 01 (uma) cota de patrocínio destinada à realização do projeto Empreendedorismo Feminino, com transmissão ao vivo",
                    "Contratação de solução de rede sem fio (Wi-Fi 6), com Access Points indoor e outdoor",
                    "Interpretação de projetos em formato CAD e modelagem tridimensional arquitetônica com animação",
                    "Contratação de serviço de inserções de mídia para divulgação de ações da administração, abrangendo sites, jornais e outdoor",
                    "Licenciamento do direito de exibição do documentário Paradeiros, para exibição em TV aberta",
                    "Serviço de lanternagem e pintura automotiva, com aplicação de identidade visual (adesivos)",
                    "Fornecimento e aplicação de soluções de proteção contra intempéries e conforto térmico, com comunicação visual",
                    "Serviço de tráfego pago para impulsionamento de conteúdos institucionais nas redes sociais",
                    "Prestação de serviços de publicidade institucional e comunicação digital, por intermédio de 01 (uma) agência de propaganda",
                    "Fornecimento e instalação de sistema de iluminação para as 03 (três) lonas tipo empena da fachada"):
            self.zero(obj)

    def test_misto_com_servico_do_hub_fica(self):
        for obj in ("Prestação de serviços de cobertura fotográfica e cronometragem de corridas de rua",
                    "Prestação de serviços de gravação de spots e propaganda volante",
                    "Prestação de serviços de produção de áudio (spot institucional) e divulgação via propaganda volante (carro de som)"):
            self.assertGreater(nota(obj)["score"], 0, obj)

    def test_cidade_patrocinio_nao_e_patrocinio(self):
        n = nota("Produção de vídeos institucionais para unidades em Caratinga e Patrocínio/MG")
        self.assertGreater(n["score"], 0)


class Perfil20261117(unittest.TestCase):
    """Ruído achado no radar em 17/11/2026: curso no plural, promotora de evento, edital de fomento, solução tecnológica."""

    def fora(self, objeto):
        n = nota(objeto)
        return n is None or n["score"] == 0

    def test_saem(self):
        self.assertTrue(self.fora("Contratação de cursos de treinamento - UX e Design Gráfico"))
        self.assertTrue(self.fora("contratação da promotora exclusiva do evento, para prestação de serviços de planejamento, gerenciamento, organização, produção e cenografia"))
        self.assertTrue(self.fora("O objeto deste Edital é a seleção de 14 projetos culturais do setor audiovisual, propostos por agentes culturais"))
        self.assertTrue(self.fora("Contratação de pessoa jurídica especializada para fornecimento de solução tecnológica integrada, dotada de totens e comunicação visual"))
        self.assertTrue(self.fora("Contratação de empresa para a locação de uma diária do projeto SPACE MOTION, simulador de experiência com produção audiovisual"))

    def test_ficam(self):
        for o in ("Produção de vídeos de treinamento para servidores, com roteiro, captação e edição",
                  "Produção audiovisual de videoaulas para os cursos de graduação a distância"):
            n = nota(o)
            self.assertTrue(n and n["score"] > 0, o)


if __name__ == "__main__":
    unittest.main()
