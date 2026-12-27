"""Cabeceras opcionales del cliente HTTP. Sin red: no cambia el uso local."""

import os
import unittest
from unittest.mock import patch

import pd_api


class TestCabeceras(unittest.TestCase):
    def test_en_local_solo_manda_json(self):
        env = {k: v for k, v in os.environ.items() if k not in (
            "PRODUCTIVIDAD_API_TOKEN",
            "CF_ACCESS_CLIENT_ID",
            "CF_ACCESS_CLIENT_SECRET",
        )}
        with patch.dict(os.environ, env, clear=True):
            self.assertEqual(pd_api._headers(), {"Content-Type": "application/json"})

    def test_el_token_y_access_se_anaden_si_estan_definidos(self):
        extra = {
            "PRODUCTIVIDAD_API_TOKEN": "secreto",
            "CF_ACCESS_CLIENT_ID": "id.access",
            "CF_ACCESS_CLIENT_SECRET": "secreto-access",
        }
        with patch.dict(os.environ, extra):
            headers = pd_api._headers()
        self.assertEqual(headers["Authorization"], "Bearer secreto")
        self.assertEqual(headers["CF-Access-Client-Id"], "id.access")
        self.assertEqual(headers["CF-Access-Client-Secret"], "secreto-access")
