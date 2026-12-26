import http.server,functools,os
http.server.ThreadingHTTPServer(('127.0.0.1',8123),functools.partial(http.server.SimpleHTTPRequestHandler,directory=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))).serve_forever()
