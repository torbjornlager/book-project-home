"""The bundled runtime must remain an unchanged, clean upstream package."""
import contextlib,importlib.util,io,json,shutil,tempfile,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('runtime_pin',ROOT/'tools/update-runtime.py')
pin=importlib.util.module_from_spec(spec);spec.loader.exec_module(pin)
class RuntimePin(unittest.TestCase):
    def test_current_runtime_matches_upstream(self):
        with contextlib.redirect_stdout(io.StringIO()):pin.verify()
    def test_a_runtime_edit_is_detected(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);original=pin.ROOT
            for name in [*pin.FILES,'upstream.json','upstream-manifest.json']:
                target=root/'runtime'/name;target.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(ROOT/'runtime'/name,target)
            (root/'runtime/wasm/statechart_wasm.pl').write_text('% accidental local patch\n')
            try:
                pin.ROOT=root
                with self.assertRaisesRegex(ValueError,'Vendored runtime differs'):pin.verify()
            finally:pin.ROOT=original
    def test_dirty_import_is_rejected_before_writing(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);manifest=json.loads((ROOT/'runtime/upstream-manifest.json').read_text())
            manifest['source']['dirty']=True;(root/'manifest.json').write_text(json.dumps(manifest))
            before=(ROOT/'runtime/upstream.json').read_bytes()
            with self.assertRaisesRegex(ValueError,'Only clean upstream packages'):pin.update(root)
            self.assertEqual((ROOT/'runtime/upstream.json').read_bytes(),before)
if __name__=='__main__':unittest.main()
