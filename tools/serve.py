#!/usr/bin/env python3
"""在 PhotoProject 根目录起一个静态服务，一次把三个作品都跑起来。

    python3 tools/serve.py 8800        # 打开 http://localhost:8800

带 no-store 头，改了 js/css 刷新即生效（浏览器缓存会把 ES module 卡住）。
"""
import sys
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8800
    srv = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    print('PhotoProject -> http://localhost:%d' % port, flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
