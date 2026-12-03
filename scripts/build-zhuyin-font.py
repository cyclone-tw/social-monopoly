"""產生題目卡用的注音楷體子集（字嗨注音標楷 BpmfZihiKaiStd 的子集）。

執行：uv run --with 'fonttools[woff]' python -I scripts/build-zhuyin-font.py <BpmfZihiKaiStd-Regular.ttf>
原始字型：https://github.com/ButTaiwan/bpmfvs/releases（v1.500，BpmfZihiKaiStd.zip）

產出兩個檔（public/fonts/）：
- sm-bpmf-kai-core.woff2：內建 A、B 卷題庫與題目卡介面用到的字，開注音時先載這個，小而快。
- sm-bpmf-kai-common.woff2：Big5 常用國字 5401 字，教師自訂題庫用到其他字時瀏覽器才會去載。
兩個都不收的罕用字會用一般字體顯示、沒有注音。

依 SIL OFL 1.1，改過的字型不能沿用保留名稱「字嗨」「Zihi」，所以字型改名為 SM Bpmf Kai。
題庫（src/data/deck*.json）或題目卡文字（UI_FILES）改了要重跑本腳本。
"""
import json
import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'fonts'
FAMILY = 'SM Bpmf Kai'
PUNCT = '，。、；：？！「」『』（）《》〈〉…—～·‧／0123456789０１２３４５６７８９ABCDabcd %'


def han(text: str) -> set[str]:
    return {c for c in text if '㐀' <= c <= '鿿'}


# 題目卡、結果卡上的介面文字與主題名稱也會用注音顯示
UI_FILES = ['src/screens/Online/OnlineGame.tsx', 'src/domain/themes.config.ts']


def deck_chars() -> set[str]:
    chars: set[str] = set()
    for path in sorted((ROOT / 'src' / 'data').glob('deck*.json')):
        chars |= han(json.dumps(json.load(path.open(encoding='utf-8')), ensure_ascii=False))
    for name in UI_FILES:
        chars |= han((ROOT / name).read_text(encoding='utf-8'))
    return chars


def big5_level1() -> set[str]:
    chars: set[str] = set()
    for hi in range(0xA4, 0xC7):
        for lo in [*range(0x40, 0x7F), *range(0xA1, 0xFF)]:
            if (hi, lo) > (0xC6, 0x7E):
                break
            try:
                chars |= han(bytes([hi, lo]).decode('big5'))
            except UnicodeDecodeError:
                pass
    return chars


def build(source: pathlib.Path, chars: set[str], name: str) -> None:
    font = TTFont(source)
    options = subset.Options()
    options.layout_features = ['*']  # 保留破音字的詞語判斷與注音排版
    options.name_IDs = ['*']
    subsetter = subset.Subsetter(options)
    unicodes = {ord(c) for c in chars | set(PUNCT)} | set(range(0xE01E0, 0xE01F0)) | set(range(0xFE00, 0xFE10))
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)
    table = font['name']
    for record in table.names:
        if record.nameID in (1, 16):
            record.string = FAMILY
        elif record.nameID == 3:
            record.string = f'{FAMILY} {name}'
        elif record.nameID == 4:
            record.string = f'{FAMILY} Regular'
        elif record.nameID == 6:
            record.string = 'SMBpmfKai-Regular'
    font.flavor = 'woff2'
    out = OUT / f'sm-bpmf-kai-{name}.woff2'
    font.save(out)
    print(out.relative_to(ROOT), len(chars), 'chars', out.stat().st_size, 'bytes')


if __name__ == '__main__':
    src = pathlib.Path(sys.argv[1])
    core = deck_chars()
    common = big5_level1() | core
    missing = core - big5_level1()
    if missing:
        print('題庫有 Big5 常用字以外的字（已放進 core）：', ''.join(sorted(missing)))
    build(src, core, 'core')
    build(src, common, 'common')
