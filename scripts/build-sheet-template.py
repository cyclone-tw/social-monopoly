"""把內建 A 卷轉成老師試算表範本（public/templates/social-monopoly-sheet-template.csv）。

欄位與 src/domain/sheetDeck.ts 的 COLUMNS 對應；改了欄位或 A 卷就重跑：
  python3 -I scripts/build-sheet-template.py
"""
import csv
import io
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
HEADERS = ['套組', '編號', '主題', '情境', '題型', '選項', '正解', '答對說明', '答錯提醒', '提示1', '提示2', '提示3', '情境圖', '貢獻者', '備註']
TYPE = {'choice': '選擇題', 'truefalse': '是非題', 'open': '問答題', 'perform': '演練題'}
LETTERS = 'ABCDEFGHIJ'


def row(card):
    check = card.get('check') or {}
    accept = check.get('accept') or []
    if card['type'] == 'truefalse':
        answer = '、'.join(['適合', '不適合'][i] for i in accept)
    else:
        answer = '、'.join(LETTERS[i] for i in accept)
    wrong = next(iter((check.get('wrong') or {}).values()), '')
    hints = {s['level']: s['text'] for s in card.get('scaffolds', [])}
    return {
        '套組': 'A 卷示範', '編號': card['id'], '主題': card['themeId'][1], '情境': card['scenario'], '題型': TYPE[card['type']],
        '選項': '\n'.join(card.get('options') or []), '正解': answer, '答對說明': check.get('why', ''), '答錯提醒': wrong,
        '提示1': hints.get(1, ''), '提示2': hints.get(2, ''), '提示3': hints.get(3, ''), '情境圖': '', '貢獻者': '', '備註': card.get('note', ''),
    }


cards = json.loads((ROOT / 'src/data/deckA.json').read_text(encoding='utf-8'))
out = io.StringIO()
writer = csv.DictWriter(out, fieldnames=HEADERS, lineterminator='\r\n')
writer.writeheader()
for card in cards:
    writer.writerow(row(card))
target = ROOT / 'public/templates/social-monopoly-sheet-template.csv'
target.write_text('﻿' + out.getvalue(), encoding='utf-8')
print(f'{target.relative_to(ROOT)}：{len(cards)} 題')
