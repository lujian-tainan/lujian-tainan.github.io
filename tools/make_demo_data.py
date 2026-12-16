"""
把網站的範例資料補成各種情境，方便看問題頁會怎麼呈現：
照片、修好後的照片、補充、進度、修正提案、狀態自動改變、管理者紀錄、很久沒人確認……

照片來自 test-photos/（Wikimedia Commons 的 CC0 照片，見 test-photos/來源.txt），
縮小後加上「範例照片」字樣，存到 site/data/demo/。

用法：python tools/make_demo_data.py（可以重複執行，結果一樣）
"""
import json
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'test-photos')
OUT = os.path.join(ROOT, 'site', 'data', 'demo')
DATA = os.path.join(ROOT, 'site', 'data', 'sample-issues.json')
FONT = 'C:/Windows/Fonts/msjhbd.ttc'


def photo(src, name, crop=None, size=720):
    """縮小、裁切、加上「範例照片」字樣。回傳網站上的路徑。"""
    im = Image.open(os.path.join(SRC, src)).convert('RGB')
    if crop:
        w, h = im.size
        im = im.crop((int(crop[0] * w), int(crop[1] * h), int(crop[2] * w), int(crop[3] * h)))
    im.thumbnail((size, size))
    d = ImageDraw.Draw(im, 'RGBA')
    f = ImageFont.truetype(FONT, max(18, im.width // 30))
    text = '範例照片・CC0'
    x0, y0, x1, y1 = d.textbbox((0, 0), text, font=f)
    pad = 10
    W, H = im.size
    d.rounded_rectangle([W - (x1 - x0) - pad * 3, H - (y1 - y0) - pad * 3, W - pad, H - pad], radius=8, fill=(0, 0, 0, 140))
    d.text((W - (x1 - x0) - pad * 2, H - (y1 - y0) - pad * 2 - y0), text, font=f, fill=(255, 255, 255, 235))
    im.save(os.path.join(OUT, name), quality=68, optimize=True, progressive=True)
    return 'data/demo/' + name


def tl(date, text, kind):
    return {'date': date, 'text': text, 'kind': kind}


LEVELS = {1: '路過的人', 2: '留心的人', 3: '熱心鄰居', 4: '街角觀察家', 5: '巷弄守望者', 6: '路況偵探',
          7: '社區領航員', 8: '城市守護者', 9: '府城路長', 10: '路見傳奇'}
PEOPLE = {  # 範例暱稱和等級
    '府城的路燈': 5, '早起的斑馬線': 3, '騎樓的貓': 2, '巷口的觀察員': 6, '散步中的紅綠燈': 4,
    '安平的蝦捲': 7, '下雨天的反光鏡': 1, '運河散步者': 3, '放學後的站牌': 1, '鹽水的燈籠': 2,
    '赤崁的老井': 8, '慢慢走的白鷺鷥': 1, '新化的豆花': 2, '週末的鐵馬': 4,
}


def who(name):
    lv = PEOPLE[name]
    return {'name': name, 'level': lv, 'title': LEVELS[lv]}


def tlu(date, name, sub, text):
    """民眾寫的補充或進度。"""
    return {'date': date, 'text': text, 'kind': 'user', 'sub': sub, 'by': who(name)}


def tle(date, name, text):
    """被採用的修正。"""
    return {'date': date, 'text': text, 'kind': 'edit', 'by': who(name)}


def ctb(*names):
    return [who(n) for n in names]


def main():
    os.makedirs(OUT, exist_ok=True)
    P = {
        'pothole': photo('1-坑洞.jpg', 'pothole.jpg'),
        'pothole_close': photo('1-坑洞.jpg', 'pothole-close.jpg', crop=(.15, .2, .85, .8)),
        'small': photo('2-小坑洞.jpg', 'small-pothole.jpg', crop=(0, .3, 1, .95)),
        'small_far': photo('2-小坑洞.jpg', 'small-pothole-far.jpg'),
        'fixed': photo('2-小坑洞.jpg', 'fixed-road.jpg', crop=(0, 0, 1, .38)),
        'sidewalk': photo('3-人行道.jpg', 'sidewalk.jpg'),
        'sidewalk_close': photo('3-人行道.jpg', 'sidewalk-close.jpg', crop=(.25, .15, .8, .7)),
    }

    d = json.load(open(DATA, encoding='utf-8'))
    byid = {i['id']: i for i in d['issues']}

    # 共通：補上新欄位；第一筆時間軸對齊建立日期
    for i in d['issues']:
        i.pop('trackers', None)
        i.setdefault('following', 0)
        i.setdefault('fixed_photos', [])
        i.setdefault('edits', [])
        i.setdefault('photos', [])
        i.pop('needs', None)  # 讓網站自己算，和後端規則一致
        if i.get('timeline'):
            i['timeline'][0] = tl(i['created_at'], '第一次有人回報', 'community')

    def put(iid, **kw):
        byid[iid].update(kw)

    # A. 最完整的處理中（時間軸很長、一起出力的人很多）：兩張照片、補充、進度、市府回覆、追蹤、一起出力的人
    put('I261216demo', status='處理中', title='機車道連續坑洞，騎經要閃車', topic='road', topic_name='路面坑洞、人孔蓋',
        severity='很危險', location_desc='○○路一段，往北，靠近公車站', created_at='2026/11/28', last_seen_at='2026/12/16',
        photos=[P['pothole'], P['pothole_close']], needs_photo=False, referred=True, report_count=6, vote_count=31,
        following=4, still_count=3,
        contributors=ctb('府城的路燈', '早起的斑馬線', '騎樓的貓', '赤崁的老井', '安平的蝦捲', '巷口的觀察員',
                         '散步中的紅綠燈', '週末的鐵馬', '運河散步者', '鹽水的燈籠', '新化的豆花', '下雨天的反光鏡',
                         '放學後的站牌', '慢慢走的白鷺鷥'),
        timeline=[
            tl('2026/11/28', '第一次有人回報', 'community'),
            tlu('2026/11/29', '府城的路燈', '補充', '下雨天坑裡積水，看起來像平地，晚上特別危險'),
            tl('2026/12/01', '狀態改為「已轉介」：有人說已通報 1999', 'community'),
            tlu('2026/12/03', '早起的斑馬線', '進度', '打了 1999，案號已登記，市府說會轉給養工處'),
            tl('2026/12/09', '養工處回覆：已排入本月路面修補，施工前會公告', 'admin'),
            tlu('2026/12/10', '騎樓的貓', '補充', '往南的機車道也有兩個比較小的坑'),
            tl('2026/12/11', '狀態改為「處理中」：2 人說處理中', 'community'),
            tlu('2026/12/12', '週末的鐵馬', '進度', '看到養工處在旁邊噴漆做記號'),
            tlu('2026/12/13', '安平的蝦捲', '補充', '颱風後坑變多了，靠近站牌那段最嚴重'),
            tl('2026/12/14', '狀態改為「可能修好了」：2 人說修好了', 'community'),
            tl('2026/12/15', '狀態改為「處理中」：有人路過說還沒修好', 'community'),
            tlu('2026/12/15', '赤崁的老井', '進度', '又打了一次 1999 追蹤，說排程延到下週'),
            tlu('2026/12/16', '府城的路燈', '進度', '今天經過還沒動工，坑又變大了一點'),
        ])

    # B. 可能修好了，缺修好後的照片
    put('I261207demo', status='可能修好了', title='路面坑洞補了一半，邊緣還有落差', topic='road', topic_name='路面坑洞、人孔蓋',
        severity='要小心閃避', created_at='2026/11/22', last_seen_at='2026/12/15', photos=[P['small']], needs_photo=False,
        referred=True, following=2, fixed_count=2,
        timeline=[
            tl('2026/11/22', '第一次有人回報', 'community'),
            tl('2026/11/25', '狀態改為「已轉介」：有人說已通報 1999', 'community'),
            tl('2026/12/08', '狀態改為「處理中」：2 人說處理中', 'community'),
            tl('2026/12/14', '狀態改為「可能修好了」：2 人說修好了', 'community'),
        ])

    # C. 完整走完的已完成：修正紀錄、修好前後照片
    put('I261212demo', status='已完成', title='人孔蓋周圍坑洞，騎過會震一下', topic='road', topic_name='路面坑洞、人孔蓋',
        location_desc='○○路與○○街口，靠近 7-11 那側', created_at='2026/11/13', last_seen_at='2026/12/12',
        photos=[P['small_far']], fixed_photos=[P['fixed']], needs_photo=False, referred=True, fixed_count=3, following=0,
        contributors=ctb('巷口的觀察員', '散步中的紅綠燈'),
        timeline=[
            tl('2026/11/13', '第一次有人回報', 'community'),
            tle('2026/11/15', '巷口的觀察員', '修正標題「人孔蓋高低差，騎過會震一下」→「人孔蓋周圍坑洞，騎過會震一下」；位置說明「○○路與○○街口」→「○○路與○○街口，靠近 7-11 那側」（2 人同意）'),
            tl('2026/11/18', '狀態改為「已轉介」：有人說已通報 1999', 'community'),
            tlu('2026/11/26', '巷口的觀察員', '進度', '市府回覆已派工'),
            tl('2026/11/30', '狀態改為「處理中」：路況偵探等級的使用者說處理中', 'community'),
            tl('2026/12/05', '狀態改為「可能修好了」：2 人說修好了', 'community'),
            tlu('2026/12/06', '散步中的紅綠燈', '補充', '補得很平，騎過去不會震了'),
            tl('2026/12/09', '狀態改為「已完成」：有修好後的照片，3 天沒有人說還在', 'community'),
        ])

    # D. 人行道：兩張照片、等確認的修正（改位置）、補充
    put('I261204demo', photos=[P['sidewalk'], P['sidewalk_close']], needs_photo=False, title='人行道地磚鬆脫，有一塊凹下去',
        topic='sidewalk', topic_name='人行道、騎樓', created_at='2026/11/07', last_seen_at='2026/12/14', following=1,
        edits=[{'id': 'S261213side', 'old_title': '人行道地磚鬆脫，有一塊凹下去', 'new_title': '人行道地磚鬆脫，有一塊凹下去',
                'old_loc': '○○路與○○街口', 'new_loc': '○○路與○○街口，公園入口前面', 'reason': '其實在公園入口前，不是路口',
                'by': '散步中的紅綠燈', 'agree': 1, 'disagree': 1, 'created_at': '2026/12/13'}],
        timeline=[
            tl('2026/11/07', '第一次有人回報', 'community'),
            tlu('2026/11/20', '騎樓的貓', '補充', '推嬰兒車經過輪子會卡住'),
        ])

    # E. 處理中：管理者紀錄＋民眾進度
    put('I261209demo', created_at='2026/11/27', following=3,
        timeline=[
            tl('2026/11/27', '第一次有人回報', 'community'),
            tl('2026/12/02', '狀態改為「已轉介」：有人說已通報 1999', 'community'),
            tl('2026/12/06', '交通局回覆：已請警察局加強取締，並評估劃設紅線', 'admin'),
            tl('2026/12/07', '狀態改為「處理中」：2 人說處理中', 'community'),
            tlu('2026/12/11', '早起的斑馬線', '進度', '這週下午有看到警車停在路口'),
        ])

    # F. 很久沒人確認
    put('I261226demo', created_at='2026/09/20', last_seen_at='2026/10/18',
        timeline=[tl('2026/09/20', '第一次有人回報', 'community')])
    put('I261220demo', created_at='2026/10/02', last_seen_at='2026/11/05',
        timeline=[tl('2026/10/02', '第一次有人回報', 'community')])

    # G. 同一個地點的不同困擾：兩邊並列、各自累積人數；一則被摺疊的補充；短時間內大量回報
    import copy
    base = byid['I261226demo']
    for gid in ('I261218demo', 'I261219demo'):
        if gid not in byid:
            g = copy.deepcopy(base); g['id'] = gid; d['issues'].append(g); byid[gid] = g
    spot = dict(lat=22.98512, lng=120.20531, shape='point', lat2=None, lng2=None, town='中西區', village='○○里',
                topic='intersection', topic_name='危險路口', photos=[], fixed_photos=[], needs_photo=True, referred=False,
                edits=[], following=0, still_count=0, fixed_count=0, status='回報中')
    sibs = [{'id': 'I261218demo', 'title': '機車道變窄，下班時段回堵', 'count': 22, 'status': '回報中'},
            {'id': 'I261219demo', 'title': '騎單車要和汽車搶道，很危險', 'count': 9, 'status': '回報中'}]

    def tid(n):
        return 'T261210d' + n

    put('I261218demo', **spot, title=sibs[0]['title'], location_desc='○○路，自行車道開始的那一段，往東',
        created_at='2026/12/10', last_seen_at='2026/12/17', report_count=4, vote_count=18, severity='要小心閃避',
        siblings=sibs, contested_with=[sibs[1]], burst={'recent': 14, 'total': 22, 'hours': 24},
        contributors=ctb('安平的蝦捲', '週末的鐵馬', '放學後的站牌'),
        timeline=[
            tl('2026/12/10', '第一次有人回報', 'community'),
            dict(tlu('2026/12/11', '安平的蝦捲', '補充', '下午五點半到六點半最塞，機車會擠到外側車道'), id=tid('a01')),
            tl('2026/12/12', '同一個地點有人遇到不同的困擾：「騎單車要和汽車搶道，很危險」', 'community'),
            dict(tlu('2026/12/16', '放學後的站牌', '補充', '我反對這條自行車道，根本沒人在騎'), id=tid('a02'), folded=True),
            dict(tlu('2026/12/17', '週末的鐵馬', '補充', '公車停靠時，後面的機車只能等，會回堵到路口'), id=tid('a03')),
        ])
    put('I261219demo', **spot, title=sibs[1]['title'], location_desc='○○路，自行車道開始的那一段，往東',
        created_at='2026/12/12', last_seen_at='2026/12/15', report_count=2, vote_count=7, severity='很危險',
        siblings=sibs, contested_with=[sibs[0]], contributors=ctb('早起的斑馬線', '慢慢走的白鷺鷥'),
        timeline=[
            tl('2026/12/12', '第一次有人回報', 'community'),
            dict(tlu('2026/12/13', '早起的斑馬線', '補充', '自行車道到路口就斷掉，單車要切進汽車道才能左轉'), id=tid('b01')),
            dict(tlu('2026/12/15', '慢慢走的白鷺鷥', '補充', '早上七點多有很多學生騎單車經過'), id=tid('b02')),
        ])

    d['note'] = '範例資料，數字與地點皆為虛構；照片為 Wikimedia Commons 的 CC0 照片，僅示意'
    with open(DATA, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(d, f, ensure_ascii=False)
    with open(os.path.join(OUT, '來源.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('網站範例資料用的示意照片，由 tools/make_demo_data.py 產生（縮小、裁切、加上「範例照片」字樣）。\n\n'
                'pothole*.jpg         https://commons.wikimedia.org/wiki/File:Otro_bache.jpg  CC0\n'
                'small-pothole*.jpg, fixed-road.jpg  https://commons.wikimedia.org/wiki/File:Bache_pequeño_CDMX.jpg  CC0（作者 PilinsaurioRex）\n'
                'sidewalk*.jpg        https://commons.wikimedia.org/wiki/File:Watch_your_step.jpg  CC0（作者 Tn.kuvat）\n'
                '\nfixed-road.jpg 是同一張照片沒有坑洞的區域，只用來示意「修好後的照片」的版面，不是真的修好的照片。\n')
    sizes = sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT))
    print('範例資料已更新；照片', len(P), '張，共', round(sizes / 1024), 'KB')


if __name__ == '__main__':
    main()
