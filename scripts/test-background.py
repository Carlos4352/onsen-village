"""Windows 后台浏览器验收。用法见 AI_WORKFLOW.md，运行时不切换输入桌面。"""
import ctypes as c
from ctypes import wintypes as w
import os
from pathlib import Path
import subprocess
import sys
import uuid

if sys.platform != 'win32':
    raise SystemExit('此入口供 Windows 使用。其他平台用独立无头环境运行 Playwright。')

import msvcrt

user = c.WinDLL('user32', use_last_error=True)
kernel = c.WinDLL('kernel32', use_last_error=True)
user.CreateDesktopW.restype = user.GetThreadDesktop.restype = w.HANDLE
user.CloseDesktop.argtypes = [w.HANDLE]
user.GetUserObjectInformationW.argtypes = [w.HANDLE, c.c_int, c.c_void_p, w.DWORD, c.POINTER(w.DWORD)]


def desktop(tid):
    name, size = c.create_unicode_buffer(256), w.DWORD()
    handle = user.GetThreadDesktop(tid)
    if handle and user.GetUserObjectInformationW(handle, 2, name, c.sizeof(name), c.byref(size)):
        return name.value
    return ''


# subprocess.STARTUPINFO 缺少 lpDesktop，用 Win32 的完整结构把子进程放在独立桌面。
class Startup(c.Structure):
    _fields_ = [('cb', w.DWORD), ('reserved', w.LPWSTR), ('desktop', w.LPWSTR), ('title', w.LPWSTR),
                ('position_size_color', w.DWORD * 7), ('flags', w.DWORD), ('show', w.WORD),
                ('bytes', w.WORD), ('buffer', c.c_void_p), ('stdin', w.HANDLE),
                ('stdout', w.HANDLE), ('stderr', w.HANDLE)]


class Process(c.Structure):
    _fields_ = [('process', w.HANDLE), ('thread', w.HANDLE), ('pid', w.DWORD), ('tid', w.DWORD)]


def isolated():
    script = Path(__file__).resolve()
    name = 'BORtest-' + uuid.uuid4().hex
    # 只创建和使用后台桌面，不请求切换桌面的权限。
    workspace = user.CreateDesktopW(name, None, None, 0, 0xCF, None)
    if not workspace:
        raise c.WinError(c.get_last_error())
    proc = Process()
    try:
        args = [sys.executable, '-u', str(script), '--inside', name, *sys.argv[1:]]
        command = c.create_unicode_buffer(subprocess.list2cmdline(args))
        read, write = os.pipe()
        with os.fdopen(read, 'rb') as output:
            with os.fdopen(write, 'wb') as log, open(os.devnull, 'rb') as empty:
                os.set_inheritable(log.fileno(), True)
                os.set_inheritable(empty.fileno(), True)
                info = Startup(cb=c.sizeof(Startup), desktop=name, flags=0x101)
                info.stdin = msvcrt.get_osfhandle(empty.fileno())
                info.stdout = info.stderr = msvcrt.get_osfhandle(log.fileno())
                if not kernel.CreateProcessW(sys.executable, command, None, None, True,
                                              subprocess.CREATE_NO_WINDOW, None, str(script.parents[1]),
                                              c.byref(info), c.byref(proc)):
                    raise c.WinError(c.get_last_error())
            for line in output:
                sys.stdout.buffer.write(line)
                sys.stdout.buffer.flush()
        status = w.DWORD()
        kernel.WaitForSingleObject(w.HANDLE(proc.process), -1)
        if not kernel.GetExitCodeProcess(w.HANDLE(proc.process), c.byref(status)):
            raise c.WinError(c.get_last_error())
        return status.value
    finally:
        for handle in (proc.thread, proc.process):
            if handle:
                kernel.CloseHandle(w.HANDLE(handle))
        user.CloseDesktop(workspace)


def inside():
    name, args = sys.argv[2], sys.argv[3:]
    if not name.startswith('BORtest-') or desktop(kernel.GetCurrentThreadId()) != name:
        raise SystemExit('后台桌面校验失败，已停止。')
    if any(arg.startswith(('--headed', '--debug', '--ui')) for arg in args):
        raise SystemExit('后台验收只支持无头模式。')
    print('已确认独立后台桌面', name)
    for key in ('PWDEBUG', 'PW_TEST_CONNECT_WS_ENDPOINT', 'PW_TEST_CONNECT_HEADERS'):
        os.environ.pop(key, None)
    os.environ.setdefault('BROWSER_CHANNEL', 'chrome')
    os.environ['BOR_TEST_SESSION'] = name
    if args == ['--album']:
        task = ['docs/gameplay/workshop-3d/check.mjs']
    else:
        task = ['node_modules/@playwright/test/cli.js', 'test', '--reporter=line', *args]
    guard = Path.home() / '.codex' / 'pointer-guard' / 'run.cjs'
    os.environ.pop('BOR_WORKSHOP_POINTER', None)
    if guard.is_file():
        task.insert(0, str(guard))
    elif args == ['--album'] or (args[:1] == ['tests/browser/workshop.spec.ts']
                                and all(a.startswith('--output=') for a in args[1:])):
        # 这两个入口在打开内容前逐上下文安装、校验独立的模拟锁。未接入的测试仍停止。
        os.environ['BOR_WORKSHOP_POINTER'] = 'simulated'
    else:
        raise SystemExit('未找到模拟指针保护入口，已停止浏览器验收。')
    return subprocess.call(['node.exe', *task], stdin=sys.stdin, stdout=sys.stdout, stderr=sys.stderr,
                           creationflags=subprocess.CREATE_NO_WINDOW)


if __name__ == '__main__':
    sys.exit(inside() if sys.argv[1:2] == ['--inside'] else isolated())
