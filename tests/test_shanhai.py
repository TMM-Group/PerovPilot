import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from pydantic import ValidationError

from perovpilot import shanhai


class ShanHaiBridge(unittest.TestCase):
    def test_local_readonly_protocol(self):
        with TemporaryDirectory() as tmp:
            script = Path(tmp) / "shanhai.py"
            script.write_text("""
import json, os, sys
assert sys.argv[1:] == ['mcp','--library',os.getcwd()]
assert 'DEEPSEEK_API_KEY' not in os.environ
start, ack, call = [json.loads(s) for s in sys.stdin]
assert start['method']=='initialize' and ack['method']=='notifications/initialized'
assert call['params']['name']=='shanhai_search'
assert call['params']['arguments']=={'query':'si:钙钛矿','limit':25,'offset':25,'hit_limit':5}
paper = {'title_zh':'钙钛矿','secret':'private','hits':[{'page':4,'si':True,'excerpt':'private'}]}
result = {'count':26,'papers':[paper]}
print(json.dumps({'id':1,'result':{'serverInfo':{'name':'shanhai-library'}}}))
print(json.dumps({'id':2,'result':{'content':[{'text':json.dumps(result)}]}}))
            """, encoding="utf-8")
            with patch.dict(os.environ, PEROVPILOT_SHANHAI=str(script),
                            PEROVPILOT_LIBRARY=tmp, DEEPSEEK_API_KEY="private"):
                self.assertTrue(shanhai.configured())
                result = shanhai.search(shanhai.Query(query=" si:钙钛矿 ", offset=25))
                self.assertEqual(result["count"], 26)
                self.assertEqual(result["papers"][0]["hits"], [{"page": 4, "si": True}])
                self.assertNotIn("private", str(result))
                script.write_text("raise ValueError('private')", encoding="utf-8")
                with self.assertRaises(HTTPException) as exc:
                    shanhai.search(shanhai.Query(query="test"))
                self.assertEqual(exc.exception.status_code, 502)
                self.assertNotIn("private", exc.exception.detail)

    def test_query_limits(self):
        with patch.dict(os.environ, PEROVPILOT_SHANHAI="shanhai.py", PEROVPILOT_LIBRARY="."):
            self.assertFalse(shanhai.configured())
            with self.assertRaises(HTTPException):
                shanhai.search(shanhai.Query(query="test"))
        for bad in [dict(query=" "), dict(query="a", offset=-1), dict(query="a", command="test")]:
            with self.assertRaises(ValidationError):
                shanhai.Query(**bad)
