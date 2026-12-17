"""Generate a local x64 Windows ZIP from a checked playtest, without installing anything."""
from hashlib import sha256
from json import dumps, loads
from pathlib import Path, PurePosixPath
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / '.local-releases' / 'duel-1213'
SOURCE = OUTPUT / 'playable'
NODE = Path('D:/AI/envs/node')
ORIGINAL = Path('D:/AI/cache/node-dl/node-v24.23.0-win-x64.zip')
PACKAGE = OUTPUT / 'OnePieceFighter-Windows-x64-1213.zip'
FOLDER = 'OnePieceFighter/'


def digest(blob):
    return sha256(blob).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def make_package():
    report = loads((SOURCE / 'package-report.json').read_bytes())
    require(report['kind'] == 'local-pc-playtest' and report['releaseName'] == 'playable', 'Invalid local package')
    require(digest(ORIGINAL.read_bytes()) == '7f8cb5585b380e593928948c25f94dedea987f5f5a8d51fbbf3b2a1511cc8772',
            'The pinned Windows Node distribution changed')
    with ZipFile(ORIGINAL) as original:
        for name in ['node.exe', 'LICENSE']:
            require(original.read('node-v24.23.0-win-x64/' + name) == (NODE / name).read_bytes(), 'Changed runtime ' + name)
    entries = {}
    for item in report['files']:
        rel = item['file']
        require(not PurePosixPath(rel).is_absolute() and '..' not in rel.split('/') and '\\' not in rel and ':' not in rel,
                'Unsafe inventory name')
        path = SOURCE / 'site' / rel
        require(path.stat().st_size == item['bytes'] and digest(path.read_bytes()) == item['sha256'], 'Content changed ' + rel)
        entries['site/' + rel] = path
    require(len(entries) == report['fileCount'], 'Inconsistent site size')
    entries.update({
        'runtime/node.exe': NODE / 'node.exe',
        'runtime/LICENSE.txt': NODE / 'LICENSE',
        'runtime/Phaser-LICENSE.txt': ROOT / 'node_modules/phaser/LICENSE.md',
        'scripts/playCandidate.mjs': ROOT / 'scripts/playCandidate.mjs',
        'scripts/openLocalUrl.mjs': ROOT / 'scripts/openLocalUrl.mjs',
        'package-report.json': SOURCE / 'package-report.json',
    })
    launch = r'''@echo off
setlocal
cd /d "%~dp0"
"%~dp0runtime\node.exe" scripts\playCandidate.mjs --release portable-pc --full %*
if errorlevel 1 if "%~1"=="" pause
'''
    guide = '''七人对战电脑版  /  Windows x64

先完整解压，再双击“开始游戏.cmd”。无需安装，保留黑色窗口，结束时关闭窗口即可。
游戏仅使用本机地址。浏览器未自动打开时，请打开 http://127.0.0.1:4347/ 。

港口连战：按 Enter 进入选人，A / D 或左右键选人，再按 Enter 开战。
连续击败其余六人，每场 99 秒、单局定胜负，平局重打本战。战后按 Enter 继续或重来。
按 Tab 展开或收起技能盘，经典操作下 Tab 显示出招表。战后按 Tab 查看统计。
纪录按角色保存在当前浏览器，通关时间仅计战斗帧。战后 Esc 返回首页。
首页选“更多模式”或按默认 K，可选人机、角色练习、双人、自由训练、新手引导、按键与声音。
选人时按 A / D 移动，J 确认，K 返回。人机时先选自己，再选电脑。上下键调难度。
默认玩家一用 A / D 移动、W 跳、S 蹲、按住背离对手的方向防守、L 翻滚。
J / K 轻击，U / I 重击。按 Q E R F G Z X C V 或点击展开的技能盘出招，Esc 暂停。
双人时玩家二用方向键和数字小键盘。笔记本可在“按键与声音”里改键。

先选路飞、山治或赤犬，按 F3 练连招。第一击打中就按下一招，不要等收招。
路飞 U 接 Q，山治 K 接 E，赤犬 J 接 U。练习中按 F6 重试，F9 慢放。
路飞满三格气后，按画面标明的觉醒键可进入限时五档。

本地试玩版。声音沿用已采用的部分，山治没有新增角色配音。
音乐与音效来源见 site/assets/audio/music/CREDITS.txt。运行组件许可见 runtime 文件夹。
'''
    generated = {'开始游戏.cmd': launch.replace('\n', '\r\n').encode('ascii'),
                 '先读我.txt': guide.replace('\n', '\r\n').encode('utf-8-sig')}
    inventory = {name: digest(path.read_bytes()) for name, path in entries.items()}
    inventory.update({name: digest(data) for name, data in generated.items()})
    with (OUTPUT / 'windows-before.json').open('x', encoding='utf-8') as out:
        out.write(dumps(inventory, ensure_ascii=False, indent=2))
    with ZipFile(PACKAGE, 'x', compression=ZIP_DEFLATED, compresslevel=6) as archive:
        for name, data in generated.items():
            archive.writestr(FOLDER + name, data)
        for name, path in entries.items():
            archive.write(path, FOLDER + name)
    with ZipFile(PACKAGE) as archive:
        require(len(archive.infolist()) == len(inventory), 'ZIP entry count changed')
        for name, expected in inventory.items():
            require(digest(archive.read(FOLDER + name)) == expected, 'ZIP verification failed ' + name)
    result = {'file': PACKAGE.name, 'entries': len(inventory), 'bytes': PACKAGE.stat().st_size,
              'sha256': digest(PACKAGE.read_bytes()), 'siteFiles': report['fileCount']}
    with (OUTPUT / 'windows-verified.json').open('x', encoding='utf-8') as out:
        out.write(dumps(result, indent=2))
    print(dumps(result))


if __name__ == '__main__':
    make_package()
