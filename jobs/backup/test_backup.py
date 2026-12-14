"""O backup leva todas as coleções que o Studio usa e avisa quando algo encolhe."""
import glob
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import empacotar  # noqa: E402

SRC = os.path.join(AQUI, "..", "..", "src")


class Backup(unittest.TestCase):
    def test_lista_tem_tudo_que_o_studio_usa(self):
        usadas = set()
        for p in glob.glob(os.path.join(SRC, "**", "*.ts"), recursive=True):
            t = Path(p).read_text(encoding="utf-8")
            usadas |= set(re.findall(r"collection(?:<[^()]*>)?\('([a-z0-9_]+)'\)", t))
            usadas |= set(re.findall(r"'(mapa_[a-z]+)'", t))
            usadas |= {f"base_{x}" for x in re.findall(r"lerBase(?:<[^()]*>)?\('([a-z]+)'", t)}
        self.assertGreater(len(usadas), 15)
        self.assertEqual(sorted(usadas - set(empacotar.esperadas())), [], "inclua em jobs/backup/colecoes.txt")

    def rodar(self, raiz, dia, n):
        for i in range(n):
            os.makedirs(os.path.join(raiz, dia, "alvos"), exist_ok=True)
            Path(raiz, dia, "alvos", f"a{i}.json").write_text(json.dumps({"id": f"a{i}"}))
        r = subprocess.run([sys.executable, "-B", os.path.join(AQUI, "empacotar.py"), os.path.join(raiz, dia), os.path.join(raiz, "fora"), dia], capture_output=True, text=True, check=True)
        return json.loads(r.stdout)

    def test_confere_e_avisa_quando_encolhe(self):
        with tempfile.TemporaryDirectory() as d:
            a = self.rodar(d, "2026-01-01", 10)
            self.assertTrue(a["confere"])
            self.assertEqual((a["total"], a["alertas"]), (10, []))
            self.assertIn("b2g", a["vazias"])
            b = self.rodar(d, "2026-01-08", 3)
            self.assertEqual(b["alertas"], ["alvos: 10 no backup anterior, 3 agora"])


    def test_empacota_o_arquivo_exportado_pela_tela_ajustes(self):
        with tempfile.TemporaryDirectory() as d:
            col = {c: {} for c in empacotar.esperadas()}
            col["alvos"] = {"a": {"nome": "A"}}
            arq = os.path.join(d, "studio-exportacao-2026-01-01.json")
            meta = {"data": "2026-01-01", "formato": 1, "total": 1, "contagem": {c: len(v) for c, v in col.items()}}
            roda = lambda p: subprocess.run([sys.executable, "-B", os.path.join(AQUI, "empacotar.py"), arq, os.path.join(d, "fora"), "2026-01-01"], capture_output=True, text=True)
            Path(arq).write_text(json.dumps({"meta": meta, "colecoes": col}))
            r = json.loads(roda(arq).stdout)
            self.assertEqual((r["confere"], r["total"], r["contagem"]["alvos"]), (True, 1, 1))
            del col["b2g"]  # exportação incompleta não vira backup
            Path(arq).write_text(json.dumps({"meta": meta, "colecoes": col}))
            r = roda(arq)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("b2g", r.stderr)


if __name__ == "__main__":
    unittest.main()
