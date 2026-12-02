from pathlib import Path
import json
from PIL import Image

# 仅准备视觉预览资源，不替换客户端正式资源。
ROOT = Path(__file__).parent
SOURCE = Path(r'C:\Users\Administrator\Downloads\_cosres_apps-ai-tools_nextimage_storage_out_user_2682_1796205246138_5e9cf9cc896d4d94a07751f3da36a009.png')
OUT = ROOT / 'assets'
OUT.mkdir(exist_ok=True)
image = Image.open(SOURCE).convert('RGBA')
rects = {
 'panel-main': (160,30,837,347), 'panel-inner': (914,32,1577,347),
 'panel-detail': (1659,26,1962,351), 'panel-strip': (2043,136,2627,248),
 'cell': (302,379,534,609), 'hover': (684,378,921,609),
 'selected': (1065,379,1302,609), 'valid': (1464,378,1702,609),
 'invalid': (1852,378,2091,609), 'locked-overlay': (2220,379,2458,609),
 'hint-weapon': (297,626,545,865), 'hint-armor': (791,628,1044,866),
 'hint-accessory': (1263,628,1454,867), 'hint-container': (1720,632,1958,866),
 'avatar-frame': (2196,621,2483,873),
 'button-normal': (328,896,962,986), 'button-pressed': (1061,896,1694,986),
 'button-disabled': (1794,896,2428,986),
 'primary-normal': (328,998,962,1089), 'primary-pressed': (1061,998,1694,1089),
 'primary-disabled': (1794,998,2428,1089),
 'square-normal': (568,1100,718,1221), 'square-pressed': (1301,1100,1452,1221),
 'square-disabled': (2035,1100,2186,1221),
 'page-normal': (226,1253,570,1370), 'page-selected': (721,1253,1066,1370),
 'page-locked': (1229,1253,1573,1370),
 'scroll-track': (1793,1224,1847,1390), 'scroll-normal': (2092,1234,2157,1380),
 'scroll-pressed': (2431,1234,2493,1380),
 'arrow-left': (180,1404,264,1516), 'arrow-right': (443,1404,526,1516),
 'arrow-up': (679,1415,795,1502), 'arrow-down': (929,1421,1052,1506),
 'close': (1180,1405,1296,1517), 'sort': (1421,1401,1547,1515),
 'sell': (1664,1400,1821,1520), 'repair': (1934,1400,2071,1520),
 'lock': (2206,1398,2313,1521), 'rotate': (2448,1400,2596,1519),
}
manifest = []
for name, bounds in rects.items():
    crop = image.crop(bounds)
    alpha = crop.getchannel('A')
    box = alpha.point(lambda a: 255 if a > 4 else 0).getbbox()
    if box:
        crop = crop.crop(box)
    crop.save(OUT / f'{name}.png')
    manifest.append({'name':name,'sourceBounds':list(bounds),'size':list(crop.size)})
(ROOT / 'asset-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
print(f'Prepared {len(manifest)} preview assets')
