import http.server,functools,os,sys
http.server.ThreadingHTTPServer(('127.0.0.1',int(sys.argv[1]) if len(sys.argv)>1 else 8123),functools.partial(http.server.SimpleHTTPRequestHandler,directory=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))).serve_forever()
