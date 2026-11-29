"""The website's looper on the pedal's screen (CC 42 on channel 16), built like the
pedal: the release (line-test) build re-reads the DSP only every 60 s, so no editor
reply redraws the screen in between. With the host default (every 100 ms) those
replies redrew it anyway, and a looper screen left behind went unnoticed here."""
import ctypes as ct
import os
from pathlib import Path
import sys
import unittest
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
from host import build

class LooperScreenTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.c=ct.CDLL(str(build(ROOT/('build/looper_screen'+('.dll' if os.name=='nt' else '.so')),ROOT/'tests/slot_editor_host.c',
                                includes=[ROOT/'tests/stubs'],flags=['-DFROST_EDITOR_POLL_MS=60000u'])))
    def setUp(self):self.c.ge_init();self.settle(300)
    def settle(self,n):
        for _ in range(n):self.c.ge_paint();self.c.ge_pump(1)   # 20 ms each
    def screen(self):return [self.c.ge_pixel(i) for i in range(160*80)]
    # Pixels that differ (assertEqual on two 12,800-item lists spends minutes building its diff).
    def differ(self,a):return sum(x!=y for x,y in zip(self.screen(),a))
    def test_screen_leaves_the_looper_when_the_website_goes_quiet(self):
        c=self.c;usual=self.screen()
        self.settle(50);self.assertEqual(self.differ(usual),0)                # nothing redraws it by itself
        c.ge_midi(11,0xbf,42,4);self.settle(5)
        looper=self.screen();self.assertGreater(self.differ(usual),0)       # LOOP MODE / PLAY
        self.settle(95);c.ge_midi(11,0xbf,42,4)                           # 2 s later the page repeats it
        self.settle(100);self.assertEqual(self.differ(looper),0)            # 2 s after that: still the looper
        self.settle(30);self.assertEqual(self.differ(usual),0)              # 2.6 s of silence: the usual view again

if __name__=='__main__':
    unittest.main()
